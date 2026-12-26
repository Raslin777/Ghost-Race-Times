import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { makeBoard, page, TOP, write } from '../tools/board.mjs';

const OWNER = 42, hex = (n, len) => n.toString(16).padStart(len, '0');
const pull = (a, s, from = 0) => Array.from({ length: s * 10 + 1 }, (_, i) => [i * 100, Math.round((from + a * i / 10 * 3.6) * 10) / 10]);
let number = 0;
function issue(more = {}, about = {}) {
  number++;
  const data = { v: 1, id: hex(number, 32), driver: hex(1, 16), name: 'Anna', car: { model: 'M340i', class: 'stock' }, app: '0.1.0',
    relay: '0.2.0', slope: 0, spin: false, result: { sixty: 0.1 }, trace: pull(5, 13), ...more };
  return { number, state: 'open', user: { id: OWNER }, title: 'Run: something', body: '- 0-60 mph: 0.10 s\n\n```json\n' + JSON.stringify(data) + '\n```\n', ...about };
}
const board = issues => makeBoard(issues, OWNER);

test('times come from the readings, not from what the entry says', () => {
  const { board: b, runs } = board([issue()]);
  assert.equal(b.stock.sixty[0].s, 5.02);
  assert.equal(b.stock.quarter[0].s, 12.34);
  assert.ok(b.stock.quarter[0].mph > 141 && b.stock.quarter[0].mph < 142);
  assert.equal(runs.length, 1);
  assert.equal(runs[0].trace.length, 131);
});

test('best run of a driver and a car, quickest first, stock and tuned apart', () => {
  const { board: b } = board([issue(), issue({ trace: pull(6, 13) }), issue({ trace: pull(5.5, 13) }),
    issue({ driver: hex(2, 16), name: 'Ben', trace: pull(5.8, 13) }), issue({ car: { model: 'X3', class: 'stock' } }),
    issue({ driver: hex(2, 16), name: 'Ben', car: { model: 'M340i', class: 'tuned' }, trace: pull(9, 11) })]);
  assert.deepEqual(b.stock.quarter.map(l => l.name + ' ' + l.model), ['Anna M340i', 'Ben M340i', 'Anna X3']);
  assert.deepEqual(b.tuned.quarter.map(l => l.name), ['Ben']);
});

test('the same time: who had it first is ahead', () => {
  const { board: b } = board([issue(), issue({ driver: hex(2, 16), name: 'Ben' })].reverse());
  assert.deepEqual(b.stock.sixty.map(l => l.name), ['Anna', 'Ben']);
});

test('a changed name shows everywhere', () => {
  const { board: b, runs } = board([issue({ trace: pull(6, 13) }), issue({ name: 'Anna B' })]);
  assert.equal(b.stock.sixty[0].name, 'Anna B');
  assert.equal(runs[0].name, 'Anna B');
});

test('a rolling run is on the 60-130 list only', () => {
  const { board: b } = board([issue({ trace: pull(5, 12, 80) })]);
  assert.equal(b.stock.roll.length, 1);
  assert.equal(b.stock.sixty.length + b.stock.quarter.length + b.stock.eighth.length, 0);
});

test('what is no entry, or does not count, is left out', () => {
  const twice = issue();
  const cases = {
    'somebody else opened it': issue({}, { user: { id: 7 } }), 'closed': issue({}, { state: 'closed' }),
    'a pull request': issue({}, { pull_request: {} }), 'another title': issue({}, { title: 'Hello' }),
    'no block': issue({}, { body: 'hello' }), 'no body': issue({}, { body: null }), 'broken block': issue({}, { body: '```json\n{\n```' }),
    'a test': issue({ app: '0.0.0' }), 'downhill': issue({ slope: -1.5 }), 'impossible': issue({ trace: pull(25, 5) }),
    'a location': issue({ gps: [1, 2] }), 'a bad name': issue({ name: '[x](http://x)' }), 'a bad driver': issue({ driver: 'x' }),
    'a wrong class': issue({ car: { model: 'M3', class: '__proto__' } }),
  };
  for (const [what, i] of Object.entries(cases)) assert.equal(board([i]).runs.length, 0, what);
  const both = board([twice, { ...twice, number: ++number }]);
  assert.equal(both.read, 1);
  assert.match(both.notes[0], /sent twice/);
  // one broken entry does not take the others with it
  assert.equal(board([...Object.values(cases), issue()]).runs.length, 1);
});

test('a name or driver that is no text, or a name nobody could have picked, is left out and the job goes on', () => {
  const odd = [true, null, 5, ['Anna'], { a: 1 }, ' Anna', 'Anna ', 'An  na', '__', 'Stock', '@Anna', 'Anna\n'];
  for (const name of odd) {
    const made = board([issue({ name }), issue()]);
    assert.equal(made.runs.length, 1, JSON.stringify(name)); assert.equal(made.notes.length, 1); assert.match(page(made.board), /\| 1 \| Anna \|/);
  }
  for (const driver of [[hex(1, 16)], 1234567890123456, null]) assert.equal(board([issue({ driver })]).runs.length, 0, JSON.stringify(driver));
  for (const name of ['Jörg', 'Ben_x', 'Anna B', 'M-Power 5']) assert.equal(board([issue({ name })]).runs[0].name, name);
});

test('an unknown slope is marked, a gentle one is not', () => {
  assert.equal(board([issue({ slope: undefined })]).board.stock.sixty[0].slope, null);
  assert.ok(!('slope' in board([issue({ slope: -0.9 })]).board.stock.sixty[0]));
});

test('no more than the top ' + TOP + ', and a run file for each line', () => {
  const { board: b, runs } = board(Array.from({ length: TOP + 20 }, (_, i) => issue({ driver: hex(i + 1, 16), trace: pull(5 + i / 100, 13) })));
  assert.equal(b.stock.quarter.length, TOP);
  const have = new Set(runs.map(r => r.id));
  for (const cls of ['stock', 'tuned']) for (const list of Object.values(b[cls])) for (const l of list) assert.ok(have.has(l.id));
});

test('files: old runs go, other files stay, the same entries give the same files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'board-')), root = pathToFileURL(dir + '/');
  const a = issue(), b = issue({ driver: hex(2, 16), name: 'Ben_x' });
  await write(root, board([a, b]));
  await writeFile(join(dir, 'runs', 'README.md'), 'stays');
  const first = await readFile(join(dir, 'board.json'), 'utf8');
  assert.equal((await readdir(join(dir, 'runs'))).length, 3);
  await write(root, board([b]));
  assert.deepEqual((await readdir(join(dir, 'runs'))).sort(), [hex(b.number, 32) + '.json', 'README.md'].sort());
  await write(root, board([a, b]));
  assert.equal(await readFile(join(dir, 'board.json'), 'utf8'), first);
  assert.match(await readFile(join(dir, 'LEADERBOARD.md'), 'utf8'), /\| 2 \| Ben\\_x \| M340i \| 12\.34 s \| 141\.\d mph \|/);
  assert.equal(page(board([]).board).match(/No runs yet/g).length, 8);
});
