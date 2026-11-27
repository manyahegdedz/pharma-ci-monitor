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
- **Data-quality and demo-readiness pass (22 Nov 2026):**
  - **Relevance and headline-company changes: reverted at the user's request (22 Nov 2026).** `js/pipeline.js` is back to the committed version (passing-mention rule, focus-drug-only exclusion override, `PHARMA_RX` wire filter and `headlineCompany()` removed). Known side effect: broad drugs (e.g. atezolizumab) can again pull some NSCLC items into SCLC.
  - **Blocked newsrooms** (`Invoke-SiteFallback` in `collector/collect.ps1`): when a Company newsroom answers 403/401, a bot-check redirect (PharmaMar, Sucuri) or a robots.txt block, the site is not retried or bypassed. The collector reads Google News limited to that site (`site:host when:30d`, then the parent domain), keeps titles/dates/links only, drops job, privacy, filings and other non-news pages, and records the method on the source.
    - Job adverts and SEC filings that the company site also publishes are dropped (`Test-JobOrFiling`). First run: 21 of 21 sources OK, 57 fallback items kept.
  - **Email alerts made usable** (`js/mail.js`, Settings › General › Email alerts):
    - **Setup progress:** 4 ticks: recipients, sending on, folder connected, the flow delivered an email.
    - **Who gets the emails:** recipients per indication can be added and removed right in the card (`quickRecipients()`), the same list as the wizard's step 6. New people get Critical & High immediately plus the weekly summary.
    - **Robust flow expression:** `FLOW_CONTENT` now accepts base64 (`$content`), text or JSON from the OneDrive trigger.
    - **Automatic while open** (`startMailWatch()`): every minute it checks whether the flow has sent waiting emails; every 15 minutes it reloads `data/collected.js`, and if the scheduled collector produced a new run it imports, rebuilds and emails new alerts. Leaving the dashboard open on one PC is enough.
    - **Still manual:** the Power Automate flow must be created once by the user; emails are only produced while a dashboard tab is open.
  - **Second indication: NSCLC** (`seedNsclcProfile()` in `js/seed.js`).
    - **Added automatically** once (meta `seed-nsclc`).
    - **Starter watchlist (to verify):** 10 drugs (osimertinib, amivantamab, lazertinib, Dato-DXd, sotorasib, adagrasib, divarasib, pembrolizumab, ivonescimab, telisotuzumab vedotin) and 10 companies.
    - **Subtypes:** EGFR-mutant, ALK+, KRAS G12C, squamous, early stage. SCLC terms are excluded.
    - **Shared sources** reuse the SCLC source ids, so each newsroom is read once and tagged for both profiles.
    - `config/profiles.json` now has 21 sources (12 feed NSCLC).
    - **First collection in the test browser:** 1,200 trials (page cap), 80 PubMed, 100 labels; 122 relevant NSCLC items.
  - **`DEMO.md`:** a 6-minute pitch script with a pre-flight checklist, click path, strong stories and fallbacks.

- **Clinical Intelligence Summary engine and document updates (23 Nov 2026)** (`js/summary.js`, rule-based – no AI):
  - **Categories:** each update maps to readout, registry change, stop/hold, regulatory, trial start, deal or other (`SUM_CATS`, `sumCatOf`), each with its own template (`SUM_DEFAULTS`).
  - **Extraction** (`extractClinical`): population, primary endpoint met/not met (only as stated), efficacy and safety sentences, HR / CI / p-values, comparator, design and size, follow-up, next milestones; registry fields (arms, endpoints, design, status, completion dates) when the trial is known. Background, quotes from executives and boilerplate are skipped (`BACKGROUND_RX`). Missing items show "Not reported" / "Not disclosed".
  - **Three layers kept apart:** quoted facts with numbered citations; "Interpretation (rule-based – not a reported fact)" (statistical vs clinically meaningful, no superiority without a comparator, never a speculative stop reason); competitive significance from the profile's tracked drugs (same configured target, other tracked assets).
  - **Where:** clicking a news row expands it underneath (`toggleInline` / `inlineSummary` in `js/visual.js`) with the lead sentence and five actions: **Open source**, **Edit tags** (inline, saved without a rebuild via `quickNote`), **Edit priority** (inline; a reason is required, stored as the note override), **Show summary** (pop-up, `openSummaryModal`) and **Full details** (side panel). The summary also appears in the details drawer and in alert emails (`alertMailHtml`).
  - **Settings › Summary formats** (`pSummaryFormats` / `fmtEditor`): a page of format cards. **Default** adapts to the type of news (one template per category, read-only, viewable per category). **+ Add format** creates a named template (one template for every item; can be copied from Default). Each card has **Show format** (pop-up with the template and a live preview on a real item; added formats can be edited or deleted) and **Use this format** (one format in use at a time). Stored in meta `summaryFormats` {list, active}; `sumTemplate()` uses the active added format, otherwise the default for the category.
  - **Updated documents:** the collector re-reads up to 3 recent (21 days) official articles per newsroom per run (`Update-Item`), keeping `prevTitle` / `prevText` / `prevFetched` / `updatedAt` / `versions`. `docDiff()` compares result, primary endpoint, phase, HR, p-value, medians, response rate, patients, trial IDs, safety/hold and regulatory wording, plus added/removed sentences. Endpoint/result/safety changes are Critical; efficacy numbers, phase, trial IDs and regulatory wording are High; the item becomes "Updated", its priority is raised (relevant items only) and a new alert/email (`[UPDATED]`) is sent.
  - **Filters:** Status filter removed; Phase has "Preclinical / Early assets" (`isEarly`, `detectPhase` now returns "Preclinical"). The "Needs verification" tab and dashboard tile are gone – lists show only items confirmed by an official source; the tile is now "Clinical readouts".

- **Simplification pass (23 Nov 2026):**
  - **Profile wizard is 5 steps:** Basic information, Search, Sources, Email alerts, Review & activate. The keyword tables, Search conditions builder and Test search step are gone from the wizard.
  - **Search step** (`searchSection` / `bindSearch` / `generateSearch` in `js/monitor.js`): one boolean line (AND / OR / NOT / brackets / "quotes") stored as `p.search`, with a live count of matching stored articles, plus comma-separated drug and company lists (detail tables folded under "More detail"). A suggested line is built from the existing keywords but only saved once edited. When `p.search` is set, it alone decides relevance in `extract()` (`searchFn` caches the parsed query); Global Monitoring ORs every profile's search line.
  - **Email alerts, simple:** recipients are a plain list of emails per indication (`recipientsEditor`); every Critical or High alert is emailed to them (`queueEmails`); no per-person levels, digests, min-band or delivery settings (the old routing override in `rebuild` was removed). The dashboard writes one file per email to `data/outbox/`; `collector/send-alerts.ps1` sends them through classic Outlook on the PC and deletes each file once sent (the dashboard then shows Sent). It refuses to run without a classic Outlook mail account, so it never hangs on Outlook's first-run window. Power Automate instructions were removed from Settings.
  - **Status on this PC (23 Nov 2026):** classic Outlook signed in; scheduled task "CI Monitor Email Alerts" runs `send-alerts.ps1` every 15 minutes. The first 8 emails (4 tests, 4 High trial alerts) were sent and are in Sent Items. The sender checks Outlook in a separate process with a 45-second limit, so it never hangs on Outlook setup windows.
  - **Settings › Email alerts** shows only the recipient lists per indication. Sending is always on (`mailCfg` forces `on: true`; `since` is set at first start so old alerts are not emailed). Until the browser has folder permission, one button "Allow sending from this browser" is shown; choosing "Allow on every visit" keeps it.
  - **Reports:** daily / weekly / quarterly use the publication date of every confirmed item (news, regulatory, deals, trials), not the first-collected date, so late-collected news is no longer dropped.
  - **Removed:** the "Collector & Run Log" tab (the header's collector link now opens Settings).

- **Monitoring Setup simplified (23 Nov 2026):**
  - **One page per profile** instead of the wizard (`profileEditor` in `js/config.js`): indication + profile name (defaults to the indication), the search line with drugs and companies, email recipients, and a line saying how many sources are watched. Sub-indications, the sources table and priority per type are folded under "More detail". New profiles are saved as Active ("Save & start monitoring") and collection starts at once.
  - **Two statuses:** `profStatus` shows Active or Paused only (draft / archived are shown as Paused; resuming clears them). Cards: name, indication, status, 30-day count, trend line, recipient count; ⋯ menu = Edit, Pause/Resume, Change history (pop-up), Delete.
  - **Sources are automatic:** saving, pausing or deleting a profile rewrites `config/profiles.json` for the website collector (`writeCollectorConfig`, using the folder permission already given for email).
  - **Categories & scoring removed completely** (the page, its editors `sCategories` / `sScoring`, and priority per type in the profile form). The built-in categories and priority rules in `js/engine.js` always apply; earlier saved customisations (meta `eventCustom`, `scoring`) are ignored. Old links to it open Profiles.

- **Other registries and official filings (23 Nov 2026)** – no anti-bot circumvention anywhere:
  - **China Drug Trials (CDE) and WHO ICTRP** (`js/registries.js`): Monitoring Setup › **Import registry data…** loads a team spreadsheet of CDE records (CTR number, drug / former name, title, protocol number, phase incl. III期, scope, sponsor, consent and first-enrolment dates, subjects, status) or an ICTRP export (CSV / Excel / XML; ChiCTR and other registers). Records are stored once (meta `extTrials`) with trial fields only (contact names / emails are never kept) and become trial events for every profile whose drugs they mention (`buildExtTrialEvents`), marked as baseline so bulk imports never alert or email. Each is compared with ClinicalTrials.gov: an exact protocol-number match (needs `orgStudyId` / `secondaryIds`, now kept by `normaliseCtgov`) gives the counterpart and a "China started earlier" flag; a sponsor + drug match is shown only as a possible, unverified counterpart.
  - **Automatic registry files** (`autoImportRegistries` / `importRegistryFile`): files named `cde*` / `china*` (CDE) or `ictrp*` in `data/registry/` are loaded on start, on Run now and every 15 minutes when new or changed (meta `regAutoMod` keeps file timestamps, `regAutoLog` the results). Needs the one-time folder permission. Columns are matched by heading (English or Chinese). The files are git-ignored; `data/registry/README.md` explains the format. The headless-browser scraping of chinadrugtrials.org.cn was deliberately not built into the tool (it works by passing the site's anti-bot check); the team's own exported files are the supported route.
  - **SEC contact email** lives only in `config/sec-contact.txt` (git-ignored; written by the dashboard from Settings, read by the collector), never in `config/profiles.json`.
  - **Registry links** on every drug page: CDE, ChiCTR and WHO ICTRP open in the browser with the drug code copied for pasting.
  - **SEC EDGAR** (`Invoke-Edgar` in `collector/collect.ps1`, `SEC_CIK` in `js/app.js`): for Pfizer, BMS, Jazz, Zai Lab, BioNTech and AstraZeneca the collector reads the official submissions list, keeps 8-K filings with news items (2.02 / 7.01 / 8.01) and 6-Ks from the last 60 days, and stores the press-release exhibit (EX-99) as full text with its headline. The SEC requires a contact email in each request: set in Settings › General (`S.app.secContact`), written to `config/profiles.json` as `secContact`; without it these sources show "Needs contact email". PharmaMar (Spanish CNMV) is not covered. Reader details: the press-release exhibit is any 99.1-style file (ex99-1, dex991, a991…), else the main document (6-K bundles such as AstraZeneca carry the release in the main document and list headlines after "INDEX TO EXHIBITS 1."); 8-Ks without a release take the first sentence of their Item 8.01 / 7.01 / 2.02 section; cover-page wording is stripped; Windows-1252 files and numeric quote entities are decoded; filing dates are stored at noon UTC. First live run (23 Nov 2026): 26 filings (AstraZeneca 12, BioNTech 8, Jazz 2, Zai Lab 2, BMS 1, Pfizer 1) -> 50 events across the three profiles.

- **Email and update fixes (23 Nov 2026, evening):**
  - **Folder choice:** `folderHandle` / `projectDir` accept a parent folder and switch to its `pharma-ci-demo` subfolder (the one with index.html); a folder without the dashboard is refused. The Email alerts card shows the folder and a **Change folder** link. Emails written to another folder are written again to the current one (`writtenTo`).
  - **"Sent" means Outlook says so:** `flushOutbox` reloads `data/sent-log.js` (`reloadSentLog`) and marks an email sent only when Outlook's own log lists it; an email whose file vanished without a log entry is written again. `syncSentLog` drops older "sent" marks that the log does not confirm. (Before this, deleting misplaced files made the dashboard think they had been sent.)
  - **Per-indication emails:** an alert is queued for an indication only if the item is Critical/High and Relevant *for that indication*; `mailStillValid` cancels queued emails that no longer qualify (status "cancelled", file removed) – this stopped [LOW] emails to SCLC/NSCLC for Global-only items.
  - **No false document updates:** the collector ignores re-reads that only add text (nothing removed – e.g. references or "About" sections loaded more completely); `docMetrics` compares only the first 3,500 characters of the release. Five false "[UPDATED]" items from 23 Nov were cleared, and `importCollected` drops withdrawn updates.

- **Collection every 2 hours (24 Nov 2026):** the Windows task "CI Monitor Collector" repeats every 2 h (`collector/schedule-task.ps1 -Hours 2`); every source in `config/profiles.json` has `frequencyHours: 2`; profiles and their sources were migrated once to 2 h (`every2h` flag in `migrateProfile`), new profiles default to 2 h, and the dashboard's API collection (ClinicalTrials.gov, PubMed, openFDA) is due every 2 h as well. Google News is still paced at one request per 6 s.

- **Design Guide redesign (24 Nov 2026, from Mohit’s “News Alert Monitoring System – Design Guide”):**
  - **Three levels, no scores** (`js/tiers.js`): every item gets one of the guide’s 16 event types (`GUIDE_TYPES`, mapped from the detailed detector by `guideTypeOf`) with its default tier. `tierFor` then applies, last rule winning: the profile's own levels (`p.tierMap`, set in Monitoring Setup › Profiles › Priority levels; the old personal map `S.tierMap` is no longer applied) → thresholds (`sizeTierOf`: PCD / SCD shifts, enrolment and site changes, status, deal size, approving regulator; acceleration option) → ready-made switches (`TIER_SWITCHES`; “watched asset in headline → up one” on) → your IF/THEN rules (`S.tierRules`, two conditions, 25 max) → a manual move. Passing mentions are Low. `scoreEvent` is no longer used for the level; reasons are plain sentences.
  - **Watchlist form** (`js/watchlist.js`): names only – companies, drug names, indications, therapeutic areas, targets, topics, trials, exclude words, “Match when” (any keyword / company and asset or indication) – plus filters: source type (journals off), event type, region, freshness (7 days), duplicate grouping, language; “Preview matches” on the last 30 days. Stored in `p.watch` (`migrateWatch` converts old keyword profiles); the Boolean search line is gone.
  - **Delivery** (`js/mail.js`): only High is emailed at once (subject `[HIGH] Company | Asset — event`; more than 3 High within 30 minutes are combined); Medium goes to a daily digest (08:00 Mon–Fri) and Low to a weekly digest (Monday 08:00), checked every minute while the dashboard is open (`queueDigests`). Emails carry a “Read source” button; moving / muting is done in the dashboard (one-click actions in email need a server).
  - **News card** (`renderCard` in `js/summary.js`): priority badge, event and event date, company · asset · indication, what happened, key findings (previous → new for changes), significance [Analysis], source with other sources; fields that don’t apply are left out; 100–180 words by default. Settings › Summary: format (card / bullets / paragraph / table row), length, fields, extra data per event type, analysis line, UK/US spelling, abbreviations, email vs digest, my instructions (kept, not applied – rules can’t follow free text), uploaded .md/.txt template (headings or [placeholders] become fields), preview on the last 3 alerts.
  - **Settings › Alert rules** (`js/rulespage.js`): switches, IF/THEN rules (matches in the last 30 days, contradiction flag, order, on/off), thresholds with validation, a live High/Medium/Low preview for the last 30 days. Moving an alert offers “Always do this for [event type] in [watchlist]?”; every alert has **Mute keyword**.
  - **Trial record updates** (`js/trialcompare.js`, ClinicalTrials.gov only): the same NCT trial compared with its own earlier registry versions. Source = the snapshot history (every check reads the full official record; a new snapshot is saved when it changed; never overwritten). ClinicalTrials.gov's own version-history pages refuse automated access (HTTP 403), so they are only linked (`?tab=history`), never read. **On screen** (News & Alerts › Show summary, the news-item side panel, the trial side panel; `tcBox` + `tcMount`): tiles (monitored since, versions saved, changes found, last registry update), **What changed since <first version>** – one before → now card per changed field (from `diffTrialRecords`: level, plain change such as "Delayed by 6.0 months", [Analysis] implication), **Update by update** timeline; no change yet → a note plus the current record as fact cards; a trial not stored → its current record read live by NCT ID with **Track this trial** (adds it to the profile's `trialIds`). Trials = the item's NCT IDs, else a monitored trial of the profile named by acronym in the headline/opening text (`tcIds`). **Emails** keep 1–2 text lines from the saved versions (`trialCompareLines`, hidden `compare` summary field); on screen those lines are left out (`tcSummary`). The side panel opens the copy of an item in the profile being viewed (`scopedEvent`).
  - **Settings history** (`saveArea` / `loadAreas`): each area saves versions (restore), Compare with default, Reset to default; empty = team default.
  - **Collection every 15 minutes** for news sources (task “CI Monitor Collector”, `schedule-task.ps1 -Minutes 15`, no overlapping runs); ClinicalTrials.gov, PubMed and openFDA stay every 2 hours.
  - **Not built (needs a shared server):** shared team watchlists with “Make my copy” and subscribers at their own tiers, admin promotion of settings, one-click email actions without login, free-text summary instructions (needs AI).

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

## Clinical news summary template (Pharma_Clinical_News_Summary_Prompt_Template.docx) – 24 Nov 2026
- `js/brief.js` (loaded after summary.js) replaces the news card everywhere: `renderSummary(e)` now returns `renderBrief(e)` (feed pop-up, row expand lead line, Settings › Summary preview). `renderSummary(e, template)` still gives the detailed field sheet.
- Card: priority badge (High #E8590C / Medium #2563EB / Low #6B7280, no score) · category | event date (`*` = publication or registry-update date) · Company × Partner | Drug (code) | Disease tags · What happened? · Key findings / update (readout: Trial/Efficacy/Safety; registry: Status/Reason/Enrolment; deal: Structure/Financial terms/Scope; regulatory: Trial/Efficacy/Safety) · Next reported · Significance [Analysis] · Source · collapsed View details.
- `briefData(e)` is the single extractor: drops datelines, wire tags, tickers, Title-Case sub-headlines, truncated teasers, executive quotes, company boilerplate, disease background and market forecasts (forecast figures are never shown as deal terms). Disease tags come from the trial's condition, then the headline/text – never only the profile label.
- Emails: Template B `briefAlert` (instant High alert; subject `[HIGH] Company | Drug — Category in disease`), Template A `briefDigest` (daily = High + Medium; weekly = all three; High full card, Medium condensed, Low one line; Top lines; counts), Template C `briefRoundup` (one row per item + Period in brief [Analysis]). Weekly style is chosen in the Email card (`S.app.email.weeklyStyle` digest | roundup). "Preview emails" link opens all three on real items; nothing is sent.
- Review samples approved by the user: `samples/summary-samples.html`.

## Official APIs twice a day (24 Nov 2026)
- ClinicalTrials.gov, PubMed and openFDA are now checked every 12 hours (profile `frequencyHours: 12`; existing profiles migrated once via the `every12h` flag in `migrateProfile`). News sources stay every 15 minutes (task "CI Monitor Collector").

## News collection twice a day (24 Nov 2026)
- Task "CI Monitor Collector" now runs daily at 07:30 and 19:30 (`collector/schedule-task.ps1` with no arguments; `-Times`, `-Hours` or `-Minutes` still available). Every source has `frequencyHours: 12` (one-time migration via the `newsTwiceDaily` flag; new sources and SEC filings default to 12). The Outlook sender task stays every 15 minutes, so High alerts go out shortly after each collection.

## Only High, Medium and Low (24 Nov 2026)
- "Critical" is gone everywhere: the older scoring engine (`bandFor`, event floors, registry Phase 3 stop override) now gives High; the per-event floor menu offers High/Medium/Low only; saved alert settings with "Critical" are migrated to High in `migrateProfile`. `toTier`, `RANK.Critical` and the `.p-Critical` style remain only so any old saved value shows as High.

## Summary settings drive the new card (24 Nov 2026)
- `briefRows(e, set)` (js/brief.js) applies Settings › Summary (`cardSet()`): fields and their order (also from an uploaded template), length budget (short 60 / standard 180 / detailed 300 words, with room kept for Significance), extra data per event type, analysis line on / off / "end" (an ANALYSIS section at the end of the digest), UK spelling and spelled-out abbreviations (own wording only), format card / bullets / paragraph / row, and a separate email format. `renderBrief`, `briefAlert` and `briefDigest` all use it; the settings preview renders the new card. Default "Other sources" is now off (they sit under View details, per the summary template). Free-text "My instructions" is still stored but not applied (rule-based summaries).

## Summary accuracy fixes (25 Nov 2026)
- brief.js: drops company boilerplate ("We aspire…", "More than 45 years ago…"), company-voice and SEC form text (Rule 12g3-2, EX-99); splits a teaser sub-headline from the "Company (NYSE: X) today announced" lead, with `bLead()` as fallback for releases whose punctuation was lost; prefers today's announcement over "As previously announced"; disease from headline → announcement → body, profile label only when the article names it (more conditions incl. RSV, Sjögren's, adenocarcinoma); drug name ranked by headline, mentions and short forms (zoci), two-word ADC names, chemo backbones ranked down, trial acronyms and "Registrant" excluded; stopped-programme significance uses the reason the source gives; rows cut below 70% are dropped; one analysis per item is cached.
- tiers.js: headline checks before the text-guessed type (quarterly results → earnings; "to present at … conference" → company news; "approved in US/EU…" → regulatory decision; deal types without deal words in the headline → company news). The approval-regulator threshold now recognises "Food and Drug Administration" / "approved in the US" as FDA (and EU, Japan, China wording).

## Email for High only (25 Nov 2026)
- No daily or weekly digest emails: `DIGESTS_ON = false` in js/mail.js makes `queueDigests` a no-op, and `mailStillValid` cancels any digest queued earlier. Only High items are emailed (one per item; more than 3 in 30 minutes are combined into one High email). Medium and Low stay in the dashboard feed (route "Feed only"). The weekly-style option and the digest/roundup previews were removed; Settings › Summary no longer offers "analysis at the end of a digest". Set `DIGESTS_ON = true` to bring digests back.

## UI matched to the Design Guide screens (25 Nov 2026)
- Settings › Alert rules: "My priority settings" card – High/Medium/Low radio columns, changed rows highlighted ("your change; team default is …"), first 6 types + "Show all 16 event types", ready-made switches and own rules as toggles; "My rules" builder card; "My alert thresholds" – coloured Low/Medium/High bar with markers for the PCD shift, "Low below / High above" cut-offs, acceleration option and 30-day preview, other measures as compact rows. CSS: `.gcard .gmap .gdot .gtoggle .gbar .gcuts` in index.html.
- Settings › Summary: "My summary settings" (uppercase sections, full-width segmented Format/Length, two-column Fields with "Source (always on)", Extra data chips, My instructions, Upload template + Preview on last 3) beside "Preview".
- Watchlist form: each field a bordered box of blue chips (exclude words red), Match when as radio buttons.
- High alert email (brief.js `briefAlert`): HIGH · category · date + "Watchlist" pill, headline, label/value rows (What happened, Trial/Efficacy/Safety…, Significance [Analysis], Why High, Source with other outlets), buttons Read source / Move to Medium / Mute "drug", footer "You get this because you follow …". Move and Mute link back to the dashboard (`#/news/latest/act=…`), handled by `emailAction()` – it asks before changing anything.
- Priority pills use the summary-template colours everywhere (High orange, Medium blue, Low grey); the guide's mock-ups use red for High.

## Intelligence 360° tab (25 Nov 2026)
- New sidebar section `pi360` ("Intelligence 360°", route `#/pi360/main`, `pPi360()` in pages.js) shows `pi360/index.html` in a frame, with a "Demonstration data" label and an "Open full screen" link; the global filter bar is hidden there. `pi360/index.html` is a copy of the claude.ai artifact "Pharma Intelligence 360°" (version of 24 Nov 2026): self-contained, its own demonstration dataset inline, loads only Google Fonts, no network calls; its download/sample features only work on claude.ai and are skipped here. It does not read or change the monitor's data. Updating the artifact does not update this copy – copy the new HTML over pi360/index.html.

## Intelligence 360° on live data (25 Nov 2026)
- `js/pi360live.js` – `pi360Live(win)` builds the page's dataset from the monitor each time the tab opens: companies and drugs from the profiles (watchlists), trials from the ClinicalTrials.gov records the collector holds (kept when a tracked company sponsors/collaborates or a tracked drug is an intervention, or a news item cites the NCT), drug stage from those trials and FDA labels, events from analysed news (only items about a tracked company, drug or trial), regulatory items (filed under a drug), deals (financial terms from the summary card), results (efficacy sentences, filed under a trial), publications, and registry changes. Verification codes: P = official source among the sources, U = media/wire only, R = watchlist entry not re-checked. Financials, patents and the early-stage sample profiles have no live source and are empty; reference lists (therapy areas, modalities, stages, early-stage definitions) are kept.
- `pi360/index.html` (copy of the artifact) has small patches: the hook after `"use strict";` that calls `window.parent.pi360Live(window)` (falls back to the built-in data on any error), `coOfName` also reads `window.PI_SPONSOR`, demo defaults (revmed / daraxonrasib / pdac, alias QA test, "Start here" box, two notices) read `window.PI_DEF` / `window.PI_LIVE`. Remaining "demonstration" wording is reworded on screen by the adapter. Opened on its own (outside the dashboard) the page still shows its built-in demonstration data, so the full-screen link was removed.

## Run collector button; Company & Asset Intelligence removed (25 Nov 2026)
- Top bar "Run collector" (`requestCollectorRun()` in mail.js): writes data/requests/run-collector.json through the folder permission; the Windows task "CI Monitor Run Requests" (collector/run-requests.ps1, registered by collector/schedule-requests.ps1, every minute, exits at once with no request) deletes it and starts the "CI Monitor Collector" task (or collect.ps1). The page polls data/collected.js every 20 s and loads the results when generatedAt changes; it reports when the task is missing (no pick-up within 3 min, read from data/requests/status.js) or nothing arrives in 20 min. data/requests/ is git-ignored. `toast()` shows short messages.
- The "Company & Asset Intelligence" section (Companies, Assets, Pipeline, Earnings Calls) is removed from the navigation. Company/drug links (`data-ent`) open Intelligence 360° on that company or drug page (`#/pi360/main/company:Name`, `pi360Hash()` resolves aliases/brands via the profiles; names not on a watchlist open the overview). Old #/intel routes fall back to the Dashboard. The functions rCompanies/rAssets/pPipeline/rEarnings remain in the code but are not routed.
- Fixed: collectorStatusCard referenced a removed variable (hrs).

## UI redesign to the Intelligence 360° look (26 Nov 2026)
- `css/ui.css` (loaded last) is the design layer: Public Sans + Source Serif 4 titles, white surfaces on #F3F5F4, slate ink, blue accent #2747A8, thin lines, 28–32 px page padding, panels/tables/buttons/tabs/filters restyled. New default theme `clean` in THEMES (visual.js); older themes still selectable.
- Shell (index.html + renderShell in pages.js): brand moved into a white sidebar with groups Monitor / Explore / Set up; white top bar (search, profile, status, Tour and bell as icons, Run collector, Run now); filters + section tabs sit inside the sticky #topbar; the duplicate section-name bar is gone and tabs show only for sections with several pages.
- Filters (filterBar in app.js): Period, Priority, Company, Drug always shown; Event type, Keyword, Subtype, Phase and presets behind "More filters" (opens itself when one of them is set).
- Page descriptions show as a subtitle again (compactLeads disabled). Chart priority colours: High orange, Medium blue, Low grey.
- The Node.js server work is in git stash@{0} ("Phase 1 Node.js server (paused…)"); restore with `git stash pop` on branch node-server-phase1.

## Database mode – Supabase (26 Nov 2026)
- `supabase/schema.sql` (run in Supabase SQL Editor): allowed_emails (invite list, role), app_users (filled at sign-in by trigger / join_if_invited()), records (store,key,value jsonb – every dashboard store), counters + next_keys()/bump_counter() for numbered stores, mail_outbox (held/queued/sending/sent/failed/cancelled), audit_log (trigger; bulk stores not logged). Row Level Security: members only; admins manage invites; only the service role moves queued mail to sent. `supabase/README.md` = setup steps.
- `config/supabase.js` (git-ignored; copy of config/supabase.example.js) holds the project URL and anon key; when present, index.html loads supabase-js 2.45.4 from jsdelivr and `js/cloud.js` replaces the db methods with Supabase calls (paged reads of 1000, upserts of 500), keeps folderHandle in the browser (`localDb` = untouched copy of the IndexedDB store), and `cloudAuthGate()` (called first in boot) shows sign-in by emailed 6-digit code, checks the invite, and on an empty database offers to copy this browser's data. Top bar shows the person and Sign out.
- Email in database mode (`cloudMailSync()` in mail.js): every email is stored in mail_outbox – as "held" when Outlook on a PC sends it (row marked sent from the sent log), or "queued" for the server sender when Settings › Email › Sent by = "The database server". The server-side sender (Supabase Edge Function on a schedule) is the next step.
- `tests/cloud-harness.html`: 17 checks of js/cloud.js against an in-memory stand-in for Supabase (save/read/update, settings, folder permission local, numbering, 2,300-row paging, delete/clear, first-run copy). It shares the browser storage of the dashboard on the same address: it only adds and removes two TEST- profiles.

## Access per indication (26 Nov 2026)
- `supabase/002_indication_access.sql`: table `profile_access` (viewer / editor / owner per indication and person); Row Level Security on profiles, alerts and `mail_outbox` by indication; Global Monitoring visible to all members, changed by admins only; the creator becomes owner; the first admin owns existing indications.
- `js/cloud.js`: `loadAccess()` at sign-in, `cloudAccess(pid, p)`, `cloudMembers`, `cloudSharing`, `cloudSetShare`. Before 002 is run, everyone keeps full access (`CI_ACCESS_ON` false).
- `js/config.js`: indication cards show a Viewer / Editor tag; Edit and Pause only for editors and owners; Share… and Delete only for owners; `openShare(pid)` dialog.
- `js/app.js` boot: viewers never write profiles at start-up; only admins seed; "No indications shared with you yet" screen.
- Known gap: raw items, trials, labels and shared settings (`meta`) are readable by all members.
- `tests/cloud-harness.html`: 23 checks, including sharing.

## Toward 8.5–9: people, scoring check, suggestions, server email (26 Nov 2026)
- `js/admin.js` (new): `pPeople()` Settings › People (admins: invite, role, deactivate, who sees which indication); `pScoreCheck()` Settings › Scoring check (rate a sample, agreement / High precision / High recall, confusion matrix, per-type suggestions; ratings per person in meta `scoreCheck-<userId>`); `suggestBox`/`ctgovSuggest` in the profile form (drugs and industry sponsors from active phase 2–3 trials on ClinicalTrials.gov; SCLC excludes NSCLC trials; chemo backbones and combinations dropped).
- `js/cloud.js`: `cloudPeople`, `cloudInvite`, `cloudUninvite`, `cloudSetMember`, `cloudMailStatus`, `cloudMailTest`.
- `js/mail.js`: with "Sent by: The database server", a status line (sent / waiting / failed, last error) and "Send a test email to me".
- `supabase/functions/send-mail/index.ts`: Edge Function sender (Microsoft Graph or Resend), claims queued rows, 3 attempts, never auto-retries "sending". `supabase/003_mail_sender.sql`: pg_cron every 5 min via pg_net, URL + secret in the vault. README step 6.
- `supabase/IT-APPROVAL.md`: data, access, keys and open points for IT.
- Still browser-run: collection and scoring happen when a dashboard is open; the server only sends.

## Server collection – no PC needed (26 Nov 2026)
- `server/serverrun.js`: environment-neutral run of the dashboard's own code – RSS/Atom feeds of active indications (regex XML parser, same `R-<SHA1 16 hex>` item ids as the PC collector, per-feed frequency in meta `serverFeeds`), ClinicalTrials.gov / PubMed / openFDA for due indications (`runBrowserCollection`), then `rebuild()` → alerts → `queueEmails` → `mail_outbox` (held/queued per Sent by). Summary in meta `serverRun`; `S.app.serverRun === false` pauses it.
- `server/run.mjs`: Node 20 loader – minimal page stand-in, loads `js/*.js` in index.html order via `vm.runInThisContext` (strips `boot()`), service key via env, feeds fetched directly. `server/package.json` (supabase-js 2.45.4).
- `.github/workflows/server-collection.yml`: every 3 h + manual (force); secrets SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY; schedule only from `main`.
- `supabase/004_server_collection.sql`: `next_keys` / `bump_counter` allow the service role.
- Settings › General: "Server collection" switch and last-run line (database mode).
- `tests/server-harness.html`: 13 checks (scripts load without the page, RSS/Atom parsing, dedupe, scoring, held email, frequencies, switch-off). The Node loader itself has not been run yet (no Node on the dev PC) – first real run is in GitHub Actions.
- Not on the server: newsroom pages without a feed, SEC filings (PC collector).

## FIH Tracker (27 Nov 2026)
- Port of the team's PowerShell FIH tracker (zip "FIH CLAUDE CODE": screen_quarter, fetch_assess, press_search, apply_rules, apply_overrides; deep_check, audits, Excel exports and Part 2 landscape left out).
- `server/fih/fihengine.js` (globalThis.FIH, runs in Node and the browser): runQuarter (screen → assess industry actual-start + P4 → news → rules → decisions), applyDecisions, nameVariants, parseRss. Rulebook copy in `server/fih/RULEBOOK.md`; seeds in `server/fih/seed/`.
- `server/fih-run.mjs` + `.github/workflows/fih.yml` (Mondays + on demand): meta `fih-<Y>-<Q>`, `fih-index`, `fih-overrides`, `fih-identity`.
- `js/fih.js`: Explore › FIH Tracker (FIH / NOT FIH / Not sure / Excluded / All trials / Method & coverage), quarter picker, team-scope toggle, funnel, filters, detail panel, analyst decisions (meta fih-overrides, applied client-side), CSV/Excel (SheetJS from cdnjs).
- Tested in the browser against live ClinicalTrials.gov (Q4 2026, 8 trials; CTIS and news skipped there because of CORS): established drugs NOT FIH, 4 Phase 1 FIH agreeing with the team's decisions. The Node runner itself has not run yet.
- site-upload for Netlify must include server/fih/fihengine.js.

### FIH Tracker – gaps closed against the original tool (27 Nov 2026, maithili/dev)
- Engine: single-study check (deep_check.ps1) for "Likely FIH" trials – protocol number + drug target within the same sponsor; an earlier same-sponsor study now blocks the two single-registration shortcuts (weakly characterised identity, AdisInsight) and adds the P1 "same target" note, as in apply_rules.ps1. `t.deepCheck`, `q.run.deepCheck`.
- Reviewed Q3 2026 audit (audit_apply.ps1) as data: `server/fih/seed/audit_2026_Q3.json` (77 reviewed decisions, 10 estimated-start decisions, AXT-1003 insert, biosimilar rule, later-phase rule, audit rows, analyst facts incl. ISRCTN/source rechecks, Excel comparison). `FIH.applyAudit` runs after the rules and before analyst decisions; tool first pass kept as `t.preAudit`, flag "Audit-corrected".
- Part 2 landscape: `server/fih/seed/landscape_2026_Q3.json` (83 rows, team research under server/fih/PART2_RULES.md) → `q.landscape`. Other quarters get draft rows (registry facts only, the rest NA + review). Row edits: meta `fih-land-<Y>-<Q>`.
- Decision log: `FIH.tagDecision` (rule demonstrated, code/INN aliases, earliest exposure) on load, on save and in the runner; `FIH.LESSONS`. Own-protocol decisions are labelled "Verified (own protocol check)". CTIS same-trial match is case-insensitive.
- Runner: passes the audit/landscape seeds when they exist for the quarter; with no --quarter it re-runs the just-ended quarter once in full if its last run was "to date". Workflow timeout 180 min.
- Page (`js/fih.js`, `js/fihx.js`): Dashboard (focus vs compare quarter, KPI deltas, classification by quarter, comparison table, FIH breakdowns, asset lists), 16 columns, screening-criteria panel (6 groups, default = team funnel), filters (phase, status, updated in last 1/7/30 days, evidence, Likely FIH, flag), Estimated start tab, All trials (whole screen, reason not classified), Audit (analyst sheet vs tool; Excel / Independent / Final), Decision log (+ DECISION_LOG.md download), Method & coverage (coloured coverage, run, disagreements, how the rulebook is applied), fuller detail panel (sources, rule, independent classification, rationale, single-study check, audit evidence, all record fields).
- Downloads: tab exports with the original 34 / 20 columns, real dates, autofilter, links, Notes sheet, copy as CSV; workbooks via xlsx-js-style (jsdelivr, falls back to plain SheetJS): full PRELIMINARY workbook (11 sheets), FIH-only sheet, cumulative `FIH_Tracker_<Year>.xlsx` (new, or update the team's file: rows kept, Analyst notes kept, gone rows grey "Not in current run", manual rows yellow), Part 2 workbook (Landscape Final + Master Sheet).
- Tested in the browser preview on a 30-trial slice of Q3 2026 (live CT.gov; CTIS/news skipped for CORS): views, detail, workbooks (built in memory) and the tracker update. Still not run: the Node runner on GitHub Actions.

## Intelligence 360° › Priority companies (27 Nov 2026, maithili/dev)
- The "Strategic Company Intelligence Hub" prototype is merged into Intelligence 360° as three dashboard tabs next to "Intelligence 360°": Priority companies, Benchmarking, Threats & opportunities (`js/pi360hub.js`, `piHubPage(tab)`, routes `#/pi360/priority|bench|radar`). The prototype's demonstration data is not used.
- Data: the Trials Intelligence dataset (ClinicalTrials.gov, watchlist indications, `ctiReady`), watchlist assets (targets/MoA) and the monitor's analysed news – the data logic is the removed Company Hub's `hubBuild` / `hubRelevance` / `hubInsights` / `hubRadar` (git 6dabe61^:js/hub.js).
- Priority companies: Bristol Myers Squibb and Boehringer Ingelheim by default (cannot be removed); "+ Add a company" adds any industry sponsor with programmes in the watchlist indications (meta `pi-priority`, shared); added companies can be removed.
- Not repeated (already in Intelligence 360°): pipeline, trials, deals, news, timeline, reports, company profile – the workspace links to the company's Intelligence 360° page. Not ported: the prototype's deal page, report builder, AI assistant, strategic move tracker (news/deals already cover it) and settings page.
- Workspace: KPIs, therapeutic-area / indication landscape (phase mix, lead programme, competitor companies and programmes), activity signal by area, upcoming milestones (primary completion dates of own active trials in the next 18 months), competitor activity in shared indications. Benchmarking and radar as in the hub, limited to the priority companies.
