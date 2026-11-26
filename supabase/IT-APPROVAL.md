# Pharma CI Monitor – request for IT approval

**What it is.** An internal dashboard that watches public sources (ClinicalTrials.gov, PubMed, openFDA,
company press releases, trade news) for chosen indications, scores each development High / Medium / Low,
and emails High items to the analysts who follow that indication. Used for client competitive-intelligence
work only (official purpose).

**What we ask IT to approve**

1. Storing the dashboard's data in **Supabase** (hosted PostgreSQL), project region: *[fill in, e.g. Mumbai ap-south-1]*.
2. Running the scheduled collection in **GitHub Actions** on the team's private repository, with the database
   service key kept in GitHub's encrypted secrets.
3. One way to send alert emails from the server – **either**
   - a Microsoft 365 app registration with `Mail.Send`, restricted (application access policy) to one mailbox such as `ci-alerts@…`, **or**
   - a Resend account with one DNS record (SPF/DKIM) on a company sending domain.

## What data is stored

| Data | Contains personal data? | Sensitivity |
| --- | --- | --- |
| Collected news items, trial registry records, FDA labels | No – public information | Low |
| Indication profiles: names of diseases, drugs, companies to watch | No | Client-confidential (which topics a client follows) |
| Analyst notes, tags, priority overrides | No (free text by staff) | Internal |
| Accounts: work email, display name, role, last sign-in | Yes – staff work emails | Internal |
| Email queue: recipients, subject, body of alerts sent | Yes – staff work emails | Internal |
| Audit log: who changed which setting / profile / note, when | Staff user IDs | Internal |

Not stored: patient data (no PHI), customer personal data, passwords (Supabase Auth keeps only salted hashes),
payment data, API keys in the dashboard.

## Who can see what

- Only people an admin has put on the invite list **and** given an account can sign in. Self sign-up is off.
- Every table uses **Row Level Security** in the database: each person reads only the indications shared with
  them (viewer / editor / owner). Admins see all. The rules are enforced by the database, not only by the screens.
- Leavers are deactivated in one click (Settings › People); access stops immediately.
- Public reference data (news, trials, labels) is readable by all members.

## Keys and secrets

- The dashboard holds only the **publishable** key, which grants nothing without a signed-in, invited account.
- The service (secret) key and mail credentials exist only as Supabase **Edge Function secrets** and in the
  database **vault**; they are never in the code, the repository, the browser, chats or email.
- `config/supabase.js` (project address + publishable key) is excluded from git.

## Where things run

| Part | Runs on |
| --- | --- |
| Dashboard (HTML/JS) | Staff browsers; no installation |
| Database, sign-in, email sender | Supabase (managed cloud) |
| Collection, scoring, email queue (every 3 hours) | GitHub Actions (private repository), using the Supabase service key from GitHub's encrypted secret store; reads public feeds and the ClinicalTrials.gov, PubMed and openFDA APIs; logs show counts only, no email addresses or article text |
| Optional website collector | A staff PC, reading public pages; respects robots.txt and never bypasses blocks |

## Open points for IT

- Approve the Supabase region and the data classification above (client-confidential topics, staff emails).
- Choose the mail route (Microsoft 365 app registration recommended) and provide the credentials directly
  into Supabase › Edge Functions › Secrets.
- Optional: single sign-on with Microsoft (Entra ID) instead of passwords – supported by Supabase Auth.
- Backups: Supabase free plan keeps none to restore from; the paid plan has daily backups. The dashboard also
  exports a full backup file (Settings › Data).

Technical detail: `supabase/schema.sql`, `supabase/002_indication_access.sql`, `supabase/003_mail_sender.sql`,
`supabase/functions/send-mail/index.ts`, `supabase/README.md`.
