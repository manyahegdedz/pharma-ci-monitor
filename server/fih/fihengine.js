/* =====================================================================
   FIH ENGINE – First-in-Human trial identification (port of the team's FIH tracker, RULEBOOK.md)
   One quarter at a time:
     1. screen   ClinicalTrials.gov: interventional oncology trials starting in the quarter (all sponsors/statuses)
     2. assess   industry trials with an ACTUAL start, plus estimated starts already recruiting (team rule P4):
                 investigational assets, name variants, earlier human studies on ClinicalTrials.gov
     3. news     Google News + Bing News RSS for FIH statements / first-patient-dosed releases (company-name match)
     4. rules    rulebook s.3–s.12: exclusions, identity, group companies, asset memory, EU CTIS, P1–P4
     5. decide   analyst / Excel decisions (overrides) win; the tool's own finding is kept next to them
   Plain fetch only, ~1 request per second per site; no headless browsers or workarounds (rulebook s.4).
   Runs on the server (server/fih-run.mjs, GitHub Actions) and in the test page; defines globalThis.FIH.
   ===================================================================== */
(function (root) {
  const CT = "https://clinicaltrials.gov/api/v2/studies";
  const QM = { Q1: ["01-01", "03-31"], Q2: ["04-01", "06-30"], Q3: ["07-01", "09-30"], Q4: ["10-01", "12-31"] };
  const ONC_KW = "(cancer OR cancers OR tumor OR tumour OR tumors OR tumours OR neoplasm OR neoplasms OR neoplasia OR carcinoma OR carcinomas OR adenocarcinoma OR adenocarcinomas OR lymphoma OR lymphomas OR leukemia OR leukemias OR leukaemia OR myeloma OR sarcoma OR malignancy OR malignancies OR malignant OR glioma OR glioblastoma OR melanoma OR metastatic OR metastases OR mesothelioma OR blastoma OR neuroblastoma OR myelodysplastic OR myeloproliferative OR NSCLC OR SCLC OR HCC OR AML OR CLL OR MDS OR DLBCL OR intraepithelial OR HSIL OR mCRPC OR CRPC OR mHSPC OR NMIBC OR MIBC OR GIST OR RCC OR ccRCC OR HNSCC OR ESCC OR GBM OR TNBC OR CRC OR mCRC OR PDAC OR NHL OR CML OR MCL OR PTCL OR CTCL OR cHL OR MPN OR GEJ OR HER2 OR oncology)";
  const SCREEN_FIELDS = "NCTId,BriefTitle,LeadSponsorName,LeadSponsorClass,OverallStatus,StartDate,StartDateType,PrimaryCompletionDate,PrimaryCompletionDateType,CompletionDate,CompletionDateType,Phase,DesignPrimaryPurpose,Condition,ConditionMeshTerm,ConditionAncestorTerm,InterventionType,InterventionName,LocationCountry,StudyFirstPostDate,LastUpdatePostDate,EnrollmentCount";

  /* ---------- helpers (same behaviour as the PowerShell scripts) ---------- */
  const s = v => (v == null ? "" : String(v));
  const normC = v => s(v).toLowerCase().replace(/[^a-z0-9一-鿿]/g, "");   // fetch_assess (keeps Chinese characters)
  const norm = v => s(v).toLowerCase().replace(/[^a-z0-9]/g, "");                  // apply_rules
  const dateKey = d => { d = s(d); if (!d) return null; if (/^\d{4}-\d{2}$/.test(d)) return d + "-01"; if (/^\d{4}$/.test(d)) return d + "-01-01"; return d; };
  const qtr = d => { const m = /^(\d{4})-(\d{2})/.exec(s(d)); return m ? `Q${Math.ceil(+m[2] / 3)} ${m[1]}` : ""; };
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const fmtD = d => { d = s(d); let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d); if (m) return `${m[3]}-${MON[+m[2] - 1]}-${m[1]}`; m = /^(\d{4})-(\d{2})$/.exec(d); if (m) return `${MON[+m[2] - 1]}-${m[1]}`; return d; };
  const uniq = a => [...new Set(a.filter(x => x != null && x !== ""))];
  const addDays = (d, n) => { const t = new Date(dateKey(d) + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const STOP = ["the", "and", "co", "ltd", "inc", "llc", "corp", "corporation", "company", "limited", "pharma", "pharmaceutical", "pharmaceuticals", "biopharma", "biopharmaceutical", "biopharmaceuticals", "therapeutics", "biotech", "biotechnology", "biosciences", "bioscience", "biologics", "medical", "medicine", "technology", "technologies", "group", "holdings", "international", "gmbh", "plc", "sa", "ag", "kk", "bv", "oncology", "health", "sciences", "science", "research", "development", "shanghai", "beijing", "suzhou", "hangzhou", "jiangsu", "guangzhou", "shenzhen", "sichuan", "china", "chengdu", "nanjing", "zhejiang"];
  const STOP_R = STOP.concat(["usa", "bio", "medicines", "labs"]);
  const STOP_N = STOP_R.concat(["laboratories", "clinical", "cancer", "new", "life"]);
  const toks = (v, stop) => s(v).toLowerCase().split(/[^a-z0-9]+/).filter(t => t.length >= 3 && !stop.includes(t));
  const sameSponsor = (a, b) => { const tb = toks(b, STOP); return toks(a, STOP).some(t => tb.includes(t)); };

  /* ---------- rulebook patterns ---------- */
  const ASSET_TYPES = ["DRUG", "BIOLOGICAL", "GENETIC", "COMBINATION_PRODUCT", "RADIATION"];
  const NON_ASSET = /placebo|standard of care|\bsoc\b|best supportive|investigator.?s choice|physician.?s choice|treatment of physician|saline|vehicle|^chemotherapy$|radiotherapy|radiation therapy|\bsbrt\b|\bimrt\b|external beam|^surgery|observation|^control/i;
  const FIH_RX = /first[\s-]+in[\s-]+(human|man)s?|first[\s-]+time[\s-]+in[\s-]+(humans?|people)|(given|administered|dosed)\s+to\s+(humans?|people|participants|patients|anyone)\s+for\s+the\s+first\s+time|first\s+time\s+(it|this\s+\w+)\s+(will\s+be|is|has\s+been)\s+given\s+to\s+(people|humans)|\bFIH\b/i;
  const FIH_WIDE = /first[\s-]+in[\s-]+(human|man)s?|first[\s-]+time[\s-]+in[\s-]+(humans?|people)|(given|administered|dosed)\s+to\s+(humans?|people|participants|patients|anyone)\s+for\s+the\s+first\s+time|first\s+time\s+(it|this\s+\w+)\s+(will\s+be|is|has\s+been)\s+given\s+to\s+(people|humans)|initiation\s+of\s+(first\s+)?human\s+clinical\s+trials|\bFIH\b/i;
  const BIO_PRE = /\bbiosimilar|proposed\s+biosimilar|\bgeneric\s+(version|drug|product)/i;
  const BIO_RX = /\bbiosimilar|proposed\s+biosimilar|\bgeneric\s+(version|drug|product)|similarity\s+in\s+(the\s+)?(PK|pharmacokinetic)|(PK|pharmacokinetic)s?\s+(similarity|equivalence|comparability)|\breference\s+product\b/i;
  const INN_SRC = "\\b(?!peptide\\b|nucleotide\\b|oligonucleotide\\b|polypeptide\\b)[a-z]{4,}(mab|nib|lib|sib|parib|ciclib|tinib|zumab|ximab|platin|taxel|tecan|zomib|leucel|vec|tide|stat|lutamide|tant|cept|degib|rafenib|vedotin|deruxtecan|govitecan|mertansine|lisib|toclax|brutinib|rasib|sertib)\\b";
  const innTest = v => new RegExp(INN_SRC, "i").test(s(v).toLowerCase());
  const innAll = v => [...s(v).toLowerCase().matchAll(new RegExp(INN_SRC, "g"))].map(m => m[0]);
  const TARGET_TOK = /^((CD|IL|HLA|FGFR|VEGFR|ERBB|HER|TROP|B7H|CLDN|DLL|GPC|KLK|CEACAM|FOLR|MUC|ROR|GPRC5|LAG|TIM|CCR|CXCR|TLR|MAGE|SSTR|STEAP|HPV|PD|CTLA|CDK|PRMT|WEE|NECTIN|GITR)[- ]?\d{1,3}[A-Z]?|(Ac|Lu|Ga|Cu|Y|In|Zr|Tc|Pb|Bi|Th|Ra|At|Sn|I|F)[- ]?\d{2,3})$/i;
  const TARGET_R = /^(CD|IL|HLA|FGFR|VEGFR|ERBB|HER|TROP|B7H|CLDN|DLL|GPC|KLK|CEACAM|FOLR|MUC|ROR|GPRC5|LAG|TIM|CCR|CXCR|TLR|MAGE|SSTR|STEAP|HPV|PD|CTLA|CDK|PRMT|WEE|NECTIN|GITR|KRAS|EGFR|BCMA|PSMA|Ac|Lu|Ga|Cu|Pb|Bi|Th|At|Zr|Tc|In|I|F|Y)-?\d{1,3}[A-Za-z]?$/i;
  const LEAD_TARGET = /^(CD|IL|HLA|FGFR|VEGFR|ERBB|HER|TROP|B7H|CLDN|DLL|GPC|KLK|CEACAM|FOLR|MUC|ROR|GPRC|LAG|TIM|CCR|CXCR|TLR|MAGE|SSTR|STEAP|HPV|PD|CTLA|CDK|PRMT|WEE|NECTIN|GITR|KRAS|EGFR|BCMA|PSMA|Ac|Lu|Ga|Cu|Pb|Bi|Th|At|Zr|Tc|In|I|F|Y)$/i;
  // deep_check: drug target named in title/description (same sponsor search); words that are not targets
  const DEEP_TARGET_RX = /\b(?:anti[-\s]?)?([A-Z][A-Za-z0-9]{1,9}(?:[/x][A-Z0-9]{2,9})?)\s*[-\s]?(?:targeted|targeting|directed|selective|specific)?\s*(?:inhibitor|degrader|antibody|antibody[-\s]drug conjugate|ADC|bispecific|agonist|antagonist|modulator|blocker|engager|radioligand|radioconjugate|CAR[-\s]?T|vaccine|PROTAC|glue)/gi;
  const DEEP_SKIP = /^(PHASE|FIRST|DOSE|DOSES|ORAL|STUDY|SOLID|ADVANCED|TUMOR|TUMORS|CANCER|CANCERS|SAFETY|OPEN|LABEL|MULTI|NOVEL|SMALL|MOLECULE|HUMAN|AND|WITH|THE|IV|SC|PK|PD|MTD|RP2D|NSCLC|SCLC|HCC|AML|CLL|MDS|DLBCL|CRC|TNBC|HER|DNA|RNA|MRNA|CAR|ADC|BITE|TCE)$/;
  const GENERIC_WORD = /^(autologous|allogeneic|allogenic|autologous|engineered|enhanced|modified|bispecific|trispecific|chimeric|recombinant|humani[sz]ed|human|anti|novel|investigational|experimental|study|oral|intravenous|subcutaneous|cells?|car-?t|car-?nk|nk|t|tcr|tcr-t|til|vaccine|injection|tablets?|capsules?|drug|product|therapy|treatment|low|high|dose|part|arm|cohort|il-?\d+|cd\d+)$/i;
  const CODE_SRC = "\\b[A-Za-z]{1,8}-?[A-Za-z]?\\d{2,}[A-Za-z0-9]*\\b";
  const codesIn = v => [...s(v).matchAll(new RegExp(CODE_SRC, "g"))].map(m => m[0]);
  const hasCode = v => new RegExp(CODE_SRC, "i").test(s(v));
  const ONC_RX = /cancer|tumou?r|neoplas|carcinom|lymphom|leuk(a)?emi|myelom|sarcom|malignan|gliom|glioblastom|melanom|metasta|mesotheliom|blastoma|myelodysplast|myeloprolif|NSCLC|CRPC|GIST|oncolog/i;
  const IMG_RX = /(\b68\s*Ga\b|\[68Ga\]|Ga[- ]?68\b|\b64\s*Cu\b|\[64Cu\]|Cu[- ]?64\b|\b18F\b|\[18F\]|F[- ]?18\b|99m\s*Tc|Tc[- ]?99m|\b111\s*In\b|\[111In\]|In[- ]?111\b|\b89\s*Zr\b|\[89Zr\]|Zr[- ]?89\b|\b203\s*Pb\b|\[203Pb\]|Pb[- ]?203\b|\bPET\b|\bSPECT\b|imaging|tracer|fluorescen|contrast agent|diagnostic)/i;
  const THERA_ISO = /177\s*Lu|Lu[- ]?177|225\s*Ac|Ac[- ]?225|212\s*Pb|Pb[- ]?212|\b90\s*Y\b|131\s*I\b|211\s*At/i;
  const REFORM_RX = /(delivery system|releasing system|drug[- ]device|reformulat|new formulation|subcutaneous (formulation|form) of|liposom\w*\s+(formulation|version) of|liposom\w*[^.]{0,80}\bdeliver\w*\s+(the|an?)\s+(drug|active|chemotherap\w*)|\blozenge|[a-z]+-loaded\s+\w+\s+(implant|seed|wafer)|\bniclosamide\b|(intravesical|sustained[- ]release|extended[- ]release|liposomal) (gemcitabine|mitomycin|cisplatin|docetaxel|paclitaxel|doxorubicin|irinotecan|niclosamide|nivolumab|pembrolizumab)|(gemcitabine|mitomycin|cisplatin|docetaxel|paclitaxel|doxorubicin|niclosamide|aminolevulinic)[^.]{0,40}(releasing|delivery|depot|implant|formulation))/i;
  // news
  const WIRES = /business ?wire|pr ?newswire|globe ?newswire|ein ?presswire|access ?newswire|accesswire|newsfile|cision|marketscreener|stocktitan|stock titan|morningstar|yahoo finance|nasdaq|biospace|financial times press|benzinga/i;
  const N_FIH = /first[\s-]+in[\s-]+(human|man)|first[\s-]+time[\s-]+in[\s-]+humans?|\bFIH\b/i;
  const N_DOSED = /(first|1st)\s+(patient|participant|subject|cohort)s?\b.{0,60}\b(dosed|dosing|treated|enrolled)|\bdos(es|ed|ing)\s+(the\s+)?first\s+(patient|participant|subject)/i;
  const N_PH1 = /phase\s*(1|i)\b|phase\s*1\/2|phase\s*i\/ii/i;
  const N_DOSING = /dosed|doses|dosing|treated|enrolled|initiat/i;
  const N_PLAN = /\bplan|to initiate|will (begin|initiate|start)|clearance|clears|approv|\bIND\b|accept/i;
  const EARLY_NEWS = /investigator[- ]initiated|\bIIT\b|(?<!pre)clinical (data|results)|interim (clinical )?(data|analysis)|phase\s*(1|I)[ab]?\s+(results|data)|patients? (were |have been |had been )?(treated|dosed)|compassionate use|expanded access|named[- ]patient/i;
  const EARLY_NOT = /first (patient|subject|participant)|preclinical|pre-clinical|financial|profitab|revenue|earnings|annual results|interim results/i;
  const PATTERN_TEXT = { P4: "team rule P4: estimated start, already recruiting, only registered trial of the asset (dosing proof not required)", P1: "team rule P1: only registered study of the asset, Phase 1, actual start", P2: "team rule P2: earlier imaging use of the same ligand in a separate trial does not block the therapeutic", P3: "team rule P3: an investigational product in this trial was dosed earlier" };

  /* ---------- plain fetch with ~1 request per second per site, 3 tries ---------- */
  function makeHttp(opts = {}) {
    const fetchFn = opts.fetch || ((u, o) => fetch(u, o)), gap = opts.gapMs ?? 1050, ua = opts.userAgent || "FIH-Tracker/1.0 (plain fetch)";
    const last = {}, stats = { calls: 0, errors: [] };
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const host = u => { try { return new URL(u).host; } catch { return "x"; } };
    async function call(url, init, kind) {
      for (let i = 1; i <= 3; i++) {
        const h = host(url), w = gap - (Date.now() - (last[h] || 0)); if (w > 0) await sleep(w);
        last[h] = Date.now(); stats.calls++;
        try {
          const r = await fetchFn(url, { ...init, headers: { "User-Agent": ua, ...(init && init.headers) } });
          if (r.status === 404) return null;
          if (!r.ok) throw new Error("HTTP " + r.status);
          return kind === "json" ? await r.json() : await r.text();
        } catch (e) { if (i === 3) { stats.errors.push(`${url.slice(0, 160)} :: ${e.message || e}`); return null; } await sleep(2000 * i); }
      }
    }
    return { stats, getJson: u => call(u, { method: "GET" }, "json"), getText: u => call(u, { method: "GET" }, "text"),
      postJson: (u, body) => call(u, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }, "json") };
  }

  /* ---------- RSS (news) without a browser ---------- */
  const XML_ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  const xdec = v => s(v).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => e[0] === "#" ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1)) : (XML_ENT[e.toLowerCase()] ?? m));
  const xstrip = v => xdec(xdec(v)).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const xtag = (b, n) => { const m = b.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, "i")); return m ? m[1] : ""; };
  const xattr = (b, n, a) => { const m = b.match(new RegExp(`<${n}\\b[^>]*\\b${a}\\s*=\\s*["']([^"']*)["']`, "i")); return m ? xdec(m[1]) : ""; };
  const ymd = v => { const t = Date.parse(v); return isNaN(t) ? "" : new Date(t).toISOString().slice(0, 10); };
  function parseRss(xml, feed) {
    return (s(xml).match(/<item[\s>][\s\S]*?<\/item>/gi) || []).map(b => {
      const src = xstrip(xtag(b, "source")) || xstrip(xtag(b, "News:Source"));
      let title = xstrip(xtag(b, "title")); if (feed === "Google News" && src) title = title.replace(new RegExp("\\s+-\\s+" + src.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$"), "");
      let url = xdec(xtag(b, "link")).trim(); const m = /[?&]url=([^&]+)/.exec(url); if (feed === "Bing News" && m) url = decodeURIComponent(m[1]);
      return { feed, title, snippet: feed === "Bing News" ? xstrip(xtag(b, "description")) : "", source: src, sourceUrl: xattr(b, "source", "url"), url, date: ymd(xdec(xtag(b, "pubDate"))) };
    });
  }
  const quote15 = v => { const w = s(v).split(/\s+/).filter(Boolean); return w.length <= 15 ? w.join(" ") : w.slice(0, 15).join(" ") + " ..."; };

  /* ---------- name variants of a registry intervention name (fetch_assess Get-NameVariants) ---------- */
  function nameVariants(name) {
    name = s(name); const out = [];
    if (name.length <= 60) out.push(name);
    const st = name.replace(/\s+(for\s+injection|injection|for\s+infusion|infusion|tablets?|capsules?|oral\s+solution|for\s+oral\s+suspension|solution|lyophili[sz]ed powder)\b.*$/i, "").trim();
    if (st !== name && st.length >= 3 && st.length <= 60) out.push(st);
    for (const m of name.matchAll(/\(([^()]{3,60})\)/g)) { const v = m[1].trim(); if (!/^(mtd|rp2d|dose|cohort|arm|part|monotherapy|combination|recommended|phase|stage)/i.test(v) && !/\+|;|\/|\band\b|\bwith\b/i.test(v)) out.push(v); }
    const codes = []; for (const m of name.matchAll(/\b([A-Za-z]{1,8}[- ]?[A-Za-z]?\d{2,}[A-Za-z0-9]*(?:-[A-Za-z0-9]+)*)\b/g)) { const v = m[1]; if (!TARGET_TOK.test(v) && v.length >= 4 && !/^x[- ]?\d/i.test(v)) codes.push(v); }   // (x 10: a dose such as "1 x 10^6", not a code)
    if (codes.length) out.push(codes[0]);
    else if (name.length > 20 && !name.includes("(")) { const m = new RegExp(INN_SRC).exec(name.toLowerCase()); if (m) out.push(m[0]); }
    if (!out.length) { const b = name.replace(/\s+-\s+.*$/, "").replace(/\s*\d+(\.\d+)?\s*(x|×)\s*10.*$/i, "").trim(); if (b.length >= 6 && b.length <= 60) out.push(b); }
    if (!out.length) { const w = name.split(/[\s+(/,;]+/).filter(Boolean)[0]; if (w && !GENERIC_WORD.test(w)) out.push(w); }
    return uniq(out.filter(x => x && x.length >= 3));
  }

  /* ---------- one quarter ---------- */
  async function runQuarter(o) {
    const log = o.log || (() => {}), http = o.http || makeHttp(o.httpOpts), year = +o.year, qk = o.quarter;
    const overrides = (o.overrides || []).filter(Boolean), identity = o.identity || { aliases: [], groups: [] };
    const prev = o.previous || null, others = o.otherQuarters || [];
    const from = `${year}-${QM[qk][0]}`; let to = `${year}-${QM[qk][1]}`; const partial = !!(o.toDate && o.toDate < to); if (partial) to = o.toDate;
    const groupOf = sp => { for (const g of identity.groups || []) for (const m of g.members || []) if (s(sp).includes(m)) return g.name; return null; };
    const sameGroup = (a, b) => { const ga = groupOf(a); return !!(ga && ga === groupOf(b)); };
    const sameCo = (a, b) => { const tb = toks(b, STOP_R); return toks(a, STOP_R).some(x => tb.includes(x)) || sameGroup(a, b); };

    // 1. screen
    const term = `AREA[StartDate]RANGE[${from},${to}] AND AREA[StudyType]INTERVENTIONAL AND (AREA[ConditionAncestorTerm]Neoplasms OR AREA[ConditionMeshTerm]Neoplasms OR AREA[Condition]${ONC_KW} OR AREA[BriefTitle]${ONC_KW} OR AREA[OfficialTitle]${ONC_KW})`;
    const studies = []; let tok = null, total = 0;
    do {
      const j = await http.getJson(`${CT}?pageSize=200&countTotal=true&fields=${SCREEN_FIELDS}&query.term=${encodeURIComponent(term)}${tok ? "&pageToken=" + tok : ""}`);
      if (!j) throw new Error("ClinicalTrials.gov screen query failed");
      studies.push(...(j.studies || [])); tok = j.nextPageToken; if (j.totalCount != null) total = j.totalCount;
      log(`screen ${studies.length}/${total}`);
    } while (tok && (!o.maxScreen || studies.length < o.maxScreen));
    const screen = studies.map(x => {
      const p = x.protocolSection || {}, st = p.statusModule || {}, cb = (x.derivedSection || {}).conditionBrowseModule || {}, d = p.designModule || {};
      const mesh = [...(cb.meshes || []), ...(cb.ancestors || [])].some(m => /Neoplasm/i.test(m.term || ""));
      const ivs = (p.armsInterventionsModule || {}).interventions || [];
      return { nct: p.identificationModule.nctId, title: p.identificationModule.briefTitle, sponsor: ((p.sponsorCollaboratorsModule || {}).leadSponsor || {}).name, sponsorClass: ((p.sponsorCollaboratorsModule || {}).leadSponsor || {}).class,
        status: st.overallStatus, start: (st.startDateStruct || {}).date, startType: (st.startDateStruct || {}).type, pcd: (st.primaryCompletionDateStruct || {}).date, pcdType: (st.primaryCompletionDateStruct || {}).type,
        comp: (st.completionDateStruct || {}).date, compType: (st.completionDateStruct || {}).type, phase: (d.phases || []).join("/") || "NA", purpose: (d.designInfo || {}).primaryPurpose || "NOT_GIVEN",
        oncology: mesh ? "MeSH" : "Keyword only", conditions: ((p.conditionsModule || {}).conditions || []).join("; "), interventions: ivs.map(i => i.name).join("; "), ivTypes: uniq(ivs.map(i => i.type)).join("; "),
        countries: uniq(((p.contactsLocationsModule || {}).locations || []).map(l => l.country)).join("; "), firstPosted: (st.studyFirstPostDateStruct || {}).date, lastUpdate: (st.lastUpdatePostDateStruct || {}).date,
        enrollment: (d.enrollmentInfo || {}).count, link: `https://clinicaltrials.gov/study/${p.identificationModule.nctId}` };
    });
    // candidates: industry, actual start, or estimated start already recruiting (P4); the rest of the industry estimated starts are pending
    const ind = screen.filter(r => r.sponsorClass === "INDUSTRY");
    const p4 = ind.filter(r => r.startType !== "ACTUAL" && !["NOT_YET_RECRUITING", "WITHDRAWN"].includes(r.status));
    const cand = ind.filter(r => r.startType === "ACTUAL").concat(p4).slice(0, o.maxTrials || 1e9);
    const pendingRows = ind.filter(r => r.startType !== "ACTUAL" && ["NOT_YET_RECRUITING", "WITHDRAWN"].includes(r.status));
    // reviewed audit (audit_apply): trials the screen missed are added so they go through the same assessment
    const audit = o.audit && o.audit.key === `${year}-${qk}` ? o.audit : null;
    if (audit) for (const a of audit.insert || []) if (!cand.some(r => r.nct === a.nct) && !o.maxTrials) cand.push({ nct: a.nct, startType: "ACTUAL", oncology: "Keyword only", auditInserted: a.why });
    log(`screened ${screen.length}; industry ${ind.length}; to assess ${cand.length} (P4 ${p4.length}); pending ${pendingRows.length}`);

    // full records (protocol + derived), 20 per request
    const full = {};
    async function loadFull(ids) {
      ids = uniq(ids).filter(id => !full[id]);
      for (let k = 0; k < ids.length; k += 20) {
        const j = await http.getJson(`${CT}?pageSize=20&filter.ids=${ids.slice(k, k + 20).join(",")}`);
        for (const x of (j && j.studies) || []) full[x.protocolSection.identificationModule.nctId] = x;
      }
    }
    await loadFull(cand.map(r => r.nct)); log(`full records ${Object.keys(full).length}`);

    // 2. assess (fetch_assess): assets, name variants, earlier studies
    const nameCache = {};
    async function earlierHits(name) {
      const n = normC(name); if (n.length < 3 || name.length > 60) return null;
      if (!nameCache[n]) {
        const j = await http.getJson(`${CT}?pageSize=200&countTotal=true&fields=NCTId,LeadSponsorName,StudyType,OverallStatus,EnrollmentCount,StartDate,StartDateType,InterventionName,InterventionOtherName&query.intr=${encodeURIComponent('"' + name + '"')}`);
        const hits = [];
        for (const x of (j && j.studies) || []) {
          const p = x.protocolSection, names = []; for (const iv of (p.armsInterventionsModule || {}).interventions || []) { names.push(iv.name); names.push(...(iv.otherNames || [])); }
          if (!names.some(v => { const vn = normC(v); return vn === n || (n.length >= 5 && vn.includes(n)); })) continue;
          hits.push({ nct: p.identificationModule.nctId, sponsor: ((p.sponsorCollaboratorsModule || {}).leadSponsor || {}).name, type: (p.designModule || {}).studyType, status: (p.statusModule || {}).overallStatus,
            enroll: ((p.designModule || {}).enrollmentInfo || {}).count, start: ((p.statusModule || {}).startDateStruct || {}).date, startType: ((p.statusModule || {}).startDateStruct || {}).type });
        }
        nameCache[n] = { ok: !!j, total: j ? j.totalCount : -1, hits };
      }
      return nameCache[n];
    }
    const prevT = {}; for (const t of (prev && prev.trials) || []) if (t.assets && !t.assets.some(a => a.status === "Search failed") && !t.p4) prevT[t.nct] = t;
    const trials = [];
    let i = 0;
    for (const c of cand) {
      i++; const x = full[c.nct]; if (!x) continue;
      const p = x.protocolSection, id = p.identificationModule, st = p.statusModule, sp = p.sponsorCollaboratorsModule || {}, d = p.designModule || {}, ds = p.descriptionModule || {};
      const ivs = (p.armsInterventionsModule || {}).interventions || [];
      const t = { nct: id.nctId, title: id.officialTitle || id.briefTitle, briefTitle: id.briefTitle, acronym: id.acronym || "", protocol: (id.orgStudyIdInfo || {}).id || "",
        otherIds: (id.secondaryIdInfos || []).map(v => v.domain ? `${v.id} [${v.domain}]` : v.id).join("; "),
        ctrIds: (id.secondaryIdInfos || []).filter(v => /^CTR\d{8}/.test(v.id) || /CDE|NMPA|chinadrugtrials/i.test(v.domain || "")).map(v => v.id).join("; "),
        sponsor: (sp.leadSponsor || {}).name, sponsorClass: (sp.leadSponsor || {}).class, collaborators: (sp.collaborators || []).map(v => v.name).join("; "),
        countries: uniq(((p.contactsLocationsModule || {}).locations || []).map(l => l.country)).join("; "), phase: (d.phases || []).join("/"), purpose: (d.designInfo || {}).primaryPurpose || "",
        interventions: ivs.map(v => v.name + (v.otherNames && v.otherNames.length ? ` (${v.otherNames.join(", ")})` : "")).join("; "), interventionTypes: uniq(ivs.map(v => v.type)).join("; "),
        conditions: ((p.conditionsModule || {}).conditions || []).join("; "), oncologyBasis: c.oncology === "MeSH" ? "MeSH: Neoplasms" : "Keyword in condition",
        status: st.overallStatus, enrollment: (d.enrollmentInfo || {}).count, enrollmentType: (d.enrollmentInfo || {}).type,
        start: (st.startDateStruct || {}).date, startType: (st.startDateStruct || {}).type, firstSubmitted: st.studyFirstSubmitDate, firstPosted: (st.studyFirstPostDateStruct || {}).date,
        lastUpdate: (st.lastUpdatePostDateStruct || {}).date, link: `https://clinicaltrials.gov/study/${id.nctId}`, p4: c.startType !== "ACTUAL",
        studyType: d.studyType || "", allocation: (d.designInfo || {}).allocation || "", model: (d.designInfo || {}).interventionModel || "", masking: ((d.designInfo || {}).maskingInfo || {}).masking || "" };
      t.category = "B - Newly initiated" + (t.firstSubmitted >= from && t.firstSubmitted <= to ? " + A - Newly registered" : "");
      if (c.auditInserted) t.auditInserted = c.auditInserted;
      const text = `${id.officialTitle || ""} ${id.briefTitle || ""} ${ds.briefSummary || ""} ${ds.detailedDescription || ""}`;
      const fm = FIH_RX.exec(text); t.fihWording = "";
      if (fm) { const words = text.split(/\s+/), idx = (text.slice(0, fm.index).match(/\s+/g) || []).length; t.fihWording = words.slice(Math.max(0, idx - 5), Math.min(words.length, idx + 9)).join(" "); }
      const startKey = dateKey(t.start);
      const pv = prevT[t.nct];
      if (pv && pv.lastUpdate === t.lastUpdate) { t.assets = pv.assets; t.reused = true; }
      else {
        t.assets = [];
        for (const iv of ivs) {
          if (!ASSET_TYPES.includes(iv.type) || NON_ASSET.test(iv.name || "")) continue;
          const names = uniq([iv.name, ...(iv.otherNames || []).slice(0, 5)].filter(Boolean).flatMap(nameVariants));
          let earlier = [], failed = false; const searched = [];
          for (const nm of names) {
            const res = await earlierHits(nm); if (!res) continue; if (!res.ok) failed = true;
            searched.push(`${nm} (${res.hits.length} match)`);
            for (const h of res.hits) {
              if (h.nct === t.nct || h.status === "WITHDRAWN" || (h.enroll === 0 && h.type !== "EXPANDED_ACCESS")) continue;
              const ea = h.type === "EXPANDED_ACCESS", hk = dateKey(h.start);
              if ((ea || (h.startType === "ACTUAL" && hk && startKey && hk < startKey)) && !earlier.some(e => e.nct === h.nct)) earlier.push(h);
            }
          }
          earlier.sort((a, b) => (dateKey(a.start) || "9999").localeCompare(dateKey(b.start) || "9999"));
          const same = earlier.filter(e => sameSponsor(e.sponsor, t.sponsor)), other = earlier.filter(e => !sameSponsor(e.sponsor, t.sponsor));
          const a = { asset: iv.name, type: iv.type, aliases: names.join("; "), searched: searched.join("; ") }; let e = null;
          if (earlier.length >= 10) { a.status = "Established (>=10 earlier studies)"; e = earlier[0]; }
          else if (same.length) { a.status = "Earlier study - same sponsor"; e = same[0]; }
          else if (other.length) { a.status = "Earlier study - other sponsor (verify identity)"; e = other[0]; }
          else if (failed || !searched.length) a.status = "Search failed";
          else a.status = "No earlier CT.gov study";
          Object.assign(a, { earlierId: e ? e.nct : "", earlierDate: e ? e.start : "", earlierType: e ? (e.type === "EXPANDED_ACCESS" ? "Expanded access" : `${e.type} actual start`) : "", earlierSponsor: e ? e.sponsor : "", earlierCount: earlier.length });
          t.assets.push(a);
        }
      }
      // first classification (fetch_assess), refined by the news check and the rules below
      const novel = t.assets.filter(a => !a.status.startsWith("Established")), clean = novel.filter(a => a.status === "No earlier CT.gov study");
      const verify = novel.filter(a => /other sponsor/.test(a.status) || a.status === "Search failed"), priorA = novel.filter(a => a.status === "Earlier study - same sponsor");
      if (BIO_PRE.test(`${t.title} ${t.interventions} ${text}`)) { t.pre = "Excluded"; t.unverified = "Biosimilar/generic wording in title or intervention"; }
      else if (!t.assets.length) { t.pre = "Excluded"; t.unverified = "No investigational drug/biologic (device, procedure or radiotherapy only)"; }
      else if (clean.length && t.fihWording) { t.pre = "FIH"; t.fihAsset = clean.map(a => a.asset).join("; "); }
      else if (clean.length) { t.pre = "NA - Not confirmed (Likely FIH)"; t.fihAsset = clean.map(a => a.asset).join("; "); }
      else if (verify.length) { t.pre = "NA - Not confirmed (verify identity)"; t.fihAsset = verify[0].asset; }
      else { const pick = priorA[0] || t.assets.slice().sort((a, b) => (dateKey(a.earlierDate) || "9999").localeCompare(dateKey(b.earlierDate) || "9999"))[0]; t.pre = "NOT FIH"; t.fihAsset = pick.asset; }
      t.fihAsset = t.fihAsset || "";
      trials.push(t);
      if (i % 10 === 0) log(`assessed ${i}/${cand.length}`);
    }

    // 3. news (press_search) for FIH / Not sure candidates
    const newsCache = {}, prHits = [];
    async function searchNews(name) {
      const k = name.toLowerCase(); if (newsCache[k]) return newsCache[k];
      const q = encodeURIComponent('"' + name + '"'), items = [];
      const g = await http.getText(`https://news.google.com/rss/search?hl=en-US&gl=US&ceid=US:en&q=${q}`); if (g) items.push(...parseRss(g, "Google News"));
      const b = await http.getText(`https://www.bing.com/news/search?format=rss&q=${q}`); if (b) items.push(...parseRss(b, "Bing News"));
      return (newsCache[k] = { ok: !!(g || b), items });
    }
    if (!o.skipNews) for (const t of trials.filter(t => t.pre === "FIH" || t.pre.startsWith("NA"))) {
      const assets = t.assets.filter(a => !a.status.startsWith("Established")), sponsorTok = uniq([...toks(t.sponsor, STOP_N), ...toks(t.collaborators, STOP_N)]);
      const startK = dateKey(t.start); const support = [], contra = [], searched = [];
      for (const a of assets) {
        let names = uniq(a.aliases.split("; ").filter(n => n && n.length >= 4 && n.length <= 40 && /\d/.test(n))).slice(0, 3);
        if (!names.length) names = a.aliases.split("; ").filter(n => n && n.length >= 4 && n.length <= 40).slice(0, 1);
        for (const nm of names) {
          const res = await searchNews(nm); searched.push(`${nm} (${res.items.length} news)`);
          for (const it of res.items) {
            const txt = `${it.title} ${it.snippet} ${it.source} ${it.sourceUrl} ${it.url}`.toLowerCase();
            if (!sponsorTok.some(tk => new RegExp("\\b" + tk.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).test(txt))) continue;   // same code, different company
            const body = `${it.title} ${it.snippet}`, isWire = WIRES.test(`${it.source} ${it.url}`);
            const isOwn = sponsorTok.some(tk => `${it.source} ${it.sourceUrl}`.toLowerCase().includes(tk)), official = isWire || isOwn;
            const kind = N_FIH.test(body) ? "First-in-human statement" : (N_DOSED.test(body) && N_PH1.test(body)) ? "First patient dosed (Phase 1)" : "";
            let rel = "";
            if (kind && it.date && startK) {
              const namesAsset = body.replace(/[^A-Za-z0-9]/g, "").toLowerCase().includes(nm.replace(/[^A-Za-z0-9]/g, "").toLowerCase());
              if (it.date < addDays(startK, -90) && N_DOSING.test(body) && !N_PLAN.test(body)) rel = namesAsset ? "Contradicts (dosing reported >90 days before this trial started)" : "";
              else if (it.date < addDays(startK, -365)) rel = "Too early to confirm this trial (more than 12 months before its start)";
              else rel = "Supports";
            }
            const row = { nct: t.nct, asset: a.asset, searchTerm: nm, feed: it.feed, date: it.date, source: it.source, official: official ? (isWire ? "Yes (newswire)" : "Yes (company)") : "No (trade press/other)", kind, relation: rel, quote: quote15(it.title), url: it.url };
            prHits.push(row); if (rel === "Supports" && official) support.push(row); if (rel.startsWith("Contradicts")) contra.push(row);
          }
        }
      }
      const best = support.sort((x, y) => ((x.kind.startsWith("First-in-human") ? 0 : 1) - (y.kind.startsWith("First-in-human") ? 0 : 1)) || x.date.localeCompare(y.date))[0];
      t.prSearch = searched.join("; ");
      Object.assign(t, best ? { prStatement: best.quote, prSource: `${best.source} [${best.official}] - ${best.kind}`, prDate: best.date, prUrl: best.url } : { prStatement: "", prSource: "", prDate: "", prUrl: "" });
      if (contra.length && (t.pre === "FIH" || /Likely FIH/.test(t.pre))) { const c = contra.sort((x, y) => x.date.localeCompare(y.date))[0]; t.pre = "NA - Not confirmed (verify identity)"; t.unverified = `News item dated ${c.date} (${c.source}) reports dosing before this trial started: '${c.quote}' - earlier study?`; }
      else if (best && /Likely FIH/.test(t.pre) && /PHASE1/.test(t.phase)) t.pre = "FIH";
    }
    log(`news: ${Object.keys(newsCache).length} names searched, ${prHits.length} items`);

    // 3b. single-study check (deep_check): for trials still "Likely FIH", search the protocol number and the drug target
    // named in the title/description within the same sponsor for an earlier clinical study. Established agents are ignored.
    const DEEP_FIELDS = "NCTId,BriefTitle,LeadSponsorName,StudyType,OverallStatus,EnrollmentCount,StartDate,StartDateType,InterventionName";
    const findStudies = async term => { const j = await http.getJson(`${CT}?pageSize=100&countTotal=true&fields=${DEEP_FIELDS}&query.term=${encodeURIComponent(term)}`); if (!j) return null;
      return (j.studies || []).map(z => { const q = z.protocolSection || {}; return { nct: q.identificationModule.nctId, title: q.identificationModule.briefTitle, sponsor: ((q.sponsorCollaboratorsModule || {}).leadSponsor || {}).name,
        status: (q.statusModule || {}).overallStatus, enroll: ((q.designModule || {}).enrollmentInfo || {}).count, start: ((q.statusModule || {}).startDateStruct || {}).date, startType: ((q.statusModule || {}).startDateStruct || {}).type }; }); };
    const deepTargets = trials.filter(t => /Likely FIH/.test(t.pre)); let deepCalls0 = http.stats.calls;
    for (const t of deepTargets) {
      const novel = uniq(t.assets.filter(a => !a.status.startsWith("Established")).map(a => a.asset)), estab = uniq(t.assets.filter(a => a.status.startsWith("Established")).map(a => a.asset));
      const startKey = dateKey(t.start), searches = t.assets.filter(a => !a.status.startsWith("Established")).map(a => ({ term: a.asset, scope: "Intervention names and other names, all sponsors", hits: a.searched })), earlier = [];
      const proto = s(t.protocol).trim();
      if (proto.length >= 5 && /[A-Za-z]/.test(proto) && /\d/.test(proto)) {
        const res = await findStudies(`"${proto}"`);
        if (res) { const oth = res.filter(r => r.nct !== t.nct);
          searches.push({ term: proto, scope: "Protocol number, all registry fields on ClinicalTrials.gov", hits: `${res.length} result(s)` + (oth.length ? ": " + oth.map(r => r.nct).join(", ") : " (this trial only)") });
          for (const r of oth) { const k = dateKey(r.start); if (r.status !== "WITHDRAWN" && r.startType === "ACTUAL" && k && startKey && k < startKey) earlier.push(r); } }
      }
      const ds = ((full[t.nct] || {}).protocolSection || {}).descriptionModule || {};
      const text = `${t.title} ${t.interventions} ${ds.briefSummary || ""} ${ds.detailedDescription || ""}`;
      const tg = uniq([...text.matchAll(DEEP_TARGET_RX)].map(m => m[1]).filter(g => /[A-Z]/.test(g) && !DEEP_SKIP.test(g.toUpperCase()) && !novel.includes(g) && g.length >= 2)).slice(0, 2);
      for (const g of tg) {
        const res = await findStudies(`"${g}" AND AREA[LeadSponsorName]"${t.sponsor}"`); if (!res) continue;
        const oth = res.filter(r => r.nct !== t.nct), prior = oth.filter(r => { const k = dateKey(r.start); return r.status !== "WITHDRAWN" && r.startType === "ACTUAL" && k && startKey && k < startKey && r.enroll !== 0; });
        searches.push({ term: g, scope: `Drug target, sponsor ${t.sponsor} only`, hits: `${res.length} result(s)` + (prior.length ? "; earlier: " + prior.map(r => `${r.nct} (${r.start})`).join(", ") : oth.length ? "; none earlier" : " (this trial only)") });
        earlier.push(...prior);
      }
      const isPh1 = /PHASE1|EARLY_PHASE1/.test(t.phase), deep = { searches, targets: tg.join(", "), established: estab.join(", "), rationale: [] };
      if (earlier.length) { const e = earlier.sort((u, v) => dateKey(u.start).localeCompare(dateKey(v.start)))[0];
        t.unverified = `Same sponsor has an earlier study that may involve this asset under another code: ${e.nct} (${e.start}), ${e.title}`; deep.result = "Earlier same-sponsor study found"; }
      else if (!isPh1) { t.unverified = `No earlier study found, but this is a ${t.phase} trial; a first human study is usually Phase 1. Check for an unregistered or ex-US earlier study.`; deep.result = "Not Phase 1"; }
      else {
        deep.result = "Single clinical study";
        deep.rationale.push(`Only one clinical study identified: ${t.nct}` + (proto ? ` (protocol ${proto})` : "") + `, a ${t.phase.replace(/PHASE/g, "Phase ").replace(/\//g, " / ")} study of ${novel.join(" / ")}.`);
        deep.rationale.push("Searches using " + uniq([...novel, ...tg, proto]).join(", ") + " did not identify an earlier clinical study.");
        if (estab.length) deep.rationale.push(`Established agents in this trial (${estab.join(", ")}) were not treated as the investigational asset; their earlier studies are not prior exposure to it.`);
        if (t.countries === "China") deep.rationale.push("China-only trial: China Drug Trials (CTR) was not open, so an earlier China-registered study cannot be ruled out.");
        deep.rationale.push("AdisInsight: not checked automatically - confirm that this is the only clinical phase listed for the asset.");
        t.unverified = "Provisional: no official first-in-human statement; AdisInsight not checked";
      }
      t.deepCheck = deep;
    }
    const deepRun = { trialsChecked: deepTargets.length, calls: http.stats.calls - deepCalls0 };
    log(`single-study check: ${deepTargets.length} trials`);

    // 4. rules (apply_rules)
    await loadFull(trials.flatMap(t => t.assets.map(a => a.earlierId)).filter(Boolean));
    const recNames = pr => { const n = []; for (const iv of ((pr || {}).armsInterventionsModule || {}).interventions || []) { n.push(iv.name, ...(iv.otherNames || [])); } return n.filter(Boolean); };
    const inns = names => uniq(names.flatMap(innAll));
    function resolveOther(a, t, pr, e) {
      const mine = [...a.aliases.split("; "), ...recNames(pr)].filter(Boolean), theirs = recNames(e), theirN = theirs.map(norm);
      const assetN = a.aliases.split("; ").filter(v => hasCode(v) || innTest(v)).map(norm).filter(v => v.length >= 4);
      if (!assetN.some(x => theirN.some(y => y === x || (x.length >= 5 && y.includes(x))))) return ["spurious", `the match ${a.earlierId} does not list ${a.asset} among its interventions`];
      const shared = inns(mine).filter(v => inns(theirs).includes(v)); if (shared.length) return ["prior", `same INN (${shared.join(", ")}) in ${a.earlierId}`];
      if ((((e.sponsorCollaboratorsModule || {}).leadSponsor) || {}).class !== "INDUSTRY") return ["prior", `investigator-initiated study by ${a.earlierSponsor} (IITs count, rulebook s.5)`];
      if (!/\d/.test(a.asset)) return ["known", `${a.asset} is a known active, studied before by ${a.earlierSponsor}`];
      const econd = ((e.conditionsModule || {}).conditions || []).join(" ");
      if (!ONC_RX.test(econd) && ONC_RX.test(`${t.conditions} ${t.title}`)) return ["collision", `${a.earlierId} (${a.earlierSponsor}) is a non-oncology product with the same code (code collision)`];
      if (ONC_RX.test(`${econd} ${(e.identificationModule || {}).briefTitle || ""}`)) return ["prior", "same drug code in an earlier oncology study by another company (partner/licensee)"];
      return ["identity", `earlier study by a different company, ${a.earlierId} (${a.earlierSponsor})`];
    }
    const ctisCache = {};
    async function ctisCheck(names, startKey, protocol, recordText) {
      const out = []; let open = true;
      for (const n of names) {
        if (!(n in ctisCache)) ctisCache[n] = o.skipCtis ? null : await http.postJson("https://euclinicaltrials.eu/ctis-public-api/search", { pagination: { page: 1, size: 20 }, sort: { property: "decisionDate", direction: "DESC" }, searchCriteria: { containAll: n } });
        const r = ctisCache[n]; if (r == null) { open = false; continue; }
        for (const x of r.data || []) {
          const dm = /(\d{2})\/(\d{2})\/(\d{4})/.exec(s(x.decisionDateOverall)), dd = dm ? `${dm[3]}-${dm[2]}-${dm[1]}` : null;
          if (!norm(`${x.ctTitle} ${x.product} ${x.shortTitle}`).includes(norm(n))) continue;
          const ctn = s(x.ctNumber), same = !!((norm(x.shortTitle) && norm(x.shortTitle) === norm(protocol)) || (ctn && recordText.toLowerCase().includes(ctn.slice(0, 14).toLowerCase())));
          out.push({ term: n, ct: x.ctNumber, title: x.ctTitle, sponsor: x.sponsor, decision: dd, sameTrial: same, earlier: !!(!same && dd && startKey && dd < startKey) });
        }
      }
      return { open, hits: out };
    }
    // asset memory: earlier quarters' results and the decision log
    const memory = [], startOf = {};
    for (const q0 of others) for (const t0 of q0.trials || []) {
      const sk = t0.startType === "ACTUAL" ? dateKey(t0.start) : null; if (sk) startOf[t0.nct] = sk;
      if (["FIH", "NOT FIH"].includes(t0.cls) && sk) for (const k of codesIn(t0.fihAsset).filter(v => !TARGET_R.test(v)))
        memory.push({ key: norm(k), nct: t0.nct, asset: t0.fihAsset, status: t0.cls, start: sk, exposure: "", source: `tool result, ${q0.key}` });
    }
    for (const t0 of trials) if (t0.startType === "ACTUAL") startOf[t0.nct] = startOf[t0.nct] || dateKey(t0.start);
    for (const ov of overrides) { if (!["FIH", "NOT FIH"].includes(ov.status) || !ov.aliases) continue;
      for (const k of s(ov.aliases).split(/;\s*/).filter(Boolean)) memory.push({ key: norm(k), nct: ov.nct, asset: ov.asset, status: ov.status, start: startOf[ov.nct], exposure: s(ov.earliestExposure).replace(/^NCT\d{8}.*$/i, ""), source: `manual decision, ${ov.by} ${ov.date}` }); }
    log(`asset memory: ${memory.length} keys`);

    let n = 0;
    for (const t of trials) {
      n++;
      const x = full[t.nct], p = x.protocolSection, st = p.statusModule, dm = p.designModule || {}, purpose = (dm.designInfo || {}).primaryPurpose;
      const ivs = (p.armsInterventionsModule || {}).interventions || [], startKey = dateKey((st.startDateStruct || {}).date);
      const ov = overrides.find(v => v.nct === t.nct);
      let flags = [], perAsset = [], remarks = [];
      if (/China/.test(t.countries) || t.ctrIds) flags.push("China CTR: Not open" + (t.ctrIds ? ` (CT.gov cites ${t.ctrIds})` : ""));
      const assets = t.assets.map(a => ({ ...a })), therapeutic = [], imaging = [];
      for (const a of assets) (IMG_RX.test(a.asset) && !THERA_ISO.test(a.asset) ? imaging : therapeutic).push(a);
      for (const a of imaging) perAsset.push(`${a.asset}: Excluded within trial (imaging/diagnostic agent)`);
      const imgPrior = imaging.filter(a => a.earlierId && (a.status.startsWith("Earlier study - same sponsor") || sameGroup(a.earlierSponsor, t.sponsor)));
      const fin = { cls: "", label: "", likely: false, selectedDate: "", ctis: [] };
      let reformOf = null;
      const all = `${t.title} ${p.identificationModule.officialTitle || ""} ${(p.descriptionModule || {}).briefSummary || ""} ${(p.descriptionModule || {}).detailedDescription || ""} ` + ivs.map(v => `${v.name} ${(v.otherNames || []).join(" ")} ${v.description || ""}`).join(" ");
      const isPh1 = /PHASE1/.test((dm.phases || []).join(" "));
      if (!t.fihWording) { const m = FIH_WIDE.exec(all); if (m) { const s0 = Math.max(0, m.index - 50); t.fihWording = all.slice(s0, s0 + 140).replace(/\s+/g, " "); } }
      let mm;
      if ((mm = BIO_RX.exec(all))) { fin.cls = "Excluded"; remarks.push(`Biosimilar or generic (record says '${mm[0]}'), rulebook s.6.`); }
      else if (purpose === "DIAGNOSTIC" || (assets.length && !therapeutic.length && imaging.length) || (ivs.length && !ivs.some(v => v.type !== "DIAGNOSTIC_TEST"))) { fin.cls = "Excluded"; remarks.push(`Imaging/diagnostic is the primary purpose (CT.gov primary purpose: ${purpose}).`); }
      else if (t.pre === "Excluded") { fin.cls = "Excluded"; remarks.push(t.unverified); }
      else if ((mm = REFORM_RX.exec(all))) { fin.cls = "Excluded"; remarks.push(`Reformulation or new delivery form of a known active (auto-detected from: '${mm[0]}'); verify.`); }
      else if (ivs.some(v => v.type === "DEVICE") && !ivs.some(v => ["DRUG", "BIOLOGICAL", "GENETIC", "COMBINATION_PRODUCT"].includes(v.type) && hasCode(`${v.name} ${(v.otherNames || []).join(" ")}`) && !/^\d/.test(v.name))) { fin.cls = "Excluded"; remarks.push("Known/approved drug used with a device (no new coded drug in the trial)."); }
      else if ((mm = /\b(hepatic|renal|liver|kidney)\s+(function\s+)?impairment/i.exec(all))) { fin.cls = "Excluded"; remarks.push(`Not oncology: organ-impairment pharmacokinetic study (record says '${mm[0]}').`); }
      else if ((purpose === "PREVENTION" || /\b(prophylactic|preventive|prevention of)\b/i.test(all)) && ((p.eligibilityModule || {}).healthyVolunteers === true || /healthy (adult )?(participants|volunteers|subjects|adults)/i.test(all))) { fin.cls = "Excluded"; remarks.push("Not oncology: preventive product tested in healthy volunteers."); }
      else {
        const novel = therapeutic.filter(a => !a.status.startsWith("Established")), estab = therapeutic.filter(a => a.status.startsWith("Established"));
        for (const a of estab) perAsset.push(`${a.asset}: established agent (not the asset being assessed)`);
        let clean = [], prior = [], ident = [], failed = [];
        for (const a of novel) {
          if (a.status === "No earlier CT.gov study") clean.push(a);
          else if (a.status.startsWith("Earlier study - same sponsor")) {
            const ep = full[a.earlierId]; const epPurpose = ep && ((ep.protocolSection.designModule || {}).designInfo || {}).primaryPurpose;
            if (epPurpose === "DIAGNOSTIC") { clean.push(a); perAsset.push(`${a.asset}: earlier imaging-only study ${a.earlierId} (${a.earlierDate}) ignored (Rulebook s.5)`); }
            else { prior.push(a); perAsset.push(`${a.asset}: NOT FIH - earlier ${a.earlierType} ${a.earlierId} (${fmtD(a.earlierDate)}), ${a.earlierSponsor}`); }
          } else if (/other sponsor/.test(a.status) && sameGroup(a.earlierSponsor, t.sponsor)) { prior.push(a); perAsset.push(`${a.asset}: NOT FIH - earlier study by group company ${a.earlierSponsor} (${groupOf(t.sponsor)}): ${a.earlierId} (${fmtD(a.earlierDate)})`); }
          else if (/other sponsor/.test(a.status)) {
            const e = full[a.earlierId] && full[a.earlierId].protocolSection;
            const res = e ? resolveOther(a, t, p, e) : ["identity", `earlier study by a different company, ${a.earlierId} (${a.earlierSponsor})`];
            if (res[0] === "prior") { prior.push(a); perAsset.push(`${a.asset}: NOT FIH - ${res[1]}; earlier study ${a.earlierId}, actual start ${fmtD(a.earlierDate)}, ${a.earlierSponsor}`); }
            else if (res[0] === "known") { estab.push(a); perAsset.push(`${a.asset}: ${res[1]} (not the asset being assessed)`); }
            else if (res[0] === "spurious") { clean.push(a); perAsset.push(`${a.asset}: ${res[1]}; ignored`); }
            else if (res[0] === "collision") { clean.push(a); perAsset.push(`${a.asset}: ${res[1]}; not the same asset`); }
            else { ident.push(a); perAsset.push(`${a.asset}: ${res[1]}: same asset (licensing/group) or code collision?`); }
          } else { failed.push(a); perAsset.push(`${a.asset}: search failed`); }
        }
        // identity.json aliases
        for (const a of clean.slice()) {
          const link = (identity.aliases || []).find(l => { const al = norm(l.asset); return a.aliases.split("; ").some(v => norm(v) === al || norm(v).startsWith(al)); });
          if (!link) continue; const found = [];
          for (const on of link.otherNames || []) {
            const j = await http.getJson(`${CT}?pageSize=50&fields=NCTId,LeadSponsorName,OverallStatus,EnrollmentCount,StartDate,StartDateType,StudyType&query.intr=${encodeURIComponent('"' + on + '"')}`);
            for (const z of (j && j.studies) || []) { const q = z.protocolSection, k2 = dateKey((q.statusModule.startDateStruct || {}).date);
              if (q.identificationModule.nctId !== t.nct && q.statusModule.overallStatus !== "WITHDRAWN" && ((q.designModule || {}).enrollmentInfo || {}).count !== 0 && ((q.designModule || {}).studyType === "EXPANDED_ACCESS" || ((q.statusModule.startDateStruct || {}).type === "ACTUAL" && k2 && k2 < startKey)))
                found.push({ nct: q.identificationModule.nctId, date: (q.statusModule.startDateStruct || {}).date, sponsor: ((q.sponsorCollaboratorsModule || {}).leadSponsor || {}).name, enroll: ((q.designModule || {}).enrollmentInfo || {}).count, name: on }); }
          }
          if (found.length) {
            const e = found.sort((u, v) => dateKey(u.date).localeCompare(dateKey(v.date)))[0];
            Object.assign(a, { earlierId: e.nct, earlierDate: e.date, earlierSponsor: e.sponsor, earlierType: `interventional actual start, as ${e.name} [${link.source}]` });
            clean = clean.filter(v => v !== a); prior.push(a);
            perAsset.push(`${a.asset}: NOT FIH - same asset as ${e.name} (${link.relation}); earlier study ${e.nct}, actual start ${fmtD(e.date)}, enrolment ${e.enroll}, ${e.sponsor}. Identity: ${link.source}`);
            if (link.inferred) flags.push("Identity inferred");
          } else perAsset.push(`${a.asset}: known alias ${(link.otherNames || []).join(", ")} searched - no earlier study found`);
        }
        // asset memory (codes / INNs only)
        for (const a of clean.slice()) {
          const keys = uniq([...codesIn(`${a.asset} ${a.aliases}`).filter(v => !TARGET_R.test(v)), ...inns([a.asset, a.aliases])].map(norm).filter(v => v.length >= 4));
          const hit = memory.filter(m => m.nct !== t.nct && keys.includes(m.key) && (m.exposure || (m.start && startKey && m.start < startKey))).sort((u, v) => (u.exposure ? "0000" : u.start).localeCompare(v.exposure ? "0000" : v.start))[0];
          if (hit) {
            clean = clean.filter(v => v !== a); prior.push(a);
            Object.assign(a, { earlierId: hit.nct, earlierDate: hit.exposure ? "" : hit.start, earlierSponsor: hit.source, earlierType: hit.exposure ? `earlier exposure recorded in the decision log (${hit.exposure}) for` : `previously reviewed trial (${hit.status}),` });
            perAsset.push(`${a.asset}: NOT FIH - previously reviewed asset ${hit.asset}: ` + (hit.exposure ? `earlier human exposure ${hit.exposure} (decision log, ${hit.nct})` : `dosed in ${hit.nct} from ${fmtD(hit.start)} (${hit.source})`));
            flags.push("Reused earlier decision");
          }
        }
        // new formulation of a known coded active
        for (const a of novel) {
          const m = /^([A-Za-z]{2,8}-?\d{3,})([A-Za-z]{2,4})$/.exec(a.asset); if (!m) continue;
          const j = await http.getJson(`${CT}?pageSize=1&countTotal=true&fields=NCTId&query.intr=${encodeURIComponent('"' + m[1] + '"')}`);
          if (j && j.totalCount >= 10) reformOf = `${a.asset} is a new formulation of ${m[1]} (${j.totalCount} earlier CT.gov studies)`;
        }
        // non-specific components
        if (prior.length || estab.some(a => hasCode(a.aliases))) for (const a of clean.slice()) if (!hasCode(a.aliases) && !innTest(a.aliases)) { clean = clean.filter(v => v !== a); estab.push(a); perAsset.push(`${a.asset}: non-specific component (no drug code); not the asset being assessed`); }
        // extra searches: INNs, codes and hyphen variants not searched yet
        for (const a of clean.slice()) {
          const done = a.aliases.split("; ").map(norm);
          let extra = uniq([...inns([...a.aliases.split("; "), a.asset]), ...[...a.aliases.matchAll(/\b[A-Za-z]{1,8}-[A-Za-z]\d{2,}[A-Za-z0-9]*\b/g)].map(z => z[0])].filter(v => !done.includes(norm(v)))).slice(0, 3);
          const lead = /\b([A-Za-z]{1,8})[- ]?(\d{2,}[A-Za-z0-9]*)\b/.exec(a.asset);
          if (lead && !LEAD_TARGET.test(lead[1])) { const own = (/\b[A-Za-z]{1,8}[- ]?\d{2,}[A-Za-z0-9]*\b/.exec(a.asset) || [""])[0]; extra = uniq([...extra, `${lead[1]}-${lead[2]}`, `${lead[1]}${lead[2]}`, `${lead[1]} ${lead[2]}`].filter(v => v !== own)); }
          for (const on of extra) {
            const j = await http.getJson(`${CT}?pageSize=100&fields=NCTId,LeadSponsorName,LeadSponsorClass,OverallStatus,EnrollmentCount,StartDate,StartDateType,StudyType,DesignPrimaryPurpose&query.intr=${encodeURIComponent('"' + on + '"')}`);
            const hits = [];
            for (const z of (j && j.studies) || []) { const q = z.protocolSection, k2 = dateKey((q.statusModule.startDateStruct || {}).date);
              if (q.identificationModule.nctId !== t.nct && q.statusModule.overallStatus !== "WITHDRAWN" && ((q.designModule || {}).enrollmentInfo || {}).count !== 0 && (((q.designModule || {}).designInfo || {}).primaryPurpose !== "DIAGNOSTIC") && ((q.designModule || {}).studyType === "EXPANDED_ACCESS" || ((q.statusModule.startDateStruct || {}).type === "ACTUAL" && k2 && k2 < startKey)))
                hits.push({ nct: q.identificationModule.nctId, date: (q.statusModule.startDateStruct || {}).date, sponsor: ((q.sponsorCollaboratorsModule || {}).leadSponsor || {}).name, cls: ((q.sponsorCollaboratorsModule || {}).leadSponsor || {}).class }); }
            const isInn = (/^[a-z]/.test(on) || innTest(on)) && !/\d/.test(on);
            const ok = hits.filter(h => isInn || sameCo(h.sponsor, t.sponsor) || h.cls !== "INDUSTRY").sort((u, v) => dateKey(u.date).localeCompare(dateKey(v.date)));
            if (ok.length) { const e = ok[0];
              Object.assign(a, { earlierId: e.nct, earlierDate: e.date, earlierSponsor: e.sponsor, earlierType: `interventional actual start, as ${on}` });
              clean = clean.filter(v => v !== a); prior.push(a);
              perAsset.push(`${a.asset}: NOT FIH - searched as ${on}; earlier study ${e.nct}, actual start ${fmtD(e.date)}, ${e.sponsor} (${ok.length} earlier)`); break; }
          }
        }
        // registry typo / truncated code
        for (const a of clean.slice()) { const ca = (new RegExp(CODE_SRC).exec(a.asset) || [""])[0]; if (!ca) continue;
          const twin = prior.find(b => { const cb = (new RegExp(CODE_SRC).exec(b.asset) || [""])[0]; return cb && norm(cb) !== norm(ca) && norm(cb).startsWith(norm(ca)) && norm(cb).length - norm(ca).length <= 2; });
          if (twin) { clean = clean.filter(v => v !== a); prior.push(twin); perAsset.push(`${a.asset}: '${ca}' read as a registry typo of ${(new RegExp(CODE_SRC).exec(twin.asset) || [""])[0]} (same trial); NOT FIH with it`); flags.push("Registry name typo"); } }
        for (const a of clean) if (!perAsset.some(v => v.startsWith(`${a.asset}:`))) perAsset.push(`${a.asset}: no earlier human study found on CT.gov (names searched: ${a.searched})`);
        const byDate = arr => arr.slice().sort((u, v) => (dateKey(u.earlierDate) || "9999").localeCompare(dateKey(v.earlierDate) || "9999"))[0];
        if (imgPrior.length) { const e = byDate(imgPrior); fin.cls = "NOT FIH"; remarks.push(`Team rule P3: ${e.asset}, an investigational product in this trial, was dosed earlier in ${e.earlierId} (${fmtD(e.earlierDate)}, ${e.earlierSponsor}).`); }
        else if (reformOf) { fin.cls = "Excluded"; remarks.push(`Reformulation or new delivery form of a known active: ${reformOf} (rulebook s.6); verify.`); }
        else if (!clean.length && prior.length) { const e = byDate(prior); fin.cls = "NOT FIH"; remarks.push(`Earlier human exposure: ${e.earlierId}, ${e.earlierType} ${fmtD(e.earlierDate)} (${e.earlierSponsor}) - source ClinicalTrials.gov.`); }
        else if (!clean.length && ident.length) { fin.cls = "NA - Not confirmed"; remarks.push("Identity unresolved: an earlier study under the same name belongs to a different company. Check licensing, group company or code collision (Rulebook s.3)."); }
        else if (!clean.length) {
          fin.cls = !failed.length && estab.length ? "NOT FIH" : "NA - Not confirmed";
          if (fin.cls === "NOT FIH") { const e = byDate(estab); remarks.push(`All investigational products are established agents; earliest earlier study ${e.earlierId} (${fmtD(e.earlierDate)}).`);
            const newest = estab.filter(v => v.earlierDate).map(v => dateKey(v.earlierDate)).sort().reverse()[0];
            if (ivs.some(v => v.type === "DEVICE")) { fin.cls = "Excluded"; remarks = [`Approved/established drug used with a device (all drug components studied before; earliest ${e.earlierId}, ${fmtD(e.earlierDate)}).`]; }
            else if (!codesIn(`${t.title} ${p.identificationModule.briefTitle || ""}`).some(v => !TARGET_R.test(v)) && newest && newest < "2010-01-01") { fin.cls = "Excluded"; remarks = [`Approved/marketed drug: studied since ${fmtD(e.earlierDate)} (${e.earlierId}); not a new asset.`]; } }
          else remarks.push("Earlier-study search could not be completed for the investigational asset.");
        } else {
          let names = uniq(clean.flatMap(a => a.aliases.split("; ").filter(v => /\d/.test(v) && v.length <= 40).slice(0, 2))); if (!names.length) names = clean.map(a => a.asset);
          const ct = await ctisCheck(names, startKey, (p.identificationModule.orgStudyIdInfo || {}).id || "", `${all} ${(p.identificationModule.secondaryIdInfos || []).map(v => v.id).join(" ")}`);
          fin.ctis = ct.hits.slice(0, 10);
          const ctisEarlier = ct.hits.filter(h => h.earlier), ctisSame = uniq(ct.hits.filter(h => h.sameTrial).map(h => h.ct));
          const ctisText = !ct.open ? "EU CTIS: Not open" : !ct.hits.length ? `EU CTIS checked (${names.join(", ")}): no record naming the asset` : `EU CTIS checked: ${ct.hits.length} record(s) naming the asset` + (ctisSame.length ? ` (${ctisSame.join(", ")} = this same trial)` : "") + (ctisEarlier.length ? "; a different trial decided before this one started: " + ctisEarlier.map(h => `${h.ct} (${h.decision})`).join(", ") : "; no earlier trial");
          const contra = /^News item dated/.test(s(t.unverified)), deepEarlier = !!(t.deepCheck && t.deepCheck.result === "Earlier same-sponsor study found"), single = !deepEarlier;
          if (deepEarlier) perAsset.push(`Note: same sponsor has other studies on the same target (${s(t.unverified).replace(/^Same sponsor has an earlier study that may involve this asset under another code: /, "")}); treated as different assets (team rule P1)`);
          const prOk = !!(t.prUrl && t.prDate && isPh1 && startKey && t.prDate >= addDays(startKey, -365)), official = !!(t.fihWording || prOk), dosedPR = /First patient dosed/.test(s(t.prSource));
          const idFlags = [];
          if (ident.length) idFlags.push("another investigational product in this trial has an unresolved identity question");
          if (contra) idFlags.push(t.unverified);
          const codeKeys = uniq(codesIn(`${t.fihAsset} ${clean.map(a => a.asset).join(" ")}`).map(norm).filter(v => v.length >= 4));
          const earlyNews = prHits.filter(h => h.nct === t.nct && h.date && startKey && h.date < startKey && EARLY_NEWS.test(h.quote) && !EARLY_NOT.test(h.quote) && codeKeys.some(k => norm(h.quote).includes(k))).sort((u, v) => u.date.localeCompare(v.date));
          if (earlyNews.length) { const e0 = earlyNews[0]; idFlags.push(`possible earlier human use reported before this trial started: '${e0.quote}' (${e0.source}, ${fmtD(e0.date)}, ${e0.url})`); flags.push("Possible earlier human use (news)"); }
          if (ctisEarlier.length) idFlags.push("EU CTIS has a record decided before this trial started");
          fin.selectedDate = `${fmtD((st.startDateStruct || {}).date)} (actual study start; FPI not disclosed)` + (dosedPR && t.prDate ? `; first dosing announced ${fmtD(t.prDate)}` : "");
          const adisOk = !!(ov && ov.adisConfirmed), industry = (((p.sponsorCollaboratorsModule || {}).leadSponsor) || {}).class === "INDUSTRY";
          if (ov && ov.status === "FIH" && !/^(Excel|Analyst)/.test(ov.by || "")) { fin.cls = "FIH"; fin.label = "FIH (user-confirmed)"; remarks.push(`FIH (user-confirmed) by ${ov.by} on ${ov.date}: ${ov.reason}`); }
          else if (idFlags.length) { fin.cls = "NA - Not confirmed"; fin.likely = true; remarks.push("Not confirmed: " + idFlags.join("; ") + "."); }
          else if (official) { fin.cls = "FIH"; fin.label = "FIH (sponsor/registry confirmed)";
            const src = []; if (t.fihWording) src.push(`registry wording: '${t.fihWording.split(/\s+/).slice(0, 12).join(" ")}'`); if (prOk) src.push(`press release ${fmtD(t.prDate)} (${s(t.prSource).replace(/ \[.*$/, "")})`);
            remarks.push(`FIH (sponsor/registry confirmed): ${src.join("; ")}. No earlier human study found under any searched name.`); }
          else if (isPh1 && single && industry && !clean.some(a => { const tx = `${a.asset} ${a.aliases}`; return codesIn(tx).some(v => !TARGET_R.test(v)) || innTest(tx); })) {
            fin.cls = "FIH"; fin.label = "FIH (single registration, actual start; asset identity weakly characterised)";
            remarks.push(`FIH (single registration, actual start; asset identity weakly characterised): the only registered study found for '${clean.map(a => a.asset).join("; ")}', which has no product code or INN, so the search relied on the descriptive name. Team rule P1.`);
            flags.push("Team rule P1", "Identity weakly characterised"); }
          else if (single && adisOk) { fin.cls = "FIH"; fin.label = "FIH (single registration, actual start; no dosing announcement)"; remarks.push(`FIH (single registration, actual start; no dosing announcement): only CT.gov trial of the asset after name and protocol searches; AdisInsight confirmed by ${ov.by} on ${ov.date}.`); if (ov.rationale) remarks.push([].concat(ov.rationale).join(" ")); }
          else if (!isPh1) { fin.cls = "NA - Not confirmed"; remarks.push(`Later-phase trial (${(dm.phases || []).join("/")}) with no registered earlier study of the asset: earlier dosing under another code or outside the registries searched is likely, so this is not FIH by single registration. Check the asset's development history.`); flags.push("Needs confirmation"); }
          else if (industry) { fin.cls = "FIH"; fin.label = "FIH (single registration, actual start; no dosing announcement)"; remarks.push("FIH (single registration, actual start; no dosing announcement): the only registered study of the asset after name, alias and protocol searches; Phase 1; actual start. Team rule P1 (Excel-verified practice); AdisInsight not checked."); flags.push("Team rule P1"); }
          else { fin.cls = "NA - Not confirmed"; fin.likely = true; remarks.push("Likely FIH: only registered study of the asset, but the lead sponsor is not industry, so team rule P1 does not apply."); flags.push("Needs confirmation"); }
          remarks.push(ctisText);
          if (prior.length) remarks.push("Other investigational product(s) in this trial were dosed earlier (see per-asset notes).");
        }
        t.fihAsset = t.fihAsset || clean.concat(prior).map(a => a.asset)[0] || "";
      }
      if (ov && !ov.status && !ov.adisConfirmed && ov.note) remarks.push(`Analyst note: ${ov.note}`);
      if (ov && ov.status && !/^(Excel|Analyst)/.test(ov.by || "")) {   // own protocol checks; Excel / analyst decisions come last (step 5)
        fin.cls = ov.status; fin.likely = false; fin.label = ov.status === "FIH" ? "FIH (user-confirmed)" : "";
        remarks = [`${ov.status} (user-confirmed: ${ov.by}, ${ov.date}${ov.pattern ? `, team rule ${ov.pattern}` : ""}). ${ov.reason || ""}`]; flags = (ov.flags || []).filter(Boolean);
      }
      if ((st.startDateStruct || {}).type !== "ACTUAL") {   // team rule P4
        const statusTxt = s(st.overallStatus).toLowerCase().replace(/_/g, " ");
        const dosedEv = /first (patient|subject|participant)s? (has been |was |were )?(dosed|enrolled|treated)|first[- ]patient[- ]dosed|first[- ]in[- ]human dosing/i.test(`${t.prSource || ""} ${t.prStatement || ""}`);
        const how = dosedEv ? `estimated start, ${statusTxt}; dosing/enrolment announced ${fmtD(t.prDate)}` : `estimated start, ${statusTxt}`;
        if (fin.cls === "FIH") { fin.label = fin.label.replace("actual start", "estimated start (P4)"); remarks = remarks.map(r => /^FIH \(/.test(r) ? r.replace("actual start", how) : r); }
        remarks.push(`Start date still ESTIMATED (${(st.startDateStruct || {}).date}); the trial is ${statusTxt} and counted in the quarter under team rule P4` + (fin.cls === "FIH" ? (dosedEv ? " (dosing announcement found, used as supporting evidence)." : " (only registered trial of the asset + recruiting; no dosing proof required).") : "."));
        flags.push("Estimated start (P4)");
      }
      Object.assign(t, { cls: fin.cls, label: fin.label, likely: fin.likely, selectedDate: fin.selectedDate, ctis: fin.ctis, remarks: remarks.filter(Boolean).join(" "), flags: uniq(flags), perAsset, assets,
        start: (st.startDateStruct || {}).date, startType: (st.startDateStruct || {}).type, startQ: qtr((st.startDateStruct || {}).date),
        pcd: (st.primaryCompletionDateStruct || {}).date, pcdType: (st.primaryCompletionDateStruct || {}).type, pcdQ: qtr((st.primaryCompletionDateStruct || {}).date),
        comp: (st.completionDateStruct || {}).date, compType: (st.completionDateStruct || {}).type, status: st.overallStatus, purpose,
        prHits: prHits.filter(h => h.nct === t.nct).slice(0, 25), decisionSource: ov && ov.status && !/^(Excel|Analyst)/.test(ov.by || "") ? "Verified (own protocol check)" : "Automated" });
      t.toolSource = t.decisionSource;
      t.unverifiedNote = t.unverified || ""; delete t.unverified;
      if (n % 10 === 0) log(`rules ${n}/${trials.length}`);
    }
    // pending (estimated start, not yet recruiting / withdrawn)
    const pending = pendingRows.map(r => ({ nct: r.nct, title: r.title, sponsor: r.sponsor, sponsorClass: r.sponsorClass, phase: r.phase, status: r.status, start: r.start, startType: r.startType, startQ: qtr(r.start),
      pcd: r.pcd, pcdType: r.pcdType, pcdQ: qtr(r.pcd), comp: r.comp, compType: r.compType, conditions: r.conditions, countries: r.countries, interventions: r.interventions, link: r.link,
      cls: "NA - Not confirmed", label: "", likely: false, flags: ["Estimated start"], remarks: `Estimated start only (${fmtD(r.start)}); an estimated start never establishes FIH. Re-check when an actual start is posted.`, decisionSource: "Automated" }));
    const q = { key: `${year}-${qk}`, year, quarter: qk, label: `${qk} ${year}`, from, to, partial, ranAt: new Date().toISOString(), screen, trials, pending, prHitsCount: prHits.length,
      run: { calls: http.stats.calls, errors: http.stats.errors.slice(0, 50), deepCheck: deepRun, names: Object.keys(nameCache).length, newsNames: Object.keys(newsCache).length,
        coverage: { "ClinicalTrials.gov": "Screened and searched (API v2): every investigational name, alias and hyphen variant", "EU CTIS": o.skipCtis ? "Not searched in this run" : "Searched for every FIH candidate asset (containAll)", "Press releases / news": o.skipNews ? "Not searched in this run" : "Google News + Bing News RSS (exact name; company-name match required)", "China CTR / ChiCTR": "Not open (anti-bot pages; plain fetch only). CTR numbers cited in CT.gov records are used.", "AdisInsight": "Not accessible automatically: PENDING user confirmation (analyst decision)", "EU CTR, CTRI, jRCT, ISRCTN, ANZCTR, filings, PubMed": "Not searched automatically" } } };
    if (audit) applyAudit(q, audit);
    if (o.landscape && o.landscape.key === q.key) q.landscape = { source: o.landscape.source, rows: o.landscape.rows || [] };   // Part 2 (PART2_RULES.md), researched by the team
    applyDecisions(q, overrides);
    return q;
  }

  /* ---------- step 4b: reviewed audit decisions for a quarter (audit_apply); the tool's result is kept as preAudit ---------- */
  function applyAudit(q, audit) {
    const disp = (c, l) => /^NA/.test(c || "") ? (l ? "Not sure (Likely FIH)" : "Not sure") : c;
    for (const t of q.trials) {
      t.preAudit = { cls: t.cls, label: t.label, likely: t.likely, remarks: t.remarks };
      const rv = (audit.decisions || {})[t.nct];
      if (rv) { Object.assign(t, { cls: rv.cls, label: rv.label || "", likely: !!rv.likely, remarks: rv.reason, flags: (rv.flags || []).slice() }); t.auditHow = "reviewed"; }
      else if (/^NA/.test(t.cls) && t.likely && !/PHASE1/.test(s(t.phase))) { t.likely = false; t.remarks = `Later-phase trial (${t.phase}) with no registered earlier study: earlier development under another code or unregistered dosing is likely; not FIH by single registration.`; t.auditHow = "rule: later phase"; }
      else if ((audit.biosimilar || {})[t.nct] && t.cls !== "Excluded") { Object.assign(t, { cls: "Excluded", label: "", likely: false, remarks: `Biosimilar wording in the record ('${audit.biosimilar[t.nct]}'), rulebook s.6.` }); t.auditHow = "rule: biosimilar"; }
      if (t.auditHow) { t.flags = uniq((t.flags || []).concat("Audit-corrected")); if (disp(t.preAudit.cls, t.preAudit.likely) === disp(t.cls, t.likely)) t.flags = t.flags.filter(f => f !== "Audit-corrected"); }
    }
    for (const t of q.pending) { const pd = (audit.pending || {})[t.nct]; if (!pd) continue; t.preAudit = { cls: t.cls, remarks: t.remarks }; Object.assign(t, { cls: pd.cls, remarks: pd.reason, likely: false }); t.auditHow = "reviewed"; }
    q.audit = { source: audit.source, rows: audit.rows || [], facts: audit.facts || {}, recon: audit.recon || [] };
    q.run.coverage["Analyst workbook audit"] = audit.source;
    return q;
  }

  /* ---------- step 5: analyst / Excel decisions win; the tool's own finding stays visible (apply_overrides) ---------- */
  function applyDecisions(q, overrides) {
    const review = [];
    for (const t of q.trials) { if (!t.toolCls) { t.toolCls = t.cls; t.toolLabel = t.label; t.toolRemarks = t.remarks; t.toolFlags = t.flags; t.toolLikely = t.likely; } else { Object.assign(t, { cls: t.toolCls, label: t.toolLabel, remarks: t.toolRemarks, flags: t.toolFlags, likely: t.toolLikely }); } t.decisionSource = t.toolSource || "Automated"; delete t.toolFinding; delete t.decision; }
    for (const ov of overrides) {
      if (!ov.status || !/^(Excel|Analyst)/.test(ov.by || "")) continue;
      const t = q.trials.find(x => x.nct === ov.nct); if (!t) continue;
      const toolDisp = /^NA/.test(t.toolCls) ? "Not sure" : t.toolCls;
      t.toolFinding = { classification: toolDisp, remarks: t.toolRemarks };
      const conflict = toolDisp && toolDisp !== ov.status && !(toolDisp === "Not sure" && /^NA/.test(ov.status)) && !(ov.conflictReviewed && ov.conflictReviewed.toolFinding === toolDisp);
      if (conflict) review.push({ nct: ov.nct, asset: ov.asset, manual: ov.status, by: `${ov.by}, ${ov.date}`, tool: toolDisp, toolEvidence: t.toolRemarks });
      t.cls = ov.status; t.label = ov.status === "FIH" ? "FIH (user-confirmed)" : ""; t.likely = false;
      t.remarks = `${ov.status} (user-confirmed: ${ov.by}, ${ov.date}${ov.pattern ? "; " + (PATTERN_TEXT[ov.pattern] || ov.pattern) : ""}). ${ov.reason || ""}`;
      t.flags = (ov.flags || []).filter(Boolean).concat(conflict ? ["Tool disagrees - review evidence"] : []);
      t.decisionSource = "Manual"; t.decision = { by: ov.by, date: ov.date, reason: ov.reason || "" };
    }
    for (const t of q.trials) if (/^NA/.test(t.cls) && !t.flags.includes("Needs confirmation")) t.flags = t.flags.concat("Needs confirmation");
    q.review = review;
    return q;
  }

  /* ---------- decision log (decision_log.ps1): tag a manual decision with the rule it demonstrates and its code/INN search keys ---------- */
  const DL_CODE = /\b[A-Za-z]{1,8}-?[A-Za-z]?\d{2,}[A-Za-z0-9]*\b/g, DL_TGT = /^(CD|IL|HLA|HER|PD|CTLA|KRAS|EGFR|BCMA|PSMA|TROP|B7H|CLDN|DLL|Ac|Lu|Ga|Cu|Pb|I|F|Y)-?\d{1,3}[A-Za-z]?$/i;
  const DL_RULES = [[/imaging|diagnostic/i, "s.6 Exclusion: imaging/diagnostic"], [/biosimilar|generic/i, "s.6 Exclusion: biosimilar/generic"], [/liposom|reformulat|delivery form|formulation/i, "s.6 Exclusion: reformulation / new delivery form"],
    [/device/i, "s.6 Exclusion: approved active + device"], [/approved/i, "s.6 Exclusion: approved active"], [/non-oncology|not oncology|healthy volunteers|impairment/i, "Scope: not oncology"],
    [/\bIIT\b|investigator/i, "s.5 Earlier human exposure (incl. unregistered IIT)"], [/earliest exposure|earlier trial|dosed earlier|NCT\d{8}/i, "s.5 Earlier human exposure"],
    [/registry FIH wording/i, "s.8 Path A: registry FIH wording"], [/first-dosing|first patient|enrol|first IND/i, "s.8 Path A: sponsor announcement"], [/single registration/i, "Team rule P1: single registration"]];
  function ruleOf(o) { if (o.pattern) return `Team rule ${o.pattern}`; const r = `${s(o.reason)} ${s(o.status)}`; const hit = DL_RULES.find(([rx]) => rx.test(r)); return hit ? hit[1] : "Analyst judgement"; }
  function tagDecision(o) {
    if (!o.rule) o.rule = ruleOf(o);
    if (!o.aliases) o.aliases = uniq([...s(o.asset).matchAll(DL_CODE)].map(m => m[0]).filter(v => !DL_TGT.test(v))).join("; ");
    if (o.status === "NOT FIH" && !o.earliestExposure) { const m = /earliest exposure:?\s*(.+?)\.?$/i.exec(s(o.reason)); if (m) o.earliestExposure = m[1].trim(); }
    return o;
  }
  const LESSONS = [
    "Q4 2026 manual check (25 Nov 2026): P4 order - only-one-trial check first (all names/codes, hyphen variants, partner/former codes, EU CTIS, China registry via mirror, AdisInsight), then the dosing search; FIH even without dosing proof. (RULEBOOK s.12 P4)",
    "Q4 2026: one CT.gov record is not proof of FIH - search every alias and code variant; an earlier IIT cited only in a sponsor announcement (XT381) or earlier academic trials (TMV vaccine) make it NOT FIH. (s.5)",
    "Q4 2026: never search a lone generic word (\"Autologous\", \"CAR-T\") and never treat target names (CD20, IL-15) as drug codes - similar modalities are not the same asset. (s.3)",
    "Q4 2026: a truncated/typo code in the same trial (HRS-717 = HRS-7172) is the same asset. (s.3)",
    "Q4 2026: the same drug code in an earlier oncology study by a partner/licensee (UB-VV400) is earlier exposure. (s.3/s.5)",
    "Q4 2026: oncology scope uses the title as well as the conditions (misspelled \"Neoplams\" hid MST-168). (s.1)",
    "Q4 2026: Excluded - liposomal/new delivery form of a known active, approved active (new dose/regimen), approved active + device, preventive vaccine in healthy volunteers, hepatic-impairment PK. (s.6)",
    "Q4 2026 final: a descriptive asset name with no code/INN that is the only registration is FIH by P1, flagged \"asset identity weakly characterised\".",
    "Q3 2026 Excel: P1 single registration, P2 separate imaging study does not block, P3 paired agent dosed earlier = NOT FIH. (s.12)"];

  /* ---------- display helpers shared with the tab ---------- */
  const display = c => /^NA/.test(c || "") ? "Not sure" : (c || "");
  const quarterOf = (date) => { const d = new Date(date || Date.now()); return { year: d.getUTCFullYear(), quarter: "Q" + (Math.floor(d.getUTCMonth() / 3) + 1) }; };

  root.FIH = { runQuarter, applyDecisions, applyAudit, tagDecision, ruleOf, LESSONS, makeHttp, nameVariants, parseRss, display, quarterOf, fmtD, qtr, QM };
})(typeof globalThis !== "undefined" ? globalThis : window);
