/* =====================================================================
   DEMO DATA — ALL COMPANIES, ASSETS, TRIALS AND NEWS ARE FICTIONAL.
   Regulator / registry / database source URLs are real public pages.
   Company and article URLs use the reserved ".example" domain.
   In production this file is replaced by rows read from SQLite.
   ===================================================================== */

const DEMO_AS_OF = "2026-11-18T06:00:00Z"; // monitoring run time (UTC)

/* ---------- Master monitoring universe ---------- */
const INDICATIONS = [
  { id: "IND-01", name: "Non-Small Cell Lung Cancer", std: "NSCLC",
    synonyms: ["NSCLC", "non-small cell lung carcinoma", "non small-cell lung cancer", "lung adenocarcinoma"],
    subtypes: ["Adenocarcinoma", "Squamous NSCLC"],
    biomarkers: ["EGFR", "ALK", "KRAS G12C", "MET", "HER2"],
    priority: "High", status: "Active" },
  { id: "IND-02", name: "HER2-positive Breast Cancer", std: "HER2+ BC",
    synonyms: ["HER2+ breast cancer", "HER2-positive mBC", "ERBB2-positive breast cancer"],
    subtypes: ["Metastatic", "Early-stage"], biomarkers: ["HER2"], priority: "High", status: "Active" },
  { id: "IND-03", name: "HR+/HER2- Breast Cancer", std: "HR+ BC",
    synonyms: ["ER+ breast cancer", "hormone receptor-positive breast cancer", "HR+/HER2- mBC"],
    subtypes: ["Metastatic", "Adjuvant"], biomarkers: ["ESR1", "PIK3CA"], priority: "Medium", status: "Active" },
  { id: "IND-04", name: "Triple-Negative Breast Cancer", std: "TNBC",
    synonyms: ["TNBC", "triple negative breast carcinoma"], subtypes: ["Metastatic", "Early-stage"],
    biomarkers: ["TROP2", "PD-L1"], priority: "Medium", status: "Active" }
];

const COMPANIES = [
  { id: "CO-01", name: "Northbridge Oncology", parent: "—", type: "Large pharma", newsroom: "https://northbridge-onc.example/news", ta: "Oncology", freq: "Every 4 h" },
  { id: "CO-02", name: "Helix Therapeutics", parent: "—", type: "Biotech", newsroom: "https://helix-tx.example/investors", ta: "Oncology", freq: "Every 4 h" },
  { id: "CO-03", name: "Aurelia Pharma", parent: "Aurelia Holdings", type: "Large pharma", newsroom: "https://aurelia-pharma.example/press", ta: "Oncology, Immunology", freq: "Every 4 h" },
  { id: "CO-04", name: "Meridian Bio", parent: "—", type: "Emerging biotech", newsroom: "https://meridian-bio.example/news", ta: "Oncology", freq: "Every 6 h" },
  { id: "CO-05", name: "Solstice Biosciences", parent: "—", type: "Biotech", newsroom: "https://solstice-bio.example/media", ta: "Oncology, Women's health", freq: "Every 6 h" },
  { id: "CO-06", name: "Kestrel Pharma", parent: "—", type: "Specialty pharma", newsroom: "https://kestrel-pharma.example/news", ta: "Oncology", freq: "Daily" }
];

const ASSETS = [
  { id: "AS-01", name: "NB-214", company: "Northbridge Oncology", target: "KRAS G12C", modality: "Small molecule", indications: ["NSCLC"], phase: "Phase 3 / Filed (EU)" },
  { id: "AS-02", name: "HLX-07", company: "Helix Therapeutics", target: "EGFR x MET", modality: "Bispecific antibody", indications: ["NSCLC"], phase: "Phase 2" },
  { id: "AS-03", name: "AUR-330", company: "Aurelia Pharma", target: "HER2", modality: "Antibody-drug conjugate", indications: ["HER2+ BC"], phase: "Approved (US)" },
  { id: "AS-04", name: "MRD-5", company: "Meridian Bio", target: "TROP2", modality: "Antibody-drug conjugate", indications: ["TNBC", "NSCLC"], phase: "Phase 3" },
  { id: "AS-05", name: "SOL-88", company: "Solstice Biosciences", target: "ER (oral SERD)", modality: "Small molecule", indications: ["HR+ BC"], phase: "Phase 3" },
  { id: "AS-06", name: "SOL-12", company: "Solstice Biosciences", target: "PIK3CA", modality: "Small molecule", indications: ["HR+ BC"], phase: "Phase 2" },
  { id: "AS-07", name: "KST-12", company: "Kestrel Pharma", target: "ALK", modality: "Small molecule", indications: ["NSCLC"], phase: "Phase 2" }
];

const KEYWORDS = {
  Clinical: ["topline", "primary endpoint", "met its endpoint", "progression-free survival", "overall survival", "first patient dosed", "Phase 3 initiation", "data readout"],
  Regulatory: ["FDA approval", "approved", "CHMP positive opinion", "Complete Response Letter", "clinical hold", "BLA", "NDA", "MAA", "accelerated approval", "label expansion"],
  Deal: ["licensing", "license agreement", "collaboration", "acquisition", "to acquire", "upfront payment", "milestone"],
  Safety: ["safety communication", "boxed warning", "interstitial lung disease", "recall", "prescribing information update"],
  Corporate: ["appoints", "Chief Executive", "Chief Financial", "restructuring", "earnings"]
};

/* ---------- Source repository (10–12 sources) ---------- */
const SOURCES = [
  { id: "SRC-01", name: "Aurelia Pharma – Press releases", type: "Primary", cat: "Company", method: "RSS feed", url: "https://aurelia-pharma.example/press/rss", status: "OK", lastOk: "2026-11-18T05:42:00Z", items24h: 3, note: "" },
  { id: "SRC-02", name: "Northbridge Oncology – Newsroom", type: "Primary", cat: "Company", method: "HTML parsing (static page)", url: "https://northbridge-onc.example/news", status: "OK", lastOk: "2026-11-18T05:40:00Z", items24h: 1, note: "" },
  { id: "SRC-03", name: "Helix Therapeutics – Investor relations", type: "Primary", cat: "Company", method: "Browser automation (JS page)", url: "https://helix-tx.example/investors", status: "Failed", lastOk: "2026-11-16T22:10:00Z", items24h: 0, note: "Page timed out in the last 3 runs. Retry scheduled; analyst should check the page manually." },
  { id: "SRC-04", name: "Meridian Bio – News", type: "Primary", cat: "Company", method: "RSS feed", url: "https://meridian-bio.example/news/feed", status: "OK", lastOk: "2026-11-18T05:38:00Z", items24h: 1, note: "" },
  { id: "SRC-05", name: "Solstice Biosciences – Media", type: "Primary", cat: "Company", method: "Sitemap + HTML parsing", url: "https://solstice-bio.example/media", status: "OK", lastOk: "2026-11-18T05:36:00Z", items24h: 1, note: "" },
  { id: "SRC-06", name: "Kestrel Pharma – News", type: "Primary", cat: "Company", method: "Not scraped (robots.txt disallows)", url: "https://kestrel-pharma.example/news", status: "Blocked", lastOk: "—", items24h: 0, note: "robots.txt disallows automated access. Fallback: company e-mail alert subscription forwarded to the pipeline." },
  { id: "SRC-07", name: "ClinicalTrials.gov API v2", type: "Primary", cat: "Registry", method: "Official REST API (full study record)", url: "https://clinicaltrials.gov/data-api/api", status: "OK", lastOk: "2026-11-18T05:30:00Z", items24h: 9, note: "" },
  { id: "SRC-08", name: "US FDA – Press announcements", type: "Primary", cat: "Regulator", method: "RSS feed", url: "https://www.fda.gov/about-fda/contact-fda/stay-informed/rss-feeds", status: "OK", lastOk: "2026-11-18T05:20:00Z", items24h: 1, note: "" },
  { id: "SRC-09", name: "EMA – News & CHMP highlights", type: "Primary", cat: "Regulator", method: "RSS feed", url: "https://www.ema.europa.eu/en/news-events/rss-feeds", status: "OK", lastOk: "2026-11-18T05:18:00Z", items24h: 0, note: "" },
  { id: "SRC-10", name: "PubMed (NCBI E-utilities)", type: "Primary", cat: "Literature", method: "Official API", url: "https://www.ncbi.nlm.nih.gov/books/NBK25501/", status: "OK", lastOk: "2026-11-18T04:55:00Z", items24h: 1, note: "" },
  { id: "SRC-11", name: "Industry news site A (trade press RSS)", type: "Secondary", cat: "Trade press", method: "RSS feed", url: "https://trade-news-a.example/rss", status: "OK", lastOk: "2026-11-18T05:50:00Z", items24h: 4, note: "" },
  { id: "SRC-12", name: "Industry news site B (subscription)", type: "Secondary", cat: "Trade press", method: "Not configured", url: "https://trade-news-b.example", status: "Needs access", lastOk: "—", items24h: 0, note: "Paywalled. Needs a company subscription / licensed feed before monitoring." }
];

/* ---------- News items (as returned by the AI extraction step) ----------
   scores: clin, comp, reg, pop, time, conf  (0–100 each, weighted by engine)
   facts  = reported facts (from source text)
   interp = analyst/AI interpretation, always labelled as such           */
const NEWS = [
  { id: "N-0001", source: "SRC-01", sourceType: "Primary", detected: "2026-11-17T14:05:00Z", published: "2026-11-17T13:30:00Z", eventDate: "2026-11-17",
    company: "Aurelia Pharma", asset: "AUR-330", target: "HER2", modality: "ADC", indication: "HER2+ BC", phase: "Approved", category: "Regulatory", eventType: "regulatory_decision", trialId: "NCT-DEMO-0005",
    headline: "Aurelia Pharma announces FDA approval of AUR-330 for previously treated HER2-positive metastatic breast cancer",
    facts: ["FDA approved AUR-330 for adults with HER2-positive metastatic breast cancer after one prior anti-HER2 regimen.", "Approval is based on the Phase 3 AURORA-2 trial (NCT-DEMO-0005).", "Company states US launch is expected in Q1 2027."],
    prev: "Under FDA review (BLA accepted, priority review)", now: "FDA approved (2L+ HER2+ mBC)",
    interp: "First approval for a competitor ADC in the 2L HER2+ setting; likely to compete directly for the same patient segment.",
    action: "Review label wording and launch timing; check whether a 1L trial is ongoing (see NCT-DEMO-0005 eligibility change).",
    url: "https://aurelia-pharma.example/press/2026-11-17-aur330-fda-approval",
    scores: { sig: 95, stage: 100, comp: 95, mag: 90, strat: 95, conf: 100 } },

  { id: "N-0002", source: "SRC-11", sourceType: "Secondary", detected: "2026-11-17T16:20:00Z", published: "2026-11-17T15:55:00Z", eventDate: "2026-11-17",
    company: "Aurelia Pharma", asset: "AUR-330", target: "HER2", modality: "ADC", indication: "HER2+ BC", phase: "Approved", category: "Regulatory", eventType: "regulatory_decision", trialId: "NCT-DEMO-0005",
    headline: "FDA clears Aurelia's HER2 ADC, setting up second-line showdown",
    facts: ["Trade press report of the FDA approval of AUR-330 in HER2+ metastatic breast cancer."],
    prev: "Under FDA review", now: "FDA approved",
    interp: "Repeats the company announcement; not independent confirmation.",
    action: "None – consolidated into N-0001.",
    url: "https://trade-news-a.example/2026/11/17/aurelia-her2-adc-fda",
    scores: { sig: 95, stage: 100, comp: 95, mag: 90, strat: 95, conf: 60 } },

  { id: "N-0003", source: "SRC-02", sourceType: "Primary", detected: "2026-11-18T01:12:00Z", published: "2026-11-18T00:30:00Z", eventDate: "2026-11-17",
    company: "Northbridge Oncology", asset: "NB-214", target: "KRAS G12C", modality: "Small molecule", indication: "NSCLC", phase: "Phase 3", category: "Clinical", eventType: "topline_readout", trialId: "NCT-DEMO-0001",
    headline: "Northbridge Oncology reports Phase 3 KRYSTAL-1L study of NB-214 plus anti-PD-1 therapy met primary endpoint of progression-free survival",
    facts: ["Phase 3 trial in first-line KRAS G12C-mutated NSCLC met its primary endpoint of PFS at a pre-specified interim analysis.", "Overall survival data are not yet mature.", "Detailed results will be presented at a future medical meeting (not specified)."],
    prev: "Phase 3 ongoing, readout expected 2026", now: "Positive topline PFS result (interim)",
    interp: "Would be the first KRAS G12C combination with positive Phase 3 data in 1L; magnitude of benefit not disclosed, so competitive impact cannot yet be sized.",
    action: "Track for full data release and any regulatory submission announcement.",
    url: "https://northbridge-onc.example/news/2026-11-18-krystal-1l-topline",
    scores: { sig: 95, stage: 85, comp: 90, mag: 85, strat: 85, conf: 100 } },

  { id: "N-0004", source: "SRC-11", sourceType: "Secondary", detected: "2026-11-18T03:40:00Z", published: "2026-11-18T03:10:00Z", eventDate: "2026-11-17",
    company: "Northbridge Oncology", asset: "NB-214", target: "KRAS G12C", modality: "Small molecule", indication: "NSCLC", phase: "Phase 3", category: "Clinical", eventType: "topline_readout", trialId: "NCT-DEMO-0001",
    headline: "Northbridge's KRAS combo hits in front-line lung cancer trial",
    facts: ["Trade press coverage of the KRYSTAL-1L topline announcement."],
    prev: "Phase 3 ongoing", now: "Positive topline",
    interp: "Repeats the company announcement.",
    action: "None – consolidated into N-0003.",
    url: "https://trade-news-a.example/2026/11/18/northbridge-kras-combo",
    scores: { sig: 95, stage: 85, comp: 90, mag: 85, strat: 85, conf: 60 } },

  { id: "N-0005", source: "SRC-11", sourceType: "Secondary", detected: "2026-11-18T04:15:00Z", published: "2026-11-18T03:58:00Z", eventDate: "Not reported",
    company: "Helix Therapeutics", asset: "HLX-07", target: "EGFR x MET", modality: "Bispecific antibody", indication: "NSCLC", phase: "Phase 2", category: "Regulatory", eventType: "clinical_hold", trialId: "Not reported",
    headline: "Report: FDA places partial clinical hold on Helix's HLX-07 study",
    facts: ["Trade press reports a partial clinical hold, citing an unnamed source.", "No company press release or FDA notice found at time of detection.", "Helix IR page could not be checked (source SRC-03 failed)."],
    prev: "Phase 2 enrolling", now: "Partial clinical hold – NOT CONFIRMED",
    interp: "If confirmed, would delay HLX-07 timelines. Do not treat as confirmed until a primary source is found.",
    action: "Manual check of Helix IR page and SEC filings; hold alert until verified.",
    url: "https://trade-news-a.example/2026/11/18/helix-hlx07-hold",
    uncertain: true,
    scores: { sig: 85, stage: 60, comp: 75, mag: 80, strat: 60, conf: 20 } },

  { id: "N-0006", source: "SRC-04", sourceType: "Primary", detected: "2026-11-17T23:05:00Z", published: "2026-11-17T22:30:00Z", eventDate: "2026-11-17",
    company: "Meridian Bio", asset: "MRD-5", target: "TROP2", modality: "ADC", indication: "TNBC", phase: "Phase 3", category: "BD", eventType: "licensing", trialId: "—",
    headline: "Meridian Bio enters exclusive license agreement with Kestrel Pharma for MRD-5 in Greater China",
    facts: ["Kestrel Pharma receives exclusive rights to develop and commercialise MRD-5 in Greater China.", "Meridian receives USD 120 million upfront; total deal value up to USD 900 million including milestones.", "Meridian retains rights in all other territories."],
    prev: "Meridian holds global rights", now: "Greater China rights licensed to Kestrel Pharma",
    interp: "Adds a development partner for MRD-5 in China; may accelerate regional trials.",
    action: "Watch for new China-based MRD-5 trial registrations.",
    url: "https://meridian-bio.example/news/2026-11-17-kestrel-license",
    scores: { sig: 60, stage: 80, comp: 70, mag: 60, strat: 75, conf: 100 } },

  { id: "N-0007", source: "SRC-05", sourceType: "Primary", detected: "2026-11-18T02:30:00Z", published: "2026-11-18T02:00:00Z", eventDate: "2026-11-14",
    company: "Solstice Biosciences", asset: "SOL-88", target: "ER (oral SERD)", modality: "Small molecule", indication: "HR+ BC", phase: "Phase 3", category: "Clinical", eventType: "first_patient_dosed", trialId: "NCT-DEMO-0007",
    headline: "Solstice Biosciences doses first patient in Phase 3 SOLARIS-3 trial of SOL-88 in first-line HR+/HER2- breast cancer",
    facts: ["First patient dosed on 14 Nov 2026 (event date) – announced 18 Nov 2026 (publication date).", "Trial registered as NCT-DEMO-0007; planned enrolment 900."],
    prev: "SOL-88 in Phase 2 only", now: "Phase 3 started in 1L HR+/HER2- BC",
    interp: "Adds another oral SERD into the 1L setting.",
    action: "Add NCT-DEMO-0007 to the trial tracker (done automatically).",
    url: "https://solstice-bio.example/media/2026-11-18-solaris-3-fpi",
    scores: { sig: 75, stage: 75, comp: 85, mag: 70, strat: 70, conf: 100 } },

  { id: "N-0008", source: "SRC-03", sourceType: "Primary", detected: "2026-11-16T22:10:00Z", published: "2025-03-10T09:00:00Z", eventDate: "2025-03-10",
    company: "Helix Therapeutics", asset: "HLX-07", target: "EGFR x MET", modality: "Bispecific antibody", indication: "NSCLC", phase: "Phase 1", category: "Clinical", eventType: "early_development", trialId: "Not reported",
    headline: "Helix Therapeutics completes Phase 1 dose escalation of HLX-07",
    facts: ["Archived press release from March 2025, first found in the 16 Nov 2026 crawl (page newly added to sitemap)."],
    prev: "—", now: "Historical item (not new)",
    interp: "Old announcement; not a new development.",
    action: "No alert. Stored for history only.",
    url: "https://helix-tx.example/investors/2025-03-10-phase1-complete",
    scores: { sig: 30, stage: 30, comp: 40, mag: 10, strat: 20, conf: 100 } },

  { id: "N-0009", source: "SRC-01", sourceType: "Primary", detected: "2026-11-18T05:00:00Z", published: "2026-11-18T04:30:00Z", eventDate: "2026-11-18",
    company: "Aurelia Pharma", asset: "—", target: "—", modality: "—", indication: "—", phase: "—", category: "Corporate", eventType: "corporate_routine", trialId: "—",
    headline: "Aurelia Pharma appoints new Chief Financial Officer",
    facts: ["New CFO appointed effective 1 January 2027."],
    prev: "—", now: "CFO change",
    interp: "No direct competitive implication for monitored indications.",
    action: "None.",
    url: "https://aurelia-pharma.example/press/2026-11-18-cfo",
    scores: { sig: 10, stage: 0, comp: 15, mag: 20, strat: 20, conf: 100 } },

  { id: "N-0010", source: "SRC-09", sourceType: "Primary", detected: "2026-11-14T10:10:00Z", published: "2026-11-14T09:00:00Z", eventDate: "2026-11-13",
    company: "Northbridge Oncology", asset: "NB-214", target: "KRAS G12C", modality: "Small molecule", indication: "NSCLC", phase: "Filed (EU)", category: "Regulatory", eventType: "regulatory_decision", trialId: "Not reported",
    headline: "CHMP adopts positive opinion for NB-214 in previously treated KRAS G12C-mutated NSCLC",
    facts: ["CHMP recommended conditional marketing authorisation.", "European Commission decision pending."],
    prev: "MAA under review", now: "Positive CHMP opinion",
    interp: "EU approval likely within ~2 months if the EC follows the usual timeline (interpretation, not confirmed).",
    action: "Watch for European Commission decision.",
    url: "https://www.ema.europa.eu/en/news",
    scores: { sig: 90, stage: 95, comp: 85, mag: 80, strat: 90, conf: 100 } },

  { id: "N-0011", source: "SRC-04", sourceType: "Primary", detected: "2026-11-17T19:00:00Z", published: "2026-11-17T18:15:00Z", eventDate: "2026-11-17",
    company: "Meridian Bio", asset: "MRD-5", target: "TROP2", modality: "ADC", indication: "TNBC", phase: "Phase 3", category: "Regulatory", eventType: "safety_signal", trialId: "—",
    headline: "Meridian Bio updates MRD-5 investigator brochure with interstitial lung disease monitoring guidance",
    facts: ["Updated guidance adds ILD monitoring requirements for ongoing trials.", "No change to trial enrolment status was announced."],
    prev: "Standard monitoring", now: "Enhanced ILD monitoring",
    interp: "Class-related safety signal for TROP2 ADCs; worth tracking but no trial impact announced.",
    action: "Monitor MRD-5 trials for protocol amendments.",
    url: "https://meridian-bio.example/news/2026-11-17-ild-guidance",
    scores: { sig: 60, stage: 75, comp: 55, mag: 50, strat: 50, conf: 100 } },

  { id: "N-0012", source: "SRC-11", sourceType: "Secondary", detected: "2026-11-18T05:30:00Z", published: "2026-11-18T05:05:00Z", eventDate: "Not reported",
    company: "Solstice Biosciences", asset: "SOL-12", target: "PIK3CA", modality: "Small molecule", indication: "HR+ BC", phase: "Phase 2", category: "Clinical", eventType: "pipeline_discontinuation", trialId: "NCT-DEMO-0012", verificationOverride: "Conflicting", conflictNote: "Trade press says SOL-12 was removed from the pipeline page, but the SOL-12 registry record (NCT-DEMO-0012) still shows Recruiting as of 18 Nov 2026.",
    headline: "Analysts question future of Solstice's PIK3CA program after pipeline page update",
    facts: ["Article notes SOL-12 no longer appears on the Solstice pipeline web page.", "No official discontinuation statement found."],
    prev: "Phase 2", now: "Status unclear – NOT confirmed as discontinued",
    interp: "Absence from a pipeline page is not evidence of discontinuation. Requires official confirmation.",
    action: "Check next earnings release / 10-Q and ClinicalTrials.gov status of SOL-12 trials.",
    url: "https://trade-news-a.example/2026/11/18/solstice-sol12",
    uncertain: true,
    scores: { sig: 60, stage: 50, comp: 55, mag: 60, strat: 55, conf: 20 } },

  { id: "N-0013", source: "SRC-10", sourceType: "Primary", detected: "2026-11-18T04:55:00Z", published: "2026-11-16T00:00:00Z", eventDate: "2026-11-16",
    company: "Helix Therapeutics", asset: "HLX-07", target: "EGFR x MET", modality: "Bispecific antibody", indication: "NSCLC", phase: "Phase 2", category: "Scientific", eventType: "publication", trialId: "Not reported",
    headline: "Peer-reviewed publication of Phase 2 HLX-07 results in EGFR-mutant NSCLC after osimertinib-class TKI",
    facts: ["Phase 2 single-arm results published in a peer-reviewed journal.", "Results were previously presented at a 2026 congress (not new data)."],
    prev: "Congress data only", now: "Peer-reviewed publication",
    interp: "Confirms previously reported data; limited new competitive information.",
    action: "Add to evidence library.",
    url: "https://pubmed.ncbi.nlm.nih.gov/",
    scores: { sig: 45, stage: 60, comp: 50, mag: 20, strat: 40, conf: 100 } },

  { id: "N-0014", source: "SRC-06", sourceType: "Primary", detected: "2026-11-17T12:00:00Z", published: "2026-11-17T11:30:00Z", eventDate: "2026-11-17",
    company: "Kestrel Pharma", asset: "KST-12", target: "ALK", modality: "Small molecule", indication: "NSCLC", phase: "Phase 2", category: "Scientific", eventType: "conference", trialId: "Not reported",
    headline: "Kestrel Pharma to present updated KST-12 data at upcoming oncology congress",
    facts: ["Abstract accepted for poster presentation.", "Data content not yet disclosed."],
    prev: "—", now: "Conference presentation scheduled",
    interp: "Routine congress announcement.",
    action: "Add to congress calendar.",
    url: "https://kestrel-pharma.example/news/2026-11-17-congress",
    scores: { sig: 35, stage: 50, comp: 50, mag: 10, strat: 30, conf: 100 } },

  { id: "N-0015", source: "SRC-06", sourceType: "Primary", detected: "2026-11-18T05:45:00Z", published: "2026-11-18T05:30:00Z", eventDate: "2026-11-18",
    company: "Kestrel Pharma", asset: "TDW-101", target: "KRAS G12D", modality: "Small molecule", indication: "NSCLC", phase: "Preclinical", category: "BD", eventType: "acquisition", trialId: "—",
    headline: "Kestrel Pharma to acquire Tidewater Bio for USD 450 million, adding preclinical KRAS G12D inhibitor",
    facts: ["Agreement to acquire Tidewater Bio; expected to close Q1 2027 subject to regulatory clearance.", "Lead asset TDW-101 is preclinical."],
    prev: "No KRAS program", now: "Acquiring preclinical KRAS G12D asset",
    interp: "Signals Kestrel's entry into KRAS; early stage so near-term impact is low.",
    action: "Add TDW-101 to the asset master once the deal closes.",
    url: "https://kestrel-pharma.example/news/2026-11-18-tidewater",
    scores: { sig: 60, stage: 20, comp: 65, mag: 60, strat: 70, conf: 100 } }
];

/* ---------- Clinical trial snapshots (previous vs current) ----------
   prev = null  -> new trial first seen in this run
   history      -> whether registry version history gives the change date */
const TRIALS = [
  { id: "NCT-DEMO-0001", history: { available: true, date: "2026-11-17", note: "Registry version 14 → 15, submitted 2026-11-17" },
    prev: { title: "KRYSTAL-1L: NB-214 + anti-PD-1 vs anti-PD-1 + chemotherapy in 1L KRAS G12C NSCLC", sponsor: "Northbridge Oncology", asset: "NB-214", indication: "NSCLC", phase: "Phase 3", status: "Active, not recruiting", startDate: "2024-05-02", pcd: "2027-03-31", pcdType: "Estimated", scd: "2028-06-30", enrollment: 620, sites: 210, countries: ["US", "Germany", "Spain", "Japan", "Korea"], line: "1L", primaryEndpoint: "Progression-free survival (BICR)", secondaryEndpoints: ["Overall survival", "ORR", "Safety"], eligibility: "Untreated advanced KRAS G12C NSCLC; PD-L1 ≥1%", hasResults: false, lastUpdated: "2026-08-02", scdType: "Estimated" },
    curr: { title: "KRYSTAL-1L: NB-214 + anti-PD-1 vs anti-PD-1 + chemotherapy in 1L KRAS G12C NSCLC", sponsor: "Northbridge Oncology", asset: "NB-214", indication: "NSCLC", phase: "Phase 3", status: "Active, not recruiting", startDate: "2024-05-02", pcd: "2027-09-30", pcdType: "Estimated", scd: "2028-12-31", scdType: "Estimated", enrollment: 620, sites: 210, countries: ["US", "Germany", "Spain", "Japan", "Korea"], line: "1L", primaryEndpoint: "Progression-free survival (BICR)", secondaryEndpoints: ["Overall survival", "ORR", "Safety"], eligibility: "Untreated advanced KRAS G12C NSCLC; PD-L1 ≥1%", hasResults: false, lastUpdated: "2026-11-17" } },

  { id: "NCT-DEMO-0002", history: { available: false },
    prev: { title: "HLX-07 in EGFR-mutant NSCLC after prior TKI", sponsor: "Helix Therapeutics", asset: "HLX-07", indication: "NSCLC", phase: "Phase 2", status: "Recruiting", startDate: "2025-09-01", pcd: "2027-01-15", pcdType: "Estimated", scd: "2027-12-31", enrollment: 120, sites: 34, countries: ["US", "China"], line: "2L+", primaryEndpoint: "Objective response rate", secondaryEndpoints: ["DoR", "PFS"], eligibility: "EGFR-mutant NSCLC progressed on 3rd-gen EGFR TKI", hasResults: false, lastUpdated: "2026-10-01" },
    curr: { title: "HLX-07 in EGFR-mutant NSCLC after prior TKI", sponsor: "Helix Therapeutics", asset: "HLX-07", indication: "NSCLC", phase: "Phase 2", status: "Recruiting", startDate: "2025-09-01", pcd: "2027-01-25", pcdType: "Estimated", scd: "2027-12-31", enrollment: 120, sites: 34, countries: ["US", "China"], line: "2L+", primaryEndpoint: "Objective response rate", secondaryEndpoints: ["DoR", "PFS"], eligibility: "EGFR-mutant NSCLC progressed on 3rd-gen EGFR TKI", hasResults: false, lastUpdated: "2026-11-17" } },

  { id: "NCT-DEMO-0003", history: { available: false },
    prev: { title: "MRD-5 vs physician's choice chemotherapy in previously treated TNBC", sponsor: "Meridian Bio", asset: "MRD-5", indication: "TNBC", phase: "Phase 3", status: "Recruiting", startDate: "2025-02-10", pcd: "2027-10-31", pcdType: "Estimated", scd: "2028-10-31", enrollment: 240, sites: 88, countries: ["US", "France", "Italy", "Brazil"], line: "2L+", primaryEndpoint: "Progression-free survival", secondaryEndpoints: ["Overall survival", "ORR"], eligibility: "Metastatic TNBC with 1–2 prior lines", hasResults: false, lastUpdated: "2026-09-12" },
    curr: { title: "MRD-5 vs physician's choice chemotherapy in previously treated TNBC", sponsor: "Meridian Bio", asset: "MRD-5", indication: "TNBC", phase: "Phase 3", status: "Active, not recruiting", startDate: "2025-02-10", pcd: "2027-10-31", pcdType: "Estimated", scd: "2028-10-31", enrollment: 360, sites: 88, countries: ["US", "France", "Italy", "Brazil"], line: "2L+", primaryEndpoint: "Progression-free survival", secondaryEndpoints: ["Overall survival", "ORR"], eligibility: "Metastatic TNBC with 1–2 prior lines", hasResults: false, lastUpdated: "2026-11-17" } },

  { id: "NCT-DEMO-0004", history: { available: false },
    prev: { title: "KST-12 in ALK-positive NSCLC after lorlatinib-class therapy", sponsor: "Kestrel Pharma", asset: "KST-12", indication: "NSCLC", phase: "Phase 2", status: "Recruiting", startDate: "2025-06-15", pcd: "2027-06-30", pcdType: "Estimated", scd: "2028-03-31", enrollment: 90, sites: 22, countries: ["US", "Korea"], line: "3L+", primaryEndpoint: "Objective response rate", secondaryEndpoints: ["Intracranial ORR", "PFS"], eligibility: "ALK+ NSCLC after ≥2 ALK TKIs", hasResults: false, lastUpdated: "2026-07-20", whyStopped: "" },
    curr: { title: "KST-12 in ALK-positive NSCLC after lorlatinib-class therapy", sponsor: "Kestrel Pharma", asset: "KST-12", indication: "NSCLC", phase: "Phase 2", status: "Terminated", startDate: "2025-06-15", pcd: "2026-10-31", pcdType: "Actual", scd: "2026-10-31", enrollment: 31, sites: 22, countries: ["US", "Korea"], line: "3L+", primaryEndpoint: "Objective response rate", secondaryEndpoints: ["Intracranial ORR", "PFS"], eligibility: "ALK+ NSCLC after ≥2 ALK TKIs", hasResults: false, lastUpdated: "2026-11-17", whyStopped: "Sponsor decision (business reasons; not safety related per registry)" } },

  { id: "NCT-DEMO-0005", history: { available: true, date: "2026-11-16", note: "Registry version 9 → 10, submitted 2026-11-16" },
    prev: { title: "AURORA-2: AUR-330 in HER2-positive metastatic breast cancer", sponsor: "Aurelia Pharma", asset: "AUR-330", indication: "HER2+ BC", phase: "Phase 3", status: "Recruiting", startDate: "2024-01-20", pcd: "2027-05-31", pcdType: "Estimated", scd: "2028-05-31", enrollment: 540, sites: 160, countries: ["US", "UK", "Germany", "China", "Japan"], line: "2L+", primaryEndpoint: "Progression-free survival (BICR)", secondaryEndpoints: ["Overall survival", "ORR"], eligibility: "HER2+ mBC after ≥1 prior anti-HER2 regimen in metastatic setting", hasResults: false, lastUpdated: "2026-06-30" },
    curr: { title: "AURORA-2: AUR-330 in HER2-positive metastatic breast cancer", sponsor: "Aurelia Pharma", asset: "AUR-330", indication: "HER2+ BC", phase: "Phase 3", status: "Recruiting", startDate: "2024-01-20", pcd: "2027-05-31", pcdType: "Estimated", scd: "2028-05-31", enrollment: 540, sites: 160, countries: ["US", "UK", "Germany", "China", "Japan"], line: "1L+", primaryEndpoint: "Progression-free survival (BICR)", secondaryEndpoints: ["Overall survival", "ORR"], eligibility: "HER2+ mBC, untreated or after ≥1 prior anti-HER2 regimen in metastatic setting", hasResults: false, lastUpdated: "2026-11-16" } },

  { id: "NCT-DEMO-0006", history: { available: false },
    prev: { title: "SOL-88 monotherapy in ESR1-mutant HR+/HER2- mBC", sponsor: "Solstice Biosciences", asset: "SOL-88", indication: "HR+ BC", phase: "Phase 2", status: "Recruiting", startDate: "2025-04-01", pcd: "2026-12-31", pcdType: "Estimated", scd: "2027-06-30", enrollment: 150, sites: 40, countries: ["US", "Canada"], line: "2L+", primaryEndpoint: "Objective response rate", secondaryEndpoints: ["PFS", "Clinical benefit rate"], eligibility: "ESR1-mutant HR+/HER2- mBC after CDK4/6 inhibitor", hasResults: false, lastUpdated: "2026-08-15" },
    curr: { title: "SOL-88 monotherapy in ESR1-mutant HR+/HER2- mBC", sponsor: "Solstice Biosciences", asset: "SOL-88", indication: "HR+ BC", phase: "Phase 2", status: "Recruiting", startDate: "2025-04-01", pcd: "2026-12-31", pcdType: "Estimated", scd: "2027-06-30", enrollment: 150, sites: 40, countries: ["US", "Canada"], line: "2L+", primaryEndpoint: "Progression-free survival", secondaryEndpoints: ["ORR", "Clinical benefit rate"], eligibility: "ESR1-mutant HR+/HER2- mBC after CDK4/6 inhibitor", hasResults: false, lastUpdated: "2026-11-17" } },

  { id: "NCT-DEMO-0007", history: { available: false }, prev: null,
    curr: { title: "SOLARIS-3: SOL-88 + CDK4/6 inhibitor vs aromatase inhibitor + CDK4/6 inhibitor in 1L HR+/HER2- mBC", sponsor: "Solstice Biosciences", asset: "SOL-88", indication: "HR+ BC", phase: "Phase 3", status: "Recruiting", startDate: "2026-11-14", pcd: "2030-06-30", pcdType: "Estimated", scd: "2032-06-30", enrollment: 900, sites: 0, countries: ["Not reported"], line: "1L", primaryEndpoint: "Progression-free survival", secondaryEndpoints: ["Overall survival"], eligibility: "Untreated HR+/HER2- advanced breast cancer", hasResults: false, lastUpdated: "2026-11-17" } },

  { id: "NCT-DEMO-0008", history: { available: false },
    prev: { title: "NB-214 Phase 1b combination cohorts in advanced solid tumours", sponsor: "Northbridge Oncology", asset: "NB-214", indication: "NSCLC", phase: "Phase 1", status: "Recruiting", startDate: "2023-03-01", pcd: "2027-02-28", pcdType: "Estimated", scd: "2027-12-31", enrollment: 180, sites: 25, countries: ["US"], line: "2L+", primaryEndpoint: "Dose-limiting toxicities", secondaryEndpoints: ["ORR"], eligibility: "KRAS G12C solid tumours", hasResults: false, lastUpdated: "2026-10-10" },
    curr: { title: "NB-214 Phase 1b combination cohorts in advanced solid tumours", sponsor: "Northbridge Oncology", asset: "NB-214", indication: "NSCLC", phase: "Phase 1", status: "Recruiting", startDate: "2023-03-01", pcd: "2027-02-28", pcdType: "Estimated", scd: "2027-12-31", enrollment: 180, sites: 25, countries: ["US"], line: "2L+", primaryEndpoint: "Dose-limiting toxicities", secondaryEndpoints: ["ORR"], eligibility: "KRAS G12C  solid tumours ", hasResults: false, lastUpdated: "2026-11-17" } },

  { id: "NCT-DEMO-0009", history: { available: false },
    prev: { title: "MRD-5 in previously treated EGFR wild-type NSCLC", sponsor: "Meridian Bio", asset: "MRD-5", indication: "NSCLC", phase: "Phase 2", status: "Recruiting", startDate: "2025-11-01", pcd: "2027-08-31", pcdType: "Estimated", scd: "2028-02-29", enrollment: 200, sites: 42, countries: ["US", "Spain", "Poland"], line: "2L+", primaryEndpoint: "Objective response rate", secondaryEndpoints: ["PFS", "OS"], eligibility: "NSCLC after platinum chemo and anti-PD-(L)1", hasResults: false, lastUpdated: "2026-09-01" },
    curr: { title: "MRD-5 in previously treated EGFR wild-type NSCLC", sponsor: "Meridian Bio", asset: "MRD-5", indication: "NSCLC", phase: "Phase 2", status: "Recruiting", startDate: "2025-11-01", pcd: "2027-10-15", pcdType: "Estimated", scd: "2028-02-29", enrollment: 210, sites: 58, countries: ["US", "Spain", "Poland", "Japan"], line: "2L+", primaryEndpoint: "Objective response rate", secondaryEndpoints: ["PFS", "OS"], eligibility: "NSCLC after platinum chemo and anti-PD-(L)1", hasResults: false, lastUpdated: "2026-11-17" } },

  { id: "NCT-DEMO-0010", history: { available: true, date: "2026-11-17", note: "Registry version 6 → 7, submitted 2026-11-17" },
    prev: { title: "AURORA-EBC: AUR-330 vs standard anti-HER2 therapy in high-risk early HER2+ breast cancer", sponsor: "Aurelia Pharma", asset: "AUR-330", indication: "HER2+ BC", phase: "Phase 3", status: "Recruiting", startDate: "2025-03-01", pcd: "2029-12-31", pcdType: "Estimated", scd: "2032-12-31", enrollment: 1600, sites: 310, countries: ["US", "UK", "Germany", "Japan", "China"], line: "Adjuvant", primaryEndpoint: "Invasive disease-free survival", secondaryEndpoints: ["Overall survival", "Safety"], eligibility: "High-risk early HER2+ BC with residual disease after neoadjuvant therapy", hasResults: false, lastUpdated: "2026-05-02", whyStopped: "" },
    curr: { title: "AURORA-EBC: AUR-330 vs standard anti-HER2 therapy in high-risk early HER2+ breast cancer", sponsor: "Aurelia Pharma", asset: "AUR-330", indication: "HER2+ BC", phase: "Phase 3", status: "Suspended", startDate: "2025-03-01", pcd: "2029-12-31", pcdType: "Estimated", scd: "2032-12-31", enrollment: 1600, sites: 310, countries: ["US", "UK", "Germany", "Japan", "China"], line: "Adjuvant", primaryEndpoint: "Invasive disease-free survival", secondaryEndpoints: ["Overall survival", "Safety"], eligibility: "High-risk early HER2+ BC with residual disease after neoadjuvant therapy", hasResults: false, lastUpdated: "2026-11-17", whyStopped: "Enrolment paused pending sponsor safety review (registry text)" } },

  { id: "NCT-DEMO-0011", history: { available: false },
    prev: { title: "HLX-07 expansion cohorts in EGFR-mutant NSCLC", sponsor: "Helix Therapeutics", asset: "HLX-07", indication: "NSCLC", phase: "Phase 2", status: "Recruiting", startDate: "2025-10-01", pcd: "2027-06-30", pcdType: "Estimated", scd: "2028-06-30", enrollment: 160, sites: 30, countries: ["US", "China", "Korea"], line: "2L+", primaryEndpoint: "Objective response rate", secondaryEndpoints: ["DoR", "PFS"], eligibility: "EGFR-mutant NSCLC after prior EGFR TKI", hasResults: false, lastUpdated: "2026-08-20",
      arms: ["Cohort A: HLX-07 monotherapy", "Cohort B: HLX-07 + 3rd-gen EGFR TKI"] },
    curr: { title: "HLX-07 expansion cohorts in EGFR-mutant NSCLC", sponsor: "Helix Therapeutics", asset: "HLX-07", indication: "NSCLC", phase: "Phase 2", status: "Recruiting", startDate: "2025-10-01", pcd: "2027-10-31", pcdType: "Estimated", scd: "2028-06-30", enrollment: 160, sites: 30, countries: ["US", "China", "Korea"], line: "2L+", primaryEndpoint: "Objective response rate", secondaryEndpoints: ["DoR", "PFS"], eligibility: "EGFR-mutant NSCLC after prior EGFR TKI", hasResults: false, lastUpdated: "2026-11-17",
      arms: ["Cohort A: HLX-07 monotherapy", "Cohort B: HLX-07 + 3rd-gen EGFR TKI", "Cohort C: HLX-07 + platinum chemotherapy"] } },

  { id: "NCT-DEMO-0012", history: { available: false },
    prev: { title: "SOL-12 in PIK3CA-mutant HR+/HER2- advanced breast cancer", sponsor: "Solstice Biosciences", asset: "SOL-12", indication: "HR+ BC", phase: "Phase 2", status: "Recruiting", startDate: "2025-01-15", pcd: "2027-03-31", pcdType: "Estimated", scd: "2027-12-31", enrollment: 110, sites: 28, countries: ["US", "Canada"], line: "2L+", primaryEndpoint: "Progression-free survival", secondaryEndpoints: ["ORR"], eligibility: "PIK3CA-mutant HR+/HER2- ABC after CDK4/6 inhibitor", hasResults: false, lastUpdated: "2026-10-05" },
    curr: { title: "SOL-12 in PIK3CA-mutant HR+/HER2- advanced breast cancer", sponsor: "Solstice Biosciences", asset: "SOL-12", indication: "HR+ BC", phase: "Phase 2", status: "Recruiting", startDate: "2025-01-15", pcd: "2027-03-31", pcdType: "Estimated", scd: "2027-12-31", enrollment: 110, sites: 28, countries: ["US", "Canada"], line: "2L+", primaryEndpoint: "Progression-free survival", secondaryEndpoints: ["ORR"], eligibility: "PIK3CA-mutant HR+/HER2- ABC after CDK4/6 inhibitor", hasResults: false, lastUpdated: "2026-10-05" } },

  { id: "NCT-DEMO-0013", history: { available: false },
    prev: { title: "Neoadjuvant MRD-5 + anti-PD-1 in early TNBC", sponsor: "Meridian Bio", asset: "MRD-5", indication: "TNBC", phase: "Phase 2", status: "Recruiting", startDate: "2025-07-01", pcd: "2027-12-31", pcdType: "Estimated", scd: "2029-06-30", enrollment: 130, sites: 36, countries: ["US", "France"], line: "Neoadjuvant", primaryEndpoint: "Pathological complete response", secondaryEndpoints: ["Event-free survival"], eligibility: "Stage II–III TNBC, untreated", hasResults: false, lastUpdated: "2026-07-01" },
    curr: { title: "Neoadjuvant MRD-5 + anti-PD-1 in early TNBC", sponsor: "Meridian Bio", asset: "MRD-5", indication: "TNBC", phase: "Phase 2", status: "Recruiting", startDate: "2025-07-01", pcd: "2028-04-30", pcdType: "Estimated", scd: "2029-06-30", enrollment: 130, sites: 36, countries: ["US", "France"], line: "Neoadjuvant", primaryEndpoint: "Pathological complete response", secondaryEndpoints: ["Event-free survival"], eligibility: "Stage II–III TNBC, untreated", hasResults: false, lastUpdated: "2026-11-17" } },

  { id: "NCT-DEMO-0014", history: { available: false },
    prev: { title: "NB-214 + chemotherapy in KRAS G12C NSCLC with brain metastases", sponsor: "Northbridge Oncology", asset: "NB-214", indication: "NSCLC", phase: "Phase 2", status: "Not yet recruiting", startDate: "2026-12-01", startType: "Estimated", pcd: "2028-12-31", pcdType: "Estimated", scd: "2029-12-31", enrollment: 80, sites: 0, countries: [], line: "1L", primaryEndpoint: "Intracranial objective response rate", secondaryEndpoints: ["PFS", "OS"], eligibility: "Untreated KRAS G12C NSCLC with brain metastases", hasResults: false, lastUpdated: "2026-09-10" },
    curr: { title: "NB-214 + chemotherapy in KRAS G12C NSCLC with brain metastases", sponsor: "Northbridge Oncology", asset: "NB-214", indication: "NSCLC", phase: "Phase 2", status: "Recruiting", startDate: "2026-11-10", startType: "Actual", pcd: "2028-12-31", pcdType: "Estimated", scd: "2029-12-31", enrollment: 80, sites: 0, countries: [], line: "1L", primaryEndpoint: "Intracranial objective response rate", secondaryEndpoints: ["PFS", "OS"], eligibility: "Untreated KRAS G12C NSCLC with brain metastases", hasResults: false, lastUpdated: "2026-11-17" } }
];

/* ---------- QC test cases (expected results set by a CI analyst) ---------- */
const QC_TESTS = [
  { name: "PCD change of 10 days", kind: "trial", ref: "NCT-DEMO-0002", expect: "Low" },
  { name: "PCD/SCD estimate revised by ≥6 months", kind: "trial", ref: "NCT-DEMO-0001", expect: "High" },
  { name: "PCD shift of ~4 months only (material, <6 months)", kind: "trial", ref: "NCT-DEMO-0013", expect: "Medium" },
  { name: "Recruiting → Active, not recruiting + enrolment +50%", kind: "trial", ref: "NCT-DEMO-0003", expect: "High" },
  { name: "Recruitment initiation (Not yet recruiting → Recruiting)", kind: "trial", ref: "NCT-DEMO-0014", expect: "High" },
  { name: "Phase 2 trial termination", kind: "trial", ref: "NCT-DEMO-0004", expect: "High" },
  { name: "Phase 3 suspension (mandatory override)", kind: "trial", ref: "NCT-DEMO-0010", expect: "Critical" },
  { name: "Population / line-of-therapy change", kind: "trial", ref: "NCT-DEMO-0005", expect: "High" },
  { name: "Primary endpoint modification", kind: "trial", ref: "NCT-DEMO-0006", expect: "High" },
  { name: "New study arm / cohort added", kind: "trial", ref: "NCT-DEMO-0011", expect: "High" },
  { name: "Newly registered Phase 3 trial", kind: "trial", ref: "NCT-DEMO-0007", expect: "High" },
  { name: "Administrative update only ('last updated', whitespace)", kind: "trial", ref: "NCT-DEMO-0008", expect: "No alert" },
  { name: "Location/country expansion + 45-day PCD shift", kind: "trial", ref: "NCT-DEMO-0009", expect: "Medium" },
  { name: "FDA approval (mandatory override)", kind: "news", ref: "N-0001", expect: "Critical" },
  { name: "Positive Phase 3 topline readout (mandatory override)", kind: "news", ref: "N-0003", expect: "Critical" },
  { name: "Licensing deal involving tracked competitor", kind: "news", ref: "N-0006", expect: "High" },
  { name: "Acquisition by tracked competitor (score Medium → floor High)", kind: "news", ref: "N-0015", expect: "High" },
  { name: "Conference presentation (additional intelligence)", kind: "news", ref: "N-0014", expect: "Medium" },
  { name: "Routine corporate news, no tracked asset", kind: "news", ref: "N-0009", expect: "Low" },
  { name: "Duplicate article of the same approval", kind: "news-dup", ref: "N-0002", expect: "Duplicate" },
  { name: "Old announcement discovered for the first time", kind: "news-old", ref: "N-0008", expect: "Old – no alert" },
  { name: "Clinical hold reported by secondary source only", kind: "news-verify", ref: "N-0005", expect: "Held – Secondary only" },
  { name: "Discontinuation claim contradicted by registry", kind: "news-verify", ref: "N-0012", expect: "Held – Conflicting" }
];
