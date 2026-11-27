# Pharma CI Monitor – request for IT approval

**What it is.** An internal dashboard that watches public sources (ClinicalTrials.gov, PubMed, openFDA,
company press releases, trade news) for chosen indications, scores each development High / Medium / Low,
and emails High items to the analysts who follow that indication. Used for client competitive-intelligence
work only (official purpose).

**What we ask IT to approve**

1. Storing the dashboard's data in **Supabase** (hosted PostgreSQL), project region: *[fill in, e.g. Mumbai ap-south-1]*.
2. Running the scheduled collection in **GitHub Actions** on the team's private repository, with the database
   service key kept in GitHub's encrypted secrets.
3. Hosting the dashboard's static files (HTML/JS, no data) on **Netlify**, behind the dashboard's own sign-in.
4. Sending High alert emails with a **Power Automate** flow in a staff member's own Microsoft 365 account
   (standard RSS and Outlook connectors; no app registration or admin consent needed). The flow reads a
   private feed of waiting alert emails from Supabase (secret link) and sends each one from that person's mailbox.
   Later option: move the flow to a shared team mailbox, so alerts do not depend on one person's account.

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
- The service (secret) key exists only in Supabase and GitHub's encrypted secrets; the alert-feed token only in
  Supabase's secrets and the Power Automate flow. None is in the code, the repository, the browser, chats or email.
- Email goes through Microsoft 365 (Power Automate, Outlook): no mail password or mail credentials are stored anywhere.
- `config/supabase.js` (project address + publishable key) is excluded from git.

## Where things run

| Part | Runs on |
| --- | --- |
| Dashboard (HTML/JS) | Netlify (static files only) → staff browsers; no installation |
| Database, sign-in, private alert feed | Supabase (managed cloud) |
| Sending alert emails | Power Automate (Microsoft 365), from the flow owner's Outlook |
| Collection, scoring, email queue (every 3 hours) | GitHub Actions (private repository), using the Supabase service key from GitHub's encrypted secret store; reads public feeds and the ClinicalTrials.gov, PubMed and openFDA APIs; logs show counts only, no email addresses or article text |
| Optional website collector | A staff PC, reading public pages; respects robots.txt and never bypasses blocks |

## Open points for IT

- Approve the Supabase region and the data classification above (client-confidential topics, staff emails).
- Confirm that sending alerts with Power Automate from a staff mailbox is acceptable, or provide a shared
  mailbox for the flow.
- Optional: single sign-on with Microsoft (Entra ID) instead of passwords – supported by Supabase Auth; needs
  one app registration for sign-in only.
- Backups: Supabase free plan keeps none to restore from; the paid plan has daily backups. The dashboard also
  exports a full backup file (Settings › Data).

Technical detail: `supabase/schema.sql`, `supabase/002_indication_access.sql` … `006_admin_settings.sql`,
`supabase/functions/alerts-feed/index.ts`, `server/`, `.github/workflows/server-collection.yml`, `supabase/README.md`.
(`supabase/functions/send-mail` and `003_mail_sender.sql` are an unused alternative for a mail service.)
