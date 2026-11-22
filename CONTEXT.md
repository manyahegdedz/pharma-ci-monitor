# CONTEXT – Pharma CI Monitor (handover notes)

Read this first if you are picking up this project. It explains **what we are building, why, what has been decided, what exists today, and what comes next.**

---

## 1. What this is (in one paragraph)

An internal prototype for the **Strategy & Insights team** that automates pharmaceutical **competitive-intelligence (CI) monitoring**.
- **Collect.** It gathers news and developments from official company websites, clinical trial registries, regulators and scientific literature. Trade press is used only for discovery and corroboration.
- **Interpret.** It identifies the company, asset and trial involved, and works out what actually changed.
- **Prioritise.** It assigns a priority (Critical / High / Medium / Low) with a stated reason.
- **Report.** It shows everything in a dashboard and produces alerts and reports.

Users create a **monitoring profile** per indication (first one: **Small Cell Lung Cancer, SCLC**). The same system then works for any other indication (PDAC, NSCLC, Multiple Myeloma…) without building a new workflow.

---

## 2. What the project owner is thinking (intent and priorities)

These points came up repeatedly. They should guide every design choice.

1. **Accuracy over volume.** Never fabricate or infer. Use "Not reported" when a detail is missing. A programme is never called discontinued without an official statement.
2. **Official source first, no duplicates.** One event = one row.
   - The **primary/official** source (company newsroom, regulator, registry, company release via wire) is shown first.
   - **Secondary** coverage (trade press, Google News) is listed underneath as "Also reported by", for verification only.
   - Secondary-only items are flagged and held for analyst review.
3. **Event-based, not headline-based.** Priority comes from the underlying event and what changed compared with what was known before, not from how a headline sounds.
4. **Real data, genuinely functional.** Not a static mock-up. Any demo data must be clearly labelled as demo.
5. **No server, low cost, no over-engineering.** Everything runs locally on a Windows PC. Nothing is hosted, there are no open ports and there are no paid tools.
6. **Respect site rules.** Collection is honest:
   - a real User-Agent
   - robots.txt respected
   - rate limits respected
   - no bypassing 403 errors, logins, paywalls or CAPTCHAs

   Blocked sites are reported as Blocked, not worked around.
7. **Analyst stays in control.** The AI or rules *recommend* a priority. Analysts can comment, tag, confirm, dismiss or override (with a reason), and every override is logged.
8. **Build incrementally, ask for approval between stages.** Explain each step in simple language.
9. **Organisation rules** (must follow):
   - no customer PII/PHI
   - no API keys or secrets in prompts or code
   - no proprietary algorithms
   - anonymise data
   - official purposes only

---

## 3. Key decisions made so far

| Topic | Decision | Why |
|---|---|---|
| Hosting | **No server.** Dashboard = local HTML/JS files opened in Edge/Chrome. | Owner's explicit constraint |
| Sites a browser can't read (company newsrooms, wires, EMA, Google News) | **Local PowerShell collector** (`collector/collect.ps1`), optionally scheduled with Windows Task Scheduler. It writes `data/collected.js`, which the page loads. | Browsers block cross-site reading (CORS). PowerShell is built into Windows, so nothing needs installing. |
| Official APIs (ClinicalTrials.gov, PubMed, openFDA) | Fetched **directly by the browser page**. | These APIs allow browser access (tested) |
| Storage | **IndexedDB** in the browser, with export/import to JSON. Stores mirror the planned SQLite tables. | No server. Migration to SQLite/Python later is straightforward. |
| Extraction / summarisation | **Rule-based for now** (pattern matching in `js/pipeline.js`). A Claude API step can replace `extract()` later. | Claude API use needs organisation approval (pending) |
| Priority framework | 100-point score + event-type minimum (floor) + mandatory overrides + analyst override (details in §6) | Owner's framework documents |
| Trial change detection | Store a full snapshot of every ClinicalTrials.gov record on each check, and compare consecutive snapshots field by field. | The official API has no version history (the internal history endpoint returned 403) |
| First indication | **SCLC** (ES-SCLC, LS-SCLC, relapsed/refractory) | Owner's worked example |
| Email / Teams | **Review mode.** Alerts and reports are produced as `.eml` drafts that open in Outlook. No automatic sending yet. | Validate before auto-sending |
| Earlier fictional demo | Kept in `v1-demo/` (clearly labelled demo data) | Shows the rules engine and QC scenarios |

---

## 3b. Upgrade of 19 Nov 2026 ("configurable CI platform" brief)

The app was extended rather than rebuilt. Existing data and features were kept: the browser database moved to version 2, and old profiles are migrated automatically.

**Monitoring configuration** (renamed from Settings):
- **Profiles:** create, edit, **pause/activate**, duplicate and delete.
- **Indications:** a therapeutic area › disease group › indication hierarchy.
- **Keywords:**
  - keyword groups
  - **exclusion keywords** applied to all items
  - Boolean searches with a test button
- **Assets:** generic, brand and development codes, aliases, company, partners, target, modality, therapeutic area, indication and combination partners. All of these names are matched as the same asset.
- **Companies:** subsidiaries (a subsidiary's mentions count as the parent), collaborators, acquirer and acquisitions, and press-release, IR and pipeline URLs.
- **Sources:**
  - six categories: Company, Regulatory, Clinical trial, Scientific, Financial, Industry
  - a specific page or a whole domain
  - **per-source monitoring frequency**, honoured by the collector (`-Force` overrides it)
  - reliability shown for each source
  - a check-access button
- **Categories & priority:** users can rename categories, change their minimum priority, switch them off, and add **custom categories** with keywords.
- **Monitoring log:** API runs, collector runs and source errors.

**New classification types:** pipeline addition, new combination study, commercial launch and patent. Each readout also gets a **result direction** (Positive / Negative / Mixed / Not stated), taken only from what the source says.

**Summaries:**
- 2–4 sentences **quoted** from the source.
- A key development, plus the stated reason for any stop or discontinuation ("Not disclosed" if none).
- *Why it matters* and *CI implication* are **rule-based interpretations, labelled as such**.
- A "Compared with earlier information" block shows the asset's registry status and its last earlier event of the same type.

**Earnings call intelligence** (`js/earnings.js`):
- **Adding documents:** paste, upload (.txt/.pdf), or "Use as earnings release" on releases the collector already found.
- **Statements:** quoted and labelled Guidance / Achieved / Analyst question / Analyst expectation / Commentary.
- **Per call:** an 8-section quarterly summary and a quarter-on-quarter milestone comparison. A milestone missing from a later call is shown as "not evidence of discontinuation".
- **Overviews:** a company milestone matrix across quarters, and an earnings section in the quarterly report.
- **Real example:** Amgen's Q2 and Q3 2026 earnings releases are stored.

**Other additions:**
- **Manual article addition:** paste a URL. If the site can't be read from the page, paste the text or let the collector fetch it.
- **Feedback:** mark items relevant or irrelevant, or correct the category. Corrections are applied and summarised per source.
- **Alerts:** alert history, plus per-profile delivery settings (Real-time / Daily / Weekly, minimum priority).
- **Export and sorting:** row selection with **Excel (.xlsx)** export (SheetJS from a CDN, falling back to CSV), and sorting by date, priority or relevance score.
- **Overview KPIs:** total articles, relevant articles, high-priority alerts, new clinical developments, regulatory updates and company announcements.
- **SCLC profile:** BMS, Pfizer and Gilead added (BMS's newsroom blocks automated access, so it shows as Blocked).

**Integrations still required** (not built):
- **Claude API:** for AI-written summaries and implications. Needs organisation approval and a key.
- **Teams and email sending:** needs a Teams incoming webhook or an Outlook/SMTP account.
- **Earnings transcripts:** no free API exists, so they are added manually or need a licensed transcript provider.

## 3c. Upgrade of 19 Nov 2026 – Global and indication-specific monitoring

**Two levels of monitoring:**

**Global Monitoring** (`P-global`, created automatically):
- It looks at **every stored article**.
- An article is relevant if it is relevant to any indication profile, or names a tracked asset in any indication.
- An article is also relevant if it is a significant pharma event and at least one of these holds:
  - a configured company is named
  - it comes from an official source
  - two or more global clinical keywords match
- Only Global's own exclusions apply, so SCLC's "NSCLC" exclusion doesn't hide NSCLC news globally.
- It also includes all indication profiles' registry and label events.

**Indication / client profiles** (SCLC, PDAC, MM, RCC, TNBC, ADC landscape…) each have independent configuration and are created from the UI without code changes.

**Monitoring scope:** in the header and on every filter bar:
- **Global Monitoring**
- **All indication profiles** (one row per article, even if several profiles reference it)
- **Single profile**

Choosing a profile applies its saved configuration. The page filters only override the view and never change the saved profile.

**Latest News additions:**
- a filter by configured keyword, asset, company or combination
- a source filter
- every row shows **"Matched by: …"**, and the detail drawer lists every matching term and its group

**Profile management** (`js/config.js`):
- **Profile table columns:** Profile, therapeutic area, indication, keyword/asset/company counts, status, last monitoring, new relevant articles in 24 h.
- **Actions:** View, Edit, Duplicate, Pause/Activate, Delete.

**Profile editor** with 6 expandable sections:
1. **Basic information:** name, client/project, description, status, frequency, therapeutic areas, primary and additional indications, hierarchy, sub-indications.
2. **Keyword table** with 7 groups: primary, synonyms, secondary, asset, company, clinical/regulatory, exclusion.
   - Each keyword can be switched on or off and edited inline.
   - Adding: one at a time, bulk paste, or Excel/CSV upload.
   - **AND/OR/NOT combinations** (each can be switched on or off).
   - **Preview effective search logic**, tested against the stored articles.
3. **Asset table:** name, codes, generic, brand, other names, company, target, mechanism, modality, indication, sub-indication, phase, combination partners, source/reference, focus. Supports bulk paste and import.
4. **Company table:** name, role, aliases/previous names, subsidiaries, partners, acquirer, acquisitions, press/IR/pipeline URLs. Supports bulk paste and import.
5. **Websites & sources:** URL, domain or RSS; category from 9 options (adds Investor relations); type; method; frequency; access status and last successful date; a **trial-ID list** fetched with full history.
6. **Events & alerts:** **per-profile** on/off and priority for each development category, plus recipients, minimum priority and delivery.

**Import wizard** (Monitoring configuration › Import, or from editor sections):
- **Inputs:** CSV/TSV/XLSX lists of keywords, assets, companies, indications, trial IDs or websites.
- **Steps:**
  1. Upload
  2. Preview (with sheet and header choice)
  3. **Column mapping** (guessed automatically)
  4. **Validation:** new, already exists, duplicate in file, missing required
  5. **Review uncertain matches:** same code with a different name, or ≥75% similar name. Each one needs an explicit decision (add new / map / map + overwrite / skip).
  6. Import
- **Safeguards:**
  - nothing is merged automatically
  - overwriting needs confirmation
  - the original spreadsheet row is kept on each record
  - an import log is kept per profile

**Database changes** (IndexedDB, no version bump needed). Profiles gain:
- `kind` (global / indication)
- `clientName`
- `kw[]` (`{id, term, group, enabled}`): the earlier keyword lists were migrated into it once, with nothing lost
- `events{}` (per-category `track` / `floor`)
- `trialIds[]`
- `importLog[]`
- asset fields: `moa`, `subIndication`, `phase`, `reference`, `original`, `importHistory`, `reviewFlag`
- company fields: `role`, `previousNames`
- per-profile meta `lastRun-<profileId>` for schedules

Articles are still stored once in `raw`; profiles reference them through `profileIds`, and Global scans all of them.

**Files changed:**
- `js/seed.js`: Global profile, keyword groups, migration
- `js/pipeline.js`: keyword groups, matched-by, Global view and relevance, per-profile event settings
- `js/collect.js`: keyword-based search terms, trial IDs, per-profile run times
- `js/app.js`: scope, filters, matched-by, Global events, schedules
- **new** `js/config.js`: profile dashboard, editor, import wizard
- `index.html`
- `config/profiles.json`: Global sources

## 3d. Navigation redesign (19 Nov 2026)

The sidebar has **7 primary sections**, plus **Settings** and a **Collapse** toggle (icon-only mode, remembered). Each section's sub-pages appear as **horizontal tabs** at the top of the workspace. Routes are hash URLs (`#/section/tab[/entity]`), so a refresh keeps the current page and links can be bookmarked. Everything is defined in `js/pages.js` (`NAV`, `MORE` = Settings, `go()`, `parseRoute()`, `renderShell()`). Hidden tabs (4th element `true`) are routes reached by a button, not shown in the tab bar.

| Sidebar section | Tabs (each feature has one location) |
|---|---|
| Overview | Dashboard (8 key figures, latest critical/high, activity) |
| News & Alerts | Latest News (category chips incl. Regulatory, "Add article" button) · Review Queue · Alert History (.eml drafts) · Saved Views · *(Search results – opened from the header search, no tab)* |
| Clinical Intelligence | Trials (list / upcoming milestones view) · Trial Status · Readouts |
| Company & Asset Intelligence | Companies · Assets · Pipeline (company × phase) – company/asset pages hold the full timeline |
| Business Intelligence | Earnings Calls · Deals & Partnerships · M&A |
| Monitoring Setup | Profiles (basic info only + links) · Keywords · Assets & Companies · Sources (+ local collector, run log) · Alert Rules (+ category definitions, scoring) · *(Import – opened from import buttons)* |
| Reports & Analytics | Reports (daily · weekly · quarterly · custom · competitive landscape) · Trends · Export |
| Settings (sidebar bottom) | General · Data (backup / restore / clear) |

Removed as duplicates (functionality kept in its single location): Add Article tab, Search tab, Import tab, Historical Updates tab, Milestones tab, Regulatory page, separate Custom Reports / News Summaries / Landscape tabs, Pipeline status table, source-health table, alert drafts in Reports, backup in Export, the "More" menu.
**Design notes:**
- **Old internal links still work.** Page keys used inside pages (KPI tiles, "back" buttons) are mapped through `LEGACY`.
- **Configuration tabs open part of the profile editor.** The Keywords & Assets, Companies, Sources › Edit and Alert Rules › Profile tabs open the same editor limited to the relevant sections (`S.edOnly`), so there is one editor and no duplicated code.
- **Header:** scope selector, universal search (goes to News & Alerts › Search), Run now, last API update and last collector run.
- **Script links are versioned** (`?v=…`) so browsers load new files after an update. Bump the version string in `index.html` when JS changes.

## 3e. Layout and indication-monitoring additions (20 Nov 2026)

**Layout (owner decisions this day):**
- The **Overview** page was removed; the app opens on News & Alerts › Latest News.
- The **Clinical Intelligence** section (Trials, Trial Status, Readouts, Upcoming milestones) was removed. Old links go to Latest News.
  - ClinicalTrials.gov data is still collected: it feeds company and asset pages, the pipeline, trends, export and the trial side panel.
  - Readouts still appear in Latest News under the Clinical chip.
- The **"Add an article manually"** box on Latest News was removed.
- **Sidebar order:** News & Alerts · Company & Asset Intelligence · Business Intelligence · Reports & Analytics · Monitoring Setup (radar icon; Settings keeps the gear).
- **Redundancy clean-up:**
  - **Latest News** now includes trial-registry changes; a **Trial updates** chip filters them (category filter value `Trials` = `kind === "Registry"`).
  - **Monitoring Setup** has 3 tabs:
    - Profiles (list + 7-step wizard, the only place for per-profile settings)
    - Collector & Run Log
    - Categories & Scoring

    The profile list's Keywords / Assets / Sources / Alerts links open the wizard at that step. Old `#/config/keywords` and `#/config/assets` links go to Profiles.
  - **Deals & Partnerships and M&A** were merged into one **Deals & M&A** tab.
  - **Renames:**
    - Review Queue → **Needs verification** (its count is on the tab; the sidebar badge was removed)
    - Saved → **Saved articles**
    - Saved Views → **Filter presets** (header button "★ Save filters")
    - review-status filter → "My review"
  - **Reports › Competitive landscape** was removed. **Pipeline** now has its Excel export and an "Include untracked drugs found in the registry" option; under Global Monitoring that option uses the indication profiles' discoveries.
- **Simplification (same day):** sidebar has **4 sections, 12 pages**:

  | Section | Pages |
  |---|---|
  | News & Alerts | Latest News · Needs verification · Saved articles · Alert History |
  | Company & Asset Intelligence | Companies · Assets · Pipeline · Earnings Calls |
  | Reports & Analytics | Reports · Trends |
  | Monitoring Setup | Profiles · Collector & Run Log · Categories & Scoring |

  - **Removed pages:**
    - **Deals & M&A:** the Latest News "Deals" chip now shows the deal-terms columns instead.
    - **Filter presets:** the header dropdown applies a preset, and a 🗑 button deletes the selected one.
    - **Export:** its two exports are now a "Data exports" box at the bottom of Reports. Under Global Monitoring the trials export uses all indication profiles.
    - **The Business Intelligence section** was removed; Earnings moved to Company & Asset Intelligence.
  - **Header filters, down to 9:** date, priority, company, asset, event type, keyword, sub-indication, phase, new/earlier. Therapeutic area, verification and "my review" were removed, and `filterBar()` forces them empty.
  - **Scope dropdown hints:** "Global Monitoring – everything relevant, all areas" and "All indication profiles – your profiles combined".
- **Usability pass (same day):**
  - **Header:** 5 main filters in one row (date, priority, company, asset, event type). Keyword, sub-indication, phase and new/seen-before sit behind **More filters ▾ (n)**. The header is about 135 px at 1366 px wide.
  - **News table:**
    - **Compact by default:** Priority, Headline, Company, Event type (or Deal terms), Published, Source. Status, unconfirmed state and tags show as small badges under the headline.
    - **"Show more columns"** brings back the full 12 columns; the choice is saved in `S.app.wideTable`.
    - **"Matched by" tags** are no longer in the table; they are in the panel's "Why is this relevant?".
    - **Exports** always include every column.
  - **Plain labels (display only; stored values unchanged):** each badge has a hover explanation.
    - Primary confirmed → Confirmed
    - Secondary only → Press only
    - Conflicting → Sources disagree
    - Update → Updated
    - Previously reported → Seen before
    - Baseline observation → First check
    - Old item → Older item
    - Mention only → Passing mention
  - **Article panel:**
    - **Shown first:** headline, actions, registry changes, summary, key facts, sources, "Why is this relevant?".
    - **Under a "More details" fold** (its open/closed state is remembered; see the next bullet list for first-open help): priority reasoning and score breakdown, interpretation, comparison with earlier information, other extracted details, earlier history, feedback, analyst actions, tags and comments.
- One **shared filter bar** sits in the top header on every data page (hidden on Monitoring Setup and Settings). Its 12 filters:
  - date, priority, company, asset, event type, keyword
  - therapeutic area, sub-indication, phase, new/earlier, verification, review status
- **Removed filters:** source, source type, sort order, "include mention-only".
- **Filters that are set** become chips on a "Showing" line, each removable with ×.
- **Pages whose data has no priority or event type** (trials, assets, earnings, trends) apply only the filters that fit. A note under the bar says which.

**Monitoring module gaps filled** (new file `js/monitor.js`, plus edits in `config.js`, `app.js`, `pipeline.js`, `seed.js`, `pages.js`):

**Profile lifecycle**
- Statuses: **Draft → Active ⇄ Paused → Archived** (Restore is possible).
- New and duplicated profiles are saved as drafts and are never collected or alerted until the user activates them in step 7.
- Drafts and archived profiles are left out of the scope list, "All indication profiles", rebuilds and the collector config.

**Guided wizard** (Monitoring Setup › Profiles › New / Edit), 7 steps with Back / Next:
1. Basic information
2. Keywords (plus drug names/assets and competitor companies)
3. Search conditions
4. Sources
5. Test search
6. Alert preferences
7. Review & activate

The Keywords / Assets / Sources / Alert Rules tabs still open the matching parts of the same editor.

**Keyword groups:** new **Regulatory** and **Business development** groups, alongside the existing primary, synonym, secondary, asset, company, clinical and exclusion groups.

**Visual query builder** (step 3)
- **Conditions:** "includes any of / includes all of / excludes", each set to *headline or text* or *headline only*.
- **Combining:** match all or any of the include conditions.
- **Preview:** a plain-language sentence plus the generated expression.
- **Advanced expression mode:** any nesting, plus `title:term` / `title:( … )`.
- **Parser** (`parseBoolean`): supports headline-only scope and gives clearer validation messages.

**Test search** (step 5)
- Runs the unsaved configuration on all stored articles.
- **Counts:** matched, relevant, mention only, irrelevant/excluded, potential duplicates, sources represented.
- **Results** have highlighted terms and a ✓/✗ review, which shows precision.
- **Keyword quality:** a per-term table, with noisy-keyword warnings and zero-match terms.
- **Coverage limitations:** blocked or uncollected sources, APIs that are switched off, and no transcripts.

**Keyword suggestions** (step 2): nothing is added until the user clicks.
- Built-in terminology for SCLC, NSCLC, RCC, PDAC, MM and breast cancer (synonyms and confusable exclusions).
- Event terms for empty groups.
- Drug codes, INNs and companies seen in relevant articles.

**Configuration history:** each save records what changed (keywords, conditions, assets, companies, sources, indications, status, alerts) in `profile.history`. It is shown in step 7.

**Articles**
- **One stored article is now linked to every profile whose rules make it relevant or a mention**, not only the profile it was collected for (`buildNewsEvents`).
- **"N indications" tag** where the same article matches several profiles.
- **Article panel:** ☆ Save, Mark reviewed, Copy summary, Email… (`mailto:`, nothing sent automatically), Open original, and a "Why is this relevant?" section.
- **News & Alerts › Saved** tab, and a **review status** filter (Unreviewed / Reviewed / Saved).

**In-app notifications:** a 🔔 bell in the header lists alerts (unread count, mark all read). It can be switched off per profile with `alerts.inApp`.

**Not built** (and why):
- **Overview dashboard and the spec's navigation names:** the owner removed Overview and chose the current navigation.
- **Webhook / email sending:** needs a sending service or credentials. Alerts stay as drafts.
- **Live test search against Google News / PubMed:** browser CORS limits and collection cost. The test uses stored articles and says so.
- **Nesting inside the visual builder:** one level only. Deeper nesting is available in Advanced mode.

**First-open help and collector guidance** (`js/monitor.js`: `loadingCard`, `welcomeBox`, `collectorHealth`, `collectorStatusCard`):
- **While the app starts**, the page shows "Loading your monitoring data…" instead of a blank screen.
- **On the very first collection** (no stored articles or trials yet), a full loading card lists the three official sources and shows live progress.
- **A one-time welcome note** sits on Latest News. "Got it" dismisses it (meta `welcomed`).
- **Collector health** is worked out from the collector's run history:
  - green: runs look regular and recent
  - amber: last run under 48 h ago, but no regular pattern yet
  - red: never run, or last run over 48 h ago
- **Header:** "Last collector run" is amber with ⚠ when the collector isn't healthy, and links to Monitoring Setup › Collector & Run Log.
- **That tab opens with the status card and a 4-step setup guide:** save the configuration, open PowerShell in the folder, schedule (Copy button), optional run now (Copy button).
- **A web page cannot check Windows Task Scheduler**, so "running automatically" is inferred from regular runs, not read from Windows.

**Pitch upgrade – Dashboard, inline summaries, tour, visual refresh** (new file `js/visual.js`):
- **Dashboard** is the first sidebar item and the start page (`dash/main`). It follows the profile and all header filters.
  - **6 clickable stat tiles,** each with a 12-week sparkline and the change vs the previous period: All developments, Critical & high, Trial updates, Regulatory, Deals & M&A, Needs verification.
  - **Charts:**
    - Activity by week (stacked by category, 12 weeks)
    - Priority mix (segmented bar)
    - Most active companies
    - Key developments timeline (Critical/High dots by category, 90 days; click a dot to open the article)
    - "Who is doing what" heatmap (company × category)
    - Pipeline race (tracked drugs by highest stage)
    - Latest critical & high list
  - **How they're drawn:** plain SVG, no chart library, works offline. A shared hover tooltip (`data-tip`).
  - **Colours:** categories use a fixed, colour-blind-validated order (reference palette slots 1–6); priorities keep the app's own colours.
  - **New filter value:** the priority filter gained "Critical & High", used by the tile.
- **News tables:** clicking a row (`table.evt tr.row`) expands an inline summary under it: quoted sentences, key development, drug, trial, event date, source. Buttons: Open full details, Read the original, Save. Other lists still open the panel.
- **Guided tour:** 10 steps (`TOUR` array) with spotlight and Back / Next. Arrow keys work and Esc ends it.
  - Started from **▶ Tour** in the header, the Dashboard button, or the welcome note.
- **Visual refresh:**
  - Inter font (Google Fonts, with a Segoe UI fallback), gradient header, rounded cards, pill-style sidebar items
  - uppercase table headers, softer borders
  - all in one CSS block at the end of `index.html`'s style.
- **"Classy" design pass** (the last CSS block in `index.html`, which overrides the earlier ones):
  - **Icons:** every emoji (bell, globe, star, trash, thumbs, checkmarks, play, refresh, mail, copy) is replaced by one consistent line-icon set (`IC` in `js/monitor.js`). The header uses the same icons inline.
  - **Palette:** solid deep-navy header with a brand mark, one blue accent, neutral greys, and softer priority and status colours.
  - **Controls:** rectangular filter controls instead of pills. Filter presets are quiet secondary buttons (the gold capsule is gone).
  - **"On this page" notes** are now a small "How filters apply here" marker with a tooltip, so the extra row is gone.
  - **Dashboard charts are calmer:**
    - Weekly activity uses three hues plus a neutral "Other".
    - Timeline dots are one hue, with priority shown by shade and size.
    - Pipeline and company bars are slimmer.
  - **Smaller items:** uppercase micro-labels on stat tiles, tabular numbers, and the welcome note on the Dashboard only.
- **One-row filter bar and colour themes:**
  - **Filter row:** all 9 filters plus Presets / Save sit in one row of equal-width controls with field-name labels (Priority, Company, Drug, Event type, Keyword, Sub-indication, Phase, New / seen). There is no "More filters" toggle.
  - **"Showing" row:** appears only when a filter is set.
  - **Page notes:** an ⓘ icon at the end of the row, with the note in a tooltip.
  - **Colour themes** (`THEMES` in `js/visual.js`, picked in Settings › General, stored in `S.app.theme`):
    - **Ink & Teal** (default)
    - Navy & Azure
    - Graphite & Indigo
  - **How themes are applied:** `applyTheme()` sets CSS variables (`--hdr`, `--accent`, `--accent-soft`, `--accent-ink`, `--accent-line`, `--bg`…). The charts read `T()`: accent bars, timeline shades, heatmap ramp, and the Clinical colour in weekly activity.
  - **Header:** stays on one line at 1366 px.
- **Clearer filters, lighter pages:**
  - **Filter controls** (`fc()` in `app.js`): each is a two-line control. A small caption (PERIOD, PRIORITY, COMPANY, DRUG, EVENT TYPE, KEYWORD, SUBTYPE, PHASE, STATUS, PRESET) sits above the chosen value ("All", "High", "Amgen"…).
    - A set filter is tinted in the accent colour.
    - Save preset is an icon button.
  - **Page descriptions:** each `h2` followed by `p.lead` gets an ⓘ beside the title with the description as a tooltip, and the paragraph is removed (`compactLeads()` runs after every page render).
  - **Shorter text:**
    - the welcome note is one line ("New here? Take the tour / Dismiss")
    - chart subtitles are shortened
    - the stat-tile "last 12 weeks" caption is removed (now in the Dashboard ⓘ)
    - the table hint is shortened to "N events"
    - the export help is an ⓘ
- **Fix: Companies / Assets were empty under Global Monitoring.**
  - **Cause:** Global keeps no watchlist or trials of its own.
  - **Fix:** `intelProfiles()` uses Global plus every active indication profile on the Companies page, Assets page and company/drug detail pages. `byName()` removes duplicates and merges the profile names.
- **Pitch round 2:**
  - **"In brief" strip** on the Dashboard (`briefItems()` in `js/visual.js`): new trials, readouts, regulatory decisions, stopped trials, deals, and the most active company for the period. Built by rules from the data; each item opens the filtered news list.
  - **Briefing PDF** (`openBriefing()`): a one-page, print-ready briefing that opens in a new tab and starts the print dialog, so the user can save it as PDF.
    - Contents: 6 KPIs, the brief, the weekly-activity and pipeline-race charts, and the top 8 critical/high items with a quoted sentence each.
    - Pop-ups must be allowed.
  - **PubMed abstracts** (`pubmedAbstracts()`, `backfillPubmedAbstracts()` in `js/collect.js`):
    - New PubMed items are stored with their abstract, so summaries quote real sentences.
    - Items stored earlier are upgraded once, up to 300 per run, flagged `absChecked`, during the next PubMed collection.
    - In the test browser, 71 of 80 items gained an abstract; 9 have none.
  - **Companies / Assets pages:**
    - Companies table: Company · Developments · Critical/High · Trials · Latest development · Profile.
    - Assets table: Drug · Company · Target · Highest stage · Developments · Active trials · Latest development.
    - Both are sorted by activity or stage. Discovered sponsors and drugs are folded into a collapsible section. Newsroom and alias columns were removed (they're in setup).
  - **Reports page redesign** (`rReports()`, `reportHtml()`, `reportPrint()` in `app.js`):
    - **Left column:** report cards with a description and a live item count (Daily digest, Weekly summary, Quarterly report, Custom report). Below them, a Delivery box (recipients, or how to add them) and a compact Raw data box (the former Data exports).
    - **Right column:** title, Email draft / Excel / PDF buttons, and the report as a document on a grey background.
    - **The report itself:** theme-coloured header, priority counts, items grouped by priority, each with a quoted sentence and its source. It uses inline styles only, so it looks the same in Outlook and in print.
    - **PDF:** opens only the report in a print view (pop-ups must be allowed).
    - **Empty periods:** show a hint and a button to the next-longer report.
  - **Profiles page redesign** (`sProfiles()` in `config.js`):
    - **Global Monitoring** is a slim banner showing its 30-day and today counts.
    - **Each indication profile is a card:** name, therapeutic area › indication, status, developments in 30 days, "N new today", a 12-week trend sparkline, and Keywords / Drugs / Companies / Sources counts. The footer shows when it was last monitored, plus Edit and Open.
    - **Open** switches the scope to that profile and goes to the Dashboard.
    - **The ⋯ menu** holds Keywords & drugs, Sources, Alert preferences (wizard shortcuts), Duplicate, Pause/Activate, Archive/Restore and Delete. It closes on an outside click.
    - **A dashed "Monitor a new indication" card** starts the wizard.
    - **Header line:** status counts, for example "1 active".
- **Email alerts through Outlook** (new `js/mail.js`, `collector/send-alerts.ps1`, `collector/schedule-alerts.ps1`):
  - **Recipients per indication** (`profile.alerts.people`), at the top of wizard step 6 "Alert preferences". Each person has:
    - name and email (checked for a valid format)
    - immediate alerts: Critical only, Critical & High, or Off
    - daily digest and weekly summary checkboxes
    - **Adding people:** one at a time or by pasting several addresses.
    - **Older data:** the earlier `alerts.recipients` text is migrated into people once, and is kept in sync for .eml drafts.
    - **Profile cards** show a ✉ N recipients button.
  - **Queue** (`queueEmails()`, run after every rebuild while Settings › Email alerts is On):
    - **Immediate:** each newly logged alert goes to the people of every profile the development belongs to, if its priority reaches their level.
    - **Digests:** daily (24 h) and weekly (7 days) per profile, only when there is something to report. The first period starts when sending is switched on.
    - **Where it's kept:** stored in IndexedDB meta `outbox`. Only alerts logged after sending was switched on are emailed.
  - **Hand-over to Outlook:**
    - **Outbox file:** the dashboard writes the waiting emails to `data/outbox.json`. This uses the project-folder permission (File System Access), granted once with "Connect folder…" in Settings.
    - **Sending:** `send-alerts.ps1` sends them through **classic Outlook** (COM, the user's own mailbox, no passwords).
    - **Results:** written to `data/sent-log.json` and `data/sent-log.js` (`window.CI_SENT`), which the dashboard loads to show Queued / Sent / Failed in Alert History's new Email column.
    - **Dry run:** `-DryRun` lists what would be sent without sending.
    - **Scheduling:** `schedule-alerts.ps1 -Minutes 15` registers the "CI Monitor Email Alerts" task.
  - **Settings › General › Email alerts:** an On/Off switch, counts (recipients, waiting, sent, failed), recipients per profile, Connect folder, copyable dry-run and schedule commands, and a "Queue test email" field.
  - **Limits:**
    - New Outlook for Windows doesn't support automation; the sender reports this as a failure.
    - Classic Outlook may ask once to allow sending.
    - Emails are queued only while the dashboard runs (it computes priorities).
    - **Not yet run against real Outlook.** The sender has only been dry-run on sample data.
  - **Power Automate method** (default, `S.app.email.method = "flow"`). The owner uses the **new Outlook**, which COM can't automate.
    - **What the dashboard writes:** one file per email to `data/outbox/<id>.json` as `{id, to: "a; b", subject, html}`. The project folder is inside OneDrive, so it syncs.
    - **The flow, built once by the user in make.powerautomate.com:**
      1. **OneDrive for Business – When a file is created** (folder `/AI in Action/pharma-ci-demo (2)/pharma-ci-demo/data/outbox`)
      2. **Parse JSON**, with content `json(base64ToString(triggerBody()?['$content']))` and the schema shown in Settings
      3. **Office 365 Outlook – Send an email (V2)**
      4. **OneDrive for Business – Delete file**
    - **How "Sent" is detected:** on each flush (rebuild, start-up, or "Check status") the dashboard notices that a written file has disappeared and records Sent "via Power Automate" in IndexedDB meta `mailStatus`.
    - **Licences:** standard connectors only, no premium. The organisation's data-loss policies must allow OneDrive for Business and Office 365 Outlook.
    - **Classic Outlook (PowerShell)** remains available as the second method in Settings.
    - **Tested** with a simulated folder (file written → Queued → file removed → Sent). **Not yet tested with a real flow.**
- **Fix: future publication dates (22 Nov 2026).**
  - **PubMed:** items used the journal *issue* date (`sortpubdate`), which can be weeks ahead.
    - **New logic** (`pubmedPublished()` in `js/collect.js`): the e-pub (online) date, else the date it was added to PubMed (history `pubmed` / `entrez`), never a future date. The issue date is kept as `issueDate`.
    - **Existing items** are corrected once by `backfillPubmedDates()` during the next PubMed collection (flag `dateChecked`).
  - **Company websites:** where a page has no date metadata, the collector could pick a future date mentioned near the top of the text (e.g. a congress or AGM date).
    - **Collector** (`Get-SafeDate` in `collector/collect.ps1`): rejects any date later than the collection time and falls back to the date in the URL (e.g. `med-cor-2026-10-01`), else empty.
    - **Dashboard** (`safePublished()` / `fixFutureDates()` in `js/collect.js`): applies the same rule on every import and to stored items, keeping the misread date in `publishedTextDate`.
  - **Result in the test browser:** 0 future-dated items. The example DLL3 nanobody paper is now 6 Nov 2026 (issue date 10 Dec 2026).

## 4. What exists today (Increment 1 status, before the upgrades above)

### Working with real data (tested 18 Nov 2026)
- **ClinicalTrials.gov:** 593 SCLC trials, full records, snapshot history, field-level diffs. The query excludes NSCLC; without the exclusion, "SCLC" also returns ~4,200 NSCLC trials.
- **PubMed:** last 60 days of SCLC publications.
- **openFDA:** US labels that mention SCLC, with label-version tracking.
- **Collector:**
  - **Collected:** Amgen, Roche, Merck and Daiichi Sankyo newsrooms; PR Newswire; EMA; Google News (indication query and asset query); BioPharma Dive.
  - **Blocked (403, not bypassed):** AstraZeneca, Jazz, Zai Lab and BioNTech.
  - **No articles found:** Boehringer Ingelheim (the page is built by JavaScript).
  - **Failed:** PharmaMar (redirect error).
- **Deduplication:** reports of the same event are merged, with the official source first. Verified on a real case: Amgen's IMDELLTRA + IMFINZI first-line ES-SCLC (DeLLphi-305) release is one Critical event with 10 secondary reports underneath.

### Dashboard sections (all 12 built)
1. Overview
2. News intelligence
3. Clinical trials
4. Clinical readouts
5. Regulatory
6. Business development
7. Earnings calls (placeholder: releases detected only)
8. Companies
9. Assets
10. Analyst review
11. Reports & alerts
12. Settings

### Functions available everywhere
- **Filters and search:**
  - a filter bar: date, company, asset, sub-indication, phase, event type, priority, source type, new vs previously reported, verification
  - saved views
  - search across all stored history
- **Record views:**
  - **Event drawer:** facts (quoted extract), why this priority, what changed, entities, all sources (official first).
  - **Analyst actions in the drawer:** override, confirm with a primary URL, tags, comments, dismiss.
  - **Company and asset pages:** profile, chronological timeline, trials and related events.
- **Settings:**
  - a profile wizard in 7 steps: basics, indications (synonyms, exclusions, sub-indications), keywords (incl. Boolean AND/OR/NOT), companies, assets, sources, alerts
  - source health, collector config, scoring sliders, and data backup
- **Exports:** CSV (Excel), print to PDF, and `.eml` email drafts.

### Known limitations
- **Double-clicking `index.html` hasn't been verified.** It was tested through a temporary local web server only.
- Trial *changes* appear from the **second** ClinicalTrials.gov check onward; the first check stores the baseline.
- Extraction is rule-based, so some entity or event-type misses are expected.
- The asset details in the SCLC seed (targets, aliases, partners) are a **starting watchlist to be verified** by an analyst. They are configuration, not intelligence.
- Not built yet: earnings transcript analysis, automatic Outlook/Teams sending, Claude summaries.

---

## 5. How to run

```powershell
# 1. Open the dashboard (first open auto-collects from the APIs, ~1 min)
Start-Process ".\index.html"

# 2. Collect company websites and news feeds (then press "Run now" in the dashboard)
powershell -ExecutionPolicy Bypass -File collector\collect.ps1

# 3. Optional: run the collector every 6 hours (current user, no admin rights)
powershell -ExecutionPolicy Bypass -File collector\schedule-task.ps1 -Hours 6
```
After editing a profile or its sources, go to **Settings › Local collector › Save to project folder** (or download `profiles.json` into `config\`). The collector reads that file.

---

## 6. How priority works (summary)

1. **Score (0–100):** a weighted sum of six dimensions.

   | Dimension | Weight |
   |---|---:|
   | Event significance | 30 |
   | Development stage | 20 |
   | Competitive relevance | 20 |
   | Magnitude of change | 15 |
   | Strategic/commercial | 10 |
   | Source reliability | 5 |

   Bands: **Critical ≥85**, **High ≥70**, **Medium ≥40**, otherwise **Low**.
2. **Event-type minimum:**
   - **High minimum:** licensing, partnership, status changes, Phase 2/3 initiation, readouts, designations, submissions.
   - **Medium minimum:** Phase 1, publications, conferences.
3. **Mandatory overrides → Critical:**
   - Phase 3 termination or suspension
   - major Phase 3 readout
   - FDA/EMA approval, rejection or opinion, or a CRL
   - clinical hold or major safety signal
   - late-stage discontinuation
   - acquisition involving a tracked asset
4. **Trial registry rules:**
   - **Dates:** a PCD/SCD shift of ≥6 months is High, ≥3 months Medium, <1 month administrative.
   - **Enrolment:** a change of ≥20% is High.
   - **Other High changes:** any status change, arms or interventions, endpoints, eligibility, phase.
   - **Administrative only:** a change to the "last updated" date alone produces no alert.
   - **Estimated vs actual:** an estimated date is always labelled as a revised plan, not an event that happened.
5. **Verification gate:** only **Primary confirmed** items can trigger alerts. **Secondary only**, **Conflicting** and **Unverified** items go to Analyst review.
6. **Mention-only cap:** items that only mention the indication in passing are capped at Low.
7. **Analyst override:** any priority can be changed, with a reason, and the change is logged.

All thresholds can be changed in **Settings › Priority scoring**.

---

## 7. File map

| Path | What it is |
|---|---|
| `index.html` | Dashboard shell and styles |
| `js/engine.js` | Event taxonomy, scoring, trial field diff, ClinicalTrials.gov normaliser |
| `js/pipeline.js` | Relevance filter, Boolean parser, extraction, classification, clustering (official first), verification, novelty, registry/label events, discovery of new companies/assets |
| `js/collect.js` | Browser collectors (ClinicalTrials.gov, PubMed, openFDA) and import of collector output |
| `js/store.js` | IndexedDB wrapper (profiles, raw items, trials, snapshots, labels, notes, views, runs, meta) |
| `js/seed.js` | SCLC starter profile, therapy areas, target and modality lists |
| `js/app.js` | All UI: sections, filters, drawer, entity pages, reports, settings and profile wizard |
| `js/pages.js` | Navigation: sidebar, tabs, More menu, routes; new pages (alert history, saved views, search, milestones, pipeline, history, deals/M&A, landscape, trends, export, app settings) |
| `js/config.js` | Profile management table, 6-section profile editor (keyword/asset/company tables), search-logic preview, Excel/CSV import wizard |
| `js/earnings.js` | Earnings call module: document intake, statement extraction, milestones, quarter-on-quarter comparison, quarterly report |
| `collector/collect.ps1` | Local collector: RSS + newsroom pages (HTML links → page JSON data file → sitemap fallback), robots.txt, rate limits |
| `collector/schedule-task.ps1` | Registers the Windows scheduled task |
| `config/profiles.json` | Sources the collector reads (written by the dashboard) |
| `data/collected.js` | Collector output (180-day rolling history + per-source status) |
| `PROPOSAL.md` | Approved wireframes, navigation, database design and workflow (v2) |
| `README.md` | Short run guide |
| `v1-demo/` | Earlier rules prototype with **fictional** data and QC scenario tests |

---

## 8. Next steps

**Now:** the owner reviews increment 1. Expected feedback covers priorities, relevance, the watchlist and the layout. Corrections are folded in before or alongside increment 2.

**Increment 2: earnings calls and deeper views**
- Quarterly earnings module:
  - releases picked up automatically from newsrooms
  - transcripts and presentations added by URL, paste or PDF upload
  - a per-quarter summary for each company
  - statements labelled Guidance / Achieved / Analyst expectation, each with its excerpt and source
  - a quarter-on-quarter comparison: new milestones, delays, programmes no longer mentioned (never assumed discontinued)
- A consolidated quarterly SCLC report.

**Increment 3: alerts and fine-tuning**
- Outlook/Teams sending (after the review period) and scheduled daily/weekly digests.
- Calibration of thresholds on real history.
- More sources (Business Wire, conference sites, EU CTIS if accessible).

**Open decisions (owner to answer):**
1. Approval to use the Claude API for extraction and summaries.
2. Email/Teams setup and the test recipients.
3. Licensed feeds for blocked company sites, or rely on press-release wires plus manual add.
4. Which indications to add after SCLC.

---

## 9. Gotchas for whoever continues

- **Keep PowerShell scripts pure ASCII.** Windows PowerShell 5.1 reads BOM-less files in the ANSI code page, so a single en dash ("–") breaks parsing.
- **Use ClinicalTrials.gov exclusions.** `query.cond` expands synonyms (SCLC matches NSCLC), so each indication needs **exclude terms**.
- **Watch for "non-" before an indication.** Text matching treats hyphens, en dashes and em dashes alike, and ignores a match preceded by "non-", so "Non–Small Cell" is not SCLC.
- **A recent edit is not a recent termination.** A trial edited recently may have been terminated years ago. Terminations are only treated as recent when the registry's *actual* completion date is recent.
- **Google News rate-limits** (HTTP 429) if queried quickly. The collector waits longer for that host.
- **Browser storage is per origin.** `file://` and `http://localhost` have separate IndexedDB stores. Data does not carry over between them; use Settings › Data › Export/Import.
- **IndexedDB upgrades need other tabs closed.** If an old dashboard tab holds version 1 open, the upgrade waits. The app now shows a "close other tabs" message, and new tabs release the database automatically.
- **The priority rationale is `ev.reason`; the stated stop reason is `ev.stopReason`.** Don't merge the two fields.
- **Don't spoof a browser identity to get past a 403.** It was tried during development, correctly refused, and is out of scope by design.
