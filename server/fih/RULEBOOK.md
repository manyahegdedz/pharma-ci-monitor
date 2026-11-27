# FIH Trial Identification: Final Rulebook (team-provided, 23 Nov 2026)

This is the governing specification for classification and output. The scripts in `quick/` implement it as far as automated, plain-fetch sources allow; see "Implementation notes" at the end.

## 1. Objective and definition
- Identify the First-in-Human (FIH) trial for every investigational asset: the earliest verified clinical study, anywhere in the world, in which that specific asset was actually given to humans for the first time.
- Decide at the ASSET level, regardless of indication, country, sponsor or registry.
- Never call a trial FIH just because it is Phase 1, was registered first, or is labelled "first-in-human".
- Final deliverable: FIH trials only. All other statuses are kept in supporting/audit views.

## 2. Final status categories
- **FIH**: earliest human exposure established under Section 8.
- **NOT FIH**: earlier human exposure verified; always record the earlier trial ID and date.
- **NA – Not confirmed** (display label **"Not sure"**): evidence insufficient; state exactly what is missing. Sub-flag **"Likely FIH"** where it applies.
- **Excluded**: out of scope under Section 6.

FIH evidence labels (must appear in the rationale):
- "FIH (sponsor/registry confirmed)"
- "FIH (single registration, actual start; no dosing announcement)"
- "FIH (user-confirmed)": analyst override; record who, when and why.

## 3. Step 1: resolve asset identity (always before classification)
- Collect every name: development code, INN, brand, registry other names and secondary IDs, former names (曾用名), partner/licensor/previous-owner codes, AdisInsight Alternative Names, sponsor protocol-number prefix.
- Search hyphen and no-hyphen variants separately (SGT003 and SGT-003).
- Internal long code vs public short code: match on sponsor + target/mechanism + indications + lead investigator/site + dates; record "identity inferred" unless officially stated (TJ037130 = TJ-C64B).
- Licensing/acquisition/renaming: earlier owner's trials count (UGN-501 = ICVB-1042, NCT05904236 from 2023-06-01 → NOT FIH).
- Corporate groups: parent/subsidiary/sister company trials count (SI-B036 US trial NOT FIH: Sichuan Baili dosed it in China first, NCT07606612 / CTR20261986, 2026-06-11).
- Same code, different asset is NOT a match; confirm sponsor + modality (Sungen SGT003 vs Solid SGT-003).
- Shared components (same antibody in ADC/conjugate, sister constructs): plausible but undisclosed → NA – Not confirmed (JNJ-98768111; AVL-102 vs AVL-101/AVL-1100).
- Multi-asset trials: classify EACH investigational asset separately (NCT07661641: [225Ac]Ac-A9-0642 FIH; [177Lu]Lu-A9-0631 NOT FIH).

## 4. Step 2: sources, search order, access rules
Registries in order: ClinicalTrials.gov (API v2 full records) → China CTR → ChiCTR → EU CTR/EudraCT → EU CTIS (POST /ctis-public-api/search, searchCriteria.containAll) → CTRI, jRCT, ISRCTN, ANZCTR. WHO ICTRP for discovery only.
Supporting evidence: company press releases/IR, exchange filings (SEC, HKEX, SSE/SZSE), regulatory notices (FDA IND, CDE), PubMed/Europe PMC, conference abstracts, AdisInsight (user subscription; if not accessible: "AdisInsight check: PENDING user confirmation").
Access rules (mandatory): normal fetch only; no headless browsers, bot-detection workarounds, spoofed user agents, hidden automation or CAPTCHA solving. A source that does not open is skipped for that run and recorded as "Not open"; never silently skipped. Currently Not open: China CTR and LinkedIn (CTR numbers cited in CT.gov records may be used). A missing record in one registry never proves no earlier human study exists.

## 5. Step 3: what counts as human exposure
Counts (later trial → NOT FIH): any earlier interventional study of the asset (any sponsor, partner, previous owner, group company, country, indication; incl. healthy-volunteer and IITs); expanded access / compassionate / named-patient use with documented dosing (SL-28: NCT06872489, dosed from Feb-2024); earlier study with a different route or formulation of the same active entity (ICVB-1042 IV → UGN-501 NOT FIH).
Does NOT count: registered but not started (withdrawn, enrolment 0, not yet recruiting, estimated start only); imaging/diagnostic-only studies of the same ligand when assessing a therapeutic radioligand (68Ga-FC516 vs 177Lu-FC516; 64Cu-PD-32766 vs 225Ac PD-32766T; FL-091 vs SKL35501).
Does NOT reset FIH: new indication, country, combination partner, dose expansion, new formulation/route of a dosed asset; sponsor "first-in-human" labels when earlier dosing exists.

## 6. Exclusions (status = Excluded)
- Biosimilars (HLX18, Bmab1700, AVT32); generics.
- Reformulations / new delivery forms of approved or known actives (ONO-4538HSC, CP-PCA07, Levulan reformulation, HS-10566).
- Imaging/diagnostic trials whose PRIMARY purpose is imaging or diagnosis (CT.gov primary purpose DIAGNOSTIC; intervention type DIAGNOSTIC_TEST). Examples: SLR-108, [68Ga]Ga-DWJ155, AS1986NS, 203Pb-RMX-VHPIB.
- Therapy-primary trials with a companion imaging agent: do NOT exclude the trial; exclude only the imaging agent and assess the therapeutic (SKL35502 in the SKL35501 trial; [68Ga]Ga-A9-6217 in NCT07661641; PD-32766D (64Cu) in NCT07688187).

## 7. Step 4: date rules
Hierarchy: (1) actual FPI / first participant dosed; (2) official ACTUAL study start, labelled "actual study start; FPI not disclosed"; (3) ESTIMATED start never establishes FIH → NA (pending actual start); (4) registration date, (5) first posted / last updated: never used; (6) company announcement date: supporting only.
Keep first screened / consented / enrolled / dosed separate. China CTR first enrolment is enrolment, not dosing. An estimated start blocks confirmation even if Recruiting or FIH-designated. Sponsor-announced first dosing with no actual start → FIH, date "Not disclosed (first dosing announced DD-MMM-YYYY)". Conflicting sources → record both, flag "DATE CONFLICT", select per hierarchy.

## 8. Evidence standard
- **Path A, FIH (sponsor/registry confirmed)**: (a) official explicit FIH confirmation (registry wording, sponsor PR/IR "first-in-human"/"first patient dosed" for a preclinical asset, or exchange filing of FIRST trial approval of a self-developed drug) AND (b) exhaustive search under all names finds no earlier exposure AND (c) dosing established (actual start or sponsor dosing announcement).
- **Path B, FIH (single registration; team rule)**: ACTUAL start; only one CT.gov trial of the therapeutic asset after all aliases, hyphen variants and protocol prefix (not-started registrations don't break this); AdisInsight shows only one trial, no earlier clinical/compassionate use, originator = sponsor or licensing checked (else "AdisInsight check: PENDING user confirmation"); EU CTIS checked with no earlier record; China CTR/ChiCTR recorded as Not open if inaccessible; no identity flags. Label "FIH (single registration, actual start; no dosing announcement)".
- **Path C, FIH (user-confirmed)**: analyst override with reason, date and evidence.
- Not sufficient alone: absence of earlier trials without an actual start; Chinese Class 1 status; protocol numbering (-101, 1001); pipeline charts; database listings.
- **NOT FIH** only with a verified earlier exposure (trial ID + date, or publication + date).
- **NA – Not confirmed** when: estimated start only; identity/shared-component question unresolved; no earlier study found but neither Path A nor Path B satisfied.

## 9. Decision table
| Situation | Result |
|---|---|
| First verified human exposure anywhere | FIH |
| Later Phase 1 in another indication or country | NOT FIH |
| First study in a new indication (asset already dosed) | NOT FIH |
| First combination study of an already-dosed asset | NOT FIH for that asset |
| Later dose-escalation or expansion study | NOT FIH |
| Asset dosed earlier by partner, previous owner or group company | NOT FIH |
| Renamed or re-coded asset | Verify identity; never assume |
| New formulation or route of a dosed asset | NOT FIH (or Excluded if reformulation of an approved drug) |
| Earlier human trial in China or another country | That earlier trial is the FIH |
| Earlier dosing via expanded access / compassionate use | NOT FIH |
| Earlier imaging-only use of the same ligand | Ignore; assess the therapeutic |
| Imaging/diagnosis is the primary purpose | Excluded |
| FIH-designated trial, estimated start, no dosing evidence | NA – Not confirmed |
| FIH-designated trial with sponsor first-dosing announcement | FIH (date per Section 7) |
| Earlier exposure cannot be verified or excluded | NA – Not confirmed |

## 10. Rationale and output conventions
NOT FIH: cite earlier trial ID + date (+ source). NA: state exactly what could not be verified. Always flag: identity inferred, DATE CONFLICT, AdisInsight PENDING, China CTR Not open, estimated start. Cite official sources; quote at most a short phrase; keep raw registry snapshots. Never store personal contact details.

## 11. Output specification
Use complete CT.gov trial details. Lead columns, in order:
**Asset/Drug Name | NCT ID | Study Title | Phase | Study Start Date | Primary Completion Date (PCD) | Study Completion Date | Study Status | Indication | Sponsor | Country | FIH Classification | FIH Evidence/Remarks | CT.gov Link**
- Dates and status exactly as in the latest CT.gov record; clearly mark Actual vs Estimated.
- Add start quarter/year (e.g. Q3 2026) and PCD quarter/year.
- Do not assume missing dates or statuses. Preserve all relevant trial details. One row per trial.
- Assets with multiple trials: each trial on its own row, sorted by earliest study start date.

## 12. Team practice learned from Excel-verified decisions (Q3 2026; Excel status is final)
Derived from the 14 Not sure trials verified in `FIH Q3 2026.xlsx`. Where these differ from sections 3, 5 and 8 above, the team practice applies.
- **P1: single registration = FIH.** The only registered study of the asset (all names, aliases and protocol searched), Phase 1 or 1/2, industry sponsor, ACTUAL start → FIH, label "FIH (single registration, actual start; no dosing announcement)". No official FIH statement or AdisInsight check needed. These do not block P1:
  - an unclear licensing source;
  - a DATE CONFLICT (kept as a flag);
  - same-sponsor studies of other assets on the same target;
  - an undisclosed possible shared antibody or sister product;
  - an investigator-initiated study that has not started;
  - an FIH description that comes only from a trial site.
  Cases: SHR-8203, RT023, HP007, TJ037130, AZD4045, JNJ-98768111, AVL-102, HW221043, BBM-C101, GS-1206, REGN15505, REGN17235.
- **P2: separate imaging use does not block a therapeutic.** An earlier imaging study of the same ligand in a separate trial does not block FIH for a therapeutic-only trial (177Lu-FC516 → FIH).
- **P3: a paired agent dosed before makes the trial NOT FIH.** If an investigational product of the trial itself, including a paired imaging agent, was dosed earlier, the trial is NOT FIH (PD-32766: PD-32766D dosed in jRCTs031240046, 2024).
- **P4: estimated starts that are already recruiting count in the quarter (team decision, 24 Nov 2026).** An industry trial whose start date in the quarter is still ESTIMATED, but which is already Recruiting, Enrolling by invitation or Active (not Not yet recruiting, not Withdrawn), is counted in that quarter and classified normally: official FIH statement, P1 single registration, or earlier exposure. It carries the flag "Estimated start (P4)". This supersedes s.7's "an estimated start never establishes FIH" for such trials. Not yet recruiting stays out of scope. **Order of checks (team decision, 25 Nov 2026):** (1) only-one-trial check first - every name and code incl. hyphen variants, partner/former codes, AdisInsight, EU CTIS and the China registry (via mirror); any earlier trial or human use, including an investigator study cited in a sponsor announcement, makes it NOT FIH. (2) then a dosing search in press releases, exchange filings and news ("first patient dosed", "enrolled"): if found, FIH with the announcement as supporting evidence; if not found, still FIH - recruiting plus being the only trial is enough, no dosing proof is required. A descriptive name with no product code or INN that is the only registration found is FIH by single registration, flagged "asset identity weakly characterised" (final Q4 2026 decision).
- **Team funnel (default scope, 24 Nov 2026).** Q3 interventional oncology trials from ClinicalTrials.gov → drop Not yet recruiting, Withdrawn and Terminated → keep Phase 1, Phase 1/2 and Early Phase 1 → keep industry lead sponsors. Q3 2026: 1,643 → 871 → 245 → 143 (the analyst's 404 export gives 404 → 251 → 163 → 142; the extra trial is VV169). Other phases remain visible through the tracker's criteria panel.
- **Still flagged "Needs confirmation":** later-phase (Phase 2+) trials with no registered earlier study, non-industry sponsors, unresolved same-code matches with another company, EU CTIS records of a different earlier trial, and news reporting earlier dosing of the same asset.

## Implementation notes (what the automated run can and cannot do)
- Sources searched automatically: ClinicalTrials.gov, EU CTIS (for FIH candidates), Google/Bing News feeds for press releases. China CTR and ChiCTR: Not open. EU CTR, CTRI, jRCT, ISRCTN, ANZCTR, filings, PubMed: not yet automated (shown as not searched).
- AdisInsight cannot be accessed automatically. Path B therefore stays "Not sure (Likely FIH) – AdisInsight check: PENDING user confirmation" until the analyst confirms it in `overrides.json` (`adisConfirmed: true`).
- Identity rules that need outside knowledge (licensing, group companies, internal vs public codes, shared components) are flagged for review, not decided automatically.
- Analyst decisions live in `overrides.json` and survive every re-run.


## 13. Automatic execution and learning (team requirement, 25 Nov 2026)

- Every run reads this rulebook, the decision log (overrides.json, summarised in DECISION_LOG.md) and all earlier quarters' results; the team does not need to repeat instructions.
- Manual decisions (Excel-verified or analyst) always win and are marked Manual; automated findings are marked Automated. When the tool's own evidence disagrees with a manual decision, the decision is kept and the disagreement is listed for review with the evidence - never changed automatically.
- A coded asset already reviewed in any quarter (dosed in an earlier trial, or with a recorded unregistered earlier exposure) is NOT FIH in a later trial, citing that decision. Matching uses drug codes/INNs only, never similar modalities.
- One CT.gov record is not proof of FIH: all names/codes, hyphen variants, partner/former codes and EU CTIS are searched, and news before the trial start that reports earlier clinical use sends the trial to manual review.
- Missing information is never assumed; unresolved identity or evidence issues are flagged for manual review (Not sure).
- Every classification carries its rationale and source links (trial record, earlier trial, press release, EU CTIS).
- Output workbook data\exports\FIH_Tracker_<year>.xlsx: one sheet per quarter, updated by NCT ID, rows never deleted, Analyst notes preserved, manually validated rows highlighted yellow.
- Each manual correction is saved with its reasoning and the rule it demonstrates; a new general pattern is added to this rulebook and the engine so it is not repeated.