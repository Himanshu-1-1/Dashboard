# Campaign Command Center

The sales and operations dashboard of True Lean Solutions and TechTranspire: who to contact next in each outreach campaign, meetings and briefs, deals, invoices, agreements, and the gaps in Zoho CRM that need fixing.

It is a static page on GitHub Pages, rebuilt every hour from Zoho CRM and a number of other sources, with a small Cloudflare Worker behind it.

> **Privacy.** The address is public; the data is not. Everything the page shows is encrypted before it is published, and only a signed-in device is handed the key. Each person has a login of their own, and a login limited to one role gets only its own part of the data. This repository is private; no client data, password or key belongs in it all the same.

## Two repositories

- **`dashboard-code`** (this one, private): the code, the jobs as they are written (`jobs/`), the notes and the history.
- **`dashboard`** (public): runs the jobs and serves the page, because GitHub does both for free only from a public repository. It holds job files written from here, the encrypted data branches and the secrets, and none of the code.

How they work together is in [docs/notes/build-and-lock.md](docs/notes/build-and-lock.md#the-code-in-a-private-repository-the-jobs-in-a-public-one).

## Where to read more

- [CLAUDE.md](CLAUDE.md): how the project is built, its rules, and the table of notes by area.
- [docs/notes/](docs/notes): what was decided and why, area by area.
- On the page itself: **Definitions**, on the Overview tab, says how the numbers are counted, and **Data current** (top right) says how old each source is.

## How it updates

| What | When |
|---|---|
| The site | Every hour, on every push to `main`, and when a job has something new |
| Tasks, finance mail, legal items, TimeStation hours | Every hour |
| Meeting briefs | Three times a day |
| Suggested messages, possible deals, missed follow-ups | Once a day, about 4:15 PM IST |
| LinkedIn connections and conversations | By hand, when a new export is downloaded |

If a build fails, nothing is published and the site keeps its last version. The failed run, with the reason, is under **Actions** in the public repository.

## Setting it up from nothing

1. **The two repositories.** Push this one to `dashboard-code` and write the job files into a clone of the public `dashboard` with `node scripts/job_files.mjs <the clone>`. In the public one: Settings, Pages, Source: GitHub Actions.
2. **A read-only Zoho client** for the build. At <https://api-console.zoho.com>, signed in as a Zoho CRM admin: Add Client, Self Client, then Generate Code with the scope `ZohoCRM.coql.READ,ZohoCRM.modules.READ`. Swap the code for a refresh token within ten minutes:

   ```bash
   curl -X POST "https://accounts.zoho.com/oauth/v2/token" \
     -d "grant_type=authorization_code" \
     -d "client_id=YOUR_CLIENT_ID" \
     -d "client_secret=YOUR_CLIENT_SECRET" \
     -d "code=THE_CODE_YOU_COPIED"
   ```

3. **The secrets** below, in the public repository, under Settings, Secrets and variables, Actions; `CODE_TOKEN` in both. Never put a value in a file, a commit or a chat.
4. **Run the jobs once**, in this order: `backend`, then `refresh`. `cf-check` says which secrets work, without showing any.

| Secret | What it is for |
|---|---|
| `CODE_TOKEN` | A fine-grained GitHub token for the two repositories only (Actions read and write, Contents read): the jobs fetch the code with it, and a push here starts them |
| `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, `ZOHO_REFRESH_TOKEN` | Reading Zoho, read-only |
| `MAIL_KEY` | The private key that opens the sealed sources and from which the data keys are worked out |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | Deploying the backend |
| `DASH_USERS` | The first logins, read once; after that people are managed on the Logins screen |
| `ASK_ANTHROPIC_API_KEY` | Ask Claude and Legal review |
| `ANTHROPIC_API_KEY` | The jobs that call Claude (with `ANTHROPIC_WORKSPACE_ID` when the key is not tied to one workspace) |
| `CLAUDE_CODE_OAUTH_TOKEN` | Optional: lets those jobs go on with a Claude plan when API credit runs out |
| `ZOHO_WRITE_CLIENT_ID`, `ZOHO_WRITE_CLIENT_SECRET`, `ZOHO_WRITE_REFRESH_TOKEN` | Optional: changes to Zoho from the dashboard, never a delete. Keep this apart from the read-only one |
| `REFRESH_GH_TOKEN` | Optional: lets the backend start the jobs on time and rebuild the site after a change. The same token as `CODE_TOKEN` |
| `TIMESTATION_API_KEY` | Optional: hours for the Accounting tab |
| `JIRA_EMAIL`, `JIRA_API_TOKEN` | Optional: Jira issues in each person's tasks |

The org is on Zoho's US data center. For another one, add the variables `ZOHO_ACCOUNTS_URL` and `ZOHO_API_DOMAIN`.

## Running it locally

```bash
export ZOHO_CLIENT_ID=... ZOHO_CLIENT_SECRET=... ZOHO_REFRESH_TOKEN=...
python3 scripts/fetch_zoho.py
python3 -m http.server --directory site 8000
node --test tests/*.test.mjs
```

The data files the fetch writes into `site/` are git-ignored. Never commit them.
