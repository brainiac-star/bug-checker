import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { functionAt, functionNames, showFunction, waysIn } from './php.ts';

export interface Bug {
  file: string;
  line: number;
  quote: string;
  kind: string;
  attacker: string;
  why: string;
}

/** Why the agent calls a function safe. */
export interface Verdict {
  function: string;
  why: string;
}

/** A mistake by the model. The message goes back to it so it can try again. */
export class ToolError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

const text = (description: string) => ({ type: 'string', description });
const number = (description: string) => ({ type: 'integer', description });

const reportBug = tool('report_bug', 'Report one security bug. The quote must be copied exactly from the file.', {
  file: text('File path, as shown to you'),
  line: number('Line number of the dangerous code'),
  quote: text('The dangerous line of code, copied exactly'),
  kind: text('Short name of the bug, such as SQL injection'),
  attacker: { type: 'string', enum: ['visitor', 'subscriber'], description: 'The least access an attacker needs' },
  why: text('One sentence on how it can be abused'),
});
const searchCode = tool('search_code', 'Find every line that contains some text, in all files.', { text: text('Exact text to find, such as a function name') });

/** For one long chat about the whole plugin. */
export const wholeTools = [
  tool('list_files', 'List every PHP file in the plugin with its number of lines.', {}),
  tool('read_file', 'Read one file. Every line starts with its line number.', { file: text('Path from list_files') }),
  searchCode,
  reportBug,
  tool('finish', 'End the check. Every function that outsiders can reach needs a reported bug or an entry here.', {
    safe: {
      type: 'array',
      description: 'The reachable functions that have no bug',
      items: {
        type: 'object',
        properties: {
          function: text('Function name'),
          why: text('The exact check or fact that makes it safe'),
        },
        required: ['function', 'why'],
        additionalProperties: false,
      },
    },
  }),
];

/** For a short check of a single function. */
export const eachTools = [
  tool('read_function', 'Read another function of the plugin, such as a check that this one calls.', { name: text('Function name') }),
  searchCode,
  reportBug,
  tool('call_safe', 'Say that this function has no bug that an outsider can use.', { why: text('What stops each kind of abuse you were asked about, with the line numbers') }),
];

const VERDICTS = ['report_bug', 'call_safe', 'finish'];

/** The things the agent can do with one plugin folder. It can read there and nowhere else. */
export class Toolbox {
  readonly bugs: Bug[] = [];
  readonly read = new Set<string>();
  /** What the agent said about each function it calls safe. */
  safe: Verdict[] = [];
  finished = false;
  /** The function being checked, when functions are checked one by one. */
  current = '';
  /** Near the end of a check, only a verdict is allowed. */
  readingIsOver = false;
  private readonly files: Map<string, string[]>;

  constructor(folder: string) {
    this.files = new Map(phpFiles(folder).map((file) => [path.relative(folder, file).replaceAll('\\', '/'), readFileSync(file, 'utf8').split(/\r?\n/)]));
  }

  run(name: string, input: Record<string, unknown>): string {
    if (this.readingIsOver && !VERDICTS.includes(name)) throw new ToolError('out_of_time', 'No more reading. Give your verdict now, from what you have seen.');
    switch (name) {
      case 'list_files':
        return [...this.files].map(([file, lines]) => `${file} (${lines.length} lines)`).join('\n');
      case 'read_file': {
        const file = String(input.file);
        const lines = this.lines(file);
        this.read.add(file);
        return lines.map((line, i) => `${i + 1}: ${line}`).join('\n');
      }
      case 'read_function':
        return this.show(String(input.name));
      case 'call_safe':
        this.safe.push({ function: this.current, why: String(input.why ?? '') });
        this.finished = true;
        return 'Done.';
      case 'search_code': {
        const wanted = String(input.text ?? '');
        if (!wanted) throw new ToolError('bad_input', 'Say which text to find.');
        const hits = [...this.files].flatMap(([file, lines]) => lines.flatMap((line, i) => (line.includes(wanted) ? [`${file}:${i + 1}: ${line.trim()}`] : [])));
        return hits.slice(0, 30).join('\n') || 'Nothing found.';
      }
      case 'report_bug':
        return this.report(input as unknown as Bug);
      case 'finish':
        return this.finish(Array.isArray(input.safe) ? input.safe : []);
      default:
        throw new ToolError('unknown_tool', `There is no tool called ${name}.`);
    }
  }

  /** Every function that outsiders can reach. */
  waysIn(): string[] {
    return [...this.files.values()].flatMap((lines) => waysIn(lines.join('\n')));
  }

  /** Starts the check of one function and gives its code. */
  begin(name: string): string {
    this.current = name;
    this.finished = false;
    return this.show(name);
  }

  private show(name: string): string {
    const asFile = this.files.get(name);
    if (asFile) return `${name} is a file. Its functions are: ${functionNames(asFile.join('\n')).join(', ') || 'none'}.`;
    for (const [file, lines] of this.files) {
      const code = showFunction(lines.join('\n'), name);
      if (!code) continue;
      this.read.add(file);
      return `${file}\n${code}`;
    }
    throw new ToolError('no_such_function', `The plugin has no function ${name}. It may belong to WordPress or PHP.`);
  }

  /** Accepts a bug only when its evidence is really in the file. */
  private report(bug: Bug): string {
    const lines = this.lines(String(bug.file));
    const quote = squash(String(bug.quote ?? ''));
    if (quote.length < 8) throw new ToolError('no_evidence', 'Quote the whole dangerous line.');
    if (!this.read.has(bug.file)) throw new ToolError('file_not_read', `Read ${bug.file} before reporting a bug in it.`);

    // A quote may run over several lines, so each start line is compared with as much code as the quote needs.
    const found = lines.flatMap((line, i) => {
      if (squash(line).includes(quote)) return [i + 1];
      const start = squash(line);
      return start && quote.startsWith(start) && squash(lines.slice(i).join('\n')).startsWith(quote) ? [i + 1] : [];
    });
    if (!found.length) throw new ToolError('made_up_quote', `That code is not in ${bug.file}. Read the file again and copy the line exactly.`);
    const line = found.reduce((best, n) => (Math.abs(n - bug.line) < Math.abs(best - bug.line) ? n : best));
    if (this.bugs.some((b) => b.file === bug.file && b.line === line)) throw new ToolError('already_reported', 'You already reported this line.');

    this.bugs.push({ ...bug, line });
    if (this.current) this.finished = true;
    return `Saved bug ${this.bugs.length}, at line ${line}.`;
  }

  /** Refuses to stop while a function that outsiders can reach has no verdict. */
  private finish(safe: Verdict[]): string {
    const judged = new Set([...safe.map((s) => s.function), ...this.bugs.map((b) => functionAt(this.lines(b.file).join('\n'), b.line))]);
    const open = this.waysIn().filter((name) => !judged.has(name));
    if (open.length) throw new ToolError('no_verdict', `No verdict yet on: ${open.join(', ')}. Look at each one again. Report its bug, or list it as safe with the check that protects it.`);
    this.safe = safe;
    this.finished = true;
    return 'Done.';
  }

  private lines(file: string): string[] {
    const lines = this.files.get(file);
    if (!lines) throw new ToolError('no_such_file', `There is no file ${file}. Use list_files.`);
    return lines;
  }
}

function tool(name: string, description: string, properties: Record<string, object>) {
  return {
    type: 'function' as const,
    function: { name, description, parameters: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false } },
  };
}

function squash(code: string): string {
  return code.replace(/\s+/g, ' ').trim();
}

export function phpFiles(folder: string): string[] {
  return readdirSync(folder)
    .map((name) => path.join(folder, name))
    .flatMap((file) => (statSync(file).isDirectory() ? phpFiles(file) : file.endsWith('.php') ? [file] : []))
    .toSorted();
}
