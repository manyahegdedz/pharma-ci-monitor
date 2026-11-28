/* =====================================================================
   TRIALS INTELLIGENCE – data engine (ClinicalTrials.gov only)
   - load: official API v2 (/api/v2/studies), paginated (up to 1,000 per page), retries, progress
   - normalise: trial master + site master (one row per listed location) + disease classification
   - change history: overall status / dates compared with the previous load of the same scope
   - metrics: one engine for Overview, Ask, Explorer, Sites, Companies and the Dashboard Builder
   Rules (spec s.13): nothing is invented – missing values are "Not reported"; site status is never
   taken from the trial status; site counts never count as trials; enrollment is study-level and
   labelled planned (ESTIMATED) or actual; sponsors are not merged without a verified mapping.
   Personal contact details in location records (names, e-mail, phone) are not stored.
   ===================================================================== */
const CTI = (() => {
  const API = "https://clinicaltrials.gov/api/v2/studies";
  const FIELDS = ["protocolSection.identificationModule", "protocolSection.statusModule", "protocolSection.sponsorCollaboratorsModule",
    "protocolSection.conditionsModule", "protocolSection.designModule", "protocolSection.armsInterventionsModule",
    "protocolSection.contactsLocationsModule.locations", "derivedSection.conditionBrowseModule"].join(",");
  const NR = "Not reported";
  // sponsors append their own site codes to hospital names ("Henry Ford Hospital ( Site 1418)"); strip them so one hospital groups together
  const cleanFacility = n => String(n || "").replace(/\s*[(\[]\s*(?:site|centre|center|study site|investigational site)?\s*(?:#|no\.?|number|id)?\s*:?\s*[A-Z]{0,3}[-\s]?\d{1,6}\s*[)\]]\s*$/i, "").replace(/\s*[-–,]\s*(?:site|centre|center)\s*(?:#|no\.?)?\s*\d{1,6}\s*$/i, "").replace(/\s{2,}/g, " ").trim();
  const s = v => (v == null ? "" : String(v));

  /* ---------- MeSH-based classification (therapeutic area from the record's own MeSH tree) ---------- */
  const TA_MAP = [["Neoplasms", "Oncology"], ["Cardiovascular Diseases", "Cardiovascular"], ["Nervous System Diseases", "Neurology"], ["Mental Disorders", "Psychiatry"],
    ["Behavior and Behavior Mechanisms", "Psychiatry"], ["Infections", "Infectious disease"], ["Bacterial Infections and Mycoses", "Infectious disease"], ["Virus Diseases", "Infectious disease"],
    ["Parasitic Diseases", "Infectious disease"], ["Immune System Diseases", "Immunology"], ["Endocrine System Diseases", "Metabolic & endocrine"], ["Nutritional and Metabolic Diseases", "Metabolic & endocrine"],
    ["Respiratory Tract Diseases", "Respiratory"], ["Digestive System Diseases", "Gastroenterology & hepatology"], ["Musculoskeletal Diseases", "Musculoskeletal & rheumatology"],
    ["Connective Tissue Diseases", "Musculoskeletal & rheumatology"], ["Skin and Connective Tissue Diseases", "Dermatology"], ["Skin Diseases", "Dermatology"], ["Eye Diseases", "Ophthalmology"],
    ["Hemic and Lymphatic Diseases", "Haematology"], ["Urogenital Diseases", "Renal & urogenital"], ["Female Urogenital Diseases and Pregnancy Complications", "Women's health"],
    ["Male Urogenital Diseases", "Renal & urogenital"], ["Kidney Diseases", "Renal & urogenital"], ["Congenital, Hereditary, and Neonatal Diseases and Abnormalities", "Rare & genetic"],
    ["Otorhinolaryngologic Diseases", "ENT"], ["Stomatognathic Diseases", "Dental & oral"], ["Wounds and Injuries", "Trauma & injury"], ["Chemically-Induced Disorders", "Toxicology"]];
  const BIOMARKERS = ["EGFR", "ALK", "ROS1", "KRAS G12C", "KRAS", "BRAF", "HER2", "PD-L1", "BRCA1", "BRCA2", "BRCA", "MET", "RET", "NTRK", "FGFR", "MSI-H", "dMMR", "TMB", "PIK3CA", "ESR1", "IDH1", "IDH2", "FLT3", "NPM1", "TP53", "CLDN18.2", "TROP2", "DLL3", "BCMA", "CD19", "CD20", "PSMA"];
  const bioRx = new RegExp("\\b(" + BIOMARKERS.map(b => b.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s*")).join("|") + ")(?![A-Za-z0-9])", "gi");
  const CANCER_TERM = /neoplasm|carcinoma|cancer|tumou?r|lymphoma|leuk(a)?emia|myeloma|sarcoma|melanoma|glioma|blastoma|mesothelioma/i;

  /* ---------- normalise one API study into a trial (+ its sites) ---------- */
  function normalise(st) {
    const p = st.protocolSection || {}, id = p.identificationModule || {}, sm = p.statusModule || {}, sp = p.sponsorCollaboratorsModule || {}, dm = p.designModule || {};
    const cm = p.conditionsModule || {}, am = p.armsInterventionsModule || {}, cb = (st.derivedSection || {}).conditionBrowseModule || {};
    const ivs = am.interventions || [];
    const ancestors = (cb.ancestors || []).map(a => a.term), meshes = (cb.meshes || []).map(m => m.term);
    const tas = [...new Set([...ancestors, ...meshes].flatMap(t => TA_MAP.filter(([m]) => m === t).map(([, ta]) => ta)))];
    const drugIvs = ivs.filter(i => ["DRUG", "BIOLOGICAL", "GENETIC", "COMBINATION_PRODUCT"].includes(i.type));
    const text = `${id.briefTitle || ""} ${id.officialTitle || ""} ${(cm.conditions || []).join(" ")} ${(cm.keywords || []).join(" ")}`;
    const bios = [...new Set([...text.matchAll(bioRx)].map(m => m[1].toUpperCase().replace(/\s+/g, " ")))];
    const nct = id.nctId;
    const locs = ((p.contactsLocationsModule || {}).locations || []);
    const t = {
      nct, title: id.briefTitle || id.officialTitle || NR, officialTitle: id.officialTitle || "", acronym: id.acronym || "",
      sponsor: (sp.leadSponsor || {}).name || NR, sponsorClass: (sp.leadSponsor || {}).class || NR, collaborators: (sp.collaborators || []).map(c => c.name),
      studyType: dm.studyType || NR, phases: (dm.phases && dm.phases.length) ? dm.phases : ["NA"], phase: (dm.phases && dm.phases.length) ? dm.phases.join("/") : "Not applicable",
      status: sm.overallStatus || NR, conditions: cm.conditions || [], keywords: cm.keywords || [],
      tas: tas.length ? tas : ["Not classified"], diseases: meshes.length ? meshes : (cm.conditions || []).slice(0, 3), diseaseSource: meshes.length ? "CT.gov MeSH (derived)" : "Condition text (not standardised)",
      cancerTypes: meshes.filter(m => CANCER_TERM.test(m)), biomarkers: bios,
      interventions: ivs.map(i => ({ name: i.name || NR, type: i.type || NR, otherNames: i.otherNames || [] })), interventionTypes: [...new Set(ivs.map(i => i.type || NR))],
      therapy: drugIvs.length > 1 ? "Combination" : drugIvs.length === 1 ? "Monotherapy" : "Not applicable",
      enrollment: (dm.enrollmentInfo || {}).count ?? null, enrollmentType: (dm.enrollmentInfo || {}).type || NR,
      start: (sm.startDateStruct || {}).date || "", startType: (sm.startDateStruct || {}).type || "", pcd: (sm.primaryCompletionDateStruct || {}).date || "", pcdType: (sm.primaryCompletionDateStruct || {}).type || "",
      comp: (sm.completionDateStruct || {}).date || "", compType: (sm.completionDateStruct || {}).type || "", firstPosted: (sm.studyFirstPostDateStruct || {}).date || "",
      lastUpdate: (sm.lastUpdatePostDateStruct || {}).date || "", url: `https://clinicaltrials.gov/study/${nct}`,
      countries: [...new Set(locs.map(l => l.country).filter(Boolean))], siteCount: locs.length
    };
    const sites = locs.map((l, i) => ({ id: `${nct}-${i + 1}`, nct, facility: cleanFacility(l.facility) || NR, facilityRaw: l.facility || "", city: l.city || NR, state: l.state || NR, country: l.country || NR, zip: l.zip || "",
      siteStatus: l.status || NR, lat: l.geoPoint ? l.geoPoint.lat : null, lon: l.geoPoint ? l.geoPoint.lon : null, source: "CT.gov contactsLocationsModule" }));
    return { t, sites };
  }

  /* ---------- load a scope from the API (paginated) ---------- */
  function scopeQuery(sc) {
    const q = new URLSearchParams();
    if (sc.cond) q.set("query.cond", sc.cond);
    if (sc.term) q.set("query.term", sc.term);
    if (sc.spons) q.set("query.spons", sc.spons);
    if (sc.intr) q.set("query.intr", sc.intr);
    if (sc.locn) q.set("query.locn", sc.locn);
    if (sc.statuses && sc.statuses.length) q.set("filter.overallStatus", sc.statuses.join("|"));
    const adv = [];
    if (sc.studyType) adv.push(`AREA[StudyType]${sc.studyType}`);
    if (sc.phases && sc.phases.length) adv.push(`(${sc.phases.map(p => `AREA[Phase]${p}`).join(" OR ")})`);
    if (sc.updatedFrom) adv.push(`AREA[LastUpdatePostDate]RANGE[${sc.updatedFrom},MAX]`);
    if (sc.startFrom) adv.push(`AREA[StartDate]RANGE[${sc.startFrom},MAX]`);
    if (adv.length) q.set("filter.advanced", adv.join(" AND "));
    return q;
  }
  const scopeKey = sc => JSON.stringify([sc.cond || "", sc.term || "", sc.spons || "", sc.intr || "", (sc.statuses || []).join("|"), sc.studyType || "", (sc.phases || []).join("|"), sc.updatedFrom || "", sc.startFrom || ""]);
  function scopeLabel(sc) {
    const bits = [sc.cond && `condition “${sc.cond}”`, sc.term && `term “${sc.term}”`, sc.spons && `sponsor “${sc.spons}”`, sc.intr && `intervention “${sc.intr}”`,
      sc.statuses && sc.statuses.length && `status ${sc.statuses.map(x => x.toLowerCase().replace(/_/g, " ")).join(" / ")}`, sc.studyType && sc.studyType.toLowerCase() + " studies",
      sc.phases && sc.phases.length && sc.phases.join("/").replace(/PHASE/g, "Phase ").replace(/EARLY_Phase 1/, "Early Phase 1"), sc.updatedFrom && `updated since ${sc.updatedFrom}`, sc.startFrom && `starting from ${sc.startFrom}`].filter(Boolean);
    return bits.length ? bits.join(", ") : "all ClinicalTrials.gov studies";
  }
  async function load(sc, onProgress, opts = {}) {
    const max = Math.min(sc.max || 5000, 100000), q = scopeQuery(sc), studies = [], errors = [];
    q.set("fields", FIELDS); q.set("pageSize", String(Math.min(1000, max))); q.set("countTotal", "true");
    let token = "", total = null, page = 0;
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    while (studies.length < max) {
      if (token) q.set("pageToken", token); else q.delete("pageToken");
      let j = null;
      for (let i = 1; i <= 3 && !j; i++) {
        try { const r = await fetch(`${API}?${q}`); if (!r.ok) throw new Error("HTTP " + r.status); j = await r.json(); }
        catch (e) { if (i === 3) { errors.push(e.message); break; } await sleep(1500 * i); }
      }
      if (!j) break;
      if (total == null) total = j.totalCount ?? null;
      studies.push(...(j.studies || [])); page++;
      onProgress && onProgress(studies.length, total);
      token = j.nextPageToken; if (!token) break;
      if (opts.signal && opts.signal.aborted) break;
      await sleep(350);   // gentle on the public API
    }
    const trials = [], sites = [], seen = new Set();
    for (const st of studies.slice(0, max)) {
      try { const { t, sites: ss } = normalise(st); if (!t.nct || seen.has(t.nct)) continue; seen.add(t.nct); trials.push(t); sites.push(...ss); }
      catch (e) { errors.push("validation: " + e.message); }
    }
    return { scope: sc, key: scopeKey(sc), label: scopeLabel(sc), loadedAt: new Date().toISOString(), totalAvailable: total, truncated: total != null && total > trials.length, trials, sites, errors, pages: page };
  }
  async function fetchFull(nct) {
    const r = await fetch(`${API}/${encodeURIComponent(nct)}`); if (!r.ok) throw new Error("HTTP " + r.status); return r.json();
  }

  /* ---------- change history (compared with the previous load of the same scope) ---------- */
  function diff(prev, ds) {
    if (!prev) return [];
    const was = new Map(prev.map(x => [x.nct, x])), out = [], at = ds.loadedAt.slice(0, 10);
    for (const t of ds.trials) {
      const o = was.get(t.nct); if (!o) continue;
      for (const [f, label] of [["status", "Overall status"], ["pcd", "Primary completion date"], ["enrollment", "Enrollment"], ["phase", "Phase"]])
        if (s(o[f]) !== s(t[f])) out.push({ nct: t.nct, title: t.title, field: label, prev: s(o[f]) || NR, now: s(t[f]) || NR, detected: at, source: t.url });
    }
    return out;
  }
  const snapshotOf = ds => ds.trials.map(t => ({ nct: t.nct, status: t.status, pcd: t.pcd, enrollment: t.enrollment, phase: t.phase }));

  /* ---------- sponsor mapping (only verified entries are applied, and only when asked) ---------- */
  const normName = n => s(n).replace(/\s+/g, " ").trim();
  function companyOf(name, mapping, apply) {
    if (!apply || !mapping) return normName(name);
    const m = mapping[normName(name).toLowerCase()];
    return m && m.status === "Verified" && m.parent ? m.parent : normName(name);
  }

  /* ---------- filters ---------- */
  // f = { text fields: nct,title,intervention,hospital,city,state ; lists: status,studyType,phase,ivType,ta,disease,cancer,biomarker,sponsor,collaborator,sponsorClass,therapy,country,siteStatus ;
  //       dates: startFrom,startTo,pcdFrom,pcdTo,compFrom,compTo,updFrom,updTo ; join: "AND" | "OR" }
  const has = (arr, sel) => !sel || !sel.length || arr.some(v => sel.includes(v));
  const inRange = (d, a, b) => (!a || (d && d >= a)) && (!b || (d && d.slice(0, b.length) <= b));
  function trialTests(f, siteIdx) {
    const tests = [];
    const L = k => f[k] && f[k].length;
    const T = k => f[k] && String(f[k]).trim();
    if (T("nct")) { const v = f.nct.toUpperCase().split(/[\s,;]+/).filter(Boolean); tests.push(t => v.some(x => t.nct.includes(x))); }
    if (T("title")) { const v = f.title.toLowerCase(); tests.push(t => `${t.title} ${t.officialTitle} ${t.acronym}`.toLowerCase().includes(v)); }
    if (T("intervention")) { const v = f.intervention.toLowerCase(); tests.push(t => t.interventions.some(i => `${i.name} ${i.otherNames.join(" ")}`.toLowerCase().includes(v))); }
    // condition pattern (used by Ask): matched only on the record's own conditions and MeSH terms – never inferred from the drug
    if (T("condRx")) { const rx = new RegExp(f.condRx, "i"), neg = f.condNot ? new RegExp(f.condNot, "i") : null; tests.push(t => { const x = [...t.diseases, ...t.conditions].join(" | "); return rx.test(x) && !(neg && !x.split(" | ").some(c => rx.test(c) && !neg.test(c))); }); }
    if (L("status")) tests.push(t => f.status.includes(t.status));
    if (L("studyType")) tests.push(t => f.studyType.includes(t.studyType));
    if (L("phase")) tests.push(t => has(t.phases, f.phase));
    if (L("ivType")) tests.push(t => has(t.interventionTypes, f.ivType));
    if (L("ta")) tests.push(t => has(t.tas, f.ta));
    if (L("disease")) tests.push(t => has(t.diseases, f.disease));
    if (L("cancer")) tests.push(t => has(t.cancerTypes, f.cancer));
    if (L("biomarker")) tests.push(t => has(t.biomarkers, f.biomarker));
    if (L("sponsor")) tests.push(t => f.sponsor.includes(t.sponsor));
    if (L("collaborator")) tests.push(t => has(t.collaborators, f.collaborator));
    if (L("sponsorClass")) tests.push(t => f.sponsorClass.includes(t.sponsorClass));
    if (L("therapy")) tests.push(t => f.therapy.includes(t.therapy));
    if (L("country")) tests.push(t => has(t.countries, f.country));
    if (f.startFrom || f.startTo) tests.push(t => inRange(t.start, f.startFrom, f.startTo));
    if (f.pcdFrom || f.pcdTo) tests.push(t => inRange(t.pcd, f.pcdFrom, f.pcdTo));
    if (f.compFrom || f.compTo) tests.push(t => inRange(t.comp, f.compFrom, f.compTo));
    if (f.updFrom || f.updTo) tests.push(t => inRange(t.lastUpdate, f.updFrom, f.updTo));
    // site-level conditions: a trial matches when at least one of its sites matches all of them
    const siteTests = siteFilterTests(f);
    if (siteTests.length) tests.push(t => (siteIdx.get(t.nct) || []).some(st => siteTests.every(fn => fn(st))));
    return tests;
  }
  function siteFilterTests(f) {
    const out = [], T = k => f[k] && String(f[k]).trim();
    if (T("hospital")) { const v = f.hospital.toLowerCase(); out.push(st => st.facility.toLowerCase().includes(v)); }
    if (T("city")) { const v = f.city.toLowerCase(); out.push(st => st.city.toLowerCase().includes(v)); }
    if (T("state")) { const v = f.state.toLowerCase(); out.push(st => st.state.toLowerCase().includes(v)); }
    if (f.siteStatus && f.siteStatus.length) out.push(st => f.siteStatus.includes(st.siteStatus));
    if (f.country && f.country.length && (T("hospital") || T("city") || T("state") || (f.siteStatus && f.siteStatus.length))) out.push(st => f.country.includes(st.country));
    return out;
  }
  function apply(ds, f = {}) {
    const siteIdx = index(ds), tests = trialTests(f, siteIdx);
    const trials = !tests.length ? ds.trials : ds.trials.filter(t => f.join === "OR" ? tests.some(fn => fn(t)) : tests.every(fn => fn(t)));
    const keep = new Set(trials.map(t => t.nct)), st = siteFilterTests(f);
    const sites = ds.sites.filter(x => keep.has(x.nct) && st.every(fn => fn(x)) && (!f.country || !f.country.length || f.country.includes(x.country)));
    return { trials, sites };
  }
  const idxCache = new WeakMap();
  function index(ds) { if (!idxCache.has(ds)) { const m = new Map(); for (const x of ds.sites) (m.get(x.nct) || m.set(x.nct, []).get(x.nct)).push(x); idxCache.set(ds, m); } return idxCache.get(ds); }

  /* ---------- the metrics engine ---------- */
  const DIMS = { company: "Company (lead sponsor)", collaborator: "Collaborator", ta: "Therapeutic area", disease: "Disease / indication (MeSH)", cancer: "Cancer type", phase: "Phase", status: "Recruitment status",
    country: "Country", state: "State", city: "City", hospital: "Hospital / facility", ivType: "Intervention type", year: "Start year", regYear: "Registration year", sponsorClass: "Sponsor type", siteStatus: "Site recruitment status", biomarker: "Biomarker" };
  const METRICS = { trials: "Number of trials", enrollment: "Planned / reported enrollment (sum of study totals)", planned: "Planned enrollment (estimated, sum of study totals)", recruiting: "Number of recruiting trials", sponsors: "Number of unique sponsors",
    sites: "Number of sites (listed locations)", countries: "Number of countries", completed: "Number of completed trials" };
  const SITE_DIMS = ["country", "state", "city", "hospital", "siteStatus"];
  // values of a dimension for one trial (trial-level dims) – a trial can fall in several groups (e.g. two therapeutic areas)
  function keysOf(t, dim, ctx) {
    switch (dim) {
      case "company": return [companyOf(t.sponsor, ctx.mapping, ctx.applyMapping)];
      case "collaborator": return t.collaborators.length ? t.collaborators : ["None listed"];
      case "ta": return t.tas;
      case "disease": return t.diseases.length ? t.diseases : ["Not classified"];
      case "cancer": return t.cancerTypes.length ? t.cancerTypes : ["Not a cancer condition"];
      case "biomarker": return t.biomarkers.length ? t.biomarkers : ["None in record"];
      case "phase": return [t.phase];
      case "status": return [t.status];
      case "ivType": return t.interventionTypes.length ? t.interventionTypes : [NR];
      case "year": return [t.start ? t.start.slice(0, 4) : NR];
      case "regYear": return [t.firstPosted ? t.firstPosted.slice(0, 4) : NR];
      case "sponsorClass": return [t.sponsorClass];
      default: return [NR];
    }
  }
  const siteKey = (st, dim) => dim === "hospital" ? `${st.facility} · ${st.city}, ${st.country}` : dim === "siteStatus" ? st.siteStatus : st[dim] || NR;
  // groups → { key, nct:Set, siteIds:Set, sponsors:Set, countries:Set, enrollment:{sum, actual, planned, unknown} }
  function aggregate(set, dim, ctx = {}) {
    const g = new Map(), get = k => g.get(k) || g.set(k, { key: k, ncts: new Set(), sites: 0, sponsors: new Set(), countries: new Set() }).get(k);
    const byNct = new Map(set.trials.map(t => [t.nct, t]));
    if (SITE_DIMS.includes(dim)) {
      for (const st of set.sites) { const t = byNct.get(st.nct); if (!t) continue; const x = get(siteKey(st, dim)); x.ncts.add(st.nct); x.sites++; x.sponsors.add(t.sponsor); x.countries.add(st.country); }
    } else {
      const sitesBy = new Map(); for (const st of set.sites) sitesBy.set(st.nct, (sitesBy.get(st.nct) || 0) + 1);
      for (const t of set.trials) for (const k of keysOf(t, dim, ctx)) { const x = get(k); x.ncts.add(t.nct); x.sites += sitesBy.get(t.nct) || 0; x.sponsors.add(t.sponsor); t.countries.forEach(c => x.countries.add(c)); }
    }
    return [...g.values()].map(x => {
      const ts = [...x.ncts].map(n => byNct.get(n)).filter(Boolean);
      const enr = ts.reduce((a, t) => { if (t.enrollment == null) a.unknown++; else { a.sum += t.enrollment; if (t.enrollmentType === "ACTUAL") a.actual += t.enrollment; else a.planned += t.enrollment; } return a; }, { sum: 0, actual: 0, planned: 0, unknown: 0 });
      return { key: x.key, trials: ts.length, enrollment: enr.sum, planned: enr.planned, enrollmentDetail: enr, recruiting: ts.filter(t => t.status === "RECRUITING").length, completed: ts.filter(t => t.status === "COMPLETED").length,
        sponsors: x.sponsors.size, sites: x.sites, countries: x.countries.size, ncts: [...x.ncts] };
    });
  }
  function rank(rows, metric, n) { return rows.slice().sort((a, b) => (b[metric] - a[metric]) || String(a.key).localeCompare(String(b.key))).slice(0, n || rows.length); }
  // two-level: rank `dim2` within each value of `dim1` (e.g. companies by enrollment in each disease area)
  function within(set, dim1, dim2, metric, n, ctx) {
    return rank(aggregate(set, dim1, ctx), "trials", 12).map(top => {
      const sub = { trials: set.trials.filter(t => top.ncts.includes(t.nct)), sites: set.sites.filter(x => top.ncts.includes(x.nct)) };
      return { group: top.key, groupTrials: top.trials, rows: rank(aggregate(sub, dim2, ctx), metric, n || 5) };
    });
  }
  function kpis(set) {
    const t = set.trials;
    return { trials: t.length, recruiting: t.filter(x => x.status === "RECRUITING").length, active: t.filter(x => x.status === "ACTIVE_NOT_RECRUITING").length, completed: t.filter(x => x.status === "COMPLETED").length,
      sponsors: new Set(t.map(x => x.sponsor)).size, countries: new Set(set.sites.map(x => x.country).filter(c => c !== NR)).size,
      facilities: new Set(set.sites.map(x => `${x.facility}|${x.city}|${x.country}`)).size, sites: set.sites.length };
  }
  const METHOD = {
    trials: "Unique NCT IDs. A trial with several sites, countries or conditions is still one trial; in breakdowns it appears once in every group it belongs to, so group totals can exceed the overall total.",
    planned: "Sum of the enrollment of studies whose enrollment type is ESTIMATED (planned, not yet final). Studies reporting ACTUAL enrollment or none are left out of this figure.",
    enrollment: "Sum of each study's total enrollment as registered (usually worldwide). ACTUAL and ESTIMATED (planned) are shown separately; studies with no enrollment are counted as not reported. Sums across studies are participant slots, not unique patients. In country/site breakdowns a study's total is counted once per group – it is NOT that country's enrollment.",
    recruiting: "Trials whose overall status is Recruiting (trial level, not site level).",
    sponsors: "Distinct lead sponsor names as written in CT.gov (parent-company mapping only when switched on and verified).",
    sites: "Listed locations (one row per location in the record). Site count is not a trial count.",
    countries: "Distinct countries among listed locations.",
    completed: "Trials whose overall status is Completed."
  };
  return { cleanFacility, load, fetchFull, normalise, apply, aggregate, rank, within, kpis, diff, snapshotOf, scopeLabel, scopeKey, companyOf, DIMS, METRICS, SITE_DIMS, METHOD, NR, BIOMARKERS, TA_MAP };
})();
