/* =====================================================================
   SEED CONFIGURATION — a starting monitoring profile for SCLC.
   This is configuration (what to watch), not intelligence. Asset
   details are a starting watchlist for the analyst to verify and edit.
   ===================================================================== */

const THERAPY_AREAS = ["Oncology", "Immunology", "Neurology", "Cardiovascular", "Metabolic diseases", "Infectious diseases", "Rare diseases", "Other"];

const KNOWN_TARGETS = ["DLL3", "B7-H3", "B7-H4", "PD-L1", "PD-1", "VEGF", "VEGF-A", "TROP2", "SEZ6", "CD3", "CTLA-4", "TIGIT", "LAG-3", "HER2", "HER3", "EGFR", "KRAS", "ALK", "PARP", "ATR", "WEE1", "BCL-2", "LSD1", "AURKA", "CEACAM5", "4-1BB", "GD2", "MET", "c-Met", "FGFR", "Nectin-4", "Claudin 18.2", "CDH6", "GPC3", "MUC16", "PSMA", "SSTR2", "Topoisomerase I", "RNA polymerase II", "CD47", "TIM-3", "IL-2", "STING"];

const MODALITY_RULES = [
  [/antibody[- ]drug conjugate|\bADC\b|deruxtecan|vedotin|govitecan|mafodotin|emtansine/i, "Antibody-drug conjugate"],
  [/T[- ]cell engager|\bBiTE\b|\bTCE\b/i, "T-cell engager"],
  [/bispecific|bi-specific/i, "Bispecific antibody"],
  [/CAR[- ]?T|cell therapy|CAR-NK/i, "Cell therapy"],
  [/radioligand|radiopharmaceutical|radioconjugate|\bRLT\b|177Lu|225Ac/i, "Radiopharmaceutical"],
  [/mRNA|vaccine/i, "Vaccine / mRNA"],
  [/siRNA|antisense|oligonucleotide/i, "Oligonucleotide"],
  [/monoclonal antibody|\bmAb\b|-mab\b/i, "Monoclonal antibody"],
  [/small[- ]molecule|inhibitor|tinib\b/i, "Small molecule"]
];

const EVENT_KEYWORDS = ["Phase 1", "Phase 2", "Phase 3", "clinical trial", "recruitment", "topline results", "clinical readout", "FDA approval", "licensing", "acquisition", "partnership"];

const API_SOURCES = [
  { key: "ctgov", name: "ClinicalTrials.gov API v2 (trials, full records)", url: "https://clinicaltrials.gov/api/v2/studies", method: "api-ctgov", type: "Primary", cat: "Registry" },
  { key: "pubmed", name: "PubMed E-utilities (publications)", url: "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/", method: "api-pubmed", type: "Primary", cat: "Literature" },
  { key: "openfda", name: "openFDA drug labels (US prescribing information)", url: "https://api.fda.gov/drug/label.json", method: "api-openfda", type: "Primary", cat: "Regulator" }
];

/* ---------- source categories (6 groups) and reliability ---------- */
const SOURCE_CATS = [
  ["Company", "Company press releases / pipeline page", "Company"],
  ["IR", "Investor relations", "Company"],
  ["Wire", "Company press releases via wire (PR Newswire, Business Wire)", "Company"],
  ["Registry", "Clinical trial registries", "Clinical trial"],
  ["Regulator", "Regulatory authorities", "Regulatory"],
  ["Literature", "Scientific publications", "Scientific"],
  ["Conference", "Conference websites", "Scientific"],
  ["Financial", "Financial disclosures (SEC, earnings)", "Financial"],
  ["News", "Pharma industry news", "Industry"]
];
/* keyword groups (Section 2 of the profile editor) */
const KW_GROUPS = [
  ["primary", "Primary keywords", "Define the profile – an item must match one of these (or a synonym, tracked asset or Boolean combination) to be relevant."],
  ["synonym", "Synonyms & abbreviations", "Treated exactly like primary keywords."],
  ["secondary", "Secondary keywords", "Raise relevance but are never enough on their own."],
  ["asset", "Asset-related keywords", "Drug names/codes not yet in the asset table; count as an asset mention."],
  ["company", "Company-related keywords", "Company names/aliases not yet in the company table; count as a company mention."],
  ["clinical", "Clinical development keywords", "Trial and data language (first patient dosed, Phase III, overall survival…); raise relevance only together with a primary match."],
  ["regulatory", "Regulatory keywords", "Approval / submission language (FDA approval, CHMP, BLA, PDUFA…); raise relevance only together with a primary match."],
  ["bd", "Business development keywords", "Deal language (licensing, acquisition, collaboration, upfront payment…); raise relevance only together with a primary match."],
  ["exclusion", "Exclusion keywords", "Drop the item unless a primary keyword is in the headline or a tracked asset is named. Also excluded from registry/PubMed searches."]
];
const KW_LABEL = Object.fromEntries(KW_GROUPS.map(g => [g[0], g[1]]));
const COMPANY_ROLES = ["Competitor", "Sponsor / developer", "Development partner", "Licensing partner", "Subsidiary", "Acquired company", "Acquirer / parent"];
const newKw = (term, group, enabled = true) => ({ id: "K" + Math.random().toString(36).slice(2, 9), term: String(term).trim(), group, enabled });

/* ---------- Global Monitoring profile (all TAs, indications, companies, assets) ---------- */
function seedGlobalProfile() {
  const now = new Date().toISOString();
  const kw = [
    ...["Phase 3", "Phase III", "topline", "pivotal", "FDA approval", "approves", "CHMP", "complete response letter", "clinical hold", "first patient dosed", "breakthrough therapy"].map(t => newKw(t, "clinical")),
    ...["licensing agreement", "acquisition", "to acquire", "collaboration", "earnings"].map(t => newKw(t, "secondary"))
  ];
  return migrateProfile({ id: "P-global", kind: "global", name: "Global Monitoring", description: "All therapeutic areas, indications, companies, assets and configured sources. Includes everything relevant to any indication profile, plus significant pharma/biotech events from official sources.",
    clientName: "", therapyAreas: ["All therapeutic areas"], frequencyHours: 12, active: true, created: now, updated: now, kwMigrated: true, kw,
    indications: [], keywords: { extra: [], events: [], boolean: [], exclude: [], groups: [] }, companies: [], assets: [], trialIds: [],
    apiSources: { ctgov: false, pubmed: false, openfda: false },
    sources: [
      { id: "S-prn", name: "PR Newswire – Health (company releases via wire)", url: "https://www.prnewswire.com/rss/health-latest-news/health-latest-news-list.rss", method: "rss", type: "Primary", cat: "Wire", company: "", enabled: true },
      { id: "S-ema", name: "EMA – News", url: "https://www.ema.europa.eu/en/news.xml", method: "rss", type: "Primary", cat: "Regulator", company: "", enabled: true },
      { id: "S-bpd", name: "BioPharma Dive (secondary)", url: "https://www.biopharmadive.com/feeds/news/", method: "rss", type: "Secondary", cat: "News", company: "", enabled: true },
      { id: "S-gn-global", name: "Google News – pharma & biotech events (secondary)", url: "", auto: "global", method: "rss", type: "Secondary", cat: "News", company: "", enabled: true }
    ],
    alerts: { minBand: "High", frequency: "Daily digest" } });
}
const sourceGroup = cat => (SOURCE_CATS.find(c => c[0] === cat) || [, , "Industry"])[2];
const reliability = s => s.type === "Secondary" || s.cat === "News" ? "Medium – secondary, used to discover and corroborate" : s.cat === "Wire" ? "High – official company text distributed by a wire" : "High – official / primary";

/* ---------- fill defaults for profiles created by earlier versions (keeps all existing data) ---------- */
function migrateProfile(p) {
  if (typeof migrateWatch === "function") migrateWatch(p);   // watchlist form (Design Guide, Area 1)
  p.active = p.active !== false && !p.draft && !p.archived;
  p.kind = p.kind || "indication"; p.clientName = p.clientName || ""; p.trialIds = p.trialIds || []; p.events = p.events || {};
  // one-time: move the older keyword lists into the single keyword table (nothing is lost)
  if (!p.kwMigrated) {
    const kw = p.kw || [], add = (t, g) => { if (t && !kw.some(k => k.term.toLowerCase() === String(t).toLowerCase() && k.group === g)) kw.push(newKw(t, g)); };
    (p.indications || []).forEach(i => { add(i.name, "primary"); (i.synonyms || []).forEach(s => add(s, "synonym")); (i.exclude || []).forEach(s => add(s, "exclusion")); (i.subtypes || []).forEach(st => add(st.name, "synonym")); i.synonyms = []; i.exclude = []; });
    const k = p.keywords || {};
    (k.extra || []).forEach(t => add(t, "secondary")); (k.events || []).forEach(t => add(t, "clinical")); (k.exclude || []).forEach(t => add(t, "exclusion"));
    (k.groups || []).forEach(g => (g.terms || []).forEach(t => add(t, "secondary")));
    if (p.keywords) { p.keywords.extra = []; p.keywords.events = []; p.keywords.exclude = []; p.keywords.groups = []; }
    p.kw = kw; p.kwMigrated = true;
  }
  p.kw = p.kw || [];
  p.keywords = Object.assign({ extra: [], events: [], boolean: [], exclude: [], groups: [] }, p.keywords || {});
  p.indications.forEach(i => { i.ta = i.ta || (p.therapyAreas || [])[0] || "Oncology"; i.parent = i.parent ?? (/lung/i.test(i.name) ? "Lung Cancer" : ""); i.exclude = i.exclude || []; i.subtypes = i.subtypes || []; i.synonyms = i.synonyms || []; });
  p.assets.forEach(a => Object.assign(a, { generic: a.generic ?? "", brand: a.brand ?? "", codes: a.codes ?? [], aliases: a.aliases || [], ta: a.ta ?? ((p.therapyAreas || [])[0] || ""), indication: a.indication ?? ((p.indications[0] || {}).name || ""), combos: a.combos ?? [], partners: a.partners || [], moa: a.moa ?? "", subIndication: a.subIndication ?? "", phase: a.phase ?? "", reference: a.reference ?? "" }));
  p.companies.forEach(c => Object.assign(c, { aliases: c.aliases || [], previousNames: c.previousNames ?? [], role: c.role ?? "Competitor", subsidiaries: c.subsidiaries ?? [], partners: c.partners ?? [], acquiredBy: c.acquiredBy ?? "", acquisitions: c.acquisitions ?? [], ir: c.ir ?? "", pipeline: c.pipeline ?? "" }));
  if (!p.every12h) { p.frequencyHours = 12; p.every2h = true; p.every12h = true; }   // official APIs (ClinicalTrials.gov, PubMed, openFDA): twice a day
  if (!p.newsTwiceDaily) { p.sources.forEach(s => { s.frequencyHours = 12; }); p.every15m = true; p.newsTwiceDaily = true; }   // news sources: twice a day
  p.sources.forEach(s => { s.frequencyHours = s.frequencyHours ?? 12; s.scope = s.scope || "page"; });
  p.alerts = Object.assign({ critical: true, high: true, dailyDigest: true, weekly: true, recipients: "", teamsWebhook: "", frequency: "Real-time", minBand: "High" }, p.alerts || {});
  if (p.alerts.minBand === "Critical") p.alerts.minBand = "High";   // only High, Medium and Low exist
  (p.alerts.people || []).forEach(x => { if (x.instant === "Critical") x.instant = "High"; });
  p.manualUrls = p.manualUrls || [];
  if (!Array.isArray(p.alerts.people)) p.alerts.people = String(p.alerts.recipients || "").split(/[;,]/).map(x => x.trim()).filter(Boolean).map(email => ({ name: "", email, instant: "High", daily: p.alerts.frequency === "Daily digest", weekly: p.alerts.frequency === "Weekly digest" }));
  return p;
}
/* one-time addition requested in the upgrade brief: BMS, Pfizer, Gilead in the SCLC profile */
function addSclcCompanies(p) {
  const add = [
    { name: "Bristol Myers Squibb", aliases: ["BMS", "Bristol-Myers Squibb"], newsroom: "https://news.bms.com/news/default.aspx" },
    { name: "Pfizer", aliases: ["Pfizer Inc"], newsroom: "https://www.pfizer.com/newsroom/press-releases" },
    { name: "Gilead Sciences", aliases: ["Gilead"], newsroom: "https://www.gilead.com/news" }
  ];
  for (const c of add) {
    if (!p.companies.some(x => x.name === c.name)) p.companies.push(c);
    if (!p.sources.some(s => s.url === c.newsroom)) p.sources.push({ id: "S-" + c.name.toLowerCase().replace(/\W+/g, "-"), name: `${c.name} – Newsroom`, url: c.newsroom, method: "html", type: "Primary", cat: "Company", company: c.name, enabled: true });
  }
  return migrateProfile(p);
}

/* second indication, added for the indication-wise demo. Drugs and companies are a starting watchlist to be
   verified by an analyst (configuration, not intelligence). Shared newsroom sources reuse the SCLC source ids,
   so the collector reads each site once and tags its items for both profiles. */
function seedNsclcProfile() {
  const now = new Date().toISOString();
  return {
    id: "P-nsclc", kind: "indication", name: "Non-Small Cell Lung Cancer (NSCLC)", description: "Competitive monitoring of NSCLC, incl. EGFR-mutant, ALK-positive, KRAS G12C and squamous disease.",
    therapyAreas: ["Oncology"], frequencyHours: 12, created: now, updated: now, seed: true, active: true,
    indications: [{
      name: "Non-Small Cell Lung Cancer",
      synonyms: ["NSCLC", "non-small cell lung cancer", "non-small-cell lung cancer", "non small cell lung cancer", "non-small cell lung carcinoma", "lung adenocarcinoma", "squamous cell lung cancer"],
      exclude: ["small cell lung cancer", "SCLC", "mesothelioma"],
      subtypes: [
        { name: "EGFR-mutant", terms: ["EGFR-mutant", "EGFR mutation", "EGFR-mutated", "EGFRm", "exon 19", "L858R", "exon 20"] },
        { name: "ALK-positive", terms: ["ALK-positive", "ALK+", "ALK rearrangement", "ALK fusion"] },
        { name: "KRAS G12C", terms: ["KRAS G12C", "KRASG12C"] },
        { name: "Squamous", terms: ["squamous"] },
        { name: "Resectable / early stage", terms: ["resectable", "early-stage", "neoadjuvant", "adjuvant", "perioperative"] }
      ]
    }],
    keywords: {
      extra: ["advanced NSCLC", "metastatic NSCLC"],
      events: EVENT_KEYWORDS.slice(),
      boolean: [{ name: "Targeted therapy in NSCLC", query: '(EGFR OR ALK OR KRAS OR MET OR ROS1 OR HER2 OR TROP2) AND (NSCLC OR "non-small cell lung cancer")' }]
    },
    companies: [
      { name: "AstraZeneca", aliases: ["AstraZeneca PLC"], newsroom: "https://www.astrazeneca.com/media-centre/press-releases.html" },
      { name: "Johnson & Johnson", aliases: ["J&J", "Janssen", "Johnson & Johnson Innovative Medicine"], newsroom: "" },
      { name: "Amgen", aliases: ["Amgen Inc"], newsroom: "https://www.amgen.com/newsroom/press-releases" },
      { name: "Bristol Myers Squibb", aliases: ["BMS", "Bristol-Myers Squibb", "Mirati"], newsroom: "https://news.bms.com/news/default.aspx" },
      { name: "Roche", aliases: ["Genentech", "F. Hoffmann-La Roche"], newsroom: "https://www.roche.com/media/releases" },
      { name: "Merck & Co.", aliases: ["Merck", "MSD"], newsroom: "https://www.merck.com/media/news/" },
      { name: "Daiichi Sankyo", aliases: ["Daiichi"], newsroom: "https://www.daiichisankyo.com/media/press_release/" },
      { name: "Pfizer", aliases: ["Pfizer Inc"], newsroom: "https://www.pfizer.com/newsroom/press-releases" },
      { name: "AbbVie", aliases: ["AbbVie Inc"], newsroom: "" },
      { name: "Summit Therapeutics", aliases: ["Summit"], newsroom: "" }
    ],
    assets: [
      { name: "osimertinib", aliases: ["Tagrisso", "AZD9291"], company: "AstraZeneca", target: "EGFR", modality: "Small molecule", focus: true },
      { name: "amivantamab", aliases: ["Rybrevant", "JNJ-61186372"], company: "Johnson & Johnson", target: "EGFR x MET", modality: "Bispecific antibody", focus: true },
      { name: "lazertinib", aliases: ["Lazcluze", "YH25448"], company: "Johnson & Johnson", target: "EGFR", modality: "Small molecule", focus: true },
      { name: "datopotamab deruxtecan", aliases: ["Datroway", "Dato-DXd", "DS-1062"], company: "AstraZeneca", partners: ["Daiichi Sankyo"], target: "TROP2", modality: "Antibody-drug conjugate", focus: false },
      { name: "sotorasib", aliases: ["Lumakras", "AMG 510"], company: "Amgen", target: "KRAS G12C", modality: "Small molecule", focus: true },
      { name: "adagrasib", aliases: ["Krazati", "MRTX849"], company: "Bristol Myers Squibb", target: "KRAS G12C", modality: "Small molecule", focus: true },
      { name: "divarasib", aliases: ["GDC-6036"], company: "Roche", target: "KRAS G12C", modality: "Small molecule", focus: true },
      { name: "pembrolizumab", aliases: ["Keytruda", "MK-3475"], company: "Merck & Co.", target: "PD-1", modality: "Monoclonal antibody", focus: false },
      { name: "ivonescimab", aliases: ["SMT112", "AK112"], company: "Summit Therapeutics", target: "PD-1 x VEGF", modality: "Bispecific antibody", focus: true },
      { name: "telisotuzumab vedotin", aliases: ["Emrelis", "ABBV-399", "Teliso-V"], company: "AbbVie", target: "c-Met", modality: "Antibody-drug conjugate", focus: true }
    ],
    apiSources: { ctgov: true, pubmed: true, openfda: true },
    sources: [
      { id: "S-amgen", name: "Amgen – Press releases", url: "https://www.amgen.com/newsroom/press-releases", method: "html", type: "Primary", cat: "Company", company: "Amgen", enabled: true },
      { id: "S-az", name: "AstraZeneca – Press releases", url: "https://www.astrazeneca.com/media-centre/press-releases.html", method: "html", type: "Primary", cat: "Company", company: "AstraZeneca", enabled: true },
      { id: "S-roche", name: "Roche – Media releases", url: "https://www.roche.com/media/releases", method: "html", type: "Primary", cat: "Company", company: "Roche", enabled: true },
      { id: "S-merck", name: "Merck & Co. – News", url: "https://www.merck.com/media/news/", method: "html", type: "Primary", cat: "Company", company: "Merck & Co.", enabled: true },
      { id: "S-daiichi", name: "Daiichi Sankyo – Press releases", url: "https://www.daiichisankyo.com/media/press_release/", method: "html", type: "Primary", cat: "Company", company: "Daiichi Sankyo", enabled: true },
      { id: "S-bristol-myers-squibb", name: "Bristol Myers Squibb – Newsroom", url: "https://news.bms.com/news/default.aspx", method: "html", type: "Primary", cat: "Company", company: "Bristol Myers Squibb", enabled: true },
      { id: "S-pfizer", name: "Pfizer – Newsroom", url: "https://www.pfizer.com/newsroom/press-releases", method: "html", type: "Primary", cat: "Company", company: "Pfizer", enabled: true },
      { id: "S-prn", name: "PR Newswire – Health (company releases via wire)", url: "https://www.prnewswire.com/rss/health-latest-news/health-latest-news-list.rss", method: "rss", type: "Primary", cat: "Wire", company: "", enabled: true },
      { id: "S-ema", name: "EMA – News", url: "https://www.ema.europa.eu/en/news.xml", method: "rss", type: "Primary", cat: "Regulator", company: "", enabled: true },
      { id: "S-gn-ind-nsclc", name: "Google News – NSCLC (secondary)", url: "", auto: "indication", method: "rss", type: "Secondary", cat: "News", company: "", enabled: true },
      { id: "S-gn-assets-nsclc", name: "Google News – NSCLC drugs (secondary)", url: "", auto: "assets", method: "rss", type: "Secondary", cat: "News", company: "", enabled: true },
      { id: "S-bpd", name: "BioPharma Dive (secondary)", url: "https://www.biopharmadive.com/feeds/news/", method: "rss", type: "Secondary", cat: "News", company: "", enabled: true }
    ],
    alerts: { critical: true, high: true, dailyDigest: true, weekly: true, recipients: "", teamsWebhook: "", people: [] }
  };
}

function seedSclcProfile() {
  const now = new Date().toISOString();
  return {
    id: "P-sclc", name: "Small Cell Lung Cancer (SCLC)", description: "Competitive monitoring of SCLC: ES-SCLC, LS-SCLC and relapsed/refractory disease.",
    therapyAreas: ["Oncology"], frequencyHours: 12, created: now, updated: now, seed: true,
    indications: [{
      name: "Small Cell Lung Cancer",
      synonyms: ["SCLC", "small cell lung carcinoma", "small-cell lung cancer", "small cell carcinoma of the lung", "oat cell carcinoma"],
      exclude: ["non-small cell", "non small cell", "non-small-cell", "NSCLC"],
      subtypes: [
        { name: "ES-SCLC", terms: ["ES-SCLC", "extensive-stage", "extensive stage", "extensive disease"] },
        { name: "LS-SCLC", terms: ["LS-SCLC", "limited-stage", "limited stage", "limited disease"] },
        { name: "Relapsed/Refractory SCLC", terms: ["relapsed", "refractory", "recurrent", "second-line", "previously treated", "2L"] }
      ]
    }],
    keywords: {
      extra: ["recurrent SCLC", "relapsed SCLC"],
      events: EVENT_KEYWORDS.slice(),
      boolean: [{ name: "DLL3 programmes", query: '(DLL3 OR "delta-like ligand 3") AND (SCLC OR "small cell lung cancer")' }]
    },
    companies: [
      { name: "Amgen", aliases: ["Amgen Inc"], newsroom: "https://www.amgen.com/newsroom/press-releases" },
      { name: "AstraZeneca", aliases: ["AstraZeneca PLC"], newsroom: "https://www.astrazeneca.com/media-centre/press-releases.html" },
      { name: "Roche", aliases: ["Genentech", "F. Hoffmann-La Roche"], newsroom: "https://www.roche.com/media/releases" },
      { name: "Jazz Pharmaceuticals", aliases: ["Jazz"], newsroom: "https://investor.jazzpharma.com/news-releases" },
      { name: "PharmaMar", aliases: ["Pharma Mar"], newsroom: "https://pharmamar.com/en/press-releases/" },
      { name: "Merck & Co.", aliases: ["Merck", "MSD"], newsroom: "https://www.merck.com/media/news/" },
      { name: "Daiichi Sankyo", aliases: ["Daiichi"], newsroom: "https://www.daiichisankyo.com/media/press_release/" },
      { name: "Boehringer Ingelheim", aliases: ["Boehringer"], newsroom: "https://www.boehringer-ingelheim.com/media/press-releases" },
      { name: "Zai Lab", aliases: ["Zai Laboratory"], newsroom: "https://ir.zailaboratory.com/news-releases" },
      { name: "BioNTech", aliases: ["BioNTech SE"], newsroom: "https://investors.biontech.de/news-releases" }
    ],
    assets: [
      { name: "tarlatamab", aliases: ["IMDELLTRA", "AMG 757", "AMG757"], company: "Amgen", target: "DLL3 x CD3", modality: "T-cell engager", focus: true },
      { name: "durvalumab", aliases: ["IMFINZI", "MEDI4736"], company: "AstraZeneca", target: "PD-L1", modality: "Monoclonal antibody", focus: false },
      { name: "atezolizumab", aliases: ["Tecentriq"], company: "Roche", target: "PD-L1", modality: "Monoclonal antibody", focus: false },
      { name: "lurbinectedin", aliases: ["Zepzelca", "PM01183"], company: "Jazz Pharmaceuticals", partners: ["PharmaMar"], target: "RNA polymerase II (transcription)", modality: "Small molecule", focus: true },
      { name: "ifinatamab deruxtecan", aliases: ["I-DXd", "DS-7300", "MK-2400"], company: "Daiichi Sankyo", partners: ["Merck & Co."], target: "B7-H3", modality: "Antibody-drug conjugate", focus: false },
      { name: "MK-6070", aliases: ["HPN328"], company: "Merck & Co.", target: "DLL3 x CD3", modality: "T-cell engager", focus: true },
      { name: "obrixtamig", aliases: ["BI 764532", "BI764532"], company: "Boehringer Ingelheim", target: "DLL3 x CD3", modality: "T-cell engager", focus: true },
      { name: "ZL-1310", aliases: ["ZL1310"], company: "Zai Lab", target: "DLL3", modality: "Antibody-drug conjugate", focus: true },
      { name: "BNT327", aliases: ["PM8002"], company: "BioNTech", target: "PD-L1 x VEGF-A", modality: "Bispecific antibody", focus: false }
    ],
    apiSources: { ctgov: true, pubmed: true, openfda: true },
    sources: [
      { id: "S-amgen", name: "Amgen – Press releases", url: "https://www.amgen.com/newsroom/press-releases", method: "html", type: "Primary", cat: "Company", company: "Amgen", enabled: true },
      { id: "S-az", name: "AstraZeneca – Press releases", url: "https://www.astrazeneca.com/media-centre/press-releases.html", method: "html", type: "Primary", cat: "Company", company: "AstraZeneca", enabled: true },
      { id: "S-roche", name: "Roche – Media releases", url: "https://www.roche.com/media/releases", method: "html", type: "Primary", cat: "Company", company: "Roche", enabled: true },
      { id: "S-merck", name: "Merck & Co. – News", url: "https://www.merck.com/media/news/", method: "html", type: "Primary", cat: "Company", company: "Merck & Co.", enabled: true },
      { id: "S-daiichi", name: "Daiichi Sankyo – Press releases", url: "https://www.daiichisankyo.com/media/press_release/", method: "html", type: "Primary", cat: "Company", company: "Daiichi Sankyo", enabled: true },
      { id: "S-jazz", name: "Jazz Pharmaceuticals – News releases", url: "https://investor.jazzpharma.com/news-releases", method: "html", type: "Primary", cat: "Company", company: "Jazz Pharmaceuticals", enabled: true },
      { id: "S-pharmamar", name: "PharmaMar – Press releases", url: "https://pharmamar.com/en/press-releases/", method: "html", type: "Primary", cat: "Company", company: "PharmaMar", enabled: true },
      { id: "S-bi", name: "Boehringer Ingelheim – Press releases", url: "https://www.boehringer-ingelheim.com/media/press-releases", method: "html", type: "Primary", cat: "Company", company: "Boehringer Ingelheim", enabled: true },
      { id: "S-zai", name: "Zai Lab – News releases", url: "https://ir.zailaboratory.com/news-releases", method: "html", type: "Primary", cat: "Company", company: "Zai Lab", enabled: true },
      { id: "S-biontech", name: "BioNTech – News releases", url: "https://investors.biontech.de/news-releases", method: "html", type: "Primary", cat: "Company", company: "BioNTech", enabled: true },
      { id: "S-prn", name: "PR Newswire – Health (company releases via wire)", url: "https://www.prnewswire.com/rss/health-latest-news/health-latest-news-list.rss", method: "rss", type: "Primary", cat: "Wire", company: "", enabled: true },
      { id: "S-ema", name: "EMA – News", url: "https://www.ema.europa.eu/en/news.xml", method: "rss", type: "Primary", cat: "Regulator", company: "", enabled: true },
      { id: "S-gn-ind", name: "Google News – SCLC (secondary)", url: "", auto: "indication", method: "rss", type: "Secondary", cat: "News", company: "", enabled: true },
      { id: "S-gn-assets", name: "Google News – SCLC assets (secondary)", url: "", auto: "assets", method: "rss", type: "Secondary", cat: "News", company: "", enabled: true },
      { id: "S-bpd", name: "BioPharma Dive (secondary)", url: "https://www.biopharmadive.com/feeds/news/", method: "rss", type: "Secondary", cat: "News", company: "", enabled: true }
    ],
    alerts: { critical: true, high: true, dailyDigest: true, weekly: true, recipients: "", teamsWebhook: "" }
  };
}
const seedProfile = () => addSclcCompanies(seedSclcProfile());
