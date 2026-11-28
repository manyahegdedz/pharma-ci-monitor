# Pharma CI Monitor

A competitive-intelligence monitor for pharma teams. It collects news, regulatory items and clinical-trial records for the indications you follow, rates them High / Medium / Low, writes short summaries and emails the important ones. **All data is real** – nothing is estimated; where a source gives no value the dashboard says so. (An old demo with fictional data is kept separately in `v1-demo/`.)

| Mode | What it is | Who uses it |
|---|---|---|
| **Shared** (recommended) | Hosted on Vercel; data in Supabase; collection and email run on a schedule on GitHub. Sign-in with work email and password; roles and per-indication access. | The team |
| **Local** | Open `index.html` on one PC. Data stays in that browser; a PowerShell collector fetches the websites. No sign-in. | One person, testing |

---

## What is in the dashboard

| Section | Purpose |
|---|---|
| **Dashboard** | Headline numbers for the selected indication with 12-week trends, activity by category, pipeline race. |
| **News & Alerts** | One row per development, official source first, press coverage merged underneath. Summary card: what happened, key findings, trial record changes, significance. Alert history and saved articles. |
| **Reports & Analytics** | Ready-made reports (Excel, PDF, email) and 12-month trends. |
| **Monitoring Setup** | One profile per indication: synonyms, companies, drugs, sources, email recipients, priority levels. Share an indication as viewer, editor or owner. |
| **Intelligence 360°** | Priority companies in depth (Bristol Myers Squibb, Boehringer Ingelheim, plus any added): company pages, drugs, trials, evidence, regulatory items, news, deals, graph, research assistant, reports. **Priority companies**, **Benchmarking** and **Threats & opportunities** cover the prototype's 30 indications against each company's named competitors. |
| **FIH Tracker** | First-in-Human oncology trials per quarter, classified with the team rulebook (`server/fih/RULEBOOK.md`): dashboard across quarters, FIH / NOT FIH / Not sure / Excluded, all trials, landscape, analyst decisions, Excel workbooks. |
| **Trials Intelligence** | Ask (plain-language questions, answered by rules – no AI model), Trial Explorer, Site Intelligence, Company Intelligence, Dashboard Builder, Saved Analyses. |
| **Settings** | Preferences, summary format, alert rules, scoring check, people (admins). |

A guided tour (the **?** button) walks through every section.

**Questions search all of ClinicalTrials.gov.** In Ask and in the Intelligence 360° research assistant, a question that names a disease, therapy area, company, drug, drug class or country is answered from a live ClinicalTrials.gov search for exactly that. Other questions use the watchlist data, and the answer says so.

---

## How it works

```
 Sources                    Scheduled jobs (GitHub)            Database            Users
 ─────────                  ───────────────────────            ────────            ─────
 ClinicalTrials.gov ─┐
 News feeds          ├──►  Collect + score  (every 3 h)  ──►                  ──►  Dashboard (Vercel)
 Company newsrooms   │     FIH tracker      (Mondays)    ──►   Supabase       ──►  Alert emails
 FDA labels ─────────┘                                                              (Power Automate → Outlook)
```

1. **Profiles** – each indication lists what to watch: names, companies, drugs, sources and who gets alerts.
2. **Collect** – every 3 hours a scheduled job reads the sources and stores new items in Supabase.
3. **Score** – rules classify each item (regulatory decision, pivotal readout, deal, trial stop…), merge duplicates and set High / Medium / Low with a reason.
4. **Alert** – High items go into an email queue; a Power Automate flow reads the private alerts feed and sends them from the team's Outlook.
5. **Explore** – the dashboard reads the database for the signed-in user. Trials Intelligence and the priority-company tabs also load trial data straight from ClinicalTrials.gov in the browser and keep it cached.

| Part | Where the code is |
|---|---|
| Dashboard | `index.html`, `css/`, `js/` (plain HTML/JS, no build step) |
| Collection and scoring | `server/run.mjs` → `js/pipeline.js`, `js/summary.js`, `js/brief.js` |
| FIH Tracker | `server/fih-run.mjs` → `server/fih/fihengine.js` |
| Trials Intelligence | `js/cti.js`, `js/ctiengine.js` |
| Intelligence 360° | `pi360/index.html`, `js/pi360live.js`, `js/pi360hub.js` |
| Email | `supabase/functions/alerts-feed` (setup: `supabase/README.md`, step 6a) |

---

## Deployment

1. **Supabase** – create the project and run `supabase/schema.sql`, then migrations `002`–`006` (step by step: `supabase/README.md`; IT notes: `supabase/IT-APPROVAL.md`).
2. **GitHub Actions** – repository secrets `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (server only).
3. **Vercel** – project linked to this repository; environment variables `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (the anon key, never the service key). `vercel.json` runs `scripts/netlify-build.mjs`, which publishes only the dashboard and writes the connection file at deploy time – keys never go into git.
4. **Branches** – work on a branch, merge into `main`; Vercel and the scheduled jobs follow `main`.

---

## Run it locally
1. **Open** `index.html` (Edge or Chrome). Without `config/supabase.js` it runs in local mode. To use the shared database, copy `config/supabase.example.js` to `config/supabase.js` and add the project URL and publishable key.
2. **Collect** (local mode): `powershell -ExecutionPolicy Bypass -File collector\collect.ps1`, then press **Run now**. Optional schedule: `collector\schedule-task.ps1 -Hours 6`.
3. **Preview** through any local web server, e.g. `http://localhost:8765/index.html`.

## Repository layout
| Path | Contents |
|---|---|
| `index.html`, `css/`, `js/` | The dashboard. |
| `pi360/` | Intelligence 360° page (shown in a frame). |
| `server/` | Scheduled jobs: collection and scoring, FIH Tracker engine, rulebook, seeds. |
| `supabase/` | Database schema, migrations, Edge Functions, setup guide. |
| `collector/` | Local PowerShell collector (local mode only). |
| `vercel.json`, `scripts/netlify-build.mjs` | Hosting build (`netlify.toml` kept for the old Netlify site). |
| `.github/workflows/` | `server-collection.yml` (every 3 h), `fih.yml` (Mondays). |
| `tests/` | Browser test pages. |
| `CONTEXT.md` | Detailed change notes. |

## Rules the collectors follow
- Honest identification, robots.txt respected, about one request per second per site.
- Never bypasses blocks, logins, paywalls or CAPTCHAs – such sources are shown as **Blocked**.
- Nothing is estimated: missing values are shown as not reported.

## Known limits
- Extraction, scoring and question answering are rule-based (no AI model).
- Trial changes are detected from the second ClinicalTrials.gov check onward.
- A very broad question (for example a whole therapy area with no other detail) loads at most 20,000 trials; the answer says when it is a partial set.
- Intelligence 360° company pages cover the priority companies' watchlist drugs; the priority-company tabs cover the prototype's 30 indications.
- China CTR / ChiCTR and some company sites are not open to plain requests and are reported as such.
