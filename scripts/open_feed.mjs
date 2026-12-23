// The one way the Chief of Staff bot's history is opened (Dec 23, 2026): the hourly build and every daily job put it in one
// shape with this before they read a line of it. Three steps, each its own file:
//   1. one record per person, on a contact that still exists in Zoho   scripts/one_person.mjs
//   2. a LinkedIn chat read one message at a time, by who wrote it      scripts/li_chat.mjs
//   3. who sent each item and whom it went to, always said one way      scripts/feed_tidy.mjs
// A step that fails leaves the history as the step before it left it, and says so in the log.
import { splitChats, splitLine } from './li_chat.mjs';
import { tidyFeed, tidyLine } from './feed_tidy.mjs';
import { knownMerges, onePerson, onePersonLine } from './one_person.mjs';

/* `contacts`: every Zoho Contact with whatever addresses and phones the caller has (none: step 1 is left out, since nothing
   can then be called gone). `notes`: the bot's conversation notes. `nonZoho`: its list of people who are not in Zoho.
   `named`: other rows that hold a contact's id beside a name.
   Returns { feed, gone, moved }: `gone` maps a contact that no longer exists to the one that was kept, and `moved` a second
   record of the bot to the first, for whatever the caller keeps outside the feed. The same object comes back when nothing
   needed doing. */
export function openFeed(raw, { contacts = [], notes, nonZoho, named = [], pairs, log = console.log } = {}) {
  let feed = raw; let gone = new Map(); let moved = new Map();
  const step = (what, run) => { try { run(); } catch (err) { log(`::warning::${what} (${err.message}); the history goes on as it was.`); } };
  if (contacts.length) {
    step('The people the bot holds twice, or on a contact that is gone, could not be put together', () => {
      const r = onePerson(feed, contacts, { pairs: pairs || knownMerges(), named });
      gone = r.gone; moved = r.moved || moved;
      if (r.feed !== feed) { feed = r.feed; log(onePersonLine(r.joined)); }
    });
  }
  step('The LinkedIn chats could not be read one message at a time', () => {
    const r = splitChats(feed, { notes, nonZoho });
    if (r.split.messages) { feed = r.feed; log(splitLine(r.split)); }
  });
  step('Who wrote what could not be put in one shape', () => {
    const r = tidyFeed(feed);
    if (r.feed !== feed) { feed = r.feed; log(tidyLine(r.tidy)); }
  });
  return { feed, gone, moved };
}
