# Demo script – Pharma CI Monitor (about 6 minutes)

**The problem (30 s).** Competitive-intelligence teams track trials, approvals, readouts and deals for each indication across dozens of company sites, registries, regulators and journals. It is manual, it duplicates effort, and important changes get missed.

**The answer (one line).** Pharma CI Monitor watches all of it per indication, removes duplicates, puts the official source first, prioritises what matters and explains why – on a laptop, with real data and no server.

---

## Before you present (checklist)
- [ ] Open `index.html` in Edge or Chrome and press **Ctrl+F5**; press **Run now** once so the official APIs are fresh.
- [ ] Header shows **Last collector run** in the normal colour (not amber). If amber, run `collector\collect.ps1`, then **Run now**.
- [ ] Scope (top left) = **Global Monitoring**, Period = **Last 30 days**, no filters set.
- [ ] Settings › Email alerts: flow set up and one test email received (optional but strong).
- [ ] Pop-ups allowed for the page (Briefing PDF).

## Flow

| # | Where | Say | Click |
|---|---|---|---|
| 1 | **Dashboard** | "This is the cockpit for one or more indications." Read the **In brief** line aloud. | Hover a bar in *Activity by week*, a dot in *Key developments*. |
| 2 | Dashboard › tile **Critical & high** | "One click from a number to the evidence." | Click the tile → Latest News opens filtered. |
| 3 | **Latest News** | "One row per development – the official source first, press coverage merged underneath." | Click a headline → it opens underneath (open source, edit tags, edit priority with a reason); **Show summary** opens the **Clinical Intelligence Summary** in a pop-up: endpoint, efficacy, safety, statistics, status, competitive significance – every fact quoted with its source, gaps marked “Not reported”. Mention **Settings › Summary formats** (editable per event type). |
| 4 | Scope → **Small Cell Lung Cancer** | "Each indication is its own profile." | Show the Dashboard again: tiles and charts change. |
| 5 | Story **SCLC – DeLLphi-305** | "Amgen's IMDELLTRA + IMFINZI cut the risk of death by 58% in first-line ES-SCLC – flagged Critical, with the company release first and 10+ press reports merged." | Click the headline; show sources and the trial ID. |
| 6 | Scope → **Non-Small Cell Lung Cancer** | "A second indication, running independently, with its own drugs, companies, keywords and exclusions." | Latest News: FDA approval of neladalkib (ALK+ NSCLC) and the FDA rejection of Summit's ivonescimab; Roche's divarasib head-to-head win. |
| 7 | **Trial updates** chip | "Changes in ClinicalTrials.gov records are detected automatically: new trials, stopped trials, date slips." | Click the chip. |
| 8 | **Company & Asset Intelligence › Pipeline** | "Who is where in the race." | Tick *Include untracked drugs*; click a drug for its timeline. |
| 9 | **Reports** | "Leadership gets a clean, sourced report." | Weekly summary → **PDF**; or Dashboard › **Briefing PDF**. |
| 10 | **Monitoring Setup › + New profile** | "A new indication in one short form: the indication, one search line like ("pancreatic cancer" OR PDAC) NOT pancreatitis, and who gets the emails." | Type the indication and a search line – the live count shows how many stored articles match; **Save & start monitoring**. |
| 11 | **Bell / Alert History** | "Critical and high alerts reach each indication's recipients by email from Outlook – no server, no passwords." | Show the Email column (Queued / Sent). |

**Close (20 s).** "Accuracy first: every fact is quoted and linked, nothing is invented, only officially confirmed items are shown, and edited press releases are compared version by version. Next step: a shared backend so the whole team sees the same data, and an AI layer for extraction and summaries once approved."

---

## Strong stories in the current data
- **SCLC:** Amgen – IMDELLTRA® + IMFINZI® reduced risk of death by 58% in first-line ES-SCLC (DeLLphi-305) – *Critical*.
- **SCLC:** Zai Lab – DLL3 ADC (zocilurtatug pelitecan, ZL-1310) high response rates, heading to Phase III.
- **NSCLC:** FDA approves neladalkib in advanced ALK+ NSCLC – *Critical*.
- **NSCLC:** FDA rejects Summit's PD-1/VEGF bispecific ivonescimab – *Critical*.
- **NSCLC:** Roche – divarasib superior head-to-head vs approved KRAS G12C inhibitors (Phase III).

*Stories depend on the data collected on the presenting PC; re-check the headlines after the final Run now.*

## If something goes wrong
- **A page looks empty** – check the Period (try *Last 90 days*) and clear filters (*Clear all*).
- **Header amber** – the website collector has not run recently; the official-API data is still live.
- **Briefing PDF does not open** – allow pop-ups for the page.
- **Tour** – the ▶ Tour button in the header walks through the same flow automatically.
