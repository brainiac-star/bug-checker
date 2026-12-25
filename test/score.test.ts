import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { functionAt, waysIn } from '../src/php.ts';
import { score } from '../src/score.ts';

const samples = path.join(import.meta.dirname, '..', 'samples');
const answers = JSON.parse(readFileSync(path.join(samples, 'cozy-bookings.answers.json'), 'utf8'));
const folder = path.join(samples, answers.plugin);
const rest = readFileSync(path.join(folder, 'includes', 'rest.php'), 'utf8');
const bug = (file: string, line: number, kind = 'data leak or stored script') => ({ file, line, quote: '', kind, attacker: 'visitor', why: '' });

test('a line belongs to the function around it', () => {
  assert.equal(functionAt(rest, 17), 'cozy_rest_hours');
  assert.equal(functionAt(rest, 23), 'cozy_rest_booking');
});

test('a line that registers a route belongs to the function it opens', () => {
  assert.equal(functionAt(rest, 7), 'cozy_rest_hours');
  assert.equal(functionAt(rest, 12), 'cozy_rest_booking');
  assert.equal(functionAt(rest, 3), '(top of file)');
  assert.equal(functionAt(rest, 14), '(top of file)');
});

test('the leaky route counts as found, and the public one as a false alarm', () => {
  const marks = score([bug('includes/rest.php', 12), bug('includes/rest.php', 7)], folder, answers);
  assert.deepEqual(marks.found, ['data-leak']);
  assert.equal(marks.falseAlarms.length, 1);
});

test('the same planted bug is counted once', () => {
  const marks = score([bug('includes/admin-page.php', 16), bug('includes/ajax.php', 29)], folder, answers);
  assert.deepEqual(marks.found, ['stored-script']);
  assert.equal(marks.falseAlarms.length, 0);
});

test('every planted bug and every safe function really exists', () => {
  for (const file of readdirSync(samples).filter((name) => name.endsWith('.answers.json'))) {
    const { plugin, bugs, looksUnsafeButIsFine } = JSON.parse(readFileSync(path.join(samples, file), 'utf8'));
    for (const place of [...bugs, ...looksUnsafeButIsFine]) {
      const code = readFileSync(path.join(samples, plugin, place.file), 'utf8');
      assert.ok(waysIn(code).includes(place.function), `${place.function} is not reachable in ${plugin}`);
      if (place.line) assert.equal(functionAt(code, place.line), place.function);
    }
  }
});

test('a line that hooks an action belongs to that action, not to the function above it', () => {
  const ajax = readFileSync(path.join(folder, 'includes', 'ajax.php'), 'utf8');
  assert.equal(functionAt(ajax, 34), 'cozy_save_option');
  assert.equal(functionAt(ajax, 33), '(top of file)');
});

test('the right place with the wrong kind of bug does not count', () => {
  const marks = score([bug('includes/ajax.php', 8, 'missing nonce')], folder, answers);
  assert.deepEqual(marks.found, []);
  assert.equal(marks.falseAlarms.length, 1);
});
