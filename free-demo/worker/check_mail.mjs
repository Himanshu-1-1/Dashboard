#!/usr/bin/env node
/* Asks Microsoft for a token with the free demo's app, as the Worker does, and sends nothing: a wrong or an expired
   secret is told at the deploy instead of to the first person who signs up. Whether the app may send as the mailbox can
   only be seen by signing up once. Run by .github/workflows/free-demo.yml; prints no secret and no token. */
import { MailFailed, tokenFor } from './mail.js';
try { await tokenFor(process.env, new Date()); console.log('Microsoft 365 knows the app: the email can be tried by signing up once.'); } catch (err) {
  console.log(`::error::Sign-up will not work yet. ${err instanceof MailFailed ? err.why : 'Microsoft did not answer.'} Check the three M365_ secrets.`); process.exit(1);
}
