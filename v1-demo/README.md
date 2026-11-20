# Pharma CI Monitor: Stage 1 prototype

**How to open:** double-click `index.html`. It runs from local files with no server, no install and no build step. Only the **Live trial check** tab needs internet, because it calls the public ClinicalTrials.gov API.

## Files
| File | What it does |
|---|---|
| `index.html` | Page layout and styles |
| `data.js` | Demo monitoring universe, sources, news items, trial snapshots and QC cases. **All companies, assets and NCT-DEMO trials are fictional.** |
| `engine.js` | Priority scoring, duplicate clustering, old-item detection, verification routing, trial field-level diff, ClinicalTrials.gov normaliser, email templates |
| `app.js` | Dashboard tabs, filters, analyst overrides, exports |

## Tabs
1. **Executive overview:** 24-hour KPIs (Critical, High, Medium, Low), urgent items, review queue, activity by company and indication
2. **Event register:** every event in the 16-field required format (news events plus individual registry field changes), with an audit trail and CSV export
3. **News intelligence:** filterable tracker; click a row for facts vs interpretation, dates, sources, score breakdown and analyst override
4. **Trial change tracker:** previous vs current record, field by field, marked as material or administrative, with Estimated or Actual shown on dates
5. **Live trial check:** real ClinicalTrials.gov fetch; saves a snapshot in your browser and shows changes on the next check
6. **Alerts & emails:** draft Critical and High alerts, trial-change emails, daily digest and held items (review mode, nothing is sent)
7. **Priority engine:** the 100-point model (30/20/20/15/10/5), Critical/High/Medium/Low bands, mandatory overrides, event-type taxonomy and trial date rules in months; every tab recalculates when a setting changes
8. **Source health:** OK, failed, blocked and needs-access sources with fallbacks
9. **Monitoring universe:** indications, companies, assets and keywords
10. **QC tests:** 23 scenarios run through the engine (pass/fail)
11. **How it works:** pipeline and stage plan

## How priority is decided
1. **Score:** a 0–100 weighted score sets the starting band (Critical ≥85, High ≥70, Medium ≥40, otherwise Low).
2. **Event-type floor:** each event type has a minimum priority. For example, a licensing deal is at least High, and a conference or publication about a tracked asset is at least Medium.
3. **Mandatory overrides:** these events are Critical regardless of score:
   - Phase 3 termination or suspension
   - Phase 3 readout
   - FDA/EMA approval, rejection or major regulatory action
   - Clinical hold
   - Late-stage discontinuation
4. **Verification gate:** events with Secondary only, Conflicting or Unverified status are held for review and never sent as confirmed.
5. **Analyst override:** an analyst can change any priority, with a reason. The change is logged in the audit trail.

## Not built yet (next stages)
Python collectors on a schedule, SQLite storage, Claude API extraction, and n8n email sending.
