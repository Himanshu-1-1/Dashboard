/* The apps we read, one line each: what kind of thing each brings and what the page calls it (Hemang, Dec 29, 2026: "any
   number of data sources needs to be matched to that").

   The page, the build and the jobs ask this file what something is, an email, a message, a call or a meeting, and never which
   app it came from. A new app needs a line here and a connector (integration/connectors/), and then everything that reads
   emails reads its emails. Before this the code named an app in 127 places, 36 of them Outlook's mail, and LinkedIn chats, the
   last source to arrive, had never reached three of the places that show messages.

   `kind`    what it brings: email, message, call, meeting, note, or activity (what somebody logged in the CRM).
   `say`     the word a person reads for it beside a line.
   `name`    the app itself.
   `open`    the words of the link to the original.
   `inside`  our own people talk to each other there: 'only', or 'also' beside talking with people from outside. What is said
             in such a chat about someone is no contact with them.
   `rough`   its times are worked out from what a screen showed, so they are good to the day.
   `held`    for a meeting or a call, what this app's word is worth: a 'calendar' says it was on, the CRM's 'log' says somebody
             marked it as done, a 'recording' is proof that people spoke.

   `window.CC_APPS` in the page, `module.exports` for the build, the jobs and the tests. */
(function (root) {
  'use strict';
  const APPS = {
    telegram: { kind: 'message', say: 'Telegram', name: 'Telegram', inside: 'only' },
    whatsapp: { kind: 'message', say: 'WhatsApp', name: 'WhatsApp', inside: 'also' },
    linkedin: { kind: 'message', say: 'LinkedIn', name: 'LinkedIn', rough: true },
    m365_mail: { kind: 'email', say: 'Email', name: 'Outlook', open: 'Open in Outlook' },
    fireflies: { kind: 'call', say: 'Call', name: 'Fireflies', open: 'Open in Fireflies', held: 'recording' },
    zoho_activity: { kind: 'activity', say: 'Zoho', name: 'Zoho' },
    recording: { kind: 'call', say: 'Recording', name: 'Recording', held: 'recording' },
    outlook: { kind: 'meeting', say: 'Meeting', name: 'Outlook', held: 'calendar' },
    zoho: { kind: 'meeting', say: 'Meeting', name: 'Zoho', held: 'log' },
    bot_note: { kind: 'note', say: 'Note', name: 'Conversation notes' },
  };
  /* What a record of an app this file does not know yet is called, by the kind its connector gave it. */
  const SAY = { email: 'Email', message: 'Message', call: 'Call', meeting: 'Meeting', note: 'Note', activity: 'CRM' };
  const NONE = Object.freeze({});
  const keyOf = (x) => (typeof x === 'string' ? x : (x && x.src) || '');
  /* `x` is a record or an app's key, everywhere below */
  const appOf = (x) => { const k = keyOf(x); return Object.prototype.hasOwnProperty.call(APPS, k) ? APPS[k] : NONE; };
  const kindOf = (x) => appOf(x).kind || (x && typeof x === 'object' && Object.prototype.hasOwnProperty.call(SAY, x.kind) ? x.kind : '');
  const email = (x) => kindOf(x) === 'email';
  const message = (x) => kindOf(x) === 'message';
  const call = (x) => kindOf(x) === 'call';
  const activity = (x) => kindOf(x) === 'activity';
  const wrote = (x) => email(x) || message(x); /* somebody wrote it to somebody */
  const insideOnly = (x) => appOf(x).inside === 'only';
  const inside = (x) => Boolean(appOf(x).inside);
  const api = {
    APPS, appOf, kindOf, email, message, call, activity, wrote, inside, insideOnly,
    talk: (x) => wrote(x) || call(x), /* something was said: an email, a message or a call */
    withThem: (x) => (wrote(x) || call(x)) && !insideOnly(x), /* the same, where people from outside are */
    rough: (x) => Boolean(appOf(x).rough),
    held: (x) => appOf(x).held || '',
    say: (x) => appOf(x).say || SAY[kindOf(x)] || '',
    name: (x) => appOf(x).name || keyOf(x),
    open: (x) => appOf(x).open || 'Open the source',
    /* the apps' keys in the order above, those `want` says yes to */
    keys: (want) => Object.keys(APPS).filter((k) => !want || want(k)),
  };
  root.CC_APPS = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
