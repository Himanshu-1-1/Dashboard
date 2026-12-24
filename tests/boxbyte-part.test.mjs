/* The Box Byte part of the data (scripts/data_parts.mjs): only Box Byte's own contacts, with no email address, phone
   number or mailing address, their deals with no amounts, and their meetings with no title or place. Synthetic. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPart, partDs, liSlug } from '../scripts/data_parts.mjs';

const ans = (rows) => ({ status: 'success', data: { data: rows, info: { count: rows.length, more_records: false } } });
const VIVEK = { id: '6988700000008322020', name: 'Vivekanand Kirubanandan' };

test('only Box Byte’s contacts, cut to what the tab needs', () => {
  const data = { generated_at: '2026-12-14T10:00:00Z', datasets: {
    qa_contacts: ans([
      { id: 't1', Full_Name: 'Tagged One', Email: 't1@x.example', Phone: '+1 555 0100', Mobile: '+1 555 0177', Personal_Email: 'p@x.example', Mailing_State: 'TX', Relationship_Type: 'Client', Tag: [{ name: 'BoxByte' }], Priority: '1', LinkedIn: 'https://www.linkedin.com/in/tagged-one/' },
      { id: 'v1', Full_Name: 'Via Vivek', Email: 'v1@x.example', Tag: [{ name: 'May 2026 - 100 B2B' }], LinkedIn: null },
      { id: 's1', Full_Name: 'By Slug', Email: 's1@x.example', Tag: [], LinkedIn: 'https://www.linkedin.com/in/By-Slug/' },
      { id: 'n1', Full_Name: 'Not Ours', Email: 'n1@x.example', Tag: [{ name: 'May 2026 - 100 B2B' }], LinkedIn: 'https://www.linkedin.com/in/not-ours/' },
    ]),
    qa_contacts_2: ans([{ id: 't1', Full_Name: 'Tagged One', Tag: [{ name: 'BoxByte' }] }]), qa_contacts_3: ans([]), qa_contacts_4: ans([]),
    introductions: ans([{ id: 'v1', Full_Name: 'Via Vivek', Email: 'v1@x.example', Phone: '1', Introduced_By_Contact: VIVEK }, { id: 'n1', Introduced_By_Contact: { id: '9', name: 'Someone Else' } }]),
    deals: ans([{ id: 'd1', Deal_Name: 'For t1', Amount: 50000, Contact_Name: { id: 't1', name: 'Tagged One' } }, { id: 'd2', Deal_Name: 'For n1', Amount: 1, Contact_Name: { id: 'n1' } }]),
    referral_links: ans([{ id: 'd2' }]),
    meetings: ans([{ id: 'm1', Event_Title: 'Private title', Venue: 'Somewhere', Start_DateTime: '2026-12-01T10:00:00-06:00', Meeting_Status: 'Completed', Who_Id: { id: 't1', name: 'Tagged One' } }, { id: 'm2', Who_Id: { id: 'n1' } }]),
    boxbyte_contacts: ans([{ id: 't1', Full_Name: 'Tagged One' }]),
    rb_deals: ans([{ id: 'd1' }]), sign_docs: ans([{ id: 'x' }]), mack_network: ans([{ id: 'z' }]),
  } };
  const sealed = { bb_track: [{ kind: 'lead', s: 'by-slug', n: 'By Slug' }, { kind: 'month', acc: 'deep' }], cos_digest: [{ id: 'secret' }] };
  const files = { boxbyte: { datasets: { boxbyte_leads: [{ id: 'l1' }], boxbyte_messages: [{ message_no: 1 }], boxbyte_held: [] } } };
  const b = buildPart('boxbyte', data, sealed, files);
  const ds = b.__DASH_DATA__.datasets;
  const rows = (id) => ds[id].data.data;
  assert.deepEqual(rows('qa_contacts').map((r) => r.id), ['t1', 'v1', 's1']);
  const json = JSON.stringify(b);
  assert.doesNotMatch(json, /@x\.example|555 0100|555 0177|Mobile|Mailing_State|Relationship_Type|Private title|Somewhere|50000|secret/);
  assert.deepEqual(rows('deals').map((d) => [d.id, d.Amount]), [['d1', null]]);
  assert.deepEqual(rows('meetings'), [{ id: 'm1', Who_Id: { id: 't1', name: 'Tagged One' }, Start_DateTime: '2026-12-01T10:00:00-06:00', Meeting_Status: 'Completed' }]);
  assert.deepEqual(rows('introductions'), [{ id: 'v1', Full_Name: 'Via Vivek', Introduced_By_Contact: VIVEK }]);
  assert.deepEqual(rows('referral_links'), []);
  assert.equal(ds.rb_deals, undefined); assert.equal(ds.sign_docs, undefined); assert.equal(ds.mack_network, undefined);
  assert.deepEqual(ds.boxbyte_leads, [{ id: 'l1' }]);
  assert.deepEqual(b.__SEALED__.datasets, { bb_track: sealed.bb_track });
  assert.ok(partDs('boxbyte').includes('bb_track') && partDs('boxbyte').includes('qa_contacts'));
  assert.equal(liSlug('https://www.linkedin.com/in/G%C3%BCl/'), 'gül');
});
