# The free demo: anyone signs up and tries it on their own sales process

Files: `free-demo/build.mjs`, `free-demo/settings.json`, `free-demo/mark.png`, `free-demo/page/page.html`, `free-demo/page/fd.css`, `free-demo/page/model.js`, `free-demo/page/world.js`, `free-demo/page/ui.js`, `free-demo/page/panel.js`, `free-demo/page/after.js`, `free-demo/page/net.js`, `free-demo/page/logo.js`, `free-demo/page/door.js`, `free-demo/worker/worker.js`, `free-demo/worker/mail.js`, `free-demo/worker/check_mail.mjs`, `free-demo/worker/schema.sql`, `free-demo/worker/wrangler.toml`, `backend/freedemo.js`, `scripts/d1_id.mjs`, `artifact/free-demo.js`, `artifact/free-demo.css`, `.github/workflows/free-demo.yml`

Tests: `tests/free-demo.test.mjs`, `tests/free-demo-page.test.mjs`, `tests/free-demo-list.test.mjs`

**How it stands** (Dec 29, 2026)

- A page of its own, apart from the dashboard: somebody types a name and an email, gets a link and a password by email, and opens a full sales dashboard for a made-up company. Inside, Make it yours turns it to their steps, words, look and tabs, and it stays with their login.
- It runs on a Worker and a database of its own. That Worker holds no key to our data, no Zoho connection and no Claude key. The page is served from another address than the dashboard, because two pages on one address can read each other's sign-in.
- Its page is built from the real dashboard's shell, so a change to the look of `nav`, `rail`, `glass` or `site/index.html` reaches it with the next deploy. The build fails when a name, a campaign or an address of ours is left in it.
- This is the only place where a password goes out by email (Hemang, Dec 29, 2026: "Yes"), because there is only made-up data behind it. No login of the dashboard ever gets one.
- Who signed up stands at the top of the ICP Prospecting tab, for logins that hold all the data. Nobody is written to Zoho by itself.
- It is unlisted: search engines are told to stay away and nothing links to it until Hemang says so. Sign-up is closed until the Microsoft 365 app is set up ([The one email, and the Microsoft 365 app that sends it](free-demo.md#the-one-email-and-the-microsoft-365-app-that-sends-it)).
- The page names no sales method and no author by itself. A method is known only once a visitor types its name.

**Also changed by**

- [A logo drawn in the page, or known by what it stands in](demo.md#a-logo-drawn-in-the-page-or-known-by-what-it-stands-in): how the logo is found

Oldest first below; where two entries disagree, the newer one stands.

## A free demo on the visitor's own process

**Asked** (Hemang, Dec 29, 2026, IST). 4:10 PM: "have like a free demo without any account, wherein like people have to input their own sales data and which sales process they use, whether it be Hormozy or n number of other processes, and based on their process that they use, the person that they follow, we give them a customized dashboard that may intrigue them more, and we get their names and email IDs first." 4:11 PM: "we can get the website link for their own website, grab their logos and customize it even more." 4:20 PM: "consider that some logos may be PNGs, JPGs, SVGs". 4:51 PM: "The free demo is supposed to be on their process", not on their numbers. 4:55 PM: the full dashboard, they describe their own process, in our look. 4:58 PM: "they will enter their own like information, name and email. They will get a link to the dashboard and a password for the dashboard on their email, and once they open the dashboard they have the ability to like select their own process and change things based on what they like." 8:16 PM: passwords by email "Yes", from "Info@techtranspire.com".

**The way in.** The page asks for a name and an email address and says what is kept. The email holds a button and a password. The button opens a page that already knows who it is for, and one press opens the dashboard; the password is for the next visit or another device. Every new email brings a new link and a new password, the newest three work, and a device that is signed in stays so for 60 days. The link works for 30 days, and more than once, because mail scanners open links before people do.

**Inside.** On the first opening the website behind the email address is looked at for a logo, and the logo, its color and the firm's name are on the page a moment later (never for a private address such as Gmail). Make it yours opens by itself. A visitor types how a sale goes ("they call us, we visit, send a quote, they sign"), names a method they follow, or picks one of seven ways of selling, and every tab follows: the steps, where most sales stop, who is overdue, what to write. Steps, days, words, sources, logo, color, light or dark and tabs can be changed, with Undo. What needs real data (Call scores, Accounting, Legal review, the AI assistant) stands locked with the way to a walkthrough. The company is worked out in the browser from the setup (`world.js`), the same people for the same day.

**What is kept** (`schema.sql`): name, email address, the setup, the logo as a small PNG the visitor's own browser drew, how often and how long they were there, how many changes they made and whether they pressed Book a walkthrough. Of a password, a link and a sign-in only a hash that cannot be turned back, the first two made with a key only the Worker holds. Of a network only a keyed hash that changes every day, and Cloudflare's log of who asked for what is switched off for this Worker. The browser sends a hash instead of what was typed, so somebody who types their real email password by mistake never sends it.

**What a stranger cannot do.** Send mail at people: three emails a day to an address, eight a day from a network, 60 a day in all (`MAILS_PER_DAY`), and only letters of the name go into the email. Guess a password: ten wrong tries in 15 minutes for an address, and the answer never says whether somebody is on the list. Use the logo finder as a way into anything: signed in only, public websites over https only, 12 a day. Keep anything but a setup: `model.js` `tidy` drops what it does not know and cuts every text to its size, in the page and again in the Worker. The page runs only its own scripts (each named by its hash in the page's own policy) and can reach only its own backend and the font addresses.

**The team's side.** `artifact/free-demo.js` puts a card at the top of the ICP Prospecting tab once somebody has signed up: who, how they sell in their own steps and words, what they did, when they were last there. Add to Zoho opens the dialog of the Not in Zoho card with the ICP tag and Priority 3 offered, and the backend writes when they signed up and how they sell into the description from the demo's own record. An address that is on a contact already opens that contact's brief. People who never opened theirs are folded away with a line not to write to them, since anyone can type anyone's address. My day has one line while somebody who opened theirs is in no Zoho record. Remove (a login that manages logins, asked twice) deletes everything the demo kept of them. Our own backend reads the demo's database (`FREE_DB`); the public Worker has no route that lists anybody.

**What it replaces:** nothing. The demo logins (`demo/`) stay as they are, for a prospect we already talk with.

**Name on it.** Tech Transpire, on the page and in the email, because the email comes from Tech Transpire's mailbox: a page that says one firm and an email from another reads like a scam. It is `settings.json` for the page and the `[vars]` of `wrangler.toml` for the email; keep the two in step.

**Checked:** 27 tests over the Worker, the page's rules and the team's list, on made-up people only; the whole way in a browser against the real Worker with a stand-in for Microsoft (sign-up, email, link, dashboard, saving, reload, sign out, wrong and right password, an ended session, no connection, six kinds of logo file, typing while the logo arrives) at 1366 px light and 390 px dark; the Worker in Cloudflare's own runtime on this machine; every tab for five processes from 390 to 1440 px; the list at 390, 820, 1180 and 1380 px.

**The check after a deploy** (Dec 29, 2026): the first one failed on a right deploy, because in an address's first minutes some of Cloudflare's servers do not know the Worker yet and answer 404 themselves. The free demo never answers those requests with a 404, so `free-demo.yml` asks again, for three minutes at most.

**Not known:** whether a real mail server calls the email spam (the first real sign-up shows it); how well the logo finder does on websites that draw everything with scripts; whether people who sell by a named method agree with how it is read here (somebody who uses each should check it before this is public). Using a method's name on a public page is a question for a lawyer; the owner of at least one of them has filed trademarks for sales software.

**Cost:** nothing. The page is served as a file and uses up no requests; the Worker's requests count toward the 100,000 a day our whole Cloudflare account has for free, the dashboard's own sign-in included ([limits](https://developers.cloudflare.com/workers/platform/limits/)). A visit is about 20 requests. If it is ever pushed at many people, give it a Cloudflare account of its own first.

**Undo:** close sign-up by taking the `M365_` secrets away in GitHub and deleting them from the Worker, or delete the `free-demo` Worker in Cloudflare. To take it out of the code, drop `free-demo/`, its workflow, `backend/freedemo.js` with its two routes, the second database in `backend/wrangler.toml`, `artifact/free-demo.*` with its places in `refresh.yml`, `site/index.html`, `.gitignore`, `rail.js` and `demo/build.mjs`.

## The one email, and the Microsoft 365 app that sends it

`mail.js` sends through Microsoft Graph ([sendMail](https://learn.microsoft.com/en-us/graph/api/user-sendmail)) as info@techtranspire.com, with `saveToSentItems` off: that mailbox is read by other tools, and a password has no business in it. An app is let into exactly one mailbox by Exchange, not by Entra ([RBAC for Applications](https://learn.microsoft.com/en-us/exchange/permissions-exo/application-rbac)). It needs somebody with Global or Exchange Administrator rights, once:

1. Entra admin center, App registrations, New registration: a name such as "Free demo mail", accounts in this organization only, no redirect address. Keep the Application (client) ID and the Directory (tenant) ID. Add no API permissions: a `Mail.Send` granted there would let the app send as everybody.
2. Enterprise applications, the same app: keep its Object ID (another one than under App registrations).
3. In PowerShell, with the two IDs filled in:

```powershell
$app = "<Application (client) ID>"; $object = "<Object ID from Enterprise applications>"
Install-Module ExchangeOnlineManagement -Scope CurrentUser; Connect-ExchangeOnline
$filter = "Alias -eq '$((Get-Mailbox info@techtranspire.com).Alias)'"
Get-Recipient -RecipientPreviewFilter $filter | Format-Table DisplayName, PrimarySmtpAddress   # must list that one mailbox and nothing else
New-ServicePrincipal -AppId $app -ObjectId $object -DisplayName "Free demo mail"
New-ManagementScope -Name "Free demo mailbox" -RecipientRestrictionFilter $filter
New-ManagementRoleAssignment -App $app -Role "Application Mail.Send" -CustomResourceScope "Free demo mailbox"
Test-ServicePrincipalAuthorization -Identity $app -Resource info@techtranspire.com | Format-Table
```

   The last line should say `InScope` True; the same line with a teammate's address should say False. A change here takes 30 minutes to two hours to work.
4. Certificates and secrets, New client secret. Put the three values in the repository's GitHub secrets as `M365_TENANT_ID`, `M365_CLIENT_ID` and `M365_CLIENT_SECRET`, never in a chat or a file, and run the workflow Deploy the free demo. It says whether Microsoft knows the app; sending is proved by signing up once.

The secret runs out on the day chosen in step 4. After that nobody can sign up and the page says the email could not be sent; the deploy job says so too. Make a new one before then and run the workflow again.

## Opening it to everybody

Until then the demo lives at the Worker's own address, which looks like nobody's and which many mail filters distrust. The better place is a page on the website whose mailbox sends the email, such as techtranspire.com/demo:

1. `node free-demo/build.mjs <folder> --api https://free-demo.<our workers.dev name>.workers.dev`, and the `index.html` it writes goes into the website as `site/public/demo/index.html`; the website is deployed as always.
2. The repository variable `FREE_DEMO_PAGE_URL` gets that page's address, and the workflow runs again, so the links in new emails lead there. `PAGE_ORIGINS` in `wrangler.toml` already lets that website use the backend.
3. A change to the page is then two deploys, this one and the website's.

Before that: have a few people we know try it, have each method checked by somebody who uses it, and take the two lines that keep search engines away out of `build.mjs` if it should be found. If scripts start signing up, Cloudflare Turnstile is free and goes in front of `/api/signup`.
