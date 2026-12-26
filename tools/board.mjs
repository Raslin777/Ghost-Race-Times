// Makes the leaderboard from the entries (the open issues the relay opened). It starts from nothing every time, so what
// is in the files is always what the entries say: close an entry and its run is gone, reopen it and it is back.
//
//   node tools/board.mjs            read the entries from GitHub (GITHUB_REPOSITORY, GITHUB_REPOSITORY_OWNER_ID, GH_TOKEN)
//   node tools/board.mjs file.json  read them from a file (tests)
//
// Writes board.json (what the app lists), runs/<id>.json (a run to race against) and LEADERBOARD.md.
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { KINDS, readName, readRun } from './run.js';

export const TOP = 100;
const DOWNHILL = -1;               // percent: steeper than this and a run does not count
const TITLES = { quarter: '1/4 mile', eighth: '1/8 mile', sixty: '0-60 mph', roll: '60-130 mph' };

/** The run in an entry, worked out again from its readings; null for an issue that is no entry. Throws when it is broken. */
export function readEntry(issue, owner) {
  if (issue.pull_request || issue.state !== 'open' || String(issue.user && issue.user.id) !== String(owner)) return null;
  const block = /^```json\r?\n(.+)\r?\n```\s*$/m.exec(issue.body || '');
  if (!block || !/^Run: /.test(issue.title)) return null;
  const { driver, name, relay, result, ...raw } = JSON.parse(block[1]);
  if (typeof driver !== 'string' || !/^[0-9a-f]{16}$/.test(driver)) throw new Error('no driver');
  const secret = '0'.repeat(64);                             // the car's own is not in an entry
  readName({ v: 1, driver: secret, name });                  // the same rule as when the name was picked
  const run = readRun({ ...raw, driver: secret });
  return { ...run, driver, name, entry: issue.number, test: run.app === '0.0.0' };
}

/** { board, runs, notes } from the issues. */
export function makeBoard(issues, owner) {
  const seen = new Set(), runs = [], notes = [];
  for (const issue of [...issues].sort((a, b) => a.number - b.number)) {
    let run;
    try { run = readEntry(issue, owner); } catch (e) { notes.push(issue.number + ': left out, ' + e.message); continue; }
    if (!run) continue;
    const why = run.test ? 'a test' : seen.has(run.id) ? 'sent twice' : run.slope < DOWNHILL ? 'downhill' : '';
    seen.add(run.id);
    if (why) notes.push(issue.number + ': left out, ' + why); else runs.push(run);
  }
  const names = new Map(runs.map(r => [r.driver, r.name]));  // the newest entry has the name in use
  const board = { v: 1, stock: {}, tuned: {} }, used = new Map();
  for (const cls of ['stock', 'tuned']) for (const kind of KINDS) {
    const best = new Map();                                  // one line for a driver and a car
    for (const r of runs) {
      if (r.car.class !== cls || r.result[kind] === null) continue;
      const k = r.driver + ' ' + r.car.model.toLowerCase(), b = best.get(k);
      if (!b || r.result[kind] < b.result[kind]) best.set(k, r);
    }
    const list = [...best.values()].sort((a, b) => a.result[kind] - b.result[kind] || a.entry - b.entry).slice(0, TOP);
    board[cls][kind] = list.map(r => {
      used.set(r.id, r);
      const line = { id: r.id, driver: r.driver, name: names.get(r.driver), model: r.car.model, s: r.result[kind] };
      if (r.result[kind + 'Mph']) line.mph = r.result[kind + 'Mph'];
      if (r.slope === undefined) line.slope = null;          // the car did not say how level the road was
      if (r.spin) line.spin = true;
      return line;
    });
  }
  const files = [...used.values()].map(r => ({ v: 1, id: r.id, driver: r.driver, name: names.get(r.driver), car: r.car,
    result: r.result, trace: r.trace }));
  return { board, runs: files, notes, read: runs.length };
}

export function page(board) {
  const cell = s => s.replace(/[\\|_]/g, c => '\\' + c);
  const out = ['# Leaderboard', '', 'Best run of each driver and car. Made by a job from the entries: changes made by hand are lost.', ''];
  for (const cls of ['stock', 'tuned']) for (const kind of ['quarter', 'eighth', 'sixty', 'roll']) {
    const list = board[cls][kind], mph = kind === 'quarter' || kind === 'eighth';
    out.push('## ' + TITLES[kind] + ', ' + cls, '');
    if (!list.length) { out.push('No runs yet.', ''); continue; }
    out.push('| # | Driver | Car | Time |' + (mph ? ' Speed |' : ''), '|---|---|---|---|' + (mph ? '---|' : ''));
    list.forEach((l, i) => out.push('| ' + [i + 1, cell(l.name), cell(l.model), l.s.toFixed(2) + ' s', ...(mph ? [l.mph.toFixed(1) + ' mph'] : [])].join(' | ') + ' |'));
    out.push('');
  }
  return out.join('\n');
}

async function fromGitHub() {
  const { GITHUB_REPOSITORY: repo, GITHUB_REPOSITORY_OWNER_ID: owner, GH_TOKEN: key } = process.env, all = [];
  if (!repo || !owner) throw new Error('GITHUB_REPOSITORY and GITHUB_REPOSITORY_OWNER_ID are needed');
  for (let n = 1; ; n++) {
    const res = await fetch('https://api.github.com/repos/' + repo + '/issues?state=open&sort=created&direction=asc&per_page=100&page=' + n, {
      signal: AbortSignal.timeout(30000),
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'ghost-race-times', ...(key && { authorization: 'Bearer ' + key }) } });
    if (!res.ok) throw new Error('GitHub answered ' + res.status);     // no answer must never empty the leaderboard
    const some = await res.json();
    all.push(...some);
    if (some.length < 100) return { issues: all, owner };
  }
}

export async function write(root, { board, runs }) {
  const dir = new URL('runs/', root), want = new Set(runs.map(r => r.id + '.json'));
  await mkdir(dir, { recursive: true });
  for (const f of await readdir(dir)) if (/^[0-9a-f]{32}\.json$/.test(f) && !want.has(f)) await rm(new URL(f, dir));
  await Promise.all(runs.map(r => writeFile(new URL(r.id + '.json', dir), JSON.stringify(r) + '\n')));
  await writeFile(new URL('board.json', root), JSON.stringify(board) + '\n');
  await writeFile(new URL('LEADERBOARD.md', root), page(board));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { issues, owner } = process.argv[2] ? JSON.parse(await readFile(process.argv[2], 'utf8')) : await fromGitHub();
  const made = makeBoard(issues, owner);
  await write(new URL('../', import.meta.url), made);
  console.log(issues.length + ' open issues, ' + made.read + ' runs count, ' + made.runs.length + ' on the leaderboard');
  for (const n of made.notes) console.log('entry ' + n);
}
