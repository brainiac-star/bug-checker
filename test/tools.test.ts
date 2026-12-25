import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { Toolbox } from '../src/tools.ts';

const folder = path.resolve(import.meta.dirname, '..', 'samples', 'cozy-bookings');

test('a made-up quote is rejected', () => {
  const box = new Toolbox(folder);
  box.run('read_file', { file: 'includes/ajax.php' });
  assert.throws(() => box.run('report_bug', { file: 'includes/ajax.php', line: 8, quote: 'this code is not in the file at all', kind: 'x', attacker: 'visitor', why: 'y' }), /not in/);
  assert.equal(box.bugs.length, 0);
});

test('a real quote is accepted and snapped to its true line', () => {
  const box = new Toolbox(folder);
  box.run('read_file', { file: 'includes/ajax.php' });
  const result = box.run('report_bug', { file: 'includes/ajax.php', line: 2, quote: "WHERE email = '$email'", kind: 'SQL injection', attacker: 'visitor', why: 'email goes straight into the query' });
  assert.match(result, /Saved bug 1/);
  assert.equal(box.bugs.length, 1);
  assert.ok(box.bugs[0].line > 1);
});

test('a bug cannot be reported in a file that was not read', () => {
  const box = new Toolbox(folder);
  assert.throws(() => box.run('report_bug', { file: 'includes/rest.php', line: 20, quote: "'permission_callback' => '__return_true',", kind: 'leak', attacker: 'visitor', why: 'no check' }), /before reporting/);
});

test('the same line is not reported twice', () => {
  const box = new Toolbox(folder);
  box.run('read_file', { file: 'includes/ajax.php' });
  const args = { file: 'includes/ajax.php', line: 2, quote: "WHERE email = '$email'", kind: 'SQL injection', attacker: 'visitor' as const, why: 'x' };
  box.run('report_bug', args);
  assert.throws(() => box.run('report_bug', args), /already reported/);
});

test('search finds the open REST route', () => {
  const box = new Toolbox(folder);
  const hits = box.run('search_code', { text: '__return_true' });
  assert.match(hits, /rest\.php/);
});

test('reading a file that does not exist is a clean error', () => {
  const box = new Toolbox(folder);
  assert.throws(() => box.run('read_file', { file: 'nope.php' }), /no file/);
});

test('the check cannot end while a reachable function has no verdict', () => {
  const box = new Toolbox(folder);
  box.run('read_file', { file: 'includes/uploads.php' });
  assert.throws(() => box.run('finish', { safe: [] }), /cozy_attach_photo/);
  assert.equal(box.finished, false);

  box.run('report_bug', { file: 'includes/uploads.php', line: 14, quote: 'move_uploaded_file($file[', kind: 'File upload', attacker: 'visitor', why: 'x' });
  const others = ['cozy_admin_page', 'cozy_find_booking', 'cozy_free_slots', 'cozy_book', 'cozy_save_option', 'cozy_delete_booking', 'cozy_rest_hours', 'cozy_rest_booking', 'cozy_upload_logo'];
  assert.throws(() => box.run('finish', { safe: others.slice(1).map((name) => ({ function: name, why: 'x' })) }), /cozy_admin_page/);
  assert.equal(box.run('finish', { safe: others.map((name) => ({ function: name, why: 'x' })) }), 'Done.');
});

test('checking one function shows its hook lines and ends with one verdict', () => {
  const box = new Toolbox(folder);
  assert.equal(box.waysIn().length, 10);
  const code = box.begin('cozy_rest_booking');
  assert.match(code, /12: .*__return_true/);
  assert.match(code, /22: .*get_row/);
  assert.doesNotMatch(code, /cozy_rest_hours/);
  box.run('call_safe', { why: 'x' });
  assert.equal(box.finished, true);

  box.begin('cozy_save_option');
  assert.equal(box.finished, false);
  box.run('report_bug', { file: 'includes/ajax.php', line: 37, quote: 'update_option($name', kind: 'x', attacker: 'subscriber', why: 'x' });
  assert.equal(box.finished, true);
  assert.throws(() => box.run('read_function', { name: 'esc_html' }), /no function/);
});

test('a real quote that runs over several lines is accepted, and a changed one is not', () => {
  const quote = 'return $wpdb->get_row($wpdb->prepare(\n "SELECT guest, email, slot, note FROM {$wpdb->prefix}cozy_bookings WHERE id = %d",\n $request[\'id\']\n));';
  const report = (box: Toolbox, text: string) => box.run('report_bug', { file: 'includes/rest.php', line: 22, quote: text, kind: 'leak', attacker: 'visitor', why: 'x' });
  const box = new Toolbox(folder);
  box.run('read_file', { file: 'includes/rest.php' });
  assert.match(report(box, quote), /line 22/);
  assert.throws(() => report(new Toolbox(folder), quote), /before reporting/);
  assert.throws(() => report(box, quote.replace('guest', 'password')), /not in/);
});

test('asking for a file as if it were a function gives its function names', () => {
  assert.match(new Toolbox(folder).run('read_function', { name: 'includes/rest.php' }), /cozy_rest_hours, cozy_rest_booking/);
});

test('allows only a verdict when time is up', () => {
  const tools = new Toolbox(folder);
  tools.begin('cozy_rest_hours');
  tools.readingIsOver = true;
  assert.throws(() => tools.run('read_function', { name: 'cozy_text' }), { code: 'out_of_time' });
  tools.run('call_safe', { why: 'Opening hours are public' });
  assert.equal(tools.finished, true);
});
