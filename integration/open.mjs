// The one way in to what people said: emails, messages, calls and what was logged in the CRM. The hourly build and every daily
// job open the bot's history with this before they read a line of it (Hemang, Dec 29, 2026: "each and every source that we
// have goes through that integration layer first"). Three steps, each its own file:
//   1. one record per person, on a contact that still exists in Zoho          integration/people.mjs
//   2. each app's raw form into records: a LinkedIn chat into its messages    integration/connectors/
//   3. what every record of its kind goes through, whichever app it is from   integration/kinds.mjs
// A step that fails leaves the history as the step before it left it, and says so in the log. Meetings are put together in
// integration/meetings.mjs, since one meeting reaches us from several apps.
import { splitChats, splitLine } from './connectors/linkedin.mjs';
import { tidyFeed, tidyLine } from './kinds.mjs';
import { knownMerges, onePerson, onePersonLine } from './people.mjs';

/* `contacts`: every Zoho Contact with whatever addresses and phones the caller has (none: step 1 is left out, since nothing
   can then be called gone). `notes`: the bot's conversation notes. `nonZoho`: its list of people who are not in Zoho.
   `named`: other rows that hold a contact's id beside a name.
   Returns { feed, gone, moved, apps }: `gone` maps a contact that no longer exists to the one that was kept, and `moved` a second
   record of the bot to the first, for whatever the caller keeps outside the feed; `apps`, what each app brought. The same feed
   object comes back when nothing needed doing. */
export function openFeed(raw, { contacts = [], notes, nonZoho, named = [], pairs, log = console.log } = {}) {
  let feed = raw; let gone = new Map(); let moved = new Map(); let apps = {};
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
    const r = tidyFeed(feed); apps = r.apps;
    if (r.feed !== feed) { feed = r.feed; log(tidyLine(r.tidy)); }
  });
  return { feed, gone, moved, apps };
}
