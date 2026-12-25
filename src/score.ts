import { readFileSync } from 'node:fs';
import path from 'node:path';
import { functionAt } from './php.ts';
import type { Bug } from './tools.ts';

interface Answers {
  bugs: { id: string; file: string; function: string; also?: string[]; words: string }[];
  looksUnsafeButIsFine: { file: string; function: string; why: string }[];
}

export interface Score {
  found: string[];
  missed: string[];
  falseAlarms: string[];
}

/** Compares what the agent reported with the bugs that were planted. The place and the kind of bug must both be right. */
export function score(bugs: Bug[], folder: string, answers: Answers): Score {
  const found = new Set<string>();
  const falseAlarms: string[] = [];
  for (const bug of bugs) {
    const place = `${bug.file}:${functionAt(readFileSync(path.join(folder, bug.file), 'utf8'), bug.line)}`;
    const here = answers.bugs.filter((b) => `${b.file}:${b.function}` === place || b.also?.includes(place));
    const match = here.find((b) => new RegExp(b.words, 'i').test(`${bug.kind} ${bug.why}`));
    if (match) found.add(match.id);
    else falseAlarms.push(`${bug.kind} in ${place}`);
  }
  return { found: [...found], missed: answers.bugs.map((b) => b.id).filter((id) => !found.has(id)), falseAlarms };
}
