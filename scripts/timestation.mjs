#!/usr/bin/env node
/* TimeStation, read once an hour for the Accounting tab (Hemang, Dec 15, 2026: hours and pay, TimeStation for hourly
   people and the accounting sheet for the rest; a signed project whose client is not in TimeStation, or whose people
   log no hours there, is flagged). Read-only: only GET requests, never a change to TimeStation.

     node scripts/timestation.mjs <out dir>

   Needs TIMESTATION_API_KEY (Settings, API Keys in TimeStation). Writes ts_people.json, ts_depts.json, ts_hours.json
   and ts_run.json into <out dir>, for .github/workflows/timestation.yml to seal. Without the key, or when TimeStation
   does not answer, it writes only the run row saying why, so the page tells "not read" apart from "no hours".

   What leaves TimeStation, field by field (cleanEmployee, cleanDept, hoursOf): employee id, name, title, primary
   department, the hourly rate and each department's rate; department id, name and type; and minutes per employee,
   department and Central-time day. Never a PIN, card number, QR code, email, custom field, GPS location or device.
   The log prints counts only: the repository is public. Node 22 standard library. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const API = 'https://api.mytimestation.com/v1.2';
export const FROM = '2026-01-01';
/* TimeStation returns at most this many shifts for one employee and date range; a full answer is asked again by month. */
export const SHIFT_CAP = 2000;
const TZ = 'America/Chicago';

const str = (v) => (v == null ? '' : String(v).trim());
const num = (v) => { const n = Number(String(v == null ? '' : v).replace(/[^0-9.-]/g, '')); return Number.isFinite(n) && String(v == null ? '' : v).trim() !== '' ? n : null; };
const yes = (v) => v === true || str(v).toLowerCase() === 'true';

/* The Central-time day an instant falls on, YYYY-MM-DD. */
export const ctDay = (iso) => {
  const t = Date.parse(str(iso));
  if (!Number.isFinite(t)) return null;
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
};

export const cleanDept = (d) => ({ id: str(d && d.department_id), name: str(d && d.name), type: str(d && d.type) || null });

/* An employee with the departments they belong to (GET /employees/{id}/departments). */
export const cleanEmployee = (e, depts) => ({
  id: str(e && e.employee_id),
  name: str(e && e.name),
  title: str(e && e.title) || null,
  primary: str(e && e.primary_department_id) || null,
  rate: num(e && e.hourly_rate),
  depts: (Array.isArray(depts) ? depts : []).map((d) => ({ id: str(d && d.department_id), rate: num(d && d.hourly_rate), primary: yes(d && d.is_primary) })).filter((d) => d.id),
});

/* Shifts to minutes per employee, department and Central-time day. A shift with no clock-out yet counts its minutes so
   far as TimeStation reports them and is marked open. */
export const hoursOf = (shifts) => {
  const by = new Map();
  for (const s of Array.isArray(shifts) ? shifts : []) {
    const e = str(s && s.employee_id);
    const d = str(s && s.department_id);
    const inAt = s && s.in && s.in.time;
    const day = ctDay(inAt);
    if (!e || !day) continue;
    const k = `${e}|${d}|${day}`;
    const row = by.get(k) || { e, d: d || null, day, min: 0, n: 0, open: 0 };
    row.min += Math.max(0, num(s.total_minutes) || 0);
    row.n += 1;
    if (!(s.out && s.out.time)) row.open += 1;
    by.set(k, row);
  }
  return [...by.values()].sort((a, b) => a.day.localeCompare(b.day) || a.e.localeCompare(b.e) || str(a.d).localeCompare(str(b.d)));
};

/* Month ranges from `from` to `to`, both YYYY-MM-DD, for splitting a shift query that came back full. */
export const months = (from, to) => {
  const out = [];
  let [y, m] = from.slice(0, 7).split('-').map(Number);
  for (;;) {
    const start = `${y}-${String(m).padStart(2, '0')}-01`;
    if (start > to) break;
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const end = `${y}-${String(m).padStart(2, '0')}-${String(last).padStart(2, '0')}`;
    out.push([start < from ? from : start, end > to ? to : end]);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return out;
};

class TsError extends Error {}

const makeGet = (key, fetchImpl = fetch) => {
  const auth = 'Basic ' + Buffer.from(key + ':', 'utf8').toString('base64');
  let calls = 0;
  const get = async (path, query) => {
    const url = new URL(API + path);
    Object.entries(query || {}).forEach(([k, v]) => url.searchParams.set(k, v));
    for (let attempt = 0; ; attempt += 1) {
      calls += 1;
      let res;
      try {
        res = await fetchImpl(url, { headers: { authorization: auth, accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
      } catch (err) {
        if (attempt < 2) { await new Promise((r) => setTimeout(r, 2000 * (attempt + 1))); continue; }
        throw new TsError(`TimeStation did not answer (${err.name})`);
      }
      if ((res.status === 429 || res.status >= 500) && attempt < 2) { await new Promise((r) => setTimeout(r, 5000 * (attempt + 1))); continue; }
      if (res.status === 401 || res.status === 403) throw new TsError('TimeStation refused the API key');
      if (!res.ok) throw new TsError(`TimeStation answered ${res.status}`);
      try { return await res.json(); } catch (err) { throw new TsError('TimeStation sent something that is not JSON'); }
    }
  };
  get.calls = () => calls;
  return get;
};

/* Everything for one run. `today` is the Central-time day, YYYY-MM-DD. */
export async function readTimeStation(key, today, fetchImpl = fetch) {
  const get = makeGet(key, fetchImpl);
  const deps = ((await get('/departments')).departments || []).map(cleanDept).filter((d) => d.id);
  const emps = (await get('/employees')).employees || [];
  const people = [];
  const shifts = [];
  for (const e of emps) {
    const id = str(e && e.employee_id);
    if (!id) continue;
    const ed = await get(`/employees/${encodeURIComponent(id)}/departments`);
    people.push(cleanEmployee(e, ed && ed.departments));
    let got = (await get('/shifts', { employee_id: id, start_date: FROM, end_date: today })).shifts || [];
    if (got.length >= SHIFT_CAP) {
      got = [];
      for (const [a, b] of months(FROM, today)) {
        const part = (await get('/shifts', { employee_id: id, start_date: a, end_date: b })).shifts || [];
        if (part.length >= SHIFT_CAP) throw new TsError('more than 2,000 shifts in one month for one person');
        got.push(...part);
      }
    }
    shifts.push(...got.map((s) => ({ ...s, employee_id: s.employee_id || id })));
  }
  const hours = hoursOf(shifts);
  return { depts: deps, people, hours, calls: get.calls(), shifts: shifts.length };
}

const ctToday = () => ctDay(new Date().toISOString());

async function main() {
  const out = process.argv[2];
  if (!out) { console.error('usage: node scripts/timestation.mjs <out dir>'); process.exit(2); }
  mkdirSync(out, { recursive: true });
  const write = (name, rows) => writeFileSync(join(out, name + '.json'), JSON.stringify(rows));
  const key = str(process.env.TIMESTATION_API_KEY);
  const at = new Date().toISOString();
  const today = ctToday();
  if (!key) {
    write('ts_run', [{ kind: 'run', at, ok: false, from: FROM, to: today, error: 'The TimeStation API key is not set.' }]);
    console.log('::warning::TIMESTATION_API_KEY is not set, so only the run row is written.');
    return;
  }
  try {
    const r = await readTimeStation(key, today);
    write('ts_depts', r.depts);
    write('ts_people', r.people);
    write('ts_hours', r.hours);
    write('ts_run', [{ kind: 'run', at, ok: true, from: FROM, to: today, calls: r.calls }]);
    console.log(`Read TimeStation: ${r.depts.length} departments, ${r.people.length} people, ${r.shifts} shifts into ${r.hours.length} person-days, ${r.calls} requests.`);
  } catch (err) {
    const msg = err instanceof TsError ? err.message : 'TimeStation could not be read';
    write('ts_run', [{ kind: 'run', at, ok: false, from: FROM, to: today, error: msg }]);
    console.log(`::warning::${msg}; only the run row is written.`);
    if (!(err instanceof TsError)) console.log(`::warning::${err && err.name}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
