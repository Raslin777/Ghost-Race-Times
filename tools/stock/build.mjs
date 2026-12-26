// Makes stock.json, the stock cars the app offers as rivals, from the files beside this one:
//   cars.json    EPA's test cars, tidied up (one line for each car as sold)
//   fit.json     the model's numbers (fit.mjs)
//   tests.json   published road tests: such a car gets its tested times, every other car the model's
// node tools/stock/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { results } from '../run.js';
import { simulate } from './sim.mjs';

export const FIELDS = ['make', 'name', 'from', 'to', 'hp', 'liters', 'gearbox', 'gears', 'drive', 'kind', 'power', 'weight', 'a', 'b', 'c', 'mid', 'kp', 'kg',
  'sixty', 'eighth', 'eighthMph', 'quarter', 'quarterMph', 'roll', 'tested'];
const SAME = ['brand', 'name', 'y0', 'hp', 'trans', 'gears', 'drive', 'etw'];
export const keyOf = x => SAME.map(k => x[k]).join('|');

/** The model's car from a line of stock.json. */
export function carOf(row, makes) {
  const o = Object.fromEntries(FIELDS.map((f, i) => [f, row[i]]));
  return { brand: makes[o.make], name: o.name, hp: o.hp, etw: o.weight, trans: o.gearbox, gears: o.gears, drive: o.drive, kind: o.kind, mid: !!o.mid,
    road: o.a === null ? null : [o.a, o.b, o.c], kp: o.kp, kg: o.kg };
}
// EPA does not say where a car's speed is held back. So 60-130 is only given for cars that are likely to get there.
function reaches130(x, roll) {
  if (roll === null || roll > 45) return false;
  if (x.trans === 'EV') return x.hp / x.etw >= 0.085 && !/mach-e|cybertruck/i.test(x.name) && (x.kind === 'C' || x.brand === 'Tesla');
  return x.kind === 'C' || x.hp >= 400;
}
// Power and grip set so that the model runs what the car ran in its test.
function toTest(car, t, fit) {
  let kp = 1, kg = 1;
  const hold = (v, most) => Math.min(most, Math.max(0.6, v));     // the launch has a limit of its own in the model
  for (let i = 0; i < 40; i++) {
    const r = results(simulate({ ...car, kp, kg }, fit));
    if (r.quarter === null) break;
    kp = hold(kp * Math.pow(t.quarter_mph / r.quarterMph, 1.5), 1.6);
    kg = hold(kg * Math.pow(r.quarter / t.quarter_s, 1.5), 2.5);
  }
  return { kp: +kp.toFixed(3), kg: +kg.toFixed(3) };
}

export function build(cars, fit, tests) {
  const makes = [...new Set(cars.map(x => x.brand))].sort((a, b) => a.localeCompare(b)), test = new Map(tests.map(t => [t.key, t])), out = [], left = [];
  const r2 = v => (v === null ? null : +v.toFixed(2)), r1 = v => (v === null ? null : +v.toFixed(1));
  for (const x of cars) {
    const road = x.road && x.road[0] !== null ? [+x.road[0].toFixed(1), +x.road[1].toFixed(3), +x.road[2].toFixed(4)] : [null, null, null];
    const car = { ...x, hp: Math.round(x.hp), etw: Math.round(x.etw), road: road[0] === null ? null : road, kp: 1, kg: 1 };
    const t = test.get(keyOf(x));
    if (t) Object.assign(car, toTest(car, t, fit));
    const r = results(simulate(car, fit));
    if (r.sixty === null || r.quarter === null) { left.push(x.brand + ' ' + x.name); continue; }
    out.push([makes.indexOf(x.brand), x.name, x.y0, x.y1, car.hp, x.l >= 0.5 ? x.l : null, x.trans, x.trans === 'EV' ? 1 : x.gears || null, x.drive, x.kind,
      x.trans === 'EV' ? 'electric' : x.hybrid ? 'hybrid' : x.diesel ? 'diesel' : 'gas', car.etw, ...road, x.mid ? 1 : 0, car.kp, car.kg,
      r2(r.sixty), r2(r.eighth), r1(r.eighthMph), r2(r.quarter), r1(r.quarterMph), reaches130(x, r.roll) ? r2(r.roll) : null, t ? 1 : 0]);
  }
  out.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]) || a[2] - b[2] || a[4] - b[4] || String(a[6]).localeCompare(b[6]));
  return { stock: { v: 1, fit, fields: FIELDS, makes, cars: out }, left };
}
export const write = s => '{"v":1,\n"fit":' + JSON.stringify(s.fit) + ',\n"fields":' + JSON.stringify(s.fields) + ',\n"makes":' + JSON.stringify(s.makes)
  + ',\n"cars":[\n' + s.cars.map(c => JSON.stringify(c)).join(',\n') + '\n]}\n';

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const here = new URL('./', import.meta.url), read = f => JSON.parse(readFileSync(new URL(f, here), 'utf8'));
  const { stock, left } = build(read('cars.json'), read('fit.json'), read('tests.json'));
  writeFileSync(new URL('../../stock.json', here), write(stock));
  console.log(stock.cars.length + ' cars, ' + stock.cars.filter(c => c[24]).length + ' with tested times, ' + stock.cars.filter(c => c[23] !== null).length + ' with 60-130; left out: ' + left.length);
  if (left.length) console.log(left.slice(0, 20).join('; '));
}
