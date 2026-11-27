# Part 2 research rules (FIH landscape, Q3 2026) - follow exactly

You research FIH oncology assets and fill a 16-column landscape row per asset. **Never guess.** A value you cannot trace to a source is `NA` and the field is listed in `review` (yellow for team review). Plain web fetch / web search only; never use headless browsers or workarounds. If a page does not open, record it in a source row with note "Not open" and move on.

## Source hierarchy
- **Primary/official** (preferred): the ClinicalTrials.gov record (title, interventions, descriptions, conditions, eligibility - supplied to you), sponsor press releases / news / pipeline pages / investor presentations, exchange or SEC filings, regulatory notices, sponsor publications and conference abstracts (AACR, ASCO, ESMO, ASH, SNMMI), sponsor patents.
- **Secondary** (only to fill gaps, never against primary): AdisInsight, Citeline/Trialtrove, Cortellis, PatSnap Synapse, BioWorld, ApexOnco, Fierce, Endpoints, BioSpace, other reputable trade press.
- Conflict -> use the primary source and describe the conflict in the source row note.
- **Never infer a target or modality from the drug code or the company's platform alone.** If no source states it -> NA + review.

## Fields to return per asset (column letter = landscape column)
- **A Generic Drug Name**: clean asset code or INN only (no "DRUG:", dosing, placebo, comparators). Keep the sponsor's official formatting (hyphens/spaces, e.g. "BI 3822971", "PF-07994525"). If both INN and code: "INN (CODE)" e.g. "risvutatug rezetecan (GSK5764227)". Radioligands with isotope notation in the sponsor's format, e.g. "[225Ac]Ac-A9-0642", "177Lu-FC516".
- **B Company**: lead sponsor, clean name without legal suffixes (Inc., Co., Ltd., GmbH, Corporation, LLC, S.A., AB, plc, Pty). One spelling per company; use the parent's common name for multinationals (e.g. "Johnson & Johnson" for Janssen R&D, "Novartis", "AstraZeneca", "Pfizer"). Chinese subsidiaries: the operating sponsor named in the registry, cleaned (e.g. "Suzhou Suncadia Biopharmaceuticals"), parent in P (e.g. "Hengrui subsidiary").
- **C Partner**: co-developer / licensor / originator / JV partner ONLY if documented by a source; otherwise empty string "".
- **D Clean Target**: official gene symbols / established short names (HER2, TROP2, CLDN18.2, B7-H3, DLL3, PSMA, KRAS G12D, PI3Kα, CDH17, MAGE-A1). Multiple targets separated by " x " (lower-case x with spaces) - never ×, /, +, "and". TCEs: tumour target first, then T-cell arm(s) ("DLL3 x CD3"). pMHC: "MAGE-A1/HLA-A*02:01 x CD3" (the "/" is allowed only inside a pMHC complex). Mutation-selective: "KRAS G12D", "JAK2 V617F". Pan agents: "Pan-KRAS", "Pan-RAS". Undisclosed -> "NA"; one arm undisclosed -> "NA x PD-L1". Never "Unknown", never a drug code.
- **E Other Target Category** (mechanism) - exactly one of: Inhibitor, Degrader, Agonist, Antagonist, Modulator, Blocker, Activator, Payload delivery (ADC/RPT), T-cell redirection (TCE), Cell-killing (cell therapy), Immune stimulation (vaccines/virus), Gene expression (gene therapy), NA. Only from official sources; not stated -> NA.
- **F Clearn Modality** - exactly one of 8: `ADC`, `Small Molecules`, `Antibody`, `RPT`, `Cell Therapy`, `TCE`, `Vaccines`, `Virus`.
  - ADC = antibody-drug conjugates incl. bispecific ADCs, dual-payload, degrader-antibody conjugates (DAC), ISAC, peptide-drug conjugates, other non-radioactive conjugates.
  - Small Molecules = incl. PROTAC, molecular glue, covalent, intratumoral small-molecule complexes.
  - Antibody = mAbs and bi/multispecifics that are NOT T-cell engagers, Fc-fusions, nanobodies, cytokine-antibody fusions, engineered proteins.
  - RPT = any radio-emitting therapeutic (RLT, radioconjugates, alpha/beta emitters, pretargeted). Radio-ADC -> RPT.
  - Cell Therapy = CAR-T (auto, allo, in vivo LNP/lentiviral -> detail "In vivo CAR-T"), CAR-NK, TCR-T, TIL, NK, dendritic-cell products.
  - TCE = T-cell engagers (bi/tri/tetra-specific), NK engagers (TriKE), soluble TCR bispecifics, in vivo-encoded TCEs. A bispecific with a CD3/TCR arm is TCE; otherwise Antibody.
  - Vaccines = therapeutic cancer vaccines (mRNA, peptide, DNA, viral-vector, DC-based) for antigen-specific immunisation; viral-vector vaccine -> Vaccines, detail "Adenoviral vector".
  - Virus = oncolytic viruses and viral gene therapy not acting as a vaccine.
  - Combination products: classify by the novel FIH component; if two inseparable novel components, pick the mechanism-defining one, name the other in G, and add "F" to review.
  - If modality cannot be determined from any source: put "NA" and add F to review (it will be raised in QC; never "Unknown").
- **G Modality Detail** - never repeat a category name (never ADC, BsADC, RLT, RPT, mAb, BsAb, CAR-T, Small Molecule, Fusion Protein). Controlled values (max two joined by "; "):
  - ADC: Bispecific; Dual-payload; TOPO1 payload; MMAE payload; Exatecan payload; DxD payload; Degrader payload (DAC); Immune-stimulating (ISAC); Peptide-drug conjugate; Site-specific conjugation
  - Small Molecules: Degrader (PROTAC); Molecular glue degrader; Covalent; Allosteric; CNS-penetrant; Intratumoral
  - Antibody: Bispecific; Trispecific; Tetravalent; Fc-fusion; Nanobody; Cytokine fusion; Masked/conditionally active; AI-engineered
  - RPT: Ac-225; Lu-177; Pb-212; I-131; Cu-67; Radio-DARPin; Pretargeted; Antibody-radioconjugate; Peptide radioligand; Small-molecule radioligand
  - Cell Therapy: Autologous CAR-T; Allogeneic CAR-T; In vivo CAR-T; CAR-NK; TCR-T; TIL; Dendritic cell
  - TCE: Trispecific; Tetraspecific; Masked (e.g. TRACTr); TCR-based; NK engager (TriKE); In vivo-encoded
  - Vaccines: mRNA; Personalised neoantigen; Peptide; DNA; Adenoviral vector; Dendritic cell
  - Virus: Oncolytic HSV; Oncolytic adenovirus; AAV gene therapy; Armed (with payload, e.g. "IL-12-armed")
  - Nothing more disclosed -> "NA". Payload/isotope only if an official source or publication states it.
- **H Company HQ Country**: the LEAD SPONSOR's global headquarters country (not trial sites), with a source (company website "About/Contact", filing, press-release dateline/boilerplate). Use: US, UK, China, Japan, South Korea, Germany, Switzerland, France, Spain, Denmark, Sweden, Ireland, Canada, Australia, Taiwan, Singapore, Israel, Belgium, Netherlands, Italy, Austria, Finland, Czech Republic, Hong Kong ... (plain country names, US and UK abbreviated).
- **I Phil Target Category** - exactly one of: Surface Antigens / Receptors (tumour-associated surface antigens/receptors used for targeting: HER2, TROP2, B7-H3, CLDN18.2, DLL3, PSMA, CDH17, FAP, Nectin-4, BCMA, CD19, CD20, GPRC5D, MAGE-A1/HLA); MAPK / Kinase Signaling (KRAS, RAS, BRAF, EGFR kinase, MET, FGFR, PI3Kα, AKT, JAK, ALK, RET); Cell Cycle / Mitosis (CDK2/4/6, KIF18A, PLK1, Aurora, WEE1, PKMYT1); DDR (PARP, ATR, ATM, WRN, POLQ, USP1, DNA-PK); Epigenetics / Gene Expression (EZH2, LSD1, KAT6A/B, KAT2A/B, Menin, BCL6, HDAC, PRMT5, BRD4, SMARCA2); Immune Modulation (PD-1, PD-L1, CTLA-4, 4-1BB, CD28, CD40, TLRs, STING, CCR8, LILRB, cytokines); Metabolism / Transport (IDH, NAMPT, MTHFD2, ENPP1, NIS); Viral (HPV16/18 E6/E7, EBV); Other (incl. nuclear hormone receptors AR and ER, cytoskeletal targets); Unknown (only when D = NA). Dual targets: categorise by the tumour-targeting arm ("EGFR x CDH17" -> Surface; "PD-1 x VEGF" -> Immune Modulation).
- **J Solid/Heme**: from K - "Solid", "Heme", or "Solid/ Heme" (exact spelling, note the space).
- **K Potential Indications**: ALL indications from the registry Conditions, the eligibility criteria (tumour types for escalation/expansion cohorts) and official sponsor disclosures. Broad baskets: "Advanced solid tumours, NSCLC, CRC, PDAC". Abbreviations: NSCLC, SCLC, ES-SCLC, CRC, mCRC, PDAC, HCC, BTC, GC, GEJ, ESCC, HNSCC, RCC, UC, mCRPC, BC, HR+/HER2- BC, HER2+ BC, TNBC, OC, EC, CC, GBM, NET, NEC, STS, Melanoma, AML, MDS, CML, ALL, CLL, MM, NHL, DLBCL, FL, MCL, MPN, MF. Others spelled out in sentence case ("Mesothelioma", "Merkel cell carcinoma"). Comma + single space, no trailing comma, no pipes, no duplicates; primary/most specific first. Biomarker populations in brackets: "NSCLC (KRAS G12D)", "BC (PIK3CA-mutant)". Healthy-volunteer FIH: the target oncology indication from official sources, and P "FIH in healthy volunteers". NA only if no indication anywhere.
- **O Designations**: FTD, ODD, BTD, RMAT, PRIME, NMPA BTD ... only with an official source; else "NA".
- **P Other info**: short factual notes only (e.g. "FIC", "Platform: DuoHexaBody", "Hengrui subsidiary", "Identity inferred: TJ037130 = TJ-C64B", "Same trial also tests JANX007 (not FIH)"). No URLs here.

## Output (write to the JSON file named in your task; UTF-8; an array, one object per asset)
```json
{ "nct": "NCT...", "A": "...", "B": "...", "C": "", "D": "...", "E": "...", "F": "...", "G": "...", "H": "...", "I": "...", "J": "...", "K": "...", "O": "NA", "P": "...",
  "review": [ { "field": "D", "reason": "target not disclosed in any official source" } ],
  "sources": [ { "field": "Target", "value": "...", "sourceType": "Primary", "sourceName": "ClinicalTrials.gov record", "url": "https://clinicaltrials.gov/study/NCT...", "accessed": "2026-11-24", "note": "" } ] }
```
- `sources` must cover, at minimum, fields **Target, Modality, Indications, Company HQ**, plus Modality Detail / Designations / Partner when non-NA. Field names: Target, Mechanism, Modality, Modality Detail, Indications, Designations, Company HQ, Partner, Company.
- Every non-NA value must trace to at least one source row with a real URL you actually opened (or the supplied ClinicalTrials.gov record). Quote at most a short phrase in notes.
- `review` lists every field you could not confirm or that needs a team decision (yellow), each with a one-line reason. Empty array if none.
