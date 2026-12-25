// Usage: npm run check -- [sample, default cozy-bookings] [each | whole] [model]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import * as Sentry from '@sentry/node';
import { checkPlugin } from './agent.ts';
import { score } from './score.ts';

const { SENTRY_DSN, GROQ_API_KEY } = process.env;
if (!GROQ_API_KEY) {
  console.error('Fill in GROQ_API_KEY in the .env file first.');
  process.exit(1);
}
if (!SENTRY_DSN) console.warn('SENTRY_DSN is empty, so this run will not show up in Sentry.\n');
const [sample = 'cozy-bookings', mode = 'each', model = 'openai/gpt-oss-120b'] = process.argv.slice(2);
if (mode !== 'each' && mode !== 'whole') throw new Error('The second word must be each or whole.');

Sentry.init({ dsn: SENTRY_DSN, tracesSampleRate: 1, environment: 'development', release: 'bug-checker@1.0.0' });

const root = path.resolve(import.meta.dirname, '..');
const answers = JSON.parse(readFileSync(path.join(root, 'samples', `${sample}.answers.json`), 'utf8'));
const folder = path.join(root, 'samples', answers.plugin);
const began = new Date();
const conversation = `${answers.plugin}-${began.toISOString().slice(0, 19).replace(/\D/g, '')}`;

try {
  await Sentry.withIsolationScope(async () => {
    Sentry.setConversationId(conversation);
    const result = await checkPlugin(folder, answers.plugin, { url: 'https://api.groq.com/openai/v1', key: GROQ_API_KEY, provider: 'groq', model }, mode);
    const marks = score(result.bugs, folder, answers);
    const summary = { conversation, mode, model, seconds: Math.round((Date.now() - began.getTime()) / 1000), ...result, ...marks };

    mkdirSync(path.join(root, 'runs'), { recursive: true });
    writeFileSync(path.join(root, 'runs', `${conversation}.json`), JSON.stringify(summary, null, 2));
    for (const bug of result.bugs) console.log(`${bug.kind} (${bug.attacker}) at ${bug.file}:${bug.line}\n  ${bug.quote.trim()}\n  ${bug.why}\n`);
    console.log(`Found ${marks.found.length} of ${answers.bugs.length} planted bugs. False alarms: ${marks.falseAlarms.length}. Missed: ${marks.missed.join(', ') || 'none'}`);
    console.log(`Mistakes caught by the tools: ${JSON.stringify(result.caught)}. Model calls: ${result.calls}. Tokens: ${result.tokens}. Time: ${summary.seconds}s, of which ${result.waited}s waiting for the free plan`);
  });
} catch (error) {
  Sentry.captureException(error);
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await Sentry.flush(10_000);
}
