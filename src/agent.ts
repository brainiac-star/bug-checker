import * as Sentry from '@sentry/node';
import { askModel, toParts, type Message, type ModelSettings, type ToolCall, type Usage } from './model.ts';
import { eachTools, Toolbox, ToolError, wholeTools, type Bug, type Verdict } from './tools.ts';

const NAME = 'bug-checker';
const READER = 'function-reader';

const WHO = `Only report a bug that a visitor who is not logged in, or a logged-in subscriber, can really use.
wp_ajax_nopriv_ actions and shortcodes are open to visitors. wp_ajax_ actions are open to every logged-in user, including subscribers.`;

const WHOLE = `You review the code of one WordPress plugin for security bugs.

${WHO}
Read every file. When a function calls another function of the plugin, read that one too before you decide, because it may already do the check.
Report each bug once, on the line that does the damage. Copy that line exactly.
Code that only looks unsafe is not a bug. When you have checked everything, call finish and give your verdict on every reachable function you call safe.`;

const EACH = `You review one function of a WordPress plugin for security bugs.

${WHO}
Ask what the worst caller could do with it:
1. Permission: is this person allowed to do this, to this item? Cleaning text and checking a nonce do not answer that.
2. Input: follow each value on its own to where it is used, saved or printed.
3. Output: does the caller get private details of another person, such as a name, email, address or order? Things the site shows everyone, with nothing about a person, are not private.
If it calls another function of the plugin, read that one before you decide, because it may already do the check.
Then make one call: report_bug, on the line that does the damage, copied exactly, or call_safe. Code that only looks unsafe is not a bug.`;

export type Mode = 'whole' | 'each';

/** One model call and the tools it used, so a run can be replayed later. */
export interface Step {
  /** The function being checked. Empty in one long chat. */
  check: string;
  sent: number;
  written: number;
  seconds: number;
  waited: number;
  tools: { name: string; input: string; error?: string }[];
}

export interface Result extends Usage {
  bugs: Bug[];
  safe: Verdict[];
  steps: Step[];
  /** Mistakes the tools caught, by kind. */
  caught: Record<string, number>;
}

type Settings = Omit<ModelSettings, 'tools'>;

/** Checks one plugin folder, in one long chat or one function at a time. One run is one trace in Sentry. */
export function checkPlugin(folder: string, plugin: string, settings: Settings, mode: Mode): Promise<Result> {
  const task = `Check the plugin "${plugin}".`;
  return agentSpan(NAME, settings, task, { 'plugin.name': plugin, 'check.mode': mode }, async (span) => {
    const tools = new Toolbox(folder);
    const result: Result = { bugs: tools.bugs, safe: [], steps: [], caught: {}, calls: 0, tokens: 0, sent: 0, waited: 0, garbled: 0 };
    if (mode === 'whole') {
      await loop(NAME, { ...settings, tools: wholeTools }, WHOLE, task, tools, result, 40);
    } else {
      for (const name of tools.waysIn()) {
        const question = `Check the function ${name}.\n\n${tools.begin(name)}`;
        await agentSpan(READER, settings, question, { 'function.name': name }, () => loop(READER, { ...settings, tools: eachTools }, EACH, question, tools, result, 8));
      }
    }
    result.safe = tools.safe;
    span.setAttributes({
      'gen_ai.output.messages': JSON.stringify([{ role: 'assistant', parts: [{ type: 'text', content: tools.bugs.map((b) => `${b.kind} at ${b.file}:${b.line}`).join('\n') || 'No bugs found.' }] }]),
      'bugs.reported': tools.bugs.length,
      'mistakes.caught': Object.values(result.caught).reduce((sum, n) => sum + n, 0),
      'agent.steps': result.steps.length,
    });
    return result;
  });
}

/** Lets the model use its tools until it has given its verdict. */
async function loop(agent: string, settings: ModelSettings, instructions: string, task: string, tools: Toolbox, result: Result, maxSteps: number): Promise<void> {
  const messages: Message[] = [{ role: 'system', content: instructions }, { role: 'user', content: task }];
  for (let step = 0; step < maxSteps && !tools.finished; step++) {
    tools.readingIsOver = step >= maxSteps - 2;
    const before = { ...result };
    const began = Date.now();
    const answer = await askModel(settings, agent, messages, result);
    if (!answer) break;
    const sent = result.sent - before.sent;
    const done: Step = { check: tools.current, sent, written: result.tokens - before.tokens - sent, seconds: (Date.now() - began) / 1000, waited: result.waited - before.waited, tools: [] };
    result.steps.push(done);
    messages.push(answer);
    if (!answer.tool_calls?.length) messages.push({ role: 'user', content: 'Answer with a tool call.' });
    for (const call of answer.tool_calls ?? []) {
      const { content, error } = useTool(agent, settings, tools, call);
      if (error) result.caught[error] = (result.caught[error] ?? 0) + 1;
      done.tools.push({ name: call.function.name, input: call.function.arguments, error });
      messages.push({ role: 'tool', tool_call_id: call.id, content });
    }
  }
  if (!tools.finished) result.caught.no_answer = (result.caught.no_answer ?? 0) + 1;
}

/** Runs one tool. A mistake is marked as an error in Sentry and explained to the model. */
function useTool(agent: string, settings: ModelSettings, tools: Toolbox, call: ToolCall): { content: string; error?: string } {
  const { name, arguments: input } = call.function;
  return Sentry.startSpan(
    {
      op: 'gen_ai.execute_tool',
      name: `execute_tool ${name}`,
      attributes: {
        'gen_ai.operation.name': 'execute_tool',
        'gen_ai.tool.name': name,
        'gen_ai.tool.description': settings.tools.find((tool) => tool.function.name === name)?.function.description,
        'gen_ai.tool.call.arguments': input,
        'gen_ai.agent.name': agent,
      },
    },
    (span) => {
      let content: string;
      let failed: string | undefined;
      try {
        content = tools.run(name, parse(input));
      } catch (error) {
        if (!(error instanceof ToolError)) throw error;
        failed = error.code;
        span.setStatus({ code: 2, message: 'invalid_argument' });
        span.setAttribute('error.type', error.code);
        content = `Rejected: ${error.message}`;
      }
      span.setAttribute('gen_ai.tool.call.result', content);
      return { content, error: failed };
    },
  );
}

function agentSpan<T>(agent: string, settings: Settings, task: string, extra: Record<string, string>, run: (span: Sentry.Span) => Promise<T>): Promise<T> {
  return Sentry.startSpan(
    {
      op: 'gen_ai.invoke_agent',
      name: `invoke_agent ${agent}`,
      attributes: {
        'gen_ai.operation.name': 'invoke_agent',
        'gen_ai.agent.name': agent,
        'gen_ai.request.model': settings.model,
        'gen_ai.input.messages': JSON.stringify([toParts({ role: 'user', content: task })]),
        ...extra,
      },
    },
    run,
  );
}

function parse(input: string): Record<string, unknown> {
  try {
    return JSON.parse(input || '{}');
  } catch {
    throw new ToolError('broken_json', 'The tool input was not valid JSON.');
  }
}
