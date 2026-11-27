# Pharma CI Monitor

A competitive-intelligence monitor for pharma teams. It collects news, regulatory items and clinical-trial records for the indications you follow, scores them (High / Medium / Low), writes short summaries and sends alert emails. **All data shown is real collected data** – nothing is estimated or invented; where a source gives no value the dashboard says so. (The old rules demo with fictional data is kept separately in `v1-demo/`.)

It runs in two ways:

| Mode | What it is | Who uses it |
|---|---|---|
| **Shared database** (recommended) | The dashboard is published on Netlify; data lives in Supabase; collection, scoring and email run on GitHub Actions every 3 hours. Sign-in with an emailed 6-digit code, invite list, roles and per-indication access. | The team |
| **Local** | Open `index.html` on one PC. Data stays in that browser (IndexedDB); a PowerShell collector fetches the websites. No sign-in. | One person, testing |

---

## What is in the dashboard

| Section | Purpose |
|---|---|
| **Dashboard** | Headline numbers for the selected indication with 12-week trends, activity by category, pipeline race. |
| **News & Alerts** | One row per development, official source first and press coverage merged underneath. *Show summary* gives a short card: What happened? (always one complete sentence), key findings, trial record updates (version against version), significance. Alert history and saved articles. |
| **Reports & Analytics** | Ready-made reports (Excel, PDF, email) and 12-month trends. |
| **Intelligence 360°** | Bristol Myers Squibb and Boehringer Ingelheim in depth (plus any company added under Priority companies): company pages, drugs, trials, evidence, regulatory items, news, deals, graph, assistant, reports. Tabs **Priority companies** (therapeutic-area landscape, activity signal, upcoming milestones, competitor activity), **Benchmarking** and **Threats & opportunities** (rule-based radar) cover all 30 indications of the prototype in 12 therapeutic areas, against each company's named competitors – independent of the watchlist and the indication selector. |
| **FIH Tracker** | First-in-Human oncology trials per quarter, classified with the team rulebook (`server/fih/RULEBOOK.md`): Dashboard across quarters, FIH / NOT FIH / Not sure / Excluded, All trials, Landscape. Analyst decisions, screening criteria, CSV / Excel exports and workbooks (full quarter, FIH only, cumulative tracker with in-place update, landscape). |
| **Trials Intelligence** | Every interventional ClinicalTrials.gov trial for the watchlist indications: Ask (plain-language questions turned into filters by rules, no AI model), Trial Explorer, Site Intelligence, Company Intelligence, Dashboard Builder, Saved Analyses. |
| **Monitoring Setup** | Indications (profiles): synonyms, companies, drugs, sources, email recipients, priority levels (High / Medium / Low per profile). Share an indication as viewer, editor or owner. |
| **Settings** | General preferences, Summary format, Alert rules, Scoring check, People (admins: invite, roles, deactivate). |

A guided tour (the **?** button) walks through every section.

---

## Technical workflow

### 1. Big picture
```
                       ┌──────────────────────── Sources ────────────────────────┐
                       │ ClinicalTrials.gov API v2 · PubMed · openFDA labels      │
                       │ Company newsrooms (HTML / sitemap) · RSS (EMA, wires,     │
                       │ Google News, trade press) · EU CTIS · Google/Bing News    │
                       └───────────────┬─────────────────────────┬────────────────┘
                                       │                         │
         every 3 h (GitHub Actions)    │                         │  Mondays (GitHub Actions)
   .github/workflows/server-collection.yml                .github/workflows/fih.yml
      node server/run.mjs                                    node server/fih-run.mjs
      (runs the dashboard's own js/*.js                      (server/fih/fihengine.js)
       with a stand-in for the page)                                 │
                                       │                             │
                                       ▼                             ▼
                        ┌───────────────── Supabase (Postgres) ─────────────────┐
                        │ records (every store: profiles, events, trials, meta)  │
                        │ profile_access · app_users · allowed_emails            │
                        │ mail_outbox (held / queued / sent) · audit_log         │
                        │ Row Level Security per member and per indication       │
                        └──────────────┬─────────────────────────┬──────────────┘
                                       │                         │
                     Edge Function send-mail                     │  read / write as the signed-in user
                     (queued alert emails)                       ▼
                                       │          Dashboard (Netlify: index.html + css/ + js/ + pi360/)
                                       ▼          sign-in by emailed code · roles · per-indication access
                                  Recipients
```

### 2. Collection → alert (per indication, per item)
```
Profile (indication, synonyms, exclusions, keywords, Boolean searches, companies, drugs, sources, recipients)
   │
   ├─ Official APIs: ClinicalTrials.gov full records → snapshot history (never overwritten)
   │                 PubMed · openFDA labels → label version history
   └─ Websites and feeds: company newsrooms, RSS (robots.txt respected, one request at a time, honest user agent)
        │
        ▼
 js/pipeline.js
   relevance filter → entity & event extraction (rule-based) → duplicate clustering (official source first)
   → verification (Primary confirmed / Secondary only / Conflicting / Unverified) → new vs previously reported
   → priority: score + event-type floor + mandatory overrides; per-profile High/Medium/Low levels (js/tiers.js)
        │
        ▼
 summaries (js/summary.js, js/brief.js) → News & Alerts, Reports, Intelligence 360°
 High items → alert email (mail_outbox → send-mail; or Outlook on a PC in local mode)
 Trial records: each new version is compared with the previous one (js/trialcompare.js, js/engine.js diffTrialRecords)
```

### 3. Module workflows
| Module | Data flow |
|---|---|
| **Intelligence 360°** | `pi360/index.html` runs in a frame. Before it starts, `js/pi360live.js` builds its dataset from the monitor (priority companies only: BMS, BI and added ones; their watchlist drugs, trials, news, regulatory items, deals). When the dashboard is opened from a folder (`file://`) the frame asks for the data by message. **Priority companies / Benchmarking / Threats & opportunities** (`js/pi360hub.js`) load their own ClinicalTrials.gov dataset in the browser: every interventional study by the priority companies and their named competitors in the prototype's 30 indications (`PI_IND`; competitors `PI_COMPETITORS` – BMS: Merck, Roche/Genentech, Janssen, Pfizer, AbbVie, Gilead, AstraZeneca, Sanofi, Novartis; BI: Lilly, Novo Nordisk, AstraZeneca, Amgen, Bayer, Roche/Genentech, Novartis, Merck). Each trial is assigned to the first prototype indication its conditions name; multiple myeloma is split into RRMM / NDMM from the trial text ("line not stated" otherwise). Cached in IndexedDB (`pi-dataset`, trial records only, no site records) and refreshed daily; the first load takes about 30 seconds. News, approvals and deals come from the monitor. Added companies: meta `pi-priority` (checked against ClinicalTrials.gov, then included in the next load; competitors from pipeline overlap). |
| **FIH Tracker** | `server/fih-run.mjs` (Mondays, current quarter to date; the quarter that just ended is re-run once in full) → `server/fih/fihengine.js`: screen ClinicalTrials.gov → assess industry trials and every investigational drug name → news check → single-study check → rulebook (exclusions, identity, group companies, asset memory, EU CTIS, team rules P1–P4) → reviewed audit decisions (`server/fih/seed/audit_2026_Q3.json`) → analyst decisions (meta `fih-overrides`, applied at once in the browser). Results: meta `fih-<year>-<Q>` and `fih-index`. Landscape rows: `server/fih/seed/landscape_<Y>_<Q>.json`, edits in meta `fih-land-<Y>-<Q>`. Rules for landscape research: `server/fih/PART2_RULES.md`. |
| **Trials Intelligence** | `js/cti.js` + `js/ctiengine.js` load every interventional ClinicalTrials.gov study for the watchlist indications in the browser (first time a minute or two, then refreshed daily) and aggregate trials, sites and sponsors. |
| **Email** | Alerts are written to `mail_outbox`; the `send-mail` Edge Function sends queued ones (or Outlook on a PC sends "held" ones and they are marked sent). |

### 4. Deployment
1. **Supabase** – create the project and run `supabase/schema.sql`, then `002`–`006` in the SQL editor (step-by-step: `supabase/README.md`, IT notes: `supabase/IT-APPROVAL.md`).
2. **GitHub Actions** – repository secrets `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (server side only). Scheduled runs use the workflow files on `main`.
3. **Netlify** – site linked to this repository; environment variables `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (the public anon key, never the service key). `scripts/netlify-build.mjs` copies only the dashboard files into `dist/` and writes `config/supabase.js` at deploy time – keys never go into git.
4. Branches: work on a feature branch, merge into `main`; Netlify and the scheduled workflows follow `main`.

---

## Run it locally
1. **Open the dashboard:** double-click `index.html` (Edge or Chrome). Without `config/supabase.js` it runs in local mode – no sign-in, data in this browser. To use the shared database locally, copy `config/supabase.example.js` to `config/supabase.js` and fill in the project URL and the publishable key.
2. **Collect company websites and feeds** (local mode):
   ```
   powershell -ExecutionPolicy Bypass -File collector\collect.ps1
   ```
   then press **Run now** (or reload). Optional schedule every 6 hours: `collector\schedule-task.ps1 -Hours 6`. The top-bar **Run collector** button starts the scheduled task when `collector\schedule-requests.ps1` has been set up.
3. **Preview through a local web server** (optional, closer to the published site): serve this folder on any port, e.g. `http://localhost:8765/index.html`.

## Repository layout
| Path | Contents |
|---|---|
| `index.html`, `css/`, `js/` | The dashboard (plain HTML/JS, no build step). |
| `pi360/` | Intelligence 360° page (shown in a frame). |
| `collector/` | Local PowerShell collector and Windows task scripts. |
| `server/` | Server runs for GitHub Actions: `run.mjs` (collection, scoring, email queue), `fih-run.mjs` + `fih/` (FIH Tracker engine, rulebook, seeds). |
| `supabase/` | Database schema, migrations `002`–`006`, Edge Functions (`send-mail`, `alerts-feed`), setup guide. |
| `scripts/netlify-build.mjs`, `netlify.toml` | Netlify build. |
| `.github/workflows/` | `server-collection.yml` (every 3 h), `fih.yml` (Mondays). |
| `tests/` | Browser test harnesses (`cloud-harness.html`, `server-harness.html`). |
| `CONTEXT.md` | Detailed change notes per feature. |

## Rules the collectors follow
- Honest identification, robots.txt checked, waits between requests (about one per second per site).
- Never bypasses HTTP 403 responses, logins, paywalls or CAPTCHAs – those sources are shown as **Blocked** with a suggested alternative.
- Nothing is estimated: missing values are shown as not reported / not disclosed.

## Known limits
- Extraction and scoring are rule-based (no AI model).
- Trial changes are detected from the second ClinicalTrials.gov check onward; the first check stores the baseline.
- China CTR / ChiCTR and some company sites are not open to plain requests and are reported as such.
- Intelligence 360° company pages cover the priority companies' watchlist drugs; add drugs to a monitoring profile to see more. The Priority companies, Benchmarking and Threats & opportunities tabs cover the prototype's 30 indications from ClinicalTrials.gov.
- The prototype's "Cell Therapy" and "Protein Degradation" areas group programmes by technology; their indications are covered under the disease areas.
