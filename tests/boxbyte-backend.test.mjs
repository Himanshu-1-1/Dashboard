/* Box Byte's own leads (backend/boxbyte.js through backend/worker.js), against a fake database and a fake Zoho.
   Synthetic records only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../backend/worker.js';
import { fakeD1 } from './helpers/fake-d1.mjs';
import { authFor, loginEnv, seedLogins } from './helpers/logins.mjs';
import { linkedinOf, isBB } from '../backend/boxbyte.js';
import { scopeOf } from '../backend/scope.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ORIGIN = 'https://dash.example';
const VIVEK = '6988700000008322020';
const BB1 = '5100000000000000001'; const OTHER = '5100000000000000002'; const A1 = '5100000000000000301';

const setup = () => {
  const zoho = {
    Contacts: {
      [BB1]: { id: BB1, First_Name: 'Ann', Last_Name: 'Example', Title: 'COO', LinkedIn: 'https://www.linkedin.com/in/ann-example/', Priority: '1', Account_Name: { id: A1, name: 'Example Co' }, Tag: [{ name: 'BoxByte', id: '1' }, { name: 'May 2026 - 100 B2B', id: '2' }] },
      [OTHER]: { id: OTHER, First_Name: 'Bo', Last_Name: 'Sample', Title: 'CEO', LinkedIn: 'https://www.linkedin.com/in/bo-sample/', Priority: '3', Account_Name: null, Tag: [{ name: 'May 2026 - 100 B2B', id: '2' }] },
    },
    Accounts: { [A1]: { id: A1, Account_Name: 'Example Co' } },
    Notes: [],
  };
  const seen = { posts: [], puts: [], searches: [] };
  let next = 900;
  const env = {
    DB: fakeD1(join(HERE, '..', 'backend', 'schema.sql')), ASK_ORIGINS: ORIGIN, ...loginEnv(),
    ZOHO_WRITE_CLIENT_ID: 'id', ZOHO_WRITE_CLIENT_SECRET: 'secret', ZOHO_WRITE_REFRESH_TOKEN: 'refresh',
    ZOHO_ACCOUNTS_URL: 'https://accounts.zoho.test', ZOHO_API_DOMAIN: 'https://api.zoho.test',
  };
  seedLogins(env.DB.sqlite, { Akash: [], Mack: ['zoho'], Devjet: [], Team: [] });
  const uid = (n) => Number(env.DB.sqlite.prepare('SELECT id FROM users WHERE name = ?').get(n).id);
  env.DB.sqlite.prepare("UPDATE users SET tabs = ? WHERE name = 'Akash'").run(JSON.stringify(['bb']));
  env.DB.sqlite.prepare('INSERT INTO user_roles (user_id, roles, at, by) VALUES (?, ?, ?, ?)').run(uid('Akash'), JSON.stringify(['boxbyte']), '2026-12-14T00:00:00Z', 'Test');
  env.DB.sqlite.prepare("UPDATE users SET tabs = ? WHERE name = 'Devjet'").run(JSON.stringify(['acct']));
  env.DB.sqlite.prepare('INSERT INTO user_roles (user_id, roles, at, by) VALUES (?, ?, ?, ?)').run(uid('Devjet'), JSON.stringify(['accounting']), '2026-12-14T00:00:00Z', 'Test');
  const reply = (status, body) => new Response(body == null ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const slug = (u) => { const m = /linkedin\.com\/in\/([^/?#]+)/i.exec(String(u || '')); return m ? decodeURIComponent(m[1]).toLowerCase() : null; };
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url);
    if (u.host === 'accounts.zoho.test') return reply(200, { access_token: 'tok', expires_in: 3600 });
    if (u.host === 'api.github.com') return new Response(null, { status: 204 });
    if (u.host !== 'api.zoho.test') throw new Error('unexpected call to ' + url);
    const parts = u.pathname.split('/').slice(3);
    const [mod, id, sub] = parts;
    const method = init.method || 'GET';
    if (method === 'GET' && id === 'search') {
      seen.searches.push(mod + ' ' + u.search);
      const word = u.searchParams.get('word'); const criteria = u.searchParams.get('criteria');
      let rows = Object.values(zoho[mod]);
      const email = u.searchParams.get('email');
      if (email) rows = rows.filter((r) => String(r.Email || '').toLowerCase() === email.toLowerCase());
      if (word) rows = rows.filter((r) => slug(r.LinkedIn) === word.toLowerCase() || Object.values(r).some((v) => typeof v === 'string' && v.toLowerCase().includes(word.toLowerCase())));
      if (criteria) {
        const eq = [...criteria.matchAll(/\((\w+):equals:((?:\\.|[^)\\])*)\)/g)].map((m) => [m[1], m[2].replace(/\\(.)/g, '$1')]);
        rows = rows.filter((r) => eq.every(([f, v]) => String(r[f] || '').toLowerCase() === v.toLowerCase()));
      }
      return rows.length ? reply(200, { data: rows }) : reply(204, null);
    }
    if (method === 'GET') {
      const rec = zoho[mod] && zoho[mod][id];
      if (!rec) return reply(204, null);
      return reply(200, { data: [rec] });
    }
    const body = JSON.parse(init.body);
    const row = body.data[0];
    if (method === 'POST' && sub === 'Notes') { zoho.Notes.push({ parent: id, ...row }); seen.posts.push(['Notes', id, row]); return reply(201, { data: [{ code: 'SUCCESS', details: { id: String(next += 1) } }] }); }
    if (method === 'POST') {
      const nid = '51000000000000' + String(next += 1).padStart(5, '0');
      seen.posts.push([mod, nid, row]);
      zoho[mod][nid] = { id: nid, ...row, ...(row.Account_Name && typeof row.Account_Name === 'object' ? { Account_Name: { id: row.Account_Name.id, name: zoho.Accounts[row.Account_Name.id].Account_Name } } : {}) };
      return reply(201, { data: [{ code: 'SUCCESS', details: { id: nid } }] });
    }
    if (method === 'PUT') {
      seen.puts.push([mod, id, row]);
      const rec = zoho[mod][id];
      Object.entries(row).forEach(([k, v]) => { if (k === 'Account_Name') rec.Account_Name = v ? { id: v.id, name: zoho.Accounts[v.id].Account_Name } : null; else rec[k] = v; });
      return reply(200, { data: [{ code: 'SUCCESS', details: { id } }] });
    }
    throw new Error('unexpected ' + method + ' ' + u.pathname);
  };
  const waits = [];
  const ctx = { waitUntil: (p) => { waits.push(p); } };
  const call = async (method, path, { user = 'Akash', body } = {}) => {
    const headers = { 'content-type': 'application/json', origin: ORIGIN, 'x-cc-user': user, 'x-cc-auth': authFor(user) };
    const res = await worker.fetch(new Request('https://ask.test' + path, { method, headers, body: body ? JSON.stringify(body) : undefined }), env, ctx);
    await Promise.all(waits.splice(0));
    return { status: res.status, json: await res.json() };
  };
  const log = () => env.DB.sqlite.prepare('SELECT user, kind, record, field, old, new, state, undo_of, undone_by FROM changes ORDER BY id').all();
  return { env, zoho, seen, call, log };
};

test('the Box Byte role opens only the Box Byte part', () => {
  assert.deepEqual(scopeOf(['boxbyte'], ['bb']), { full: false, parts: ['boxbyte'] });
  assert.deepEqual(scopeOf(['boxbyte'], null), { full: true, parts: [] });
  assert.deepEqual(scopeOf(['boxbyte', 'sales'], ['bb']), { full: true, parts: [] });
});

test('LinkedIn links are read to one form, and anything else is refused', () => {
  assert.deepEqual(linkedinOf('linkedin.com/in/Jo-Example?trk=x', true), { url: 'https://www.linkedin.com/in/Jo-Example/', slug: 'jo-example' });
  assert.deepEqual(linkedinOf('https://in.linkedin.com/in/g%C3%BCl/', true), { url: 'https://www.linkedin.com/in/gül/', slug: 'gül' });
  assert.throws(() => linkedinOf('https://www.linkedin.com/company/acme', true), /not a LinkedIn profile/);
  assert.throws(() => linkedinOf('', true), /Add their LinkedIn/);
  assert.equal(linkedinOf('', false), null);
  assert.equal(isBB({ Tag: [{ name: 'boxbyte' }] }), true);
  assert.equal(isBB({ Tag: [{ name: 'May 2026 - 100 B2B' }] }), false);
});

test('Akash creates a lead: BoxByte and Vivek are set by the backend, the company is created, the note is added', async () => {
  const { zoho, seen, call, log } = setup();
  const st = await call('GET', '/bb/state');
  assert.equal(st.status, 200);
  assert.equal(st.json.can_bb, true);
  assert.deepEqual(st.json.priority, ['1', '9', '11']);
  const r = await call('POST', '/bb/change', { body: { op: 'create', key: 'bb-key-0001', value: { first: 'Cy', last: 'Newperson', title: 'VP Ops', company: 'Fresh Co', linkedin: 'linkedin.com/in/cy-newperson', priority: '1', note: 'Wants a call next week.', tag: 'Hacked', introduced_by: '1' } } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const id = r.json.record;
  const rec = zoho.Contacts[id];
  assert.deepEqual(rec.Tag, [{ name: 'BoxByte' }]);
  assert.deepEqual(rec.Introduced_By_People, [{ Introduced_By_People1: { id: VIVEK } }]);
  assert.equal(rec.Priority, '1');
  assert.equal(rec.LinkedIn, 'https://www.linkedin.com/in/cy-newperson/');
  assert.equal(rec.Account_Name.name, 'Fresh Co');
  assert.equal(r.json.account.created, true);
  assert.equal(zoho.Notes.length, 1);
  assert.match(zoho.Notes[0].Note_Content, /Wants a call next week\.[\s\S]*Added from the dashboard by Akash/);
  assert.deepEqual(log().map((x) => [x.user, x.kind, x.state]), [['Akash', 'bb_create', 'done'], ['Akash', 'bb_note', 'done']]);
  /* the same request again changes nothing */
  const again = await call('POST', '/bb/change', { body: { op: 'create', key: 'bb-key-0001', value: { first: 'Cy', last: 'Newperson', linkedin: 'linkedin.com/in/cy-newperson' } } });
  assert.equal(again.json.repeated, true);
  assert.equal(seen.posts.filter(([m]) => m === 'Contacts').length, 1);
});

test('a person already in the CRM is never added twice, and someone not Box Byte’s is not named', async () => {
  const { call, seen } = setup();
  const mine = await call('POST', '/bb/change', { body: { op: 'create', value: { first: 'Ann', last: 'Other', linkedin: 'https://www.linkedin.com/in/ann-example/' } } });
  assert.equal(mine.status, 409);
  assert.equal(mine.json.code, 'exists');
  assert.equal(mine.json.record, BB1);
  const theirs = await call('POST', '/bb/change', { body: { op: 'create', value: { first: 'Bo', last: 'Sample', linkedin: 'https://www.linkedin.com/in/someone-else/' } } });
  assert.equal(theirs.status, 200, 'a namesake with another profile is another person');
  const noProfile = await call('POST', '/bb/change', { body: { op: 'create', value: { first: 'Zed', last: 'Dup', linkedin: 'https://www.linkedin.com/in/bo-sample/' } } });
  assert.equal(noProfile.status, 409);
  assert.equal(noProfile.json.code, 'taken');
  assert.equal(noProfile.json.record, undefined);
  assert.doesNotMatch(noProfile.json.error, /Sample/);
  assert.ok(seen.searches.length >= 3);
});

test('a Box Byte lead is edited field by field, tags untouched, and the edit undone once', async () => {
  const { zoho, seen, call, log } = setup();
  zoho.Contacts[BB1].Priority = '3';
  const r = await call('POST', '/bb/change', { body: { op: 'update', id: BB1, expect: { priority: '3', title: 'COO' }, value: { priority: '9', title: 'Chief Operating Officer', company: 'Example Co' } } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(seen.puts, [['Contacts', BB1, { id: BB1, Priority: '9', Title: 'Chief Operating Officer' }]]);
  assert.deepEqual(zoho.Contacts[BB1].Tag.map((t) => t.name), ['BoxByte', 'May 2026 - 100 B2B']);
  const bad = await call('POST', '/bb/change', { body: { op: 'update', id: BB1, value: { priority: '3' } } });
  assert.equal(bad.status, 400);
  const moved = await call('POST', '/bb/change', { body: { op: 'update', id: BB1, expect: { priority: '3' }, value: { priority: '11' } } });
  assert.equal(moved.status, 409);
  assert.equal(moved.json.code, 'moved');
  const u = await call('POST', '/bb/undo', { body: { id: r.json.change.id } });
  assert.equal(u.status, 200, JSON.stringify(u.json));
  assert.equal(zoho.Contacts[BB1].Priority, '3', 'an undo restores a Priority the team set, outside Box Byte’s three');
  assert.equal(zoho.Contacts[BB1].Title, 'COO');
  const twice = await call('POST', '/bb/undo', { body: { id: r.json.change.id } });
  assert.equal(twice.status, 409);
  assert.deepEqual(log().map((x) => [x.kind, x.state, x.undo_of != null, x.undone_by != null]), [['bb_update', 'done', false, true], ['bb_update', 'done', true, false]]);
});

test('a contact that is not tagged BoxByte cannot be edited, noted or handed over', async () => {
  const { call, seen } = setup();
  for (const body of [{ op: 'update', id: OTHER, value: { priority: '9' } }, { op: 'note', id: OTHER, value: { note: 'x' } }, { op: 'handoff', id: OTHER, value: { day: '2026-12-01' } }]) {
    const r = await call('POST', '/bb/change', { body });
    assert.equal(r.status, 403);
    assert.equal(r.json.code, 'not_bb');
  }
  assert.equal(seen.puts.length + seen.posts.length, 0);
});

test('the handoff to Mack is recorded, listed, written to Zoho as a note, and cleared', async () => {
  const { zoho, call } = setup();
  const r = await call('POST', '/bb/change', { body: { op: 'handoff', id: BB1, value: { day: '2026-12-10' } } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  let st = await call('GET', '/bb/state');
  assert.deepEqual(st.json.handoffs.map((h) => [h.record, h.day, h.by]), [[BB1, '2026-12-10', 'Akash']]);
  assert.match(zoho.Notes[0].Note_Content, /handed this lead to Mack on Dec 10, 2026/);
  const future = await call('POST', '/bb/change', { body: { op: 'handoff', id: BB1, value: { day: '2099-01-01' } } });
  assert.equal(future.status, 400);
  await call('POST', '/bb/change', { body: { op: 'handoff', id: BB1, value: { day: null } } });
  st = await call('GET', '/bb/state');
  assert.deepEqual(st.json.handoffs, []);
});

test('who may: Box Byte role and full logins that change Zoho; never an accountant or the shared login', async () => {
  const { call } = setup();
  assert.equal((await call('GET', '/bb/state', { user: 'Mack' })).status, 200);
  assert.equal((await call('GET', '/bb/state', { user: 'Devjet' })).status, 403);
  assert.equal((await call('POST', '/bb/change', { user: 'Devjet', body: { op: 'note', id: BB1, value: { note: 'x' } } })).status, 403);
  assert.equal((await call('GET', '/bb/state', { user: 'Team' })).status, 403);
  /* Akash's login cannot reach the rest of the dashboard's Zoho changes */
  assert.equal((await call('GET', '/changes')).status, 403);
  assert.equal((await call('POST', '/changes', { body: { kind: 'contact_priority', id: OTHER, value: '1' } })).status, 403);
  const me = await call('GET', '/me');
  assert.equal(me.json.can_bb, true);
  assert.deepEqual(me.json.scope, { full: false, parts: ['boxbyte'] });
});

test('Box Byte’s changes stay out of the general change list', async () => {
  const { call } = setup();
  await call('POST', '/bb/change', { body: { op: 'update', id: BB1, value: { priority: '9' } } });
  const all = await call('GET', '/changes', { user: 'Mack' });
  assert.equal(all.json.changes.length, 0);
  const bb = await call('GET', '/bb/state', { user: 'Mack' });
  assert.equal(bb.json.changes.length, 1);
});

test('a contact not in Zoho is added from the dashboard: B2B tag, Priority and owner only as sent, duplicates refused', async () => {
  const { zoho, seen, call, log } = setup();
  const opts = await call('GET', '/changes', { user: 'Mack' });
  assert.deepEqual(opts.json.options.new_priority, ['1', '3', '5', '9']);
  const r = await call('POST', '/changes', { user: 'Mack', body: { kind: 'contact_create', key: 'nz-key-0001', value: { first: 'Dee', last: 'Fresh', company: 'Fresh Co', linkedin: 'linkedin.com/in/dee-fresh', email: 'dee@fresh.example', b2b: true, priority: '5', owner: 'Shruti', inbox: ['mack'] } } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const rec = zoho.Contacts[r.json.record];
  assert.equal(rec.First_Name, 'Dee');
  assert.equal(rec.LinkedIn, 'https://www.linkedin.com/in/dee-fresh/');
  assert.equal(rec.Email, 'dee@fresh.example');
  assert.deepEqual(rec.Tag, [{ name: 'May 2026 - 100 B2B' }]);
  assert.equal(rec.Priority, '5');
  assert.equal(rec.Assigned, 'Shruti');
  assert.match(rec.Description, /Mack’s inbox/);
  assert.ok(Object.values(zoho.Accounts).some((a) => a.Account_Name === 'Fresh Co'), 'the company was created');
  assert.equal(log().filter((c) => c.kind === 'contact_create' && c.state === 'done').length, 1);
  /* the same request again changes nothing */
  const again = await call('POST', '/changes', { user: 'Mack', body: { kind: 'contact_create', key: 'nz-key-0001', value: { first: 'Dee', last: 'Fresh' } } });
  assert.equal(again.json.record || again.json.change.record, r.json.record);
  /* someone already in Zoho, by LinkedIn or by email */
  const byLi = await call('POST', '/changes', { user: 'Mack', body: { kind: 'contact_create', key: 'nz-key-0002', value: { first: 'Bob', last: 'Other', linkedin: 'https://www.linkedin.com/in/bo-sample/' } } });
  assert.equal(byLi.status, 409);
  assert.equal(byLi.json.record, OTHER);
  const byMail = await call('POST', '/changes', { user: 'Mack', body: { kind: 'contact_create', key: 'nz-key-0003', value: { first: 'Zed', last: 'Mail', email: 'DEE@fresh.example' } } });
  assert.equal(byMail.status, 409);
  /* name only: nothing else set */
  const bare = await call('POST', '/changes', { user: 'Mack', body: { kind: 'contact_create', key: 'nz-key-0004', value: { first: 'Plain', last: 'Person', b2b: false, priority: '', owner: '' } } });
  assert.equal(bare.status, 200, JSON.stringify(bare.json));
  const b = zoho.Contacts[bare.json.record];
  assert.equal(b.Tag, undefined); assert.equal(b.Priority, undefined); assert.equal(b.Assigned, undefined); assert.equal(b.Account_Name, undefined);
  /* refused: Priority 99, an unknown owner, and a login that may not change Zoho */
  assert.equal((await call('POST', '/changes', { user: 'Mack', body: { kind: 'contact_create', key: 'nz-key-0005', value: { first: 'A', last: 'B', priority: '99' } } })).status, 400);
  assert.equal((await call('POST', '/changes', { user: 'Mack', body: { kind: 'contact_create', key: 'nz-key-0006', value: { first: 'A', last: 'B', owner: 'Nobody' } } })).status, 400);
  assert.equal((await call('POST', '/changes', { user: 'Devjet', body: { kind: 'contact_create', key: 'nz-key-0007', value: { first: 'A', last: 'B' } } })).status, 403);
  /* cannot be undone from here */
  /* the first change in this test's log is the first contact created */
  const u = await call('POST', '/changes/undo', { user: 'Mack', body: { id: 1 } });
  assert.equal(u.status, 400);
  assert.ok(!seen.puts.length, 'nothing existing was edited');
});

test('a LinkedIn person is linked to an existing contact: only empty fields are written, and undo empties them again', async () => {
  const { zoho, seen, call, log } = setup();
  zoho.Contacts['5100000000000000777'] = { id: '5100000000000000777', First_Name: 'Cy', Last_Name: 'Linked', LinkedIn: null, Email: 'cy@work.example', Phone: '214 555 0100' };
  const go = (body, user = 'Mack') => call('POST', '/changes', { user, body });
  const r = await go({ kind: 'contact_link', id: '5100000000000000777', key: 'link-key-0001', value: { linkedin: 'linkedin.com/in/cy-linked', email: 'cy@home.example', phone: '+1 214 555 0199' } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.wrote.sort(), ['Additional_Email_1', 'LinkedIn', 'Mobile']);
  const c = zoho.Contacts['5100000000000000777'];
  assert.equal(c.LinkedIn, 'https://www.linkedin.com/in/cy-linked/');
  assert.equal(c.Email, 'cy@work.example', 'the email already there is kept');
  assert.equal(c.Additional_Email_1, 'cy@home.example');
  assert.equal(c.Phone, '214 555 0100');
  assert.equal(c.Mobile, '+1 214 555 0199');
  /* a contact that holds a different profile is refused, and nothing is written */
  const puts = seen.puts.length;
  const d = await go({ kind: 'contact_link', id: '5100000000000000777', key: 'link-key-0002', value: { linkedin: 'linkedin.com/in/someone-else' } });
  assert.equal(d.status, 409); assert.equal(d.json.code, 'linkedin_differs');
  /* a profile already on another contact is refused, naming it */
  zoho.Contacts['5100000000000000778'] = { id: '5100000000000000778', First_Name: 'Di', Last_Name: 'Empty', LinkedIn: null };
  const t = await go({ kind: 'contact_link', id: '5100000000000000778', key: 'link-key-0003', value: { linkedin: 'linkedin.com/in/bo-sample' } });
  assert.equal(t.status, 409); assert.equal(t.json.record, OTHER);
  /* nothing to write */
  const n = await go({ kind: 'contact_link', id: '5100000000000000777', key: 'link-key-0004', value: { linkedin: 'linkedin.com/in/cy-linked', email: 'cy@work.example' } });
  assert.equal(n.status, 409); assert.equal(n.json.code, 'nothing');
  assert.equal(seen.puts.length, puts);
  /* a look-only login may not link */
  assert.equal((await go({ kind: 'contact_link', id: '5100000000000000778', key: 'link-key-0005', value: { email: 'di@x.example' } }, 'Devjet')).status, 403);
  /* undo empties exactly what it wrote */
  const u = await call('POST', '/changes/undo', { user: 'Mack', body: { id: r.json.change.id } });
  assert.equal(u.status, 200, JSON.stringify(u.json));
  assert.equal(c.LinkedIn, null); assert.equal(c.Additional_Email_1, null); assert.equal(c.Mobile, null);
  assert.equal(c.Email, 'cy@work.example'); assert.equal(c.Phone, '214 555 0100');
  assert.ok(log().some((x) => x.kind === 'contact_link' && x.undo_of != null));
});
