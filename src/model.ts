import * as Sentry from '@sentry/node';

export interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}
export type Message =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

export interface ModelSettings {
  url: string;
  key: string;
  model: string;
  provider: string;
  tools: { type: 'function'; function: { name: string; description: string; parameters: object } }[];
}

export interface Usage {
  calls: number;
  tokens: number;
  /** The part of the tokens that we sent. The rest is what the model wrote. */
  sent: number;
  /** Seconds spent waiting for the free plan. */
  waited: number;
  /** Answers that were not valid tool calls, so the question was asked again. */
  garbled: number;
}

const MAX_WAITS = 8;
const MAX_GARBLED = 3;

/** Asks the model for its next step and records the call, its size and its answer in Sentry. Gives nothing when no answer could be read. */
export function askModel(settings: ModelSettings, agent: string, messages: Message[], usage: Usage): Promise<(Message & { role: 'assistant' }) | null> {
  return Sentry.startSpan(
    {
      op: 'gen_ai.chat',
      name: `chat ${settings.model}`,
      attributes: {
        'gen_ai.operation.name': 'chat',
        'gen_ai.provider.name': settings.provider,
        'gen_ai.request.model': settings.model,
        'gen_ai.agent.name': agent,
        'gen_ai.input.messages': JSON.stringify(messages.map(toParts)),
        'gen_ai.tool.definitions': JSON.stringify(settings.tools),
      },
    },
    async (span) => {
      const answer = await send(settings, messages, usage);
      if (!answer) {
        span.setStatus({ code: 2, message: 'internal_error' });
        return null;
      }
      usage.calls++;
      usage.tokens += answer.usage.total_tokens;
      usage.sent += answer.usage.prompt_tokens;
      const [choice] = answer.choices;
      span.setAttributes({
        'gen_ai.response.model': answer.model,
        'gen_ai.response.id': answer.id,
        'gen_ai.response.finish_reasons': JSON.stringify([choice.finish_reason]),
        'gen_ai.output.messages': JSON.stringify([toParts(choice.message)]),
        'gen_ai.usage.input_tokens': answer.usage.prompt_tokens,
        'gen_ai.usage.output_tokens': answer.usage.completion_tokens,
        'gen_ai.usage.total_tokens': answer.usage.total_tokens,
      });
      return choice.message;
    },
  );
}

/**
 * Free plans allow only so many words a minute. When told to wait, wait, and show it in the trace.
 * Small models sometimes write a tool call that can't be read. Ask again, and show that too.
 */
async function send(settings: ModelSettings, messages: Message[], usage: Usage): Promise<any> {
  let waits = 0;
  let garbled = 0;
  while (true) {
    const response = await fetch(`${settings.url}/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${settings.key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: settings.model, messages, tools: settings.tools, tool_choice: 'required', temperature: 0, max_completion_tokens: 2000 }),
    });
    if (response.ok) return response.json();

    const reason = (await response.text()).slice(0, 500);
    if (response.status === 400 && /failed_generation/.test(reason)) {
      usage.garbled++;
      Sentry.startSpan({ op: 'model.garbled', name: 'the answer could not be read' }, (span) => span.setStatus({ code: 2, message: 'invalid_argument' }));
      if (++garbled > MAX_GARBLED) return null;
      continue;
    }
    if (response.status !== 429 || waits++ === MAX_WAITS) throw new Error(`The model answered ${response.status}: ${reason}`);
    const seconds = Number(response.headers.get('retry-after')) || 10;
    if (seconds > 120) throw new Error(`The free plan has no requests left. The next one comes in ${Math.ceil(seconds / 60)} minutes.`);
    usage.waited += seconds;
    await Sentry.startSpan({ op: 'rate_limit.wait', name: 'wait for the free plan limit', attributes: { 'wait.seconds': seconds } }, () => new Promise((resolve) => setTimeout(resolve, seconds * 1000)));
  }
}

/** The shape Sentry uses to show a conversation. */
export function toParts(message: Message) {
  if (message.role === 'tool') return { role: 'tool', parts: [{ type: 'tool_call_response', id: message.tool_call_id, response: message.content }] };
  const parts: object[] = message.content ? [{ type: 'text', content: message.content }] : [];
  if (message.role === 'assistant') {
    for (const call of message.tool_calls ?? []) parts.push({ type: 'tool_call', id: call.id, name: call.function.name, arguments: call.function.arguments });
  }
  return { role: message.role, parts };
}
