# Pharma CI Monitor (v2, increment 1)

A working competitive-intelligence monitor that runs on this PC. It needs no server and no install. **All data shown is real collected data.** The old rules demo with fictional data is kept separately in `v1-demo/`.

## Start
1. **Open the dashboard.** Double-click `index.html` (Edge or Chrome).
   - On first open it creates the **SCLC** profile.
   - It then collects from the official APIs: ClinicalTrials.gov, PubMed and openFDA.
2. **Collect company websites and news feeds.** Run this from this folder:
   ```
   powershell -ExecutionPolicy Bypass -File collector\collect.ps1
   ```
   Then press **Run now** in the dashboard (or reload the page) to import the results.
3. **Optional: run the collector automatically** every 6 hours (Windows Task Scheduler, your user account):
   ```
   powershell -ExecutionPolicy Bypass -File collector\schedule-task.ps1 -Hours 6
   ```
4. **After you change a profile or its sources,** go to Settings › Local collector › *Save to project folder*. The collector reads `config/profiles.json`.

## How it works
```
Profile (indication, synonyms, exclusions, sub-indications, keywords, Boolean searches, companies, assets, sources)
   │
   ├─ Browser (official APIs)
   │    ClinicalTrials.gov full records → snapshot history
   │    PubMed
   │    openFDA labels → label version history
   │
   └─ Local collector (PowerShell)
        Company newsrooms (HTML / page data file / sitemap)
        RSS: PR Newswire, EMA, Google News, BioPharma Dive
                │
                ▼
Relevance filter
  → entity & event extraction
  → duplicate clustering: the official source is listed first, other coverage underneath
  → verification (Primary confirmed / Secondary only / Conflicting / Unverified)
  → New vs previously reported
  → priority (score + event-type floor + mandatory overrides; analyst can override)
  → dashboard, reports and alert drafts
```

## What is stored where
| Where | What it holds |
|---|---|
| Browser database (IndexedDB) | Profiles, collected items, trial snapshots (never overwritten), label versions, comments, tags, overrides and saved views. Settings › Data can export and import it. |
| `data/collected.js` | The collector's output. It accumulates 180 days of items and records per-source status. |
| `config/profiles.json` | The source list the collector reads. |

## Rules the collector follows
- It identifies itself honestly (`CI-Monitor-Prototype/0.2`) and never pretends to be a browser.
- It checks robots.txt before every page.
- It waits between requests.
- It never bypasses HTTP 403 responses, logins, paywalls or CAPTCHAs. Those sources are shown as **Blocked**, with a suggested alternative such as an RSS feed, a press-release wire or manual entry.

## Known limits (increment 1)
- **Rule-based extraction.** Pattern matching, not AI; a Claude API step can replace `extract()` in `js/pipeline.js` once API use is approved.
- **Trial changes:** detected from the second ClinicalTrials.gov check onward. The first check stores the baseline.
- **Blocked sites:** some company sites refuse automated access (403). This is reported, not worked around.
- **Not built yet:**
  - earnings-call transcript analysis (increment 2)
  - Teams and automatic email sending (increment 3)

  Alerts and reports are currently produced as reviewable email drafts (`.eml`).
