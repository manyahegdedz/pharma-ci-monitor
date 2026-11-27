# Connecting Pharma CI Monitor to a database (Supabase)

With a database, everything the dashboard stores – profiles, news, trials, notes, alerts, settings
and every email – lives in one place that the whole team signs in to, instead of in one browser.
Nothing has to be installed on any PC.

> Before putting real company data in: confirm with your manager or IT that this service may be used
> for it (company rule: official purpose only; recipients' email addresses are personal data).

## 1. Create the project (about 5 minutes)

1. Go to https://supabase.com, sign up with your work account and create a **New project**.
   - Region: the one closest to the team (e.g. *Mumbai (ap-south-1)*).
   - Database password: generate one and keep it in your password manager. The dashboard never needs it.
2. Wait until the project says it is ready.

## 2. Create the tables

1. In the project: **SQL Editor › New query**.
2. Open `supabase/schema.sql` from this folder, copy everything, paste it in, and press **Run**.
3. At the bottom of the file there is a commented line for the first admin. In a new query, run it
   with **your own work address** (lower case):
   ```sql
   insert into public.allowed_emails (email, role) values ('your.name@yourcompany.com', 'admin')
   on conflict (email) do update set role = 'admin';
   ```
   Add colleagues the same way with role `'analyst'`.

## 3. Accounts (email + password)

The free plan does not let you edit sign-in emails without your own mail server, so people sign in
with an email and password that the admin creates – no emails are sent.

1. **Authentication › Sign In / Providers**: keep **Email** enabled and turn **Allow new users to sign up**
   **off** (only accounts you create can sign in).
2. **Authentication › Users › Add user › Create new user**: enter the person's work email and a
   password, and tick **Auto Confirm User**. Give them the password in person or by phone, not by email.
3. The same address must be on the invite list (`allowed_emails`, step 2) – otherwise they can sign in
   but see nothing.
4. Forgotten password: the admin sets a new one under **Authentication › Users** (⋯ › Reset / update password).

## 4. Connect the dashboard

1. In **Project Settings › API** copy the **Project URL** and the **anon / publishable** key.
   Do **not** copy the `service_role` / secret key – it must never be in the dashboard.
2. In the `config` folder, copy `supabase.example.js` to `supabase.js` and put the two values in.
   `config/supabase.js` is git-ignored, so it never goes to GitHub. Don't paste keys into chats or emails.
3. Reload the dashboard. It shows a **Sign in** screen; enter your work email and password.
4. First time only: the database is empty, so the dashboard offers to **copy this browser's data** into it.

To go back to browser-only storage, delete `config/supabase.js` and reload.

## 5. Access per indication (sharing)

Run `supabase/002_indication_access.sql` once in the **SQL Editor** (after `schema.sql`; safe to run again).
From then on each person only sees the indications shared with them:

| Access | Can |
| --- | --- |
| Viewer | See the indication, its news and its alerts |
| Editor | Also change its settings and pause or resume it |
| Owner | Also share it with others and delete it |
| Admin (role) | Everything, on every indication |

- **Global Monitoring** is visible to everyone; only admins change it.
- Whoever creates a new indication becomes its owner. When the file is first run, the first admin
  becomes the owner of every existing indication.
- To share: **Monitoring setup › Profiles ›** ⋯ on the indication card **› Share…**, and pick the access
  level for each person. A change applies the next time they open the dashboard.
- Only people who already have an account appear there. To add someone, an admin puts their address
  on the invite list (step 2) and creates their account (step 3).
- The database enforces these rules, not only the screens. Shared reference data – collected news
  items, trial registry records and FDA labels – stays readable by all members, because it is public
  information that is matched to indications inside the dashboard. Shared settings (categories,
  scoring, the collector) are also common to all members.

**Shared vs personal settings** – run `supabase/005_faster_reads.sql`, then `supabase/006_admin_settings.sql`.
Alert rules, Summary settings, the server collection switch and the SEC contact apply to everyone, so only
admins can change them (others see them read-only). Restoring a backup or deleting collected data (Settings › Data)
is admin-only too. Theme, default scope, date range and the last-used indication are saved per person.

## What is stored where

| Table | Holds |
| --- | --- |
| `records` | Every dashboard store (profiles, raw items, trials, snapshots, labels, notes, views, runs, settings, earnings, alerts) – one row per record |
| `mail_outbox` | Every email: recipients, subject, body, status (`held` → sent by Outlook on a PC, `queued` → for the server sender, `sent`, `failed`, `cancelled`) |
| `app_users`, `allowed_emails` | Who may sign in, and who is admin |
| `profile_access` | Which indication is shared with whom: viewer, editor or owner |
| `audit_log` | Who changed which setting, profile, note or alert, and when |

Access is enforced by the database itself (Row Level Security): only invited, signed-in people can
read or write; only admins manage invitations; only the server-side sender can mark emails as sent
from the queue.

## 6a. Email from your own Outlook with Power Automate (simplest: no IT, no PC)

The database publishes waiting High alert emails as a private feed; a Power Automate flow in your own
Microsoft 365 sends each one **from your mailbox** to the indication's recipients. Use this **or** 6 below, not both.

**a. Deploy the feed** – Supabase › **Edge Functions › Deploy a new function › Via editor**, name `alerts-feed`,
paste `supabase/functions/alerts-feed/index.ts`, Deploy. In its settings turn **Verify JWT** off.

**b. Secret** – **Edge Functions › Secrets**: `FEED_TOKEN` = a long random text (40+ characters, from a password generator).

**c. Your feed link** (keep it private – it shows the waiting alerts):
`https://<your-project>.supabase.co/functions/v1/alerts-feed?token=<FEED_TOKEN>` – open it once in a browser:
you should see a page of XML (an empty list is fine).

**d. The flow** – make.powerautomate.com › **Create › Automated cloud flow**:
1. Trigger: **RSS – When a feed item is published**. *The RSS feed URL*: your feed link. *Chosen property*: PublishDate.
2. Action: **Office 365 Outlook – Send an email (V2)**:
   - **To**: paste `@{triggerBody()?['id']}` and press Enter (the feed puts the recipients, separated by `;`, in the item ID)
   - **Subject**: dynamic content **Feed title**
   - **Body**: click `</>` (code view) and insert dynamic content **Feed summary**
3. **Save**. Power Automate checks the feed every few minutes; each new alert is emailed once.

Each email then goes from your mailbox to everyone on that indication's list, and is in your Sent Items.
An email that waited more than 48 hours is not sent. After 2 hours an email shows as `sent` in `mail_outbox`
with the note "handed to Power Automate" – the flow's **Run history** shows the actual sending.

## 6. Sending email from the server (no PC needed for sending)

A small program on Supabase (`supabase/functions/send-mail`) delivers the emails the dashboard queues,
every 5 minutes. It needs a mail service – **ask IT which one** (company rule: official purpose only):

| Option | Who sets it up | Notes |
| --- | --- | --- |
| **Microsoft 365 (Graph)** – recommended | IT: an app registration with *Mail.Send*, limited to one mailbox (e.g. `ci-alerts@…`) | Mail comes from a company mailbox; nothing new to approve beyond the app |
| **Resend** | You, plus IT for one DNS record on the company domain | Free up to 3,000 emails a month; until the domain is verified it only sends to your own address |

**a. Deploy the function** – Supabase › **Edge Functions › Deploy a new function › Via editor**.
Name it `send-mail`, paste the whole of `supabase/functions/send-mail/index.ts`, and deploy.
In the function's **Details / Settings**, turn **Verify JWT** off (the function checks its own secret instead).

**b. Add the secrets** – **Edge Functions › Secrets** (type them there, never in chats or files):

| Name | Value |
| --- | --- |
| `MAIL_CRON_SECRET` | a long random text, e.g. from your password manager's generator |
| `MAIL_PROVIDER` | `graph` or `resend` |
| `MAIL_FROM` | the sender address |
| `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_CLIENT_SECRET` | from IT (Graph only) |
| `RESEND_API_KEY` | from resend.com (Resend only) |

**c. Schedule it** – open `supabase/003_mail_sender.sql`, paste it in the **SQL Editor**, replace
`YOUR-PROJECT-URL` and `YOUR-CRON-SECRET` there (same secret as in b.), and run. Don't save the file with the values.

**d. Switch the dashboard over** – **Settings › General › Email alerts › Sent by: The database server**,
then **Send a test email to me**. Within 5 minutes the line above the button shows it as sent, or the error.

**Emails older than 48 hours are not sent.** Alerts queued before the sender was set up (or while it was down)
are marked `cancelled` with the note "expired", so nobody receives a burst of old alerts.

**If an email is stuck in "sending"** (the sender stopped mid-run – rare): check it was not received, then run
`update public.mail_outbox set status = 'queued' where status = 'sending';` It is never retried automatically,
so nobody gets the same alert twice.

Collection and scoring without a PC: step 7.

## 7. Collection and scoring on the server (no PC needed)

Every 3 hours a GitHub Actions job (`.github/workflows/server-collection.yml`) runs the dashboard's own
collection, scoring and email rules against the database (`server/run.mjs` → `server/serverrun.js`):

- **RSS / Atom feeds** of every active indication – news sites, regulators, wires, Google News queries,
  company feeds – each at its own frequency;
- **ClinicalTrials.gov, PubMed and openFDA** for each indication when it is due;
- scoring, the alert log, and **High alert emails** – held for Outlook or queued for the server sender (step 6),
  as set in Settings › General › Email alerts.

Company newsroom pages without a feed and SEC filings are still read by the PC collector, when it runs.

**a. Database** – run `supabase/004_server_collection.sql` in the **SQL Editor** (lets the server number new records).

**b. GitHub secrets** – on github.com, the repository › **Settings › Secrets and variables › Actions › New repository secret**:

| Name | Value |
| --- | --- |
| `SUPABASE_URL` | the Project URL (as in `config/supabase.js`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase › **Project Settings › API keys** › the **secret / service_role** key |

The secret key can read and change everything, so it goes **only** into GitHub's secret store – never into a file,
the dashboard, a chat or an email. GitHub never shows it again and keeps it out of the run logs.

**c. Turn it on** – scheduled runs only start from the `main` branch: merge this branch into `main`. Then
**Actions › Server collection › Run workflow** (tick *Collect everything now* the first time) and open the run to
check its log. Settings › General shows the last server run; untick **Server collection** there to pause it.

GitHub's free plan for private repositories includes 2,000 minutes a month; a run takes 1–4 minutes, so a run
every 3 hours uses about 500–1,000. The schedule time is UTC (GitHub may start scheduled runs a few minutes late).

**Check the test page** `tests/server-harness.html` (open it through the local preview): it runs the server code
in the browser against a stand-in database and test feeds.

## 8. FIH Tracker (First-in-Human oncology trials)

The dashboard's **FIH Tracker** tab shows, per quarter, which newly started oncology trials are the first human
study of their drug (FIH, NOT FIH, Not sure, Excluded), with the reasons and sources, following the team rulebook
(`server/fih/RULEBOOK.md`). The engine (`server/fih/fihengine.js`) runs on GitHub (`.github/workflows/fih.yml`):

- **Every Monday** for the current quarter to date; **any quarter on demand**: Actions › **FIH tracker** › Run workflow
  (year and quarter, or empty for the current one). A full quarter takes 30–60 minutes.
- Same GitHub secrets as server collection (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`); nothing else to set up.
- Sources: ClinicalTrials.gov (screen + earlier-study searches under every name), EU CTIS, Google/Bing News.
  China registries and AdisInsight are not reachable automatically (shown as Not open / pending analyst check).
- **Analyst decisions**: in the tab, open a trial › *Analyst decision*. They apply for everyone at once, are kept in
  every later run, and the drug names are remembered for later quarters. When the tool's own finding differs from a
  decision, the trial is flagged "Tool disagrees" for review – the decision stays.
- The team's earlier decisions (`server/fih/seed/overrides.json`, 99) and the drug-identity list (aliases, group
  companies; `server/fih/seed/identity.json`) are loaded into the database on the first run.
