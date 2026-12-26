import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FIELDS, build, carOf, keyOf, write } from '../tools/stock/build.mjs';
import { simulate } from '../tools/stock/sim.mjs';
import { results } from '../tools/run.js';

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const json = f => JSON.parse(read(f));
const text = read('stock.json'), stock = JSON.parse(text), cars = json('tools/stock/cars.json'), fit = json('tools/stock/fit.json'), tests = json('tools/stock/tests.json');
const at = Object.fromEntries(FIELDS.map((f, i) => [f, i]));
const name = c => stock.makes[c[0]] + ' ' + c[1] + ' ' + c[2];

test('stock.json is what the files beside build.mjs make', () => {
  assert.equal(write(build(cars, fit, tests).stock), text);
});

test('every line is complete and says something possible', () => {
  assert.deepEqual(stock.fields, FIELDS);
  assert.ok(stock.cars.length > 7500);
  for (const c of stock.cars) {
    assert.equal(c.length, FIELDS.length, name(c));
    assert.ok(stock.makes[c[0]] && c[1] && c[2] >= 2000 && c[2] <= c[3] && c[3] <= 2027, name(c));
    assert.ok(['A', 'M', 'D', 'CVT', 'EV'].includes(c[at.gearbox]) && ['F', 'R', 'A'].includes(c[at.drive]) && ['C', 'T'].includes(c[at.kind]), name(c));
    assert.ok(['gas', 'diesel', 'hybrid', 'electric'].includes(c[at.power]) && c[at.hp] >= 50 && c[at.weight] >= 1500, name(c));
    const [s, e, em, q, qm, r] = c.slice(at.sixty, at.roll + 1);
    assert.ok(s > 1.4 && s < 21 && e > 5 && e < q && q > 8 && q < 21.5 && em < qm && em > 45 && qm < 175, name(c) + ' ' + [s, e, em, q, qm, r]);
    assert.ok(r === null || (r > 2.8 && r <= 45), name(c));
    assert.ok(q / e > 1.45 && q / e < 1.66, name(c) + ': 1/4 against 1/8');
  }
});

test('cars are under the make that sold them', () => {        // EPA lists some under the company that tested them
  const wrong = { BMW: /supra|countryman|black badge/i, Audi: /golf|jetta|passat|tiguan|gallardo|huracan/i, Volkswagen: /^(audi|q7|tt|a3)\b/i, MINI: /^(x1|x2|228|m235)\b/i, Subaru: /^86\b/, Lincoln: /fusion|expedition|milan/i, 'Rolls-Royce': /bentley/i, Mitsubishi: /sebring|stratus/i };
  for (const c of stock.cars) { const re = wrong[stock.makes[c[0]]]; assert.ok(!re || !re.test(c[1]), name(c)); }
  assert.ok(stock.cars.some(c => stock.makes[c[0]] === 'Toyota' && /^Supra/.test(c[1])));
});

test('no car is in the list twice', () => {
  const seen = new Set();
  for (const c of stock.cars) { const k = c.slice(0, at.mid + 1).join('|'); assert.ok(!seen.has(k), k); seen.add(k); }
});

test('a rival drives the times its line gives', () => {       // the app works the speed curve out from the line alone
  for (let i = 0; i < stock.cars.length; i += 37) {
    const c = stock.cars[i], r = results(simulate(carOf(c, stock.makes), stock.fit));
    assert.equal(+r.sixty.toFixed(2), c[at.sixty], name(c)); assert.equal(+r.quarter.toFixed(2), c[at.quarter], name(c));
    if (c[at.roll] !== null) assert.equal(+r.roll.toFixed(2), c[at.roll], name(c));
  }
});

test('cars with a published test run close to it', () => {
  const by = new Map(cars.map(x => [keyOf(x), x])), lines = new Map(stock.cars.filter(c => c[at.tested]).map(c => [[stock.makes[c[0]], c[1], c[2], c[at.hp], c[at.gearbox], c[at.gears], c[at.drive], c[at.weight]].join('|'), c]));
  assert.equal(lines.size, tests.length);
  for (const t of tests) {
    const x = by.get(t.key); assert.ok(x, t.key);
    const c = lines.get([x.brand, x.name, x.y0, Math.round(x.hp), x.trans, x.trans === 'EV' ? 1 : x.gears, x.drive, Math.round(x.etw)].join('|')); assert.ok(c, t.key);
    assert.ok(Math.abs(c[at.quarter] - t.quarter_s) < 0.1, t.car + ' 1/4: ' + c[at.quarter] + ' tested ' + t.quarter_s);
    assert.ok(Math.abs(c[at.quarterMph] - t.quarter_mph) < 1, t.car + ' speed: ' + c[at.quarterMph] + ' tested ' + t.quarter_mph);
    assert.ok(Math.abs(c[at.sixty] - t.sixty) < 0.6, t.car + ' 0-60: ' + c[at.sixty] + ' tested ' + t.sixty);
  }
});
