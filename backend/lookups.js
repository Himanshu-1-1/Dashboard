/* What Ask Claude may look up while it answers (Hemang, Dec 23, 2026: "Ask claude I think does not get the full context
   when I ask it anything"). Until then a question went with one bundle of records, cut to fit, and on most tabs with only
   the words on the screen; Claude had no way to reach anything else.

   Claude asks for a lookup by name, the page runs it on the data it has already unlocked (artifact/ask-data.js) and sends
   back the result, and Claude goes on. So a login limited to part of the data can look up only that part, nothing new is
   stored anywhere, and the backend only passes the text along. Every lookup reads; none of them changes anything.

   The definitions live here, not in the request, so the page cannot offer Claude anything else. artifact/ask-data.js
   must answer every name listed here: tests/ask-data.test.mjs checks that the two agree. */

const DAY = (what) => ({ type: 'string', description: `${what}, as YYYY-MM-DD (Central time)` });
const LIMIT = (max, usual) => ({ type: 'integer', minimum: 1, maximum: max, description: `How many to return; ${usual} when left out, ${max} at most` });
const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });

export const LISTS = {
  deals: 'deals in the CRM with stage, type, amount, account, contact and next step (status: open, won or lost)',
  agreements: 'referral agreements, MNDAs and contracts in Zoho Sign with their state and dates (status: signed, out or expired)',
  meetings: 'meetings on the team calendars, in the CRM and recorded, past and booked, with who was on them (use from and to; the last 14 days and the next 14 when left out)',
  tasks: 'open tasks in the CRM with due dates',
  promises: 'things our side or theirs said they would do in a conversation, still open',
  owed: 'people waiting on us: replies, questions and promises not answered yet',
  follow_ups: 'the B2B follow-up order: who to message next, with the score and why',
  possible_deals: 'needs people voiced that no open deal covers, with their words',
  introductions: 'who introduced whom to us',
  outreach: 'what our side sent, day by day: how many people each teammate wrote to on each channel, and who (use from and to; the last 7 days when left out)',
  notes: 'conversation notes our bot wrote up, newest first, with the next step each one records',
  daily_counts: 'the dashboard\'s own count for B2B partners, day by day: followed up with, new two-way conversations, and meetings online and in person, against the daily goals (use from and to; the last 14 days when left out)',
  targets: 'where each campaign stands against its targets stage by stage, where it is held back, and closed revenue against the 90-day target',
  capabilities: 'who can deliver work for us: companies with what they do, their skills, tier and coverage, people who told us what they do, and job candidates on file (always give words)',
};

export const LOOKUPS = [
  {
    name: 'find_people',
    description: 'Find people by name, company, job title or other words, or list everyone who fits the filters. It covers the CRM, people we talk with who are not in it, and, when asked, Mack\'s and Shruti\'s LinkedIn connections. Returns one line per person: name, id, title, company, campaign, Priority, CRM owner, meetings, the last contact each way and the next meeting. Use it for a question about a group (everyone at a company, every Priority 1 partner of one owner who has gone quiet) and to tell apart people who share a name.',
    input_schema: obj({
      words: { type: 'string', description: 'Words that must all appear in their name, company, title or roles' },
      campaign: { type: 'string', enum: ['b2b', 'founder_network', 'icp', 'medical_courier', 'none'] },
      priority: { type: 'array', items: { type: 'string', enum: ['1', '3', '5', '9', '11', '33', '99'] } },
      owner: { type: 'string', description: 'The CRM owner\'s first name, or "nobody" for people with no owner' },
      role: { type: 'string', description: 'A Relationship Type in the CRM, such as Client, Referral Partner, Platform Provider or Advisor' },
      met: { type: 'string', enum: ['met', 'never_met'] },
      quiet_days: { type: 'integer', minimum: 1, description: 'Only people with no contact either way for at least this many days' },
      linkedin_connections: { type: 'boolean', description: 'Also look through Mack\'s and Shruti\'s LinkedIn connections who are not in the CRM' },
      sort: { type: 'string', enum: ['priority', 'recent', 'quiet'], description: 'Priority first, most recent contact first, or longest quiet first' },
      limit: LIMIT(80, '25'),
    }),
  },
  {
    name: 'get_person',
    description: 'Everything on record with one person: what the CRM holds, meetings held and booked, agreements, deals, tasks, open promises either way, who introduced them, what their company does, the suggested message on file, and their emails, chats, conversation notes and calls, newest first. A long history is cut to its newest part and says how much was left out; search_history with the same person reaches the rest.',
    input_schema: obj({ person: { type: 'string', description: 'Their full name, or the id another lookup gave' } }, ['person']),
  },
  {
    name: 'get_company',
    description: 'One company: what the CRM holds on it, its people, deals, agreements and meetings, what it can deliver, and what it told us about itself.',
    input_schema: obj({ company: { type: 'string', description: 'The company\'s name, or the id another lookup gave' } }, ['company']),
  },
  {
    name: 'search_history',
    description: 'Search the words of every email, WhatsApp and LinkedIn message, team Telegram message, conversation note and recorded call (the summary and the whole transcript), newest first. Returns the passage around each match with an id for read_item. Use it for what was said about something, and before saying that something is not on record.',
    input_schema: obj({
      words: { type: 'string', description: 'What to look for. Every word must appear in the item. Put a phrase in double quotes to match it exactly, and separate alternatives with | (for example: invoice | billing | "net 30"). Leave it out to list everything the other filters allow' },
      person: { type: 'string', description: 'Only items this person took part in: their full name, or an id' },
      source: { type: 'string', enum: ['email', 'whatsapp', 'linkedin', 'telegram', 'call', 'note'] },
      from_side: { type: 'string', enum: ['them', 'us'], description: 'Only what the other side wrote, or only what our side wrote' },
      from: DAY('Earliest day'), to: DAY('Latest day'),
      limit: LIMIT(40, '15'),
    }),
  },
  {
    name: 'read_item',
    description: 'One item in full by the id another lookup gave: a whole call transcript, email or conversation note, or a chat message with the messages before and after it. A long one comes in parts.',
    input_schema: obj({ id: { type: 'string' }, part: { type: 'integer', minimum: 1, description: 'Which part of a long item; 1 when left out' } }, ['id']),
  },
  {
    name: 'list_records',
    description: `A list from the CRM or the dashboard, newest or most pressing first. The lists:\n${Object.entries(LISTS).map(([k, v]) => `- ${k}: ${v}`).join('\n')}`,
    input_schema: obj({
      list: { type: 'string', enum: Object.keys(LISTS) },
      words: { type: 'string', description: 'Only rows that hold these words, written as in search_history' },
      owner: { type: 'string', description: 'A teammate\'s first name' },
      campaign: { type: 'string', enum: ['b2b', 'founder_network', 'icp', 'medical_courier'] },
      person: { type: 'string', description: 'Only what concerns this person: their full name, or an id' },
      company: { type: 'string', description: 'Only what concerns this company' },
      status: { type: 'string', description: 'For deals and agreements, as each list says' },
      from: DAY('Earliest day'), to: DAY('Latest day'),
      limit: LIMIT(120, '40'),
    }, ['list']),
  },
];
export const LOOKUP_NAMES = new Set(LOOKUPS.map((t) => t.name));

/* How many times one question may go back for more, by kind of ask. The round after the last one has no lookups, so the
   answer is always written. */
export const ROUNDS = { draft: 3, write: 4, person: 6, insights: 6 };
/* What the page may send back, in characters: one result, one round, and everything so far. */
export const LOOK_MAX = { result: 42000, all: 260000, calls: 8, content: 60000 };

const str = (v) => (v == null ? '' : String(v));
export class LookupRefused extends Error {}

/* The rounds so far, checked before they go back to Claude. What Claude wrote must return to it unchanged (its thinking
   is signed), so a block is passed on as it came or the whole request is refused; a result must answer a lookup Claude
   asked for in that round. `full` when there is no room for another round's results: Claude is then told to answer. */
export function readSteps(steps, kind) {
  if (steps == null) return { steps: [], full: false };
  const bad = () => new LookupRefused('The lookups sent with the question were not readable. Ask again.');
  if (!Array.isArray(steps) || steps.length > (ROUNDS[kind] || 0)) throw bad();
  let room = LOOK_MAX.all;
  const out = steps.map((s) => {
    const content = s && Array.isArray(s.content) ? s.content : null;
    const results = s && Array.isArray(s.results) ? s.results : null;
    if (!content || !results || !content.length || content.length > 60 || JSON.stringify(content).length > LOOK_MAX.content) throw bad();
    const asked = [];
    for (const b of content) {
      if (!b || !['thinking', 'redacted_thinking', 'text', 'tool_use'].includes(b.type)) throw bad();
      if (b.type === 'tool_use') { if (!LOOKUP_NAMES.has(b.name) || !str(b.id)) throw bad(); asked.push(str(b.id)); }
    }
    const given = new Map(results.map((r) => [str(r && r.id), r]));
    if (!asked.length || asked.some((id) => !given.has(id))) throw bad();
    return {
      content,
      results: asked.map((id) => {
        const r = given.get(id); const whole = str(r.text).trim() || 'Nothing on record.';
        const most = Math.min(LOOK_MAX.result, Math.max(200, room));
        const text = whole.length > most ? whole.slice(0, most) + '\n(cut here for length)' : whole;
        room -= text.length;
        return { type: 'tool_result', tool_use_id: id, content: text, ...(r.error ? { is_error: true } : {}) };
      }),
    };
  });
  return { steps: out, full: room < 6000 };
}
