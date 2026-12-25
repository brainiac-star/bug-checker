// Usage: npm run replay -- <run.json> <run.json>
// Turns two saved runs of the same sample into docs/replay.js, which docs/index.html plays back.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Result, Step } from './agent.ts';
import { placesOf } from './php.ts';
import { score, type Score } from './score.ts';
import { phpFiles, type Bug } from './tools.ts';

type Run = Omit<Result, 'garbled'> & Score & { conversation: string; mode: 'whole' | 'each'; model: string; seconds: number };

const root = path.resolve(import.meta.dirname, '..');
const runs: Run[] = process.argv.slice(2).map((file) => JSON.parse(readFileSync(file, 'utf8')));
const plugins = new Set(runs.map((run) => run.conversation.replace(/-\d+$/, '')));
if (runs.length !== 2 || plugins.size !== 1) throw new Error('Give two runs of the same sample.');

const [plugin] = plugins;
const answers = JSON.parse(readFileSync(path.join(root, 'samples', `${plugin}.answers.json`), 'utf8'));
const folder = path.join(root, 'samples', plugin);
const files = phpFiles(folder).map((file) => ({ name: path.relative(folder, file).replaceAll('\\', '/'), code: readFileSync(file, 'utf8').trimEnd() }));
const codeOf = (name: string) => files.find((file) => file.name === name)?.code.split(/\r?\n/) ?? [];
const key = (file: string, line: number) => `${file}:${line}`;

const page = {
  plugin,
  model: runs[0].model,
  files: files.map((file) => ({ name: file.name, lines: file.code.split(/\r?\n/) })),
  bugs: answers.bugs.map((bug: { id: string; file: string; line: number; what: string }) => ({ id: bug.id, file: bug.file, line: bug.line, what: bug.what })),
  runs: runs.map(replay),
};
writeFileSync(path.join(root, 'docs', 'replay.js'), `window.REPLAY = ${JSON.stringify(page)};\n`);
console.log(`Wrote docs/replay.js: ${runs.map((run) => `${run.mode} found ${run.found.length} of ${answers.bugs.length}`).join(', ')}.`);

/** Works out which lines of code were part of every call. A chat sends all it has seen again each time. */
function replay(run: Run) {
  let check: string | null = null;
  let reported = 0;
  let seen = new Set<string>();
  const steps = run.steps.map((step) => {
    if (step.check !== check) {
      check = step.check;
      seen = new Set(linesOf(check));
    }
    const sentLines = [...seen];
    const tools = step.tools.map((tool) => {
      const input = safeParse(tool.input);
      if (tool.error) return { name: tool.name, about: about(tool.name, input), error: tool.error };
      for (const line of linesShown(tool.name, input)) seen.add(line);
      if (tool.name !== 'report_bug') return { name: tool.name, about: about(tool.name, input) };
      const [found] = score([run.bugs[reported++] as Bug], folder, answers).found;
      return { name: tool.name, about: about(tool.name, input), found: found ?? null };
    });
    return { check: step.check, sent: step.sent, written: step.written, seconds: step.seconds, waited: step.waited, lines: sentLines, tools };
  });
  return { mode: run.mode, found: run.found, falseAlarms: run.falseAlarms, steps };
}

function linesOf(name: string): string[] {
  return files.flatMap((file) => placesOf(file.code, name).flatMap((place) => Array.from({ length: place.end - place.start + 1 }, (_, i) => key(file.name, place.start + i))));
}

function linesShown(tool: string, input: Record<string, unknown>): string[] {
  if (tool === 'read_file') return codeOf(String(input.file)).map((_, i) => key(String(input.file), i + 1));
  if (tool === 'read_function') return linesOf(String(input.name));
  if (tool === 'search_code') return files.flatMap((file) => codeOf(file.name).flatMap((line, i) => (line.includes(String(input.text)) ? [key(file.name, i + 1)] : []))).slice(0, 30);
  return [];
}

function about(tool: string, input: Record<string, unknown>): string {
  const field = ({ read_file: 'file', read_function: 'name', search_code: 'text', report_bug: 'kind' } as Record<string, string>)[tool];
  return field ? String(input[field] ?? '') : '';
}

function safeParse(input: Step['tools'][number]['input']): Record<string, unknown> {
  try {
    return JSON.parse(input || '{}');
  } catch {
    return {};
  }
}
