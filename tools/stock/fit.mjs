// Sets the model's numbers (FIT) from published tests: node fit.mjs matched.json fit.json
// matched.json: [{ t: a published test, x: its EPA car }]. Prints how far off the model is, also for cars it has not seen.
import { readFileSync, writeFileSync } from 'node:fs';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { results } from '../run.js';
import { simulate } from './sim.mjs';

const all = JSON.parse(readFileSync(isMainThread ? process.argv[2] : workerData.file, 'utf8'));
const START = [0.86, 0.80, 0.90, 0.78, 0.95, 0.62, 0.72, 0.98, 0.35, 0.15, 3, 0.35, 0.9, 0.95, 0.1, 0.9, 0.5];
const LOW = [0.6, 0.6, 0.6, 0.5, 0.6, 0.3, 0.3, 0.4, 0, 0, 1.2, 0, 0.4, 0.6, -0.2, 0.5, 0], HIGH = [1.25, 1.2, 1.3, 1.1, 1.4, 1.3, 1.5, 1.8, 1, 1, 8, 0.8, 2, 1.1, 0.5, 1.1, 1.6];
export const toFit = p => ({ k: { A: p[0], M: p[1], D: p[2], CVT: p[3], EV: p[4] }, mu: { F: p[5], R: p[6], A: p[7], M: p[12] }, q: { ICE: p[8], AWD: p[16], EV: p[9] },
  n: p[10], fade: p[11], truck: p[13], gear: p[14], truckGrip: p[15], inertia: 1.04, brand: {} });
// The car as it was tested: the tested power and, where given, the tested weight with a driver.
const DRIVE = { AWD: 'A', RWD: 'R', FWD: 'F' };
const tested = ({ t, x }) => ({ ...x, hp: x.trans === 'EV' || !t.hp ? x.hp : t.hp, drive: DRIVE[t.drive] || x.drive,
  etw: t.curb_lb && !/list|0-60specs/i.test(t.note || '') ? t.curb_lb + 300 : x.etw });
// What a brand's cars do better or worse than their power says: from its own tests, and less of it the fewer there are.
function brands(set, fit) {
  const by = {};
  for (const o of set) { const e = errors(o, fit)[2]; if (e !== null) (by[o.x.brand] ??= []).push(Math.max(-0.08, Math.min(0.08, e))); }
  for (const [b, e] of Object.entries(by)) if (e.length > 1) fit.brand[b] = +(1 - 3 * e.reduce((s, x) => s + x, 0) / (e.length + 2)).toFixed(4);
  return fit;
}
const KEYS = [['sixty', 's60', 1], ['quarter', 'quarter_s', 2.5], ['quarterMph', 'quarter_mph', 2.5], ['roll', 'roll', 1]];
function errors(o, fit) {
  const r = results(simulate(tested(o), fit)), t = { ...o.t, roll: o.t.s60_130 || (o.t.s130 && o.t.s60 ? o.t.s130 - o.t.s60 : null) };
  return KEYS.map(([a, b]) => (t[b] && r[a] ? r[a] / t[b] - 1 : null));
}
const huber = e => { const a = Math.abs(e); return a < 0.06 ? a * a : 0.06 * (2 * a - 0.06); };
function loss(p, set) {
  let s = 0;
  for (let i = 0; i < p.length; i++) if (p[i] < LOW[i] || p[i] > HIGH[i]) s += 10 + Math.abs(p[i]);
  const fit = toFit(p.map((v, i) => Math.min(HIGH[i], Math.max(LOW[i], v))));
  for (const o of set) errors(o, fit).forEach((e, i) => { if (e !== null) s += huber(e * KEYS[i][2]); });
  for (let i = 0; i < p.length; i++) s += 0.002 * ((p[i] - START[i]) / START[i]) ** 2;   // stay near when nothing tells
  return s;
}
function minimize(set, rounds = 900) {                     // Nelder-Mead
  let S = [START, ...START.map((v, i) => START.map((w, j) => (i === j ? w * 1.12 : w)))].map(p => [loss(p, set), p]);
  for (let n = 0; n < rounds; n++) {
    S.sort((a, b) => a[0] - b[0]);
    const worst = S[S.length - 1], mid = START.map((_, j) => S.slice(0, -1).reduce((s, x) => s + x[1][j], 0) / (S.length - 1));
    const at = k => { const p = mid.map((m, j) => m + k * (worst[1][j] - m)); return [loss(p, set), p]; };
    let r = at(-1);
    if (r[0] < S[0][0]) { const e = at(-2); r = e[0] < r[0] ? e : r; } else if (r[0] >= S[S.length - 2][0]) r = at(r[0] < worst[0] ? -0.5 : 0.5);
    if (r[0] < worst[0]) S[S.length - 1] = r; else S = S.map((x, i) => { if (!i) return x; const p = x[1].map((v, j) => (v + S[0][1][j]) / 2); return [loss(p, set), p]; });
  }
  return S.sort((a, b) => a[0] - b[0])[0][1];
}
const show = (name, list) => console.log(name + ': ' + KEYS.map(([k], i) => {
  const e = list.map(x => x[i]).filter(x => x !== null), a = e.map(Math.abs).sort((x, y) => x - y);
  return e.length ? k + ' ' + (100 * a[a.length >> 1]).toFixed(1) + '% typical, ' + (100 * a[Math.floor(a.length * 0.9)]).toFixed(1) + '% for 9 of 10, lean ' + (100 * e.reduce((s, x) => s + x, 0) / e.length).toFixed(1) + '% (' + e.length + ')' : k + ' none';
}).join(' | '));
const FOLDS = Math.min(6, all.length);
if (!isMainThread) {                                       // one part: all cars, or all but every sixth
  const f = workerData.fold, p = minimize(f < 0 ? all : all.filter((_, i) => i % FOLDS !== f), 700);
  parentPort.postMessage(p);
} else {
  const work = fold => new Promise((ok, no) => new Worker(fileURLToPath(import.meta.url), { workerData: { file: process.argv[2], fold } }).on('message', ok).on('error', no));
  const [p, ...own] = await Promise.all([-1, ...Array.from({ length: FOLDS }, (_, f) => f)].map(work));
  const fit = brands(all, toFit(p));
  show('cars used to set it', all.map(o => errors(o, fit)));
  const folds = own.map((q, f) => brands(all.filter((_, i) => i % FOLDS !== f), toFit(q)));
  show('cars it has not seen', all.map((o, i) => errors(o, folds[i % FOLDS])));
  console.log(JSON.stringify(fit));
  for (const o of all) console.log(errors(o, fit).map(e => (e === null ? '   -  ' : ((100 * e).toFixed(1) + '%').padStart(6))).join(' '), o.t.year, o.t.make, o.t.model, o.x.trans + o.x.drive, o.x.hp);
  if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify(fit, null, 1) + '\n');
}
