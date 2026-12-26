import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const E = createRequire(import.meta.url)('../artifact/resource-engine.js');

const person = (position, company, extra) => { const p = { name: 'X ' + position, position, company: company || '', ...extra }; p.c = E.classify(p); return p; };

test('a role phrase picks its skill and keeps the role word as a preference', () => {
  const q = E.parseQuery('flutter developer');
  assert.deepEqual(q.skills, ['mobile']);
  assert.deepEqual(q.roles, ['developer']);
});

test('the longest phrase wins: network security is cybersecurity, not networking', () => {
  assert.deepEqual(E.parseQuery('network security').skills, ['cyber']);
});

test('a bare role word maps to the skill that owns it', () => {
  assert.deepEqual(E.parseQuery('developer').skills, ['software']);
});

test('the person whose title is the thing asked for ranks first', () => {
  const people = [person('Financial Analyst', 'Acme'), person('Chief Financial Officer', 'Beta'), person('Senior Network Engineer', 'Gamma')];
  const r = E.search(people, 'cfo');
  assert.equal(r.rows[0].p.position, 'Chief Financial Officer');
  assert.ok(!r.rows.some((x) => x.p.position === 'Senior Network Engineer'));
});

test('a vendor name in the employer alone is not a skill; in the title it is', () => {
  assert.ok(!person('Account Manager', 'Salesforce').c.skills.some((s) => s.key === 'salesforce'));
  assert.ok(person('Salesforce Developer', 'Acme').c.skills.some((s) => s.key === 'salesforce'));
});

test('business networking groups are not computer networking', () => {
  assert.ok(!person('Chief Executive Officer', 'Success Champions Networking').c.skills.some((s) => s.key === 'networking'));
});

test('acronyms match only in capitals', () => {
  assert.ok(person('Head of IT', 'Acme').c.skills.some((s) => s.key === 'itlead') || person('IT Manager', 'Acme').c.skills.some((s) => s.key === 'itlead'));
  assert.ok(!person('Make it happen coach', 'Acme').c.skills.some((s) => s.key === 'itsupport'));
});

test('IT recruiters are offered for technical roles, general recruiters are not', () => {
  const people = [person('Senior Technical Recruiter', 'Staffco'), person('Recruiter', 'Retailco'), person('Network Engineer', 'Netco')];
  const r = E.search(people, 'network engineer');
  const fits = Object.fromEntries(r.rows.map((x) => [x.p.position, x.fit]));
  assert.equal(fits['Network Engineer'], 'does');
  assert.equal(fits['Senior Technical Recruiter'], 'sources');
  assert.equal(fits.Recruiter, undefined);
  assert.ok(!E.search([person('Senior Technical Recruiter', 'Staffco')], 'cfo').rows.length);
});

test('our team and confirmed partners carry the capability map, an inferred map tag carries little', () => {
  const team = person('Operations Leader', 'Tech Transpire', { grp: 'Internal team', conf: 'Confirmed', caps: 'ERP & CRM Platforms' });
  const inferred = person('Chief Executive Officer', 'Acme', { grp: 'Referral partner', conf: 'Inferred from CRM title/company', caps: 'IT Infrastructure & Network' });
  const eng = person('Network Engineer', 'Netco');
  assert.equal(E.search([team], 'zoho').rows[0].fit, 'team');
  const r = E.search([inferred, eng], 'network engineer');
  assert.equal(r.rows[0].p.position, 'Network Engineer');
});

test('an owner of a firm our notes say offers it is the firm, an employee of a vendor only works in the field', () => {
  const owner = person('Founder', 'Acme', { detail: 'Core offering is managed IT services and network support for SMBs.', conf: 'Web research', caps: 'IT Infrastructure & Network' });
  assert.equal(E.search([owner], 'managed it').rows[0].fit, 'firm');
  const vend = person('Account Executive', 'Cisco Meraki Networks');
  assert.ok(!E.search([vend], 'network engineer').rows.some((x) => x.fit === 'does'));
});

test('plain words with no skill search titles, companies and names', () => {
  const people = [person('Director', 'Simpatico Systems'), person('Director', 'Other')];
  const r = E.search(people, 'simpatico');
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].p.company, 'Simpatico Systems');
});

test('students and retired people rank below working practitioners', () => {
  const people = [person('Data Engineering Intern', 'Uni'), person('Data Engineer', 'Corp')];
  assert.equal(E.search(people, 'data engineer').rows[0].p.position, 'Data Engineer');
});

test('suggestions while typing start with the closest skill', () => {
  assert.equal(E.suggest('netw')[0].key, 'networking');
  assert.equal(E.suggest('vci')[0].key, 'ciso');
  assert.deepEqual(E.suggest('n'), []);
});

test('every skill belongs to a capability area of the map or is a named domain', () => {
  const caps = new Set(['IT Infrastructure & Network', 'Security & Compliance', 'Cloud & DevOps', 'Custom Software', 'QA & Test Automation', 'Data & Analytics', 'Enterprise AI', 'ERP & CRM Platforms', 'Integration & Automation', 'Tech Strategy & Advisory', 'Program & Project Management', 'Lean, Process & Fractional Leadership', 'Design & UX', 'Marketing & Content', 'Sales & Business Development', 'Recruiting & Staffing', 'Accounting, Tax & Finance', 'Healthcare Domain', 'Insurance & Financial Services Domain', 'Manufacturing Domain', 'Logistics Domain', 'Legal', 'Business & Management Consulting', 'Board, Investors & M&A', 'Engineering (non-software)', 'Research & Science', 'Procurement & Vendor Management', 'Education', 'Nonprofit & Community', 'Media & Entertainment', 'Retail, Hospitality & Consumer', 'Energy & Sustainability', 'Government & Public Sector', 'Admin & Support']);
  E.SKILLS.forEach((s) => assert.ok(s.cap === null || caps.has(s.cap), s.key + ' ' + s.cap));
  assert.equal(new Set(E.SKILLS.map((s) => s.key)).size, E.SKILLS.length);
});

test('generic title words give way to a specific skill', () => {
  const k = (t) => E.classify({ position: t }).skills.map((x) => x.key).sort().join(',');
  assert.equal(k('SAP Consultant'), 'sap');
  assert.equal(k('Network Administrator'), 'networking');
  assert.equal(k('Business Consultant'), 'mgmtconsult');
  assert.ok(k('Project Coordinator').includes('pm'));
});

test('a parent skill finds its narrower skills', () => {
  const p = { position: 'AWS Engineer' };
  p.c = E.classify(p);
  assert.equal(E.search([p], 'cloud engineer').rows.length, 1);
});

test('functions and industries come from title, seniority and company', () => {
  const a = E.classify({ position: 'Founder', company: 'Acme Logistics LLC' });
  assert.deepEqual(a.func, ['exec']);
  assert.ok(a.ind.includes('logi'));
  const b = E.classify({ position: 'Senior Data Engineer', company: 'Fidelity Investments' });
  assert.ok(b.func.includes('data'));
  assert.ok(b.ind.includes('fin'));
  assert.deepEqual(E.classify({ position: 'Founder', company: 'Foo LLC' }).ind, []);
});

test("an owner is found through their firm's Zoho capability areas", () => {
  const p = { position: 'CEO', company: 'Foo', fcaps: 'IT Infrastructure/Network' };
  p.c = E.classify(p);
  const r = E.search([p], 'network engineer').rows;
  assert.equal(r.length, 1);
  assert.equal(r[0].fit, 'firm');
  const q = { position: 'Account Manager', company: 'Foo', fcaps: 'IT Infrastructure/Network' };
  q.c = E.classify(q);
  assert.equal(E.search([q], 'network engineer').rows.length, 0);
});

test('industry: reviewed employer map, and self-employed or unstated', () => {
  const ci = E.classify({ position: 'Senior Manager', company: 'Verizon', ci: 'tech' });
  assert.deepEqual(ci.ind, ['tech']);
  assert.deepEqual(E.classify({ position: 'Consultant', company: 'Self-employed' }).ind, ['indep']);
  assert.deepEqual(E.classify({ position: 'Advisor', company: '' }).ind, ['indep']);
  assert.ok(!E.classify({ position: 'Analyst', company: 'Confidential', ci: 'fin' }).ind.includes('indep'));
  assert.deepEqual(E.classify({ position: 'Manager', company: 'Averon, LLC' }).ind, []);
});

test('a skill heard in their own words ranks them and says so', () => {
  const p = { name: 'Pat Doe', position: 'Founder', company: 'Doe Works', heard: 'Pat said Doe Works delivers Salesforce implementations for mid-size firms.', heardEv: [{ t: 'Pat said Doe Works delivers Salesforce implementations for mid-size firms.', src: 'call', at: '2026-11-30' }] };
  p.c = E.classify(p);
  const q = { name: 'Lee Roe', position: 'Founder', company: 'Roe Co' };
  q.c = E.classify(q);
  const r = E.search([p, q], 'salesforce').rows;
  assert.equal(r.length, 1);
  assert.equal(r[0].fit, 'firm');
  assert.ok(E.whyOf(r[0]).some((w) => w.startsWith('Heard from them (call, 2026-11-30)')));
});

test('warmth lifts an equal fit but never a weak fit over a strong one', () => {
  const mk = (title, warm) => { const p = { name: title, position: title, company: 'X', warm: { score: warm } }; p.c = E.classify(p); return p; };
  const cold = mk('Network Engineer', 0);
  const warm = mk('Network Engineer', 100);
  const r = E.search([cold, warm], 'network engineer').rows;
  assert.equal(r[0].p, warm);
});

test('a proven track record ranks first; a bad rating pushes down', () => {
  const mk = (n, track) => { const p = { name: n, position: 'Network Engineer', company: 'X', track }; p.c = E.classify(p); return p; };
  const a = mk('A', { score: 0 }); const b = mk('B', { score: 30 }); const c = mk('C', { score: -40 });
  const r = E.search([a, b, c], 'network engineer').rows.map((x) => x.p.name);
  assert.deepEqual(r, ['B', 'A', 'C']);
});

test('people like this one share a skill, or a function and an industry', () => {
  const mk = (n, t, co) => { const p = { name: n, position: t, company: co }; p.c = E.classify(p); return p; };
  const a = mk('A', 'Network Engineer', 'Acme');
  const b = mk('B', 'Senior Network Engineer', 'Beta');
  const c = mk('C', 'Pastry Chef', 'Cafe');
  const r = E.similar([a, b, c], a);
  assert.deepEqual(r.map((x) => x.p.name), ['B']);
  assert.ok(r[0].reasons[0].startsWith('Shares '));
});

test('a TLS candidate is found by their resume keywords and labelled as a candidate', () => {
  const cand = (n, role, resume, extra) => { const p = { name: n, position: role, company: '', grp: E.CAND_GROUP, resume: [role, resume].join(', '), ...extra }; p.c = E.classify(p); return p; };
  const go = cand('G', 'Backend Engineer', 'Golang, Kubernetes, gRPC, PostgreSQL', { mnda: true });
  const sap = cand('S', 'Functional Consultant', 'SAP S/4HANA, SAP FICO');
  const r = E.search([go, sap, person('Account Manager', 'SAP')], 'sap').rows;
  assert.equal(r[0].p, sap);
  assert.equal(r[0].fit, 'cand');
  assert.equal(E.FIT.cand.label, 'TLS candidate');
  assert.ok(E.whyOf(r[0]).some((w) => w.startsWith('Their resume lists')));
  assert.ok(!r.some((x) => x.p.position === 'Account Manager'));
  assert.equal(E.baseFit(go), 'cand');
});

test('a candidate flagged for checking ranks below an equal candidate who is not', () => {
  const cand = (n, extra) => { const p = { name: n, position: 'DevOps Engineer', company: '', grp: E.CAND_GROUP, resume: 'DevOps Engineer, Terraform, Azure', ...extra }; p.c = E.classify(p); return p; };
  const r = E.search([cand('Flagged', { flag: 'check' }), cand('Clean', { mnda: true })], 'devops').rows.map((x) => x.p.name);
  assert.deepEqual(r, ['Clean', 'Flagged']);
});

test('web research on the employer places a founder whose title names nothing', () => {
  const mk = (n, title, extra) => { const p = { name: n, position: title, company: 'Acme Co', ...extra }; p.c = E.classify(p); return p; };
  const bare = mk('Bare', 'Founder');
  assert.equal(bare.c.skills.length, 0);
  const owner = mk('Owner', 'Founder', { firmKeys: ['video'], ci: 'media', firmWhat: 'Film production company' });
  const staff = mk('Staff', 'Coordinator', { firmKeys: ['video'], ci: 'media' });
  assert.ok(owner.c.skills.some((k) => k.key === 'video' && k.firm && k.web));
  assert.ok(owner.c.ind.includes('media'));
  const r = E.search([bare, owner, staff], 'video production').rows;
  assert.equal(r[0].p, owner);
  assert.equal(r[0].fit, 'firm');
  assert.ok(E.whyOf(r[0]).some((w) => w.includes('web research on the company')));
  assert.equal(r.find((x) => x.p === staff).fit, 'knows');
  assert.ok(!r.some((x) => x.p === bare));
  assert.equal(mk('X', 'Founder', { firmKeys: ['no-such-skill'] }).c.skills.length, 0);
});

test('a skill from a LinkedIn endorsement or their own message places a person and says where it came from', () => {
  const mk = (li) => { const p = { name: 'L', position: 'Founder', company: 'Acme Co', li }; p.c = E.classify(p); return p; };
  const en = mk({ e: ['salesforce'], m: [] });
  const sd = mk({ e: [], m: ['salesforce'] });
  assert.ok(en.c.skills.some((k) => k.key === 'salesforce' && k.li === 'endorsed'));
  assert.ok(E.whyOf(E.search([en], 'salesforce').rows[0]).some((w) => w.startsWith('Mack endorsed them for')));
  assert.ok(E.whyOf(E.search([sd], 'salesforce').rows[0]).some((w) => w.includes('LinkedIn message')));
  assert.equal(mk({ e: ['nope'], m: [] }).c.skills.length, 0);
});

test('the kind from the LinkedIn review reads in words, never as its code', () => {
  for (const k of ['IT_SERVICES', 'MGMT_CONSULT', 'COACH', 'ADVISOR_FIN', 'ERP_CRM', 'STAFFING', 'FRACTIONAL', 'AGENCY', 'SALES_BD']) {
    const c = E.classify({ position: 'Founder', company: 'Quillhaven', gtype: k });
    const words = c.skills.flatMap((s) => s.terms || []);
    assert.ok(words.length, k); assert.ok(words.every((w) => /[a-z]{3}/.test(w) && !/undefined|_|\bmgmt\b|\bfin\b|\bbd\b/.test(w)), `${k}: ${words}`);
  }
});

test('a skill is looked for only where one of its words is, and nothing is missed by it (Dec 26, 2026)', () => {
  /* every term of every skill, alone, in capitals, in a sentence and against a sign, is still found */
  const lost = [];
  for (const s of E.SKILLS) {
    for (const t of s.terms) for (const text of [t, t.toUpperCase(), `Head of ${t}, Acme`, `(${t})/ops`]) if (!person('', '', { resume: text }).c.skills.some((k) => k.key === s.key)) lost.push(`${s.key}: ${text}`);
    for (const a of s.acr || []) if (!person('', '', { resume: `Runs ${a} work` }).c.skills.some((k) => k.key === s.key)) lost.push(`${s.key}: ${a}`);
  }
  /* what the page has always left aside: a word that is weak on its own says nothing by itself */
  const weak = lost.filter((x) => !/: /.test(x));
  assert.deepEqual(weak, []);
  assert.ok(lost.length < E.SKILLS.length * 6, `${lost.length} of them are weak alone`);
  assert.equal(person('', '', { resume: 'a word that begins none of them: zzyzx' }).c.skills.length, 0);
});
