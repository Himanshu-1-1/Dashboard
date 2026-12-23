// The words a person wrote in one message, apart from what a mail program puts around them: the subject line the jobs
// put first, a quoted older mail, a meeting's join block, a phone's tag line, and the signature block after a sign-off.
// One copy (Dec 23, 2026), read by the suggested messages (draft_learn.mjs, draft_facts.mjs, draft_check.mjs) and by the
// lists the build works out from the bot's history (feed_derive.mjs), so what counts as "their words" is one answer.
// Pure functions; tests in tests/draft-learn.test.mjs.

const str = (v) => (v == null ? '' : String(v));

const SUBJECT_RE = /^\s*subject:[^\n]*\n+/i;
export const bodyOf = (text) => str(text).replace(/\r\n?/g, '\n').replace(SUBJECT_RE, '').trim();

/* An email as the feed keeps it can end on a signature block (name, title, company, a number). Only the message is
   compared: everything after the sign-off name goes. */
export const SIGN_WORD = /^(thanks(?: so much| a lot| again)?|thank you(?: so much| again)?|many thanks|regards|best regards|kind regards|warm regards|best|all the best|cheers|sincerely|warmly|talk soon|take care)[,.! ]*$/i;
/* "Thanks, Mack" on one line: a sign-off word, then a name */
export const SIGN_INLINE = { exec: (line) => { const m = /^([A-Za-z ]{3,24})[,!]\s+(.+)$/.exec(str(line).trim()); return m && SIGN_WORD.test(m[1].trim()) && NAME_LINE.test(m[2].trim()) ? [m[0], m[1].trim(), m[2].trim()] : null; }, test: (line) => Boolean(SIGN_INLINE.exec(line)) };
export const NAME_LINE = /^[A-Z][\w.'-]*(?:\s+[A-Z][\w.'-]*){0,2}$/;
/* Where an email stops being the message: a quoted older mail, a meeting's join block, a phone's tag line, a picture in
   a signature. Everything from the first of them on is not something the sender wrote for this message. */
const TAIL = [
  /^\s*-{2,}\s*(?:original message|forwarded message)\s*-{2,}/i, /^\s*from:\s.+/i, /^\s*on .{6,120}\bwrote:\s*$/i, /^\s*_{8,}\s*$/,
  /^\s*(?:microsoft teams|join the meeting now|join (?:zoom|teams) meeting|meeting id:)/i, /^\s*(?:get outlook for|sent from my|sent via)\b/i,
  /^\s*(?:\[(?:image|cid|inline image)[^\]]*\]|<image[^>]*>)\s*$/i,
];
/* A mail that is nothing but a meeting's join block: a call link pasted into a reply, with no words of its own. */
export const joinOnly = (text) => /^\s*(?:_{8,}|microsoft teams meeting\b|join (?:zoom|teams|the) meeting\b)/i.test(bodyOf(text));
export const cutTail = (text) => {
  const lines = str(text).split('\n');
  const i = lines.findIndex((l, n) => n > 0 && TAIL.some((re) => re.test(l)));
  return (i > 0 ? lines.slice(0, i) : lines).join('\n').trim();
};
export function stripSignature(text) {
  const lines = cutTail(bodyOf(text)).split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const l = lines[i].trim();
    if (SIGN_INLINE.test(l)) return lines.slice(0, i + 1).join('\n').trim();
    if (SIGN_WORD.test(l)) {
      let j = i + 1; while (j < lines.length && !lines[j].trim()) j += 1;
      if (j < lines.length && NAME_LINE.test(lines[j].trim())) return lines.slice(0, j + 1).join('\n').trim();
      if (j >= lines.length) return lines.slice(0, i + 1).join('\n').trim();
    }
  }
  return lines.join('\n').trim();
}
