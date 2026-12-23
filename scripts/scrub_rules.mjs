// What is taken out of anybody's words before they reach the model or the page: links, email addresses and phone numbers.
// One copy for the jobs (Dec 23, 2026). Until then each job had its own, and they shared two faults: a range of years
// (2026-2027) or a date with a time after it read as a phone number, so the fact was lost, and a phone number written with
// a non-breaking hyphen went through. Pure, no network and no files; tested in tests/scrub-rules.test.mjs.
//
// The page has its own version for Ask Claude (artifact/ask-data.js, `tidy` and `blank`), which keeps ordinary links.
const str = (v) => (v == null ? '' : String(v));
/* A date's digits are set aside while the phone numbers are looked for: 2026-11-20, and 11-20-2026 or 20.11.2026. */
const DAY_RE = /(?<!\d)(?:(?:19|20)\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])|(?:0?[1-9]|[12]\d|3[01])[-.](?:0?[1-9]|[12]\d|3[01])[-.](?:19|20)\d\d)(?!\d)/g;
/* and so are an amount's: 200.00 300.00 400.00 is a column of figures */
const AMOUNT_RE = /(?<![\d.])\d{1,9}\.\d\d(?![\d.])/g;
const hide = (m) => m.replace(/\d/g, (d) => String.fromCharCode(0xE000 + Number(d)));
const show = (t) => t.replace(/[\uE000-\uE009]/g, (c) => String(c.charCodeAt(0) - 0xE000));
export const keepFacts = (t, rule) => show(rule(str(t).replace(DAY_RE, hide).replace(AMOUNT_RE, hide)));
/* marks nobody sees, such as the direction marks a phone puts around a pasted number */
export const noMarks = (t) => str(t).replace(/[\u200b\u200e\u200f\u202a-\u202e\u2060\ufeff]/g, '');
/* the area code's own bracket goes with the number; a bracket opened around the number stays */
export const numberFor = (m) => (m[0] === '(' && !m.includes(')') ? '([number]' : '[number]');
/* Nine digits or more, however they are spaced and whichever hyphen is between them. */
export const noNumbers = (t) => keepFacts(noMarks(t), (s) => s.replace(/\+?\(?\d[\d\s().\-\u2010-\u2015\u2212]{7,}\d/g, (m) => (m.replace(/\D/g, '').length >= 9 ? numberFor(m) : m)));
export const noLinks = (t) => str(t).replace(/https?:\/\/\S+/gi, '[link]').replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[email]');
export const noContacts = (t) => noNumbers(noLinks(t));
