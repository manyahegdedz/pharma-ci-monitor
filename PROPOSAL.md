# Pharma CI Monitor: dashboard proposal (v2)

Status: **proposal for approval**. Nothing in this document has been built yet.
Constraint carried over: **no server**. The dashboard opens from local files.

---

## 1. What can genuinely be collected without a server

Each source was tested on 18 Nov 2026. A browser page can only read a site that allows it (CORS).

| Source | Real collection from the page? | Use |
|---|---|---|
| ClinicalTrials.gov API v2 | ✅ Yes | Trials, full records, snapshots, change history |
| openFDA (drugs@FDA, enforcement/recalls, labels) | ✅ Yes | Approvals, label changes, recalls |
| PubMed E-utilities | ✅ Yes | Publications |
| SEC EDGAR (company filings JSON) | ✅ Yes | 8-K / 6-K earnings releases, deal filings (US-listed companies) |
| BioPharma Dive RSS | ✅ Yes | Secondary news |
| Company newsrooms / IR pages | ❌ Blocked in browser | Needs local collector (option B) or manual add |
| PR Newswire, Business Wire, Google News RSS | ❌ Blocked in browser | Needs local collector |
| EMA, FDA press RSS | ❌ Blocked / moved | Needs local collector |
| Fierce Biotech, Endpoints | ❌ Blocked / paywalled | Needs licence + collector |
| Earnings call transcripts | ❌ No free official API | Paste or upload (PDF/text), or link from the IR page |

**Two ways to cover the blocked sources (decision needed):**
- **A. Browser only:** real collection from the ✅ sources. For ❌ sources, users paste a URL or text with a "Add item manually" button, and it goes through the same pipeline.
- **B. Browser + small local collector (recommended):** a PowerShell script (already on every Windows PC, nothing to install) runs via Windows Task Scheduler every 4 h. It fetches the ❌ RSS feeds and newsroom pages and writes `collected/feed-data.js`, which the dashboard loads on open. This is still not a server: there are no open ports and nothing hosted. The same script can later send Outlook or Teams alerts.

---

## 2. Navigation structure

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Pharma CI Monitor   [Profile: NSCLC competitive set ▾]   [🔍 search all history…]  [Run now ⟳] │
├───────────────┬──────────────────────────────────────────────────────────────┤
│ 1 Overview    │  Global filter bar (sticky, applies to every section):        │
│ 2 News        │  [Date ▾][Company ▾][Asset ▾][Indication ▾][TA ▾][Phase ▾]    │
│ 3 Trials      │  [Event type ▾][Priority ▾][New vs previously reported ▾]     │
│ 4 Readouts    │  [Save view ★]  Saved: "Weekly KRAS", "EU regulatory"          │
│ 5 Regulatory  ├──────────────────────────────────────────────────────────────┤
│ 6 BD & deals  │                                                              │
│ 7 Earnings    │                    section content                            │
│ 8 Companies   │                                                              │
│ 9 Assets      │                                                              │
│10 Review (3)  │                                                              │
│11 Reports     │                                                              │
│12 Settings    │                                                              │
└───────────────┴──────────────────────────────────────────────────────────────┘
```
- The **profile switcher** scopes everything to one project's universe. "All profiles" is also available.
- Sections 4, 5 and 6 are **filtered views of the same event table** (by event category), so there is one data model rather than three.
- Clicking any **company or asset name**, anywhere, opens its intelligence view (sections 8 and 9).
- Clicking any **row** opens a right-hand detail drawer, so the table stays visible.

---

## 3. Key screens (wireframes)

### 3.1 Create Monitoring Profile (wizard, editable later in Settings)
```
Step 1 Basics   2 Therapy areas   3 Indications   4 Companies & assets   5 Keywords   6 Sources   7 Alerts
──────────────────────────────────────────────────────────────────────────────
Step 3 – Indications
  [Non-small cell lung cancer ×]  [+ add]
     synonyms: NSCLC; non-small cell lung carcinoma  [+]
     subtypes/biomarkers: KRAS G12C; EGFR; ALK          [+]
     ☑ track news   ☑ track ClinicalTrials.gov (auto query: condition = NSCLC + synonyms)

Step 5 – Keywords (Boolean)
  Name: KRAS programmes
  Query: ("KRAS G12C" OR sotorasib-class OR "G12C inhibitor") AND (NSCLC OR "lung cancer") NOT preclinical
  [✓ valid syntax]  [Test on last 30 days → 14 matches]   [Save list]

Step 6 – Sources
  ┌──────────────────────────────┬──────────┬────────────────┬────────┬──────┐
  │ Source / URL                 │ Type     │ Method (auto)  │ Check  │ On   │
  ├──────────────────────────────┼──────────┼────────────────┼────────┼──────┤
  │ ClinicalTrials.gov (auto)    │ Primary  │ API            │ ✅ OK  │ ☑    │
  │ openFDA – sponsor "X"        │ Primary  │ API            │ ✅ OK  │ ☑    │
  │ https://x.com/newsroom       │ Primary  │ HTML – needs   │ ⚠ via  │ ☑    │
  │                              │          │ collector      │ collector│    │
  │ https://y.com/feed.xml       │ Second.  │ RSS            │ ❌ 404 │ ☐    │
  └──────────────────────────────┴──────────┴────────────────┴────────┴──────┘
  [+ Add URL]  → auto-detects RSS/API/HTML, tests reachability, suggests type
```

### 3.2 Overview
```
[Total updates 24h] [Critical] [High] [Companies monitored] [Assets tracked] [Trial records changed]
┌ Latest critical & high (table, not cards) ───────────────────────────────────┐
│ Pri │ Event │ Company │ Asset │ What changed │ New/Prev. reported │ Verif. │
└──────────────────────────────────────────────────────────────────────────────┘
┌ Activity by company (bars) ┐ ┌ Activity by event type (bars) ┐ ┌ Needs review (n) ┐
```

### 3.3 News / Readouts / Regulatory / BD (shared table layout)
```
Pri │ Score │ Headline + tags[New|Prev. reported|Duplicate×2] │ Company │ Asset │ Indication │ Event type │ Event date │ Published │ Verif. │ ☐
───────────────────────────────────────────────────────────────── row click → drawer:
  Facts (from source) · Interpretation (labelled) · What changed (prev → new)
  Why this priority (score breakdown + rule/override) · Sources (primary / coverage)
  History of this event (earlier reports of the same thing) · Comments & tags · Override
[☐ select rows] → [Export Excel] [Export PDF] [Add to report]
```
BD view adds deal columns: partner, deal type, upfront, total value, territory and royalties. Each is "Not reported" when not disclosed.

### 3.4 Earnings Calls (dedicated module)
```
Company: [Northbridge ▾]   FY: [2026 ▾]
Quarter timeline:   Q1 ●──── Q2 ●──── Q3 ●──── Q4 ○ (expected late Jan, unconfirmed)
Documents per quarter: Earnings release (SEC 8-K, auto) · Presentation (link) · Transcript (paste/upload)

Tabs:  Summary │ Statements │ Quarter-on-quarter │ Asset commentary
QoQ comparison:
  Milestone / item            │ Q2 said                 │ Q3 says                │ Change
  NB-214 1L Ph3 topline       │ Guidance: "H2 2026"     │ Achieved: reported Nov │ ✅ Achieved
  HLX-07 filing               │ Guidance: "2027"        │ Guidance: "H2 2027"    │ ⚠ Narrowed/later
  Program X                   │ Mentioned               │ Not mentioned          │ ❔ Not mentioned (NOT = discontinued)
Statement types are always labelled: [Guidance] [Achieved] [Analyst expectation] [Commentary]
Every statement shows the excerpt + document + page/timestamp.
```

### 3.5 Company and asset intelligence view
```
Asset: NB-214 (KRAS G12C, small molecule) · Company: Northbridge · Aliases: …
Current status by indication:  NSCLC 2L – Filed (EU, CHMP+) · NSCLC 1L – Ph3 positive topline
Timeline ─●─────●──────●────────●──── (events, trial changes, earnings statements, filings)
Tables: Trials (live from registry) · Events · Earnings commentary · Sources
```

### 3.6 Analyst Review
A queue of Secondary only, Conflicting and Unverified events, low-confidence extractions, failed sources, and earnings items where the extraction is uncertain. Each item gets one of these actions: **Confirm with primary source (URL)** · **Mark conflicting** · **Override priority** · **Dismiss with reason**.

### 3.7 Reports
Reports come in three types: Daily digest, Weekly report, and Quarterly report (by therapy area or company).

How a report is built:
1. Generated from the current filters or saved view.
2. Previewed in the page.
3. Exported as Excel (.xlsx) or PDF (browser print), or downloaded as an email draft (.eml).

---

## 4. Database design

**Storage now:** IndexedDB inside the browser, which is local, needs no server and persists between sessions. Export and import of the whole database as one JSON file covers backup and sharing. The object stores below map one-to-one to future SQLite tables.

| Table | Key fields |
|---|---|
| `profiles` | id, name, description, therapy_areas[], indication_ids[], company_ids[], asset_ids[], keyword_set_ids[], source_ids[], alert_prefs, scoring_config, created, updated |
| `keyword_sets` | id, profile_id, name, boolean_query, synonyms[], aliases[], updated |
| `indications` | id, name, synonyms[], therapy_area, subtypes[], biomarkers[] |
| `companies` | id, name, aliases[], parent, newsroom_url, ir_url, sec_cik, therapy_areas[] |
| `assets` | id, name, aliases[], company_id, target, modality, indication_ids[], highest_phase, partners[] |
| `sources` | id, name, url, source_type (primary/secondary), category, method (API/RSS/HTML/manual/collector), enabled, last_check, last_status, last_error |
| `raw_items` | id, source_id, url, title, text, published_at, fetched_at, content_hash |
| `events` | id, cluster_id, event_type, category, company_id, asset_id, trial_id, indication_id, phase, previous_info, new_info, nature_of_change, event_date, publication_date, detected_at, score, priority, rationale, implications, verification, novelty (New / Previously reported / Update), source_urls[] |
| `trials` | nct_id, profile_ids[], current_json, last_checked |
| `trial_snapshots` | id, nct_id, taken_at, record_json (never overwritten) |
| `trial_changes` | id, nct_id, field, old_value, new_value, change, nature, priority, first_observed, change_date_basis |
| `earnings_calls` | id, company_id, fiscal_year, quarter, call_date, documents[] {type, url, source}, summary, status |
| `earnings_statements` | id, call_id, asset_id, indication_id, topic, statement_type (Guidance / Achieved / Analyst expectation / Commentary), excerpt, location (page / timestamp) |
| `milestones` | id, asset_id, description, expected_timing, first_seen_call, last_seen_call, status (On track / Moved / Achieved / No longer mentioned), history[] |
| `comments` | id, event_id, author, text, tags[], created |
| `overrides` | id, event_id, from_priority, to_priority, reason, author, created |
| `saved_views` | id, profile_id, name, filters_json |
| `alerts` | id, event_id, channel (email / Teams), recipients, status, created |
| `run_log` | id, source_id, started, finished, status, items_found, error |

**New vs previously reported:** every event gets a fingerprint built from company, asset, event type and key value. On each run:
- A fingerprint never seen before is tagged **New**.
- A fingerprint already stored is tagged **Previously reported**.
- A stored fingerprint whose values have changed is tagged **Update**, with the differences shown.

---

## 5. User workflow

1. **Create a profile** with the wizard. Sources are suggested automatically from the indications, companies and assets entered (registry query, openFDA sponsor, PubMed query, EDGAR CIK). Each URL is checked and its collection method shown.
2. **Run collection.** This happens on open or with "Run now" (and every 4 h if option B is chosen). Each source run is logged and failures are shown, not hidden.
3. **Pipeline.** Each item goes through these steps in order:
   1. Boolean keyword match
   2. Entity and event extraction
   3. Duplicate clustering
   4. New / Previously reported check
   5. Verification status
   6. Priority score, floors and mandatory overrides
   7. Store as an event
4. **Review.** Analysts work through the Review queue: confirm, comment, tag or override.
5. **Distribute.** Critical and High items produce alert drafts. Daily, weekly and quarterly reports export to Excel or PDF.
6. **Track.** Company, asset and earnings timelines build up over time, along with quarter-on-quarter comparisons.

**AI step (decision needed):** extraction and earnings-call summaries are much better with Claude. Two options:
- **Rules only:** keyword and pattern extraction. Free, but weaker summaries and statement classification.
- **Claude API:** the API key is entered once in Settings and stored only in this browser. Only public source text is sent. This needs your organisation's approval for API use.

---

## 6. Build increments

| # | Scope | Real data |
|---|---|---|
| **1** | Profile wizard, keyword lists (Boolean), source manager with URL check, IndexedDB, collection from ClinicalTrials.gov, openFDA, PubMed, EDGAR and BioPharma Dive, manual "add item", Overview, News, Trials (snapshots and history), Settings, export | ✅ |
| 2 | Earnings module (EDGAR earnings releases automatic, transcript paste/upload, statements, QoQ), Readouts, Regulatory and BD views, Company and Asset views, Analyst Review | ✅ |
| 3 | Priority tuning on real history, Reports (daily/weekly/quarterly), PowerShell collector and Outlook/Teams alerts (if option B) | ✅ |

The current prototype's demo data becomes an optional **"Load demo profile"** button, labelled DEMO everywhere it appears. A fresh install starts empty.
