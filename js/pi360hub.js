/* =====================================================================
   INTELLIGENCE 360° – PRIORITY COMPANIES (merged from the "Strategic Company Intelligence Hub" prototype)
   Only what Intelligence 360° does not already show: per-company therapeutic-area landscape, activity signal,
   competitor activity in shared indications, upcoming milestones, competitor benchmarking and the
   threat & opportunity radar. Pipeline, trials, deals, news, timeline and reports stay on the existing
   Intelligence 360° pages and are linked from here. Priority companies: Bristol Myers Squibb and
   Boehringer Ingelheim by default; more can be added (meta "pi-priority").
   Every record is real (the prototype's demonstration data is not used):
     programmes      ← ClinicalTrials.gov, the prototype’s 29 indications, priority companies + named competitors (PI_IND, piReady): lead sponsor × drug × indication
     targets / MoA   ← watchlist assets (Monitoring Setup); otherwise biomarkers named in the trial record
     developments    ← trial starts and stops in CT.gov + the monitor's analysed news
     approvals/deals ← the monitor's analysed news (regulatory decisions, deals with their stated terms)
   Nothing is estimated. Where a field has no source it is shown as "Not in source".
   ===================================================================== */
const HUB_PH = ["Preclinical", "Phase 1", "Phase 1/2", "Phase 2", "Phase 2/3", "Phase 3", "Filed", "Approved"];
const hubTA = t => [...(t.tas || [])].sort((a, b) => { const o = x => { const i = CTI.TA_MAP.findIndex(m => m[1] === x); return i < 0 ? 99 : i; }; return o(a) - o(b); })[0] || "Not classified";   // MeSH files some diseases under two trees (breast neoplasms also under skin): the earlier, more specific area wins
const hubPi = p => HUB_PH.indexOf(p);
const HUB_LATE = hubPi("Phase 3");
const hubS = () => (S.hub = S.hub || { pid: "", days: 365, ta: "", ind: "", comps: null, scope: "configured", rule: "", conf: "", lim: { t: 12, o: 12 } });
const HUB_ACTIVE_ST = /^(RECRUITING|NOT_YET_RECRUITING|ACTIVE_NOT_RECRUITING|ENROLLING_BY_INVITATION)$/;
const HUB_NOT_DRUG = /placebo|standard of care|standard therapy|best supportive|saline|vehicle|observation|surgery|radiation|radiotherapy|investigator'?s choice|physician'?s choice|^chemotherapy$|^chemo/i;
const HUB_BACKBONE = /^(carboplatin|cisplatin|oxaliplatin|paclitaxel|nab-?paclitaxel|docetaxel|etoposide|pemetrexed|gemcitabine|irinotecan|topotecan|vinorelbine|cyclophosphamide|doxorubicin|fluorouracil|5-?fu|capecitabine|leucovorin|dexamethasone|prednisone|prednisolone|methylprednisolone|cytarabine|bendamustine|rituximab|temozolomide)$/i;
const hubCoKey = n => String(n || "").toLowerCase().replace(/\(.*?\)/g, " ").replace(/[.,&'’]/g, " ").replace(/\b(inc|incorporated|ltd|limited|llc|plc|ag|sa|s a|gmbh|co|corp|corporation|company|group|holdings?|kgaa|nv|bv|ab|as|spa|kk|pharmaceuticals?|pharma|therapeutics|biosciences?|biotech|biotechnology|oncology|the)\b/g, " ").replace(/\s+/g, " ").trim();
const HUB_AMBIG = /^(merck|sun|shanghai|jiangsu|beijing|zhejiang|guangzhou|suzhou|hangzhou|chia|national|university|hospital)$/;
function hubSameCo(a, b) {
  const ka = hubCoKey(a), kb = hubCoKey(b); if (!ka || !kb) return false; if (ka === kb) return true;
  const fa = ka.split(" "), fb = kb.split(" ");
  const ta = ka.split(/[ -]/), tb = kb.split(/[ -]/), [sh, lo] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  if (sh.join("").length >= 5 && !HUB_AMBIG.test(sh[0]) && sh.every(w => lo.includes(w))) return true;
  if (fa[0] !== fb[0] || fa[0].length < 4) return false;
  return HUB_AMBIG.test(fa[0]) ? fa[1] && fa[1] === fb[1] : true;
}
const hubDrugKey = n => String(n || "").toLowerCase().replace(/\(.*?\)/g, "").replace(/\s+\d+(\.\d+)?\s*(mg|mg\/kg|mg\/m2|µg|ug|mcg|g|ml)\b.*$/, "").replace(/\s+(monotherapy|alone|arm)\s*$/g, "").replace(/[®™]/g, "").replace(/\s+(injection|tablets?|capsules?|iv|oral|infusion|sc|subcutaneous)$/g, "").replace(/\s+/g, " ").trim();
const hubShort = n => String(n || "").replace(/,?\s+(Inc\.?|Ltd\.?|LLC|plc|AG|S\.A\.|GmbH|Co\.,? Ltd\.?|Corporation|Corp\.?|Limited)$/i, "").replace(/\s*\(.*\)$/, "");
function hubMoney(txt) {   // largest and upfront amounts in USD millions as written in the source (other currencies kept as text only)
  const amts = [...String(txt || "").matchAll(/(?:US\$|USD|\$)\s?([\d.,]+)\s*(billion|bn|million|mn|m)\b/gi)].map(m => ({ v: parseFloat(m[1].replace(/,/g, "")) * (/^b/i.test(m[2]) ? 1000 : 1), i: m.index }));
  if (!amts.length) return null;
  const up = amts.find(a => /upfront|up-front|initial/i.test(String(txt).slice(Math.max(0, a.i - 80), a.i + 40)));
  return { total: Math.max(...amts.map(a => a.v)), upfront: up ? up.v : null };
}
const hubFmtM = v => v == null ? "–" : v >= 1000 ? `$${(v / 1000).toFixed(v % 1000 ? 1 : 0)}bn` : `$${Math.round(v)}m`;

/* ---------- build the hub dataset from the loaded CT.gov dataset + watchlists + news ---------- */
function hubBuild(ds) {
  const key = `${ds.loadedAt}|${(S.events || []).length}|${(S.profiles || []).length}|${ctiS().applyMapping}`;
  if (S.hubCache && S.hubCache.key === key) return S.hubCache.d;
  const map = (ctiS().meta || {}).map || {}, coName = n => CTI.companyOf(n, map, ctiS().applyMapping);
  const today = Date.now();
  // watchlist companies and assets (targets / mechanisms / modality come only from here)
  const profiles = (S.profiles || []).filter(p => !p.archived && !p.draft);
  const watchCos = [...new Set(profiles.flatMap(p => (p.companies || []).map(c => c.name)).filter(Boolean))];
  const watchAssets = profiles.flatMap(p => (p.assets || []).map(a => ({ ...a, names: [a.name, a.generic, a.brand, ...(a.codes || []), ...(a.aliases || [])].filter(Boolean).map(hubDrugKey) })));
  const watchOf = drug => watchAssets.find(a => a.names.includes(hubDrugKey(drug)));
  // 1. one owner per drug: the industry lead sponsor with the most trials of it (comparators and combination partners stay with their owner)
  const trials = ds.trials.filter(t => t.studyType === "INTERVENTIONAL");
  // one drug, many names: CT.gov lists code names and generic names of an intervention as "other names" (MEDI4736 = durvalumab); watchlist aliases join too
  const okKey = k => k && k.length <= 50 && !HUB_NOT_DRUG.test(k) && !/\+|\/|\band\b|\bor\b|\bplus\b|\bwith\b|cross-?over|switch/.test(k) && !k.split(/[\s,]+/).some(w => HUB_BACKBONE.test(w));
  const par = new Map(), find = k => { let r = k; while (par.has(r) && par.get(r) !== r) r = par.get(r); if (r !== k) par.set(k, r); return r; }, union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) par.set(rb, ra); };
  // merge only generic ↔ code pairs (a code has a digit, e.g. MEDI4736 ↔ durvalumab), and only when that code points to a single generic in the whole dataset –
  // some records list unrelated drugs as "other names", which would otherwise chain whole drug classes together
  const CLASSW = /inhibitor|antibod|agent|drug|vaccine|therap|blocker|antagonist|agonist|conjugate|\badc\b|\btki\b|chemo|placebo|cells?\b|study|investigational|product|treatment|\bmab\b|\bsoc\b/;
  const nameFreq = new Map(), codeTo = new Map(), isCode = k => /\d/.test(k);
  for (const t of trials) for (const iv of t.interventions) { const k = hubDrugKey(iv.name); if (!okKey(k)) continue; par.has(k) || par.set(k, k); const nm = iv.name.replace(/\s*\(.*\)$/, ""); nameFreq.set(nm, (nameFreq.get(nm) || 0) + 1);
    for (const o of iv.otherNames || []) { const ko = hubDrugKey(o); if (!okKey(ko) || ko.length < 4 || ko.split(" ").length > 3 || CLASSW.test(ko) || CLASSW.test(k) || isCode(k) === isCode(ko)) continue;
      const [code, gen] = isCode(k) ? [k, ko] : [ko, k]; (codeTo.get(code) || codeTo.set(code, new Set()).get(code)).add(gen); } }
  for (const [code, gens] of codeTo) if (gens.size === 1) { const g = [...gens][0]; par.has(g) || par.set(g, g); par.has(code) || par.set(code, code); union(g, code); }
  for (const a of watchAssets) { const ks = a.names.filter(k => par.has(k)); ks.slice(1).forEach(k => union(ks[0], k)); }
  const groups = new Map(); for (const k of par.keys()) { const r = find(k); (groups.get(r) || groups.set(r, []).get(r)).push(k); }
  const namesByKey = new Map(); for (const [n, c] of nameFreq) { const k = hubDrugKey(n); (namesByKey.get(k) || namesByKey.set(k, []).get(k)).push([n, c]); }
  const display = new Map(); for (const [r, ks] of groups) { const names = ks.flatMap(k => namesByKey.get(k) || []).sort((a, b) => (/\d/.test(a[0]) - /\d/.test(b[0])) || b[1] - a[1]); display.set(r, { name: names[0] ? names[0][0] : ks[0], aliases: ks }); }
  const ck = iv => { const k = hubDrugKey(iv.name); return okKey(k) && par.has(k) ? find(k) : ""; };
  const drugOwners = new Map();
  for (const t of trials) {
    if (t.sponsorClass !== "INDUSTRY") continue;
    for (const iv of t.interventions) {
      if (!/^(DRUG|BIOLOGICAL|GENETIC|COMBINATION_PRODUCT)$/.test(iv.type)) continue;
      const k = ck(iv); if (!k) continue;
      const m = drugOwners.get(k) || drugOwners.set(k, new Map()).get(k); const co = coName(t.sponsor); m.set(co, (m.get(co) || 0) + 1);
    }
  }
  const ownerOf = new Map();
  for (const [k, m] of drugOwners) { const w = display.get(k).aliases.map(watchOf).find(Boolean); const best = [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    ownerOf.set(k, w && w.company ? ([...m.keys()].find(c => hubSameCo(c, w.company)) || best[0]) : best[0]); }
  // 2. programmes = owner × drug × indication (MeSH term)
  // indication: the record's first MeSH term; trials without MeSH terms are matched to the most common MeSH term for the same condition, else keep the condition text
  const meshCount = new Map(); trials.forEach(t => { if (/MeSH/.test(t.diseaseSource) && t.diseases[0]) meshCount.set(t.diseases[0], (meshCount.get(t.diseases[0]) || 0) + 1); });
  const meshByCount = [...meshCount.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]);
  const indOf = t => { if (/MeSH/.test(t.diseaseSource) && t.diseases[0]) return t.diseases[0]; const txt = " " + t.conditions.join(" ").toLowerCase() + " ";
    const c = CTI_COND.find(([rx]) => new RegExp(rx, "i").test(txt)); const m = c && meshByCount.find(i => new RegExp(c[1], "i").test(i) && !(c[2] && new RegExp(c[2], "i").test(i))); return m || t.conditions[0] || CTI.NR; };
  const trialInd = new Map(trials.map(t => [t.nct, indOf(t)]));
  const trialPhase = t => { const p = t.phases; if (p.includes("PHASE4")) return "Approved"; if (p.includes("PHASE3")) return p.includes("PHASE2") ? "Phase 2/3" : "Phase 3"; if (p.includes("PHASE2")) return p.includes("PHASE1") ? "Phase 1/2" : "Phase 2"; if (p.includes("PHASE1") || p.includes("EARLY_PHASE1")) return "Phase 1"; return ""; };
  const progs = new Map();
  for (const t of trials) {
    const co = coName(t.sponsor), ph = trialPhase(t); if (!ph) continue;
    const ind = trialInd.get(t.nct), ta = hubTA(t) || "Not classified";
    for (const iv of t.interventions) {
      const k = ck(iv); if (!k || ownerOf.get(k) !== co) continue;
      const id = `${co}|${k}|${ind}`;
      const p = progs.get(id) || progs.set(id, { id, developer: co, drug: k, name: display.get(k).name, aliases: display.get(k).aliases, indication: ind, ta, phase: "", trials: [], active: false, lastUpdate: "", firstStart: "", type: iv.type, biomarkers: new Set() }).get(id);
      const stopped = /^(TERMINATED|WITHDRAWN)$/.test(t.status);
      if (!stopped && hubPi(ph) > hubPi(p.phase)) p.phase = ph;
      if (HUB_ACTIVE_ST.test(t.status)) p.active = true;
      p.trials.push(t.nct); t.biomarkers.forEach(b => p.biomarkers.add(b));
      if (t.lastUpdate > p.lastUpdate) p.lastUpdate = t.lastUpdate; if (t.start && (!p.firstStart || t.start < p.firstStart)) p.firstStart = t.start;
    }
  }
  const assets = [...progs.values()].map(p => { const w = p.aliases.map(watchOf).find(Boolean);
    const allStopped = !p.phase; const recent = p.lastUpdate && today - new Date(p.lastUpdate) < 3 * 365 * 864e5;
    return { ...p, phase: p.phase || trialPhaseFallback(p, trials), status: p.active ? "Active" : allStopped ? "Discontinued" : recent ? "No recruiting trial" : "No recent CT.gov activity",
      isActive: p.active || (!allStopped && recent), target: (w && w.target) || "", mechanism: (w && (w.moa || w.mechanism)) || "", modality: (w && w.modality) || ({ BIOLOGICAL: "Biological", GENETIC: "Genetic (cell / gene)", DRUG: "Drug" }[p.type] || "Drug"),
      modalitySource: w && w.modality ? "watchlist" : "CT.gov intervention type", biomarkers: [...p.biomarkers], tgts: w && w.target ? [w.target] : [...p.biomarkers], watch: !!w };
  });
  function trialPhaseFallback(p, tr) { let best = ""; for (const n of p.trials) { const t = tr.find(x => x.nct === n); const ph = t && trialPhase(t); if (ph && hubPi(ph) > hubPi(best)) best = ph; } return best; }
  const developers = [...new Set(assets.map(a => a.developer))];
  const devOf = name => developers.find(d => hubSameCo(d, name)) || (watchCos.find(w => hubSameCo(w, name)) ? developers.find(d => hubSameCo(d, watchCos.find(w => hubSameCo(w, name)))) : "") || "";
  const inds = [...new Set(assets.map(a => a.indication))];
  const indTA = new Map(assets.map(a => [a.indication, a.ta]));
  // news text → indications in the dataset (via the Ask condition patterns and direct MeSH word matches)
  const indsIn = txt => { const t = " " + String(txt || "").toLowerCase() + " "; const out = new Set();
    for (const [rx, rx2, neg] of CTI_COND) if (new RegExp(rx, "i").test(t)) inds.forEach(i => { if (new RegExp(rx2, "i").test(i) && !(neg && new RegExp(neg, "i").test(i))) out.add(i); });
    inds.forEach(i => { const w = i.toLowerCase().replace(/,.*$/, ""); if (w.length > 6 && t.includes(w)) out.add(i); }); return [...out]; };
  const assetIn = (txt, dev) => { const t = String(txt || "").toLowerCase(); return assets.filter(a => (!dev || a.developer === dev) && a.aliases.some(k => k.length > 3 && t.includes(k))).map(a => a.name)[0] || ""; };
  // 3. developments
  const devs = [], regs = [], deals = [];
  const DAY = (...ds) => (ds.map(x => String(x || "")).find(x => /^\d{4}-\d\d-\d\d/.test(x)) || "").slice(0, 10);
  for (const t of trials) {
    const co = coName(t.sponsor); if (!developers.includes(co)) continue;
    const owned = t.interventions.map(ck).filter(k => k && ownerOf.get(k) === co); if (!owned.length) continue;
    const a = assets.find(x => x.developer === co && x.drug === owned[0] && x.indication === trialInd.get(t.nct));
    if (t.start && t.startType === "ACTUAL") devs.push({ id: t.nct, date: t.start.length === 7 ? t.start + "-01" : t.start, company: co, category: "Trial initiation", asset: a ? a.name : display.get(owned[0]).name, assetRef: a, indication: trialInd.get(t.nct), ta: hubTA(t), title: t.title, url: t.url, src: "ClinicalTrials.gov" });
    if (/^(TERMINATED|WITHDRAWN|SUSPENDED)$/.test(t.status)) devs.push({ id: t.nct + "-stop", date: t.lastUpdate, company: co, category: "Trial stopped", asset: a ? a.name : display.get(owned[0]).name, assetRef: a, indication: trialInd.get(t.nct), ta: hubTA(t), title: `${ctiNice(t.status)}: ${t.title}`, url: t.url, src: "ClinicalTrials.gov (date = last update)" });
  }
  const CAT = { pivotal_readout: "Clinical data", early_data: "Clinical data", reg_decision: "Regulatory", reg_milestone: "Regulatory", biosimilar: "Regulatory", safety_action: "Regulatory", trial_stopped: "Trial stopped", timeline_shift: "Trial update", major_deal: "Deal", small_deal: "Deal" };
  const seen = new Set();
  for (const e of S.events || []) {
    if (e.relevance !== "Relevant" || e.dismissed || seen.has(e.id) || !CAT[e.guideType]) continue; seen.add(e.id);
    const bd = typeof briefData === "function" ? briefData(e) : null, date = DAY(e.eventDate, e.published, e.firstSeen); if (!date) continue;
    const names = [...new Set([...(e.companies || []), ...((bd && bd.tags.companies) || [])])].slice(0, (e.companies || []).length >= 2 ? (e.companies || []).length : 2), cos = [...new Set(names.map(devOf).filter(Boolean))];
    const txt = `${e.headline} ${((bd && bd.tags.ind) || []).join(" ")} ${(e.summary || []).join(" ")}`, ii = indsIn(txt), url = ((e.sources || [])[0] || {}).url || "";
    const base = { id: e.id, date, title: e.headline, url, src: ((e.sources || [])[0] || {}).name || "News", indications: ii, indication: ii[0] || "", ta: ii[0] ? indTA.get(ii[0]) : "", names };
    if (CAT[e.guideType] === "Deal") { const fin = bd && (bd.findings.find(f => f[0] === "Financial terms") || [])[1]; const m = hubMoney(fin || e.text && String(e.text).slice(0, 3000));
      deals.push({ ...base, companies: cos, parties: names, type: (bd && /Acquisition/i.test(bd.cat)) || /acqui|merger|to buy/i.test(e.headline) ? "Acquisition" : "Licensing / collaboration", major: e.guideType === "major_deal", terms: fin || "Not disclosed in the source", total: m ? m.total : null, upfront: m ? m.upfront : null, tas: [...new Set(ii.map(i => indTA.get(i)).filter(t => t && t !== "Not classified"))] }); continue; }
    for (const co of cos.length ? cos : [""]) {
      const r = { ...base, company: co, category: CAT[e.guideType], asset: assetIn(txt, co), approval: e.guideType === "reg_decision" && /approv|authori[sz]/i.test(e.headline) };
      if (r.category === "Regulatory") regs.push(r); else devs.push(r);
    }
  }
  const d = { trialInd, assets, developers, watchCos: watchCos.map(devOf).filter(Boolean), devs, regs, deals, inds, indTA, ds };
  S.hubCache = { key, d }; return d;
}
// days = number of days back, or "custom" = the From / To dates chosen in the Period selector (whole days; an empty end is open)
const hubInRange = (date, days) => { if (!date) return false;
  if (days === "custom") { const s = hubS(), d = String(date).slice(0, 10); return (!s.from || d >= s.from) && (!s.to || d <= s.to); }
  return Date.now() - new Date(date) <= days * 864e5 && new Date(date) <= Date.now() + 864e5; };
const hubTAs = (d, pid) => [...new Set(d.assets.filter(a => a.developer === pid && a.isActive).map(a => a.ta))];
const hubLead = (P, ind) => P.filter(a => a.indication === ind).reduce((m, a) => !m || hubPi(a.phase) > hubPi(m.phase) ? a : m, null);
const hubCompetitors = (d, pid) => { if (d.piComps) return d.piComps[pid] && d.piComps[pid].length ? d.piComps[pid] : hubRelevance(d, pid, {}).slice(0, 8).map(r => r.company);
  const conf = d.watchCos.filter(c => c !== pid); return conf.length ? conf : hubRelevance(d, pid, {}).slice(0, 8).map(r => r.company); };

/* ---------- competitor relevance (prototype formula) ---------- */
function hubRelevance(d, pid, opt) {
  const P = d.assets.filter(a => a.developer === pid && a.isActive && (!opt.ta || a.ta === opt.ta) && (!opt.ind || a.indication === opt.ind));
  const inds = opt.ind ? [opt.ind] : [...new Set(P.map(a => a.indication))];
  const pT = new Set(P.flatMap(a => a.tgts)), pM = new Set(P.map(a => a.mechanism).filter(Boolean));
  const by = new Map(); for (const a of d.assets) if (a.developer !== pid && a.isActive && inds.includes(a.indication)) (by.get(a.developer) || by.set(a.developer, []).get(a.developer)).push(a);
  return [...by.entries()].map(([cid, C]) => {
    const sI = [...new Set(C.map(a => a.indication))].filter(x => inds.includes(x)), sT = [...new Set(C.flatMap(a => a.tgts))].filter(x => pT.has(x)), sM = [...new Set(C.map(a => a.mechanism).filter(Boolean))].filter(x => pM.has(x));
    const late = C.filter(a => hubPi(a.phase) >= HUB_LATE).length, score = sI.length * 2 + sT.length * 3 + sM.length * 2 + Math.min(late, 3) + (C.length && !P.length ? 1 : 0);
    const basis = []; if (sI.length) basis.push(`${sI.length} shared indication${sI.length > 1 ? "s" : ""}`); if (sT.length) basis.push(`shared targets / biomarkers: ${sT.join(", ")}`); if (sM.length) basis.push(`shared mechanisms: ${sM.join(", ")}`); if (late) basis.push(`${late} programme${late > 1 ? "s" : ""} at Phase 3 or later`);
    return { company: cid, configured: d.watchCos.includes(cid), score, inScope: C.length, sharedInds: sI.length, sharedTargets: sT.length, late, basis: basis.join("; ") || `${C.length} programme(s) in scope indications` };
  }).sort((a, b) => b.score - a.score || a.company.localeCompare(b.company));
}
/* ---------- comparative insights (prototype rules) ---------- */
function hubInsights(d, pid, comps, P, C, days) {
  const inds = [...new Set([...P, ...C].map(a => a.indication))], out = { ahead: [], faster: [], similar: [], diff: [], threats: [], gaps: [] };
  const maxOf = arr => arr.reduce((m, a) => hubPi(a.phase) > hubPi(m.phase) ? a : m, arr[0]), sh = hubShort;
  for (const ind of inds) {
    const p = P.filter(a => a.indication === ind), c = C.filter(a => a.indication === ind); if (!p.length || !c.length) continue;
    const pm = maxOf(p), cm = maxOf(c);
    if (hubPi(pm.phase) > hubPi(cm.phase)) out.ahead.push(`In ${ind}, ${pm.name} is at ${pm.phase}; the most advanced selected competitor programme is ${cm.name} (${sh(cm.developer)}) at ${cm.phase}.`);
    if (hubPi(cm.phase) > hubPi(pm.phase)) out.faster.push(`In ${ind}, ${sh(cm.developer)}’s ${cm.name} is at ${cm.phase} versus ${pm.name} at ${pm.phase}.`);
    c.filter(a => hubPi(a.phase) >= HUB_LATE && hubPi(a.phase) >= hubPi(pm.phase)).forEach(a => out.threats.push(`${sh(a.developer)}’s ${a.name} (${a.mechanism || "mechanism not in source"}, ${a.phase}) competes in ${ind}, where ${sh(pid)}’s lead programme is at ${pm.phase}.`));
  }
  d.devs.filter(x => comps.includes(x.company) && hubInRange(x.date, days) && ["Clinical data", "Trial initiation"].includes(x.category) && P.some(a => a.indication === x.indication || (x.indications || []).includes(a.indication)))
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3).forEach(x => out.faster.push(`Recent ${x.category.toLowerCase()} record for ${sh(x.company)}${x.asset ? `’s ${x.asset}` : ""} in ${x.indication} (${x.date}).`));
  [...new Set(P.flatMap(a => a.tgts))].forEach(t => { const cos = [...new Set(C.filter(a => a.tgts.includes(t)).map(a => sh(a.developer)))]; if (cos.length) out.similar.push(`${t}: ${sh(pid)} and ${cos.join(", ")} all have programmes against this target / biomarker.`); });
  [...new Set(P.map(a => a.mechanism).filter(Boolean))].forEach(m => { if (!C.some(a => a.mechanism === m)) { const a = P.find(x => x.mechanism === m); out.diff.push(`${m} (${a.name}, ${a.indication}, ${a.phase}): no selected competitor has this mechanism in scope.`); } });
  const combos = new Map(); C.forEach(a => a.tgts.forEach(t => { const k = `${a.indication}|${t}`; (combos.get(k) || combos.set(k, new Set()).get(k)).add(a.developer); }));
  for (const [k, cos] of combos) { const [ind, t] = k.split("|"); if (cos.size >= 2 && !P.some(a => a.indication === ind && a.tgts.includes(t))) out.gaps.push(`${t} in ${ind}: ${cos.size} selected competitors (${[...cos].map(sh).join(", ")}) have programmes; ${sh(pid)} has none in this dataset.`); }
  if (!out.gaps.length) inds.forEach(ind => { const c = C.filter(a => a.indication === ind); if (c.length >= 2 && !P.some(a => a.indication === ind)) out.gaps.push(`${ind}: ${c.length} competitor programmes and no ${sh(pid)} programme in scope.`); });
  return out;
}
/* ---------- threat & opportunity radar (prototype rules T1–T6, O1–O5 on real records) ---------- */
function hubRadar(d, pid, opt) {
  const days = opt.days, comps = opt.scope === "all" ? d.developers.filter(c => c !== pid) : hubCompetitors(d, pid), isComp = c => comps.includes(c);
  const P = d.assets.filter(a => a.developer === pid && a.isActive), pInds = new Set(P.map(a => a.indication)), pTAs = hubTAs(d, pid), lead = ind => hubLead(P, ind), sh = hubShort;
  const IMP = ph => hubPi(ph) >= HUB_LATE ? "High" : hubPi(ph) >= hubPi("Phase 2") ? "Medium" : "Low";
  const threats = [], opps = [], T = (rule, r) => threats.push({ rule, priority: pid, ...r }), O = (rule, r) => opps.push({ rule, priority: pid, ...r });
  const indHit = x => [x.indication, ...(x.indications || [])].find(i => pInds.has(i));
  for (const x of d.devs) {
    if (!isComp(x.company) || !hubInRange(x.date, days)) continue; const ind = indHit(x); if (!ind) continue; const a = x.assetRef || d.assets.find(y => y.developer === x.company && y.name === x.asset), l = lead(ind);
    if (x.category === "Trial initiation") T("Competitor advances an asset in the same indication", { competitor: x.company, asset: x.asset, indication: ind, ta: d.indTA.get(ind), ev: [x], impact: a ? IMP(a.phase) : "Low", confidence: "High",
      explanation: `${sh(x.company)} started a new study of ${x.asset} in ${ind}, where ${sh(pid)}’s lead programme ${l ? `${l.name} is at ${l.phase}` : "is not in this dataset"}.` });
    if (x.category === "Clinical data") T("Competitor reports clinical results", { competitor: x.company, asset: x.asset || "Not named", indication: ind, ta: d.indTA.get(ind), ev: [x], impact: a ? IMP(a.phase) : "Medium", confidence: a && hubPi(a.phase) >= HUB_LATE ? "Medium" : "Low",
      explanation: "Clinical data reported for a competitor programme in a shared indication. Whether the results are positive, and how they compare, must be verified against the source." });
  }
  for (const x of d.regs) {
    if (!x.approval || !isComp(x.company) || !hubInRange(x.date, days)) continue; const ind = indHit(x); if (!ind) continue; const l = lead(ind);
    T("Competitor receives regulatory approval", { competitor: x.company, asset: x.asset || "Not named", indication: ind, ta: d.indTA.get(ind), ev: [x], impact: l && hubPi(l.phase) >= HUB_LATE ? "High" : "Medium", confidence: "High",
      explanation: `${x.title}. ${sh(pid)}’s most advanced programme there is ${l ? `${l.name} at ${l.phase}` : "not in this dataset"}.` });
  }
  // T4: first programme of a competitor in one of the priority company's therapeutic areas (first trial start within the period)
  for (const c of comps) for (const ta of pTAs) { const A = d.assets.filter(a => a.developer === c && a.ta === ta && a.firstStart); if (!A.length) continue; const first = A.reduce((m, a) => a.firstStart < m.firstStart ? a : m);
    if (hubInRange(first.firstStart.length === 7 ? first.firstStart + "-01" : first.firstStart, days)) T("Competitor enters a therapeutic area", { competitor: c, asset: first.name, indication: first.indication, ta, ev: [], assets: [first], impact: "Medium", confidence: "Medium",
      explanation: `${sh(c)}’s first trial in ${ta} in this dataset started ${first.firstStart}, in an area monitored for ${sh(pid)}. Earlier programmes outside the loaded scope would not be visible.` }); }
  for (const x of d.deals) { if (!hubInRange(x.date, days)) continue; const c = x.companies.find(isComp); if (!c || !(x.major || (x.total || 0) >= 1000) || !(x.tas.some(t => pTAs.includes(t)) || !x.tas.length)) continue;
    T("Competitor announces a major partnership", { competitor: c, asset: x.parties.filter(p => !hubSameCo(p, c)).join(", ") || "Not named", indication: x.indications.join(", ") || "Not stated", ta: x.tas.join(", "), ev: [x], impact: x.type === "Acquisition" || (x.total || 0) >= 1000 ? "High" : "Medium", confidence: "Medium",
      explanation: `${x.type}${x.total ? ` with stated value up to ${hubFmtM(x.total)}` : ""}. It could add capability or assets that compete with ${sh(pid)}’s programmes.` }); }
  for (const x of d.devs) { if (x.company !== pid || x.category !== "Trial stopped" || !hubInRange(x.date, days)) continue; const ind = x.indication; const rivals = d.assets.filter(a => isComp(a.developer) && a.isActive && a.indication === ind);
    T("Priority company stops a trial", { competitor: rivals[0] ? rivals[0].developer : "", asset: x.asset || "Not named", indication: ind, ta: x.ta || d.indTA.get(ind), ev: [x], impact: rivals.length >= 2 ? "High" : "Medium", confidence: x.src === "ClinicalTrials.gov (date = last update)" ? "High" : "Medium",
      explanation: `A stopped trial can reduce ${sh(pid)}’s presence in ${ind}, where monitored competitors hold ${rivals.length} active programme${rivals.length === 1 ? "" : "s"}. Check the record for the reason (it may be strategic, not safety).` }); }
  const univ = d.assets.filter(a => a.isActive);
  // O1: emerging targets / biomarkers (prototype: mechanisms) – ≥2 programmes from ≥2 companies, none beyond Phase 2, no priority programme
  const byT = new Map(); univ.filter(a => pTAs.includes(a.ta)).forEach(a => a.tgts.forEach(t => (byT.get(t) || byT.set(t, []).get(t)).push(a)));
  for (const [t, arr] of byT) { const cos = new Set(arr.map(a => a.developer)); if (arr.length >= 2 && cos.size >= 2 && arr.every(a => hubPi(a.phase) <= hubPi("Phase 2")) && !arr.some(a => a.developer === pid))
    O("Emerging target or biomarker segment", { competitor: arr[0].developer, asset: arr.map(a => a.name).slice(0, 3).join(", "), indication: [...new Set(arr.map(a => a.indication))].slice(0, 3).join(", "), ta: arr[0].ta, ev: [], assets: arr, impact: "Medium", confidence: "Low",
      explanation: `${t}: ${arr.length} programmes across ${cos.size} companies, none beyond Phase 2, and no ${sh(pid)} programme. Early enough that a fast-follower or in-licensing route may still be open.` }); }
  // O2: limited disclosed clinical competition (indications with ≥3 trials in the dataset)
  const trialsPerInd = new Map(); d.ds.trials.forEach(t => { const i = d.trialInd.get(t.nct); trialsPerInd.set(i, (trialsPerInd.get(i) || 0) + 1); });
  for (const ind of d.inds) { if (!pTAs.includes(d.indTA.get(ind)) || (trialsPerInd.get(ind) || 0) < 10) continue; const clin = univ.filter(a => a.developer !== pid && a.indication === ind), mine = P.filter(a => a.indication === ind);
    if (clin.length <= 1) O("Limited disclosed clinical competition", { competitor: clin[0] ? clin[0].developer : "", asset: mine.length ? mine.map(a => a.name).join(", ") : `No ${sh(pid)} programme`, indication: ind, ta: d.indTA.get(ind), ev: [], assets: [...clin, ...mine], impact: mine.length ? "Medium" : "Low", confidence: "Low",
      explanation: `${ind} has ${clin.length} other industry programme${clin.length === 1 ? "" : "s"} in this dataset (${trialsPerInd.get(ind)} trials in total)${mine.length ? `, and ${sh(pid)} is present.` : `, and no ${sh(pid)} programme.`} Low disclosed competition can also reflect low commercial attractiveness or a narrow dataset scope.` }); }
  // O3: potentially differentiated modality
  for (const a of P) { const same = univ.filter(b => b.developer !== a.developer && b.indication === a.indication && b.modality === a.modality), others = univ.filter(b => b.developer !== a.developer && b.indication === a.indication);
    if (!same.length && others.length >= 2) O("Potentially differentiated modality", { competitor: others[0].developer, asset: a.name, indication: a.indication, ta: a.ta, ev: [], assets: [a], impact: IMP(a.phase), confidence: "Low",
      explanation: `${a.name} is the only ${a.modality.toLowerCase()} programme (modality from ${a.modalitySource === "watchlist" ? "the watchlist" : "the CT.gov intervention type"}) among ${others.length + 1} in ${a.indication}. Differentiation needs clinical evidence on efficacy, safety or convenience.` }); }
  // O4: new external innovation (deals by other companies in the priority areas)
  for (const x of d.deals) { if (!hubInRange(x.date, days) || x.companies.includes(pid) || x.type === "Acquisition" || !x.tas.some(t => pTAs.includes(t))) continue;
    O("New external innovation", { competitor: x.companies[0] || x.parties[0] || "", asset: x.title, indication: x.indications.join(", "), ta: x.tas.join(", "), ev: [x], impact: "Low", confidence: "Low",
      explanation: `${x.parties.join(" and ")} are accessing technology externally in ${x.tas.join(", ")}. Similar platforms may be available to ${sh(pid)} through scouting.` }); }
  // O5: collaboration hypotheses – priority late programme + another company's early programme on a different target in the same indication
  for (const a of P.filter(x => hubPi(x.phase) >= HUB_LATE)) { const cand = univ.find(b => b.developer !== pid && b.indication === a.indication && hubPi(b.phase) <= hubPi("Phase 2") && !b.tgts.some(t => a.tgts.includes(t)) && !d.watchCos.includes(b.developer));
    if (cand) O("Strategic collaboration opportunity", { competitor: cand.developer, asset: `${a.name} with ${cand.name}`, indication: a.indication, ta: a.ta, ev: [], assets: [a, cand], impact: "Medium", confidence: "Low",
      explanation: `${a.name} (${a.phase}) and ${cand.name} (${sh(cand.developer)}, ${cand.phase}${cand.tgts.length ? ", " + cand.tgts.join("/") : ""}) are in the same indication with no shared target or biomarker. A combination study or regional partnership is a hypothesis to test, not a recommendation.` }); }
  const sev = { High: 3, Medium: 2, Low: 1 };
  threats.sort((a, b) => (sev[b.impact] - sev[a.impact]) || (sev[b.confidence] - sev[a.confidence]) || String(b.ev[0] && b.ev[0].date).localeCompare(String(a.ev[0] && a.ev[0].date)));
  opps.sort((a, b) => sev[b.impact] - sev[a.impact]);
  return { threats, opps, comps };
}
function hubDealSummary(ids, deals) {
  return ids.map(id => { const x = deals.filter(d => d.companies.includes(id)), disc = x.filter(d => d.total != null), ups = x.filter(d => d.upfront != null).map(d => d.upfront).sort((a, b) => a - b);
    const tas = {}; x.forEach(d => d.tas.forEach(t => tas[t] = (tas[t] || 0) + 1));
    return { Company: id, Deals: x.length, "Value stated": disc.length, "Value not stated": x.length - disc.length, "Sum of stated upfront ($m)": ups.reduce((s, v) => s + v, 0), "Sum of stated total ($m)": disc.reduce((s, d) => s + d.total, 0), "Median stated upfront ($m)": ups.length ? ups[Math.floor((ups.length - 1) / 2)] : null, "Top therapeutic area": Object.keys(tas).sort((a, b) => tas[b] - tas[a])[0] || "–", Acquisitions: x.filter(d => d.type === "Acquisition").length }; });
}


/* =============== priority companies: BMS and Boehringer Ingelheim, plus companies the team adds =============== */
const PI_PRIO_DEFAULT = ["Bristol Myers Squibb", "Boehringer Ingelheim"];
async function piPrioList(force) { if (force || !S.piPrio) { const v = await db.getMeta("pi-priority", null); S.piPrio = Array.isArray(v) && v.length ? v : PI_PRIO_DEFAULT.slice(); } return S.piPrio; }
const piDevOf = (d, name) => d.developers.find(x => hubSameCo(x, name)) || "";
const PI_HUB_TABS = ["priority", "bench", "radar"];

/* ---------- the prototype's scope: its therapeutic areas and indications, and each priority company's named competitors ----------
   The priority-company views use this scope – not the watchlist and not the indication selected at the top.
   [indication, therapeutic area, ClinicalTrials.gov condition search, rule that assigns a trial to the indication] */
const PI_IND = [
  ["NSCLC", "Oncology", '"non-small cell lung cancer"', /non[- ]?small[- ]?cell lung|\bnsclc\b/i],
  ["RCC", "Oncology", '"renal cell carcinoma"', /renal cell|\brcc\b|kidney cancer/i],
  ["Melanoma", "Oncology", "melanoma", /melanoma/i],
  ["Colorectal cancer", "Oncology", '"colorectal cancer"', /colorectal|colon (cancer|carcinoma|adenocarcinoma)|rectal (cancer|carcinoma)|\bcrc\b/i],
  ["Breast cancer", "Oncology", '"breast cancer"', /breast (cancer|neoplasm|carcinoma|tumou?r)|\btnbc\b/i],
  ["Prostate cancer", "Oncology", '"prostate cancer"', /prostat(e|ic) (cancer|neoplasm|carcinoma|adenocarcinoma)|\bm?crpc\b|\bmhspc\b/i],
  ["HCC", "Oncology", '"hepatocellular carcinoma"', /hepatocellular|\bhcc\b/i],
  ["AML", "Hematology", '"acute myeloid leukemia"', /acute myeloid|acute myelogenous|\baml\b/i],
  ["MDS", "Hematology", '"myelodysplastic syndromes"', /myelodysplastic|\bmds\b/i],
  ["Lymphoma (DLBCL)", "Hematology", '"diffuse large B-cell lymphoma"', /diffuse large b[- ]?cell|\bdlbcl\b/i],
  ["RRMM", "Multiple Myeloma", '"multiple myeloma"', null],          // myeloma trials are split by line of therapy below
  ["NDMM", "Multiple Myeloma", null, null],
  ["Heart failure", "Cardiovascular", '"heart failure"', /heart failure|\bhfr?ef\b|\bhfpef\b/i],
  ["Hypertrophic cardiomyopathy", "Cardiovascular", '"hypertrophic cardiomyopathy"', /hypertrophic cardiomyopathy|\bo?hcm\b/i],
  ["Thrombosis prevention", "Cardiovascular", "thrombosis OR thromboembolism", /thrombosis|thromboembolism|\bvte\b|\bdvt\b|stroke prevention|anticoagula/i],
  ["Lp(a) / ASCVD", "Cardiovascular", '"lipoprotein(a)" OR "atherosclerotic cardiovascular disease"', /lipoprotein\s*\(a\)|\blp\(a\)|atherosclerotic cardiovascular|\bascvd\b/i],
  ["Generalized pustular psoriasis", "Immunology", '"generalized pustular psoriasis"', /generali[sz]ed pustular psoriasis|\bgpp\b/i],
  ["Psoriasis", "Immunology", "psoriasis", /psoriasis(?! arthritis)/i],
  ["Ulcerative colitis", "Immunology", '"ulcerative colitis"', /ulcerative colitis/i],
  ["SLE", "Immunology", '"systemic lupus erythematosus"', /systemic lupus|\bsle\b/i],
  ["Schizophrenia", "Neuroscience", "schizophrenia", /schizophren/i],
  ["Alzheimer's disease", "Neuroscience", '"alzheimer disease"', /alzheimer/i],
  ["CKD", "Renal", '"chronic kidney disease"', /chronic kidney disease|\bckd\b|diabetic kidney disease|diabetic nephropathy/i],
  ["Type 2 diabetes", "Metabolic Diseases", '"type 2 diabetes"', /type 2 diabetes|type ii diabetes|\bt2dm?\b/i],
  ["Obesity", "Obesity", "obesity", /obes|overweight/i],
  ["MASH", "MASH", 'MASH OR NASH OR "steatohepatitis"', /\bmash\b|\bnash\b|steatohepatitis/i],
  ["COPD", "Respiratory", "COPD", /\bcopd\b|chronic obstructive pulmonary/i],
  ["Bronchiectasis", "Respiratory", "bronchiectasis", /bronchiectasis/i],
  ["IPF", "Fibrosis and IPF", '"idiopathic pulmonary fibrosis"', /idiopathic pulmonary fibrosis|\bipf\b/i],
  ["PPF", "Fibrosis and IPF", '"progressive pulmonary fibrosis" OR "interstitial lung disease"', /progressive (pulmonary fibrosis|fibrosing)|\bppf\b|interstitial lung disease/i]];
const PI_MM_LINE = t => { const x = `${t.title} ${t.officialTitle} ${t.conditions.join(" ")}`;
  return /relapsed|refractory|\brrmm\b|previously treated|prior (lines?|therap)/i.test(x) ? "RRMM" : /newly diagnosed|\bndmm\b|transplant[- ](eligible|ineligible)|front[- ]?line|first[- ]line|induction/i.test(x) ? "NDMM" : "Multiple myeloma – line not stated"; };
/* named competitors per priority company, from the prototype's project brief (ClinicalTrials.gov lead-sponsor names) */
const PI_COMPETITORS = {
  "Bristol Myers Squibb": ["Merck Sharp & Dohme", "Hoffmann-La Roche", "Genentech", "Janssen", "Pfizer", "AbbVie", "Gilead Sciences", "AstraZeneca", "Sanofi", "Novartis"],
  "Boehringer Ingelheim": ["Eli Lilly", "Novo Nordisk", "AstraZeneca", "Amgen", "Bayer", "Hoffmann-La Roche", "Genentech", "Novartis", "Merck Sharp & Dohme"] };
const PI_CT_NAME = n => hubSameCo(n, "Bristol Myers Squibb") ? "Bristol-Myers Squibb" : n;   // the sponsor name as ClinicalTrials.gov writes it
function piScope(prio) {
  const sponsors = [...new Set([...prio.map(PI_CT_NAME), ...prio.flatMap(p => PI_COMPETITORS[Object.keys(PI_COMPETITORS).find(k => hubSameCo(k, p))] || [])])].sort();
  return { cond: PI_IND.filter(x => x[2]).map(x => x[2]).join(" OR "), spons: sponsors.map(s => `"${s}"`).join(" OR "), studyType: "INTERVENTIONAL", statuses: [], phases: [], max: 100000, sponsors };
}
/* assign each trial to the first of the prototype's indications its conditions name (title as a fallback); trials outside them are dropped */
function piTag(ds) {
  const keep = [];
  for (const t of ds.trials) {
    let ind = null;
    for (const c of [...t.conditions, t.title || ""]) {
      if (/myeloma/i.test(c)) { ind = PI_MM_LINE(t); break; }
      const hit = PI_IND.find(x => x[3] && x[3].test(c)); if (hit) { ind = hit[0]; break; }
    }
    if (!ind) continue;
    const ta = (PI_IND.find(x => x[0] === ind) || [, "Multiple Myeloma"])[1];
    keep.push({ ...t, diseasesOrig: t.diseases, diseases: [ind], diseaseSource: "MeSH-independent: prototype indication list", tas: [ta] });
  }
  // site records are not used by these views and big-pharma trials list hundreds each (close to a million in all), so they are not kept;
  // each trial keeps its own site count and countries
  return { ...ds, trials: keep, sites: [], dropped: ds.trials.length - keep.length };
}
let PI_LOADING = null;
/* the priority-company data: loaded automatically, cached in this browser, refreshed when older than a day */
async function piReady(prio) {
  const sc = piScope(prio), key = "pi:" + CTI.scopeKey(sc) + "|" + sc.spons;
  let ds = S.piDs && S.piDs.piKey === key ? S.piDs : null;
  if (!ds) { try { const c = await ctiIdb.get("pi-dataset"); if (c && c.piKey === key) ds = c; } catch { } }
  const stale = !ds || Date.now() - new Date(ds.loadedAt) > CTI_REFRESH_H * 3600000;
  const load = () => PI_LOADING || (PI_LOADING = (async () => {
    const out = h => { const el = $("#piProg"); if (el) el.innerHTML = h; };
    try {
      const raw = await CTI.load(sc, (n, total) => out(`<div class="cti-progress"><i style="width:${total ? Math.min(100, 100 * n / total) : 10}%"></i></div>Loaded ${ctiFmt(n)}${total != null ? ` of ${ctiFmt(total)}` : ""} studies…`));
      if (!raw.trials.length) { out(`<span class="scwarn">ClinicalTrials.gov returned no studies${raw.errors.length ? " (" + esc(raw.errors[0]) + ")" : ""}.</span>`); return null; }
      const tagged = piTag(raw); tagged.piKey = key; tagged.noSites = true;
      tagged.label = `Prototype scope: ${PI_IND.length} indications in ${new Set(PI_IND.map(x => x[1])).size} therapeutic areas · ${sc.sponsors.length} companies (priority companies and their named competitors) · all interventional studies, any status`;
      try { await ctiIdb.set("pi-dataset", tagged); } catch (e) { console.warn("cache", e); }
      S.piDs = tagged; S.hubCache = null; return tagged;
    } catch (e) { out(`<span class="pill v-bad">Not loaded</span> ClinicalTrials.gov could not be reached (${esc(e.message)}). It will be tried again next time this page opens.`); return null; }
    finally { PI_LOADING = null; }
  })());
  if (ds) { S.piDs = ds; if (stale) load().then(x => { if (x && /^#\/pi360\//.test(location.hash)) render(); }); return ds; }
  $("#main").innerHTML = `<h2>Priority companies</h2><div class="card"><b>Loading ClinicalTrials.gov data for the priority companies</b><p class="small muted" style="margin:6px 0">${esc(prio.join(", "))} and their named competitors, across the ${PI_IND.length} indications of the prototype (${esc([...new Set(PI_IND.map(x => x[1]))].join(", "))}). The first load takes about a minute; after that it opens at once and refreshes itself daily.</p><div id="piProg" class="small"></div></div>`;
  return load();
}
async function piHubPage(tab) {
  ctiKillCharts(); $("#main").innerHTML = `<div class="small muted">Loading…</div>`;
  await ctiData();   // sponsor mapping and saved settings (no trial data is taken from the watchlist)
  const list = await piPrioList(), st = hubS();
  const ds = await piReady(list);
  if (!ds) return;
  const d = hubBuild(ds);
  // competitors: the prototype's named competitors for BMS and Boehringer Ingelheim; overlap-based for companies added later
  d.piComps = {}; for (const p of list) { const k = Object.keys(PI_COMPETITORS).find(x => hubSameCo(x, p)); const dev = piDevOf(d, PI_CT_NAME(p)); if (k && dev) d.piComps[dev] = [...new Set(PI_COMPETITORS[k].map(n => piDevOf(d, n)).filter(c => c && c !== dev))]; }
  d.watchCos = [...new Set(Object.values(d.piComps).flat())];
  st._prio = list.map(n => ({ name: n, dev: piDevOf(d, n), fixed: PI_PRIO_DEFAULT.some(x => hubSameCo(x, n)) }));
  if (!st.pid || !st._prio.some(p => p.dev === st.pid)) { st.pid = (st._prio.find(p => p.dev) || {}).dev || ""; st.comps = null; }
  if (!st.pid) {
    $("#main").innerHTML = `<h2>Priority companies</h2>${ctiDatasetBar(ds)}<div class="card"><b>None of the priority companies has drug programmes on ClinicalTrials.gov in the prototype's indications.</b><p class="small muted" style="margin:6px 0 0">Priority companies: ${esc(list.join(", "))}. Add another company.</p><div style="margin-top:10px"><button class="btn" id="piAdd">+ Add a company</button></div></div>`;
    $("#piAdd").onclick = () => piAddCompany(d, tab); return;
  }
  return ({ priority: piWorkspace, bench: hubBench, radar: hubRadarPage }[tab] || piWorkspace)(d, ds, st);
}
function piPicker(d, st) {
  return `<label class="cti-fl inline">Priority company<select class="in" id="hubPid" style="min-width:240px">${st._prio.map(p => `<option value="${esc(p.dev)}" ${p.dev && p.dev === st.pid ? "selected" : ""} ${p.dev ? "" : "disabled"}>${esc(p.name)}${p.dev ? "" : " – no programmes in these indications"}</option>`).join("")}</select></label>
    <label class="cti-fl inline">Period<select class="in sm" id="hubDays">${[[90, "Last 3 months"], [180, "Last 6 months"], [365, "Last 12 months"], [730, "Last 2 years"], ["custom", "Custom range…"]].map(([v, l]) => `<option value="${v}" ${String(st.days) === String(v) ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    ${st.days === "custom" ? `<label class="cti-fl inline">From<input class="in sm" type="date" id="hubFrom" value="${esc(st.from || "")}"></label><label class="cti-fl inline">To<input class="in sm" type="date" id="hubTo" value="${esc(st.to || "")}"></label>` : ""}
    <span class="flex" style="gap:6px;align-items:flex-end"><button class="btn" id="piAdd">+ Add a company</button>${st._prio.some(p => p.dev === st.pid && !p.fixed) ? '<button class="btn ghost" id="piDel">Remove from priority list</button>' : ""}</span>`;
}
function piBindPicker(st, tab) {
  $("#hubPid").onchange = e => { st.pid = e.target.value; st.comps = null; st.ta = ""; st.ind = ""; piHubPage(tab); };
  $("#hubDays").onchange = e => { const v = e.target.value; if (v === "custom" && !st.from && !st.to) { st.to = new Date().toISOString().slice(0, 10); st.from = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10); }   // starts from the last 12 months
    st.days = v === "custom" ? "custom" : +v; piHubPage(tab); };
  [["hubFrom", "from"], ["hubTo", "to"]].forEach(([id, k]) => { const el = $("#" + id); if (el) el.onchange = e => { st[k] = e.target.value; piHubPage(tab); }; });
  $("#piAdd").onclick = () => piAddCompany(S.hubCache && S.hubCache.d, tab);
  const del = $("#piDel");
  if (del) del.onclick = async () => {
    const p = st._prio.find(x => x.dev === st.pid); if (!p || !confirm(`Remove ${p.name} from the priority companies? Its data is not deleted.`)) return;
    const list = (await piPrioList(true)).filter(n => n !== p.name); await db.setMeta("pi-priority", list); S.piPrio = list; st.pid = ""; piHubPage(tab);
  };
}
// Add a company: any company name; its ClinicalTrials.gov trials in the prototype's indications are then loaded automatically
function piAddCompany(d, tab) {
  if (!d) return;
  const have = (S.piPrio || []).map(n => piDevOf(d, n)), ranked = hubRankDevs(d).filter(c => !have.includes(c));
  const watch = d.watchCos.filter(c => ranked.includes(c));   // the named competitors already in the data
  const m = modalShell("tags", `<div class="cim-title">Add a priority company</div>`,
    `<p class="small muted" style="margin-top:0">Type the company’s name as ClinicalTrials.gov writes the lead sponsor (for example “Amgen” or “Takeda”). Its trials in the prototype’s ${PI_IND.length} indications are loaded automatically.</p>
    <div class="form"><label>Company</label><input class="in" id="piCo" list="piCoList" placeholder="Start typing a company name" autocomplete="off">
      <datalist id="piCoList">${[...watch, ...ranked.filter(c => !watch.includes(c))].slice(0, 400).map(c => `<option value="${esc(c)}">`).join("")}</datalist>
      <label></label><div class="small muted">${watch.length ? `Named competitors already loaded: ${esc(watch.slice(0, 12).map(hubShort).join(", "))}${watch.length > 12 ? "…" : ""}` : ""}</div>
      <label></label><div class="flex"><button class="btn primary" id="piCoSave">Add</button><span id="piCoMsg" class="small"></span></div></div>`, "");
  const root = m.querySelector ? m : document;
  root.querySelector("#piCo").focus();
  root.querySelector("#piCoSave").onclick = async () => {
    const v = root.querySelector("#piCo").value.trim(), dev = d.developers.find(c => c.toLowerCase() === v.toLowerCase()) || piDevOf(d, v), msg = root.querySelector("#piCoMsg");
    if (!v) { msg.innerHTML = '<span class="scwarn">Type or pick a company.</span>'; return; }
    const name = dev || v, list = await piPrioList(true);
    if (list.some(n => hubSameCo(n, name))) { msg.textContent = "Already a priority company."; return; }
    if (!dev) {   // not in the loaded data yet: check ClinicalTrials.gov before adding
      msg.textContent = "Checking ClinicalTrials.gov…";
      try { const u = new URL("https://clinicaltrials.gov/api/v2/studies"); u.searchParams.set("query.spons", `"${name}"`); u.searchParams.set("query.cond", piScope([]).cond); u.searchParams.set("filter.advanced", "AREA[StudyType]INTERVENTIONAL"); u.searchParams.set("countTotal", "true"); u.searchParams.set("pageSize", "1");
        const j = await (await fetch(u)).json(); if (!j.totalCount) { msg.innerHTML = `<span class="scwarn">ClinicalTrials.gov has no interventional trials sponsored by “${esc(name)}” in these indications. Check the spelling of the sponsor name.</span>`; return; }
        msg.textContent = `${ctiFmt(j.totalCount)} trials found – adding and loading them…`;
      } catch (e) { msg.innerHTML = `<span class="scwarn">ClinicalTrials.gov could not be reached (${esc(e.message)}).</span>`; return; }
    }
    const next = [...list, name]; await db.setMeta("pi-priority", next); S.piPrio = next; hubS().pid = ""; hubS().comps = null; closePops(); piHubPage(tab);
  };
}

/* =============== priority company workspace (only what the Intelligence 360° company page does not show) =============== */
async function piWorkspace(d, ds, st) {
  const pid = st.pid, A = d.assets.filter(a => a.developer === pid), act = A.filter(a => a.isActive), comps = hubCompetitors(d, pid), myInds = new Set(act.map(a => a.indication));
  const prof = (st._prio.find(p => p.dev === pid) || {}).name || pid;
  // 1. therapeutic-area landscape: own programmes, phase mix and the competitors in the same indications
  const taRows = hubTAs(d, pid).map(ta => {
    const a = act.filter(x => x.ta === ta), inds = [...new Set(a.map(x => x.indication))], rivals = d.assets.filter(x => x.developer !== pid && x.isActive && inds.includes(x.indication));
    return { ta, a, n: a.length, late: a.filter(x => hubPi(x.phase) >= HUB_LATE).length, inds, compCos: new Set(rivals.map(x => x.developer)).size, compAs: rivals.length,
      devs: [...d.devs, ...d.regs].filter(x => x.company === pid && x.ta === ta && hubInRange(x.date, st.days)).length,
      indRows: inds.map(ind => { const ai = a.filter(x => x.indication === ind), ri = rivals.filter(x => x.indication === ind), lead = ai.reduce((m, x) => !m || hubPi(x.phase) > hubPi(m.phase) ? x : m, null);
        return { ind, a: ai, n: ai.length, late: ai.filter(x => hubPi(x.phase) >= HUB_LATE).length, lead, compCos: new Set(ri.map(x => x.developer)).size, compAs: ri.length, compLate: ri.filter(x => hubPi(x.phase) >= HUB_LATE).length,
          devs: [...d.devs, ...d.regs].filter(x => x.company === pid && [x.indication, ...(x.indications || [])].includes(ind) && hubInRange(x.date, st.days)).length }; }).sort((p, q) => q.n - p.n || q.compAs - p.compAs) };
  }).sort((a, b) => b.n - a.n);
  // 2. activity signal by therapeutic area (prototype rule: 2 × Phase 3+ + 2 × deals + trial starts + news developments, last 12 months)
  const sig = hubTAs(d, pid).map(ta => {
    const a = act.filter(x => x.ta === ta), lt = a.filter(x => hubPi(x.phase) >= HUB_LATE).length, dl = d.deals.filter(x => x.companies.includes(pid) && x.tas.includes(ta) && hubInRange(x.date, 365)).length,
      starts = d.devs.filter(x => x.company === pid && x.ta === ta && x.category === "Trial initiation" && hubInRange(x.date, 365)).length,
      news = [...d.devs, ...d.regs].filter(x => x.company === pid && x.ta === ta && x.category !== "Trial initiation" && hubInRange(x.date, 365)).length;
    return { ta, assets: a.length, late: lt, deals: dl, starts, news, score: lt * 2 + dl * 2 + starts + news };
  }).sort((a, b) => b.score - a.score);
  const max = Math.max(1, ...sig.map(r => r.score)); sig.forEach(r => r.signal = r.score >= max * .66 ? "Strong" : r.score >= max * .33 ? "Moderate" : "Limited");
  // 3. competitor activity in shared indications (developments, approvals, deals by the competitors)
  const hit = x => [x.indication, ...(x.indications || [])].find(i => myInds.has(i));
  const compAct = [...d.devs, ...d.regs].filter(x => comps.includes(x.company) && hubInRange(x.date, st.days) && hit(x)).map(x => ({ ...x, ind: hit(x) }))
    .concat(d.deals.filter(x => x.companies.some(c => comps.includes(c)) && hubInRange(x.date, st.days) && hit(x)).map(x => ({ ...x, company: x.companies.find(c => comps.includes(c)), category: x.type, ind: hit(x) })))
    .sort((a, b) => b.date.localeCompare(a.date));
  // 4. upcoming milestones: primary completion dates in the next 18 months of the company's own active trials, as registered on CT.gov
  const today = new Date().toISOString().slice(0, 10), until = new Date(Date.now() + 548 * 864e5).toISOString().slice(0, 10);
  const byNct = new Map(ds.trials.map(t => [t.nct, t])), miles = [];
  for (const a of act) for (const n of a.trials) {
    const t = byNct.get(n); if (!t || !t.pcd || /^(TERMINATED|WITHDRAWN|COMPLETED)$/.test(t.status)) continue; const k = t.pcd.length === 7 ? t.pcd + "-01" : t.pcd;
    if (k >= today && k <= until && !miles.some(m => m.nct === n)) miles.push({ nct: n, date: t.pcd, type: t.pcdType, asset: a.name, ind: a.indication, phase: t.phase || a.phase, title: t.title, status: t.status });
  }
  miles.sort((a, b) => a.date.localeCompare(b.date));
  const phaseMix = arr => { const n = arr.length || 1; return `<div class="pi-mix">${HUB_PH.map((p, i) => { const c = arr.filter(a => a.phase === p).length; return c ? `<span style="width:${c / n * 100}%;background:var(--pi-ph${i})" title="${esc(p)}: ${c}"></span>` : ""; }).join("")}</div>`; };
  $("#main").innerHTML = `<h2>Priority companies</h2><p class="lead">Strategic view of the priority companies: where they are active, how much is moving, what competitors are doing in the same indications and what is coming up. Pipeline, trials, deals, news and the timeline are on the company's Intelligence 360° page.</p>${ctiDatasetBar(ds)}
    <div class="card"><div class="flex" style="gap:10px;flex-wrap:wrap;align-items:flex-end">${piPicker(d, st)}</div>
      <div class="small" style="margin-top:8px"><a href="#/pi360/main/company:${encodeURIComponent(prof)}">Open ${esc(hubShort(prof))} in Intelligence 360° (overview, pipeline, trials, deals, news, timeline)</a> · <a href="#/pi360/bench">Benchmark against competitors</a> · <a href="#/pi360/radar">Threats & opportunities</a></div></div>
    <div class="sctiles cti-kpis" style="margin-top:12px">${[["Active programmes", act.length], ["Phase 3 or later", act.filter(a => hubPi(a.phase) >= HUB_LATE).length], ["Indications", myInds.size], ["Therapeutic areas", taRows.length], ["Competitor actions (period)", compAct.length], ["Milestones (next 18 months)", miles.length]].map(([l, v]) => `<div class="stile"><div class="sv">${ctiFmt(v)}</div><div class="sl">${l}</div></div>`).join("")}</div>
    <div class="card" style="margin-top:12px"><div class="flex"><h3 class="cti-h" style="margin:0">Therapeutic-area landscape</h3><button class="btn sm right" id="piTaX">Export</button></div><p class="small muted" style="margin:4px 0 8px">Own active programmes per area and indication with their phase mix and lead programme; competitor counts cover every other industry sponsor with an active programme in the same indication.</p>
      <div class="tablewrap" style="max-height:460px"><table class="qtable small"><tr><th>Therapeutic area / indication</th><th>Programmes</th><th>Phase mix</th><th>Phase 3 or later</th><th>Lead programme</th><th>Developments (period)</th><th>Competitor companies</th><th>Competitor programmes (Ph3+)</th></tr>
      ${taRows.map(r => `<tr class="pi-tarow"><td><b>${esc(r.ta)}</b></td><td><b>${r.n}</b></td><td style="min-width:140px">${phaseMix(r.a)}</td><td><b>${r.late}</b></td><td class="small muted">${r.inds.length} indication${r.inds.length === 1 ? "" : "s"}</td><td><b>${r.devs}</b></td><td><b>${r.compCos}</b></td><td><b>${r.compAs}</b></td></tr>`
        + r.indRows.map(x => `<tr><td style="padding-left:22px">${esc(x.ind)}</td><td>${x.n}</td><td>${phaseMix(x.a)}</td><td>${x.late}</td><td>${x.lead ? `<b>${esc(x.lead.name)}</b> ${hubPhaseBadge(x.lead.phase)}` : "–"}</td><td>${x.devs}</td><td>${x.compCos}</td><td>${x.compAs} (${x.compLate})</td></tr>`).join("")).join("") || '<tr><td colspan="8">No active programmes.</td></tr>'}</table></div>
      <div class="pi-legend small muted">${HUB_PH.map((p, i) => `<span><i style="background:var(--pi-ph${i})"></i>${esc(p)}</span>`).join("")}</div></div>
    <div class="cti-grid2"><div class="card"><h3 class="cti-h">Activity signal by therapeutic area</h3><p class="small muted" style="margin:0 0 6px">Score = 2 × Phase 3-or-later programmes + 2 × deals + trial starts + news developments, last 12 months. Strong ≥ 66% of the top score, Moderate ≥ 33%. A signal of attention, not a statement of strategy; management-stated priorities are not inferred.</p>
      <table class="qtable small"><tr><th>Therapeutic area</th><th>Signal</th><th>Score</th><th>Programmes</th><th>Ph3+</th><th>Deals</th><th>Trial starts</th><th>News</th></tr>${sig.map(r => `<tr><td>${esc(r.ta)}</td><td><span class="pill ${r.signal === "Strong" ? "v-ok" : ""}">${r.signal}</span></td><td><b>${r.score}</b></td><td>${r.assets}</td><td>${r.late}</td><td>${r.deals}</td><td>${r.starts}</td><td>${r.news}</td></tr>`).join("") || '<tr><td colspan="8">No activity.</td></tr>'}</table></div>
      <div class="card"><div class="flex"><h3 class="cti-h" style="margin:0">Upcoming milestones</h3><button class="btn sm right" id="piMsX">Export</button></div><p class="small muted" style="margin:4px 0 8px">Primary completion dates in the next 18 months of ${esc(hubShort(pid))}'s own active trials, as registered on ClinicalTrials.gov (anticipated dates can move).</p>
      <div class="tablewrap" style="max-height:360px"><table class="qtable small"><tr><th>Primary completion</th><th>Programme</th><th>Indication</th><th>Trial</th></tr>${miles.slice(0, 80).map(m => `<tr><td class="nowrap">${esc(m.date)}<div class="muted">${esc(ctiNice(m.type || ""))}</div></td><td><b>${esc(m.asset)}</b><div class="muted">${esc(m.phase)}</div></td><td>${esc(m.ind)}</td><td>${ctiLink(m.nct)}<div class="muted">${esc(String(m.title || "").slice(0, 90))}</div></td></tr>`).join("") || '<tr><td colspan="4">No primary completion dates in the next 18 months.</td></tr>'}</table></div></div></div>
    <div class="card" style="margin-top:12px"><div class="flex"><h3 class="cti-h" style="margin:0">Competitor activity in shared indications</h3><button class="btn sm right" id="piCaX">Export</button></div><p class="small muted" style="margin:4px 0 8px">Trial starts and stops (ClinicalTrials.gov), clinical data, regulatory news and deals of the monitored competitors (${esc(comps.slice(0, 8).map(hubShort).join(", "))}${comps.length > 8 ? "…" : ""}) in indications where ${esc(hubShort(pid))} has an active programme.</p>
      <div class="tablewrap" style="max-height:420px"><table class="qtable small"><tr><th>Date</th><th>Competitor</th><th>Type</th><th>Development</th><th>Indication</th><th>Source</th></tr>${compAct.slice(0, 200).map(x => `<tr><td class="nowrap">${esc(x.date)}</td><td>${esc(hubShort(x.company))}</td><td>${esc(x.category)}</td><td>${esc(x.title)}</td><td>${esc(x.ind)}</td><td>${hubEvLink(x)}</td></tr>`).join("") || '<tr><td colspan="6">No competitor activity in this period.</td></tr>'}</table></div></div>`;
  piBindPicker(st, "priority");
  $("#piTaX").onclick = () => ctiExport(taRows.flatMap(r => r.indRows.map(x => ({ Company: pid, "Therapeutic area": r.ta, Indication: x.ind, Programmes: x.n, "Phase 3 or later": x.late, "Lead programme": x.lead ? x.lead.name : "", "Lead phase": x.lead ? x.lead.phase : "", "Developments (period)": x.devs, "Competitor companies": x.compCos, "Competitor programmes": x.compAs, "Competitor programmes Ph3+": x.compLate }))), "therapeutic-area-landscape", "xlsx");
  $("#piMsX").onclick = () => ctiExport(miles.map(m => ({ "Primary completion": m.date, "Date type": m.type, Programme: m.asset, Indication: m.ind, Phase: m.phase, Trial: m.nct, Title: m.title, Status: m.status })), "upcoming-milestones", "xlsx");
  $("#piCaX").onclick = () => ctiExport(compAct.map(x => ({ Date: x.date, Competitor: x.company, Type: x.category, Development: x.title, Indication: x.ind, Source: x.url || x.src })), "competitor-activity", "xlsx");
}
const hubRankDevs = d => { const n = new Map(); d.assets.forEach(a => a.isActive && n.set(a.developer, (n.get(a.developer) || 0) + 1)); return [...n.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]); };
const hubPhaseBadge = p => `<span class="hub-ph" style="--w:${Math.max(1, hubPi(p) + 1) / HUB_PH.length * 100}%">${esc(p || "–")}</span>`;
const hubEvLink = x => x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(/^NCT/.test(x.id) ? x.id.replace(/-stop$/, "") : x.src)}</a>` : esc(x.src || "");

/* =============== competitor benchmarking =============== */
// line of treatment as the trial titles state it (never guessed; "Not stated" otherwise)
const HUB_LOT = [[/\b(adjuvant|post-?operative)\b/i, "Adjuvant"], [/\b(neo-?adjuvant|peri-?operative|pre-?operative)\b/i, "Neoadjuvant / perioperative"], [/\bmaintenance\b/i, "Maintenance"],
  [/\b(first[- ]line|1st[- ]line|1L|front[- ]?line|treatment[- ]na[iï]ve|previously untreated|untreated)\b/i, "First line"], [/\b(second[- ]line|2L|third[- ]line|later[- ]line|previously treated|pretreated|relapsed|refractory|progress(ed|ion) (on|after))\b/i, "Second line or later"]];
const hubLot = (a, byNct) => { const out = new Set(); for (const n of a.trials) { const t = byNct.get(n); if (!t) continue; const txt = `${t.title || ""} ${t.officialTitle || ""}`; HUB_LOT.forEach(([rx, l]) => { if (rx.test(txt)) out.add(l); }); } return ["First line", "Second line or later", "Maintenance", "Neoadjuvant / perioperative", "Adjuvant"].filter(l => out.has(l)).join("; ") || "Not stated"; };   // fixed order
const HUB_MINPH = [["0", "All phases", 0], ["1", "Phase 1 or later", 1], ["3", "Phase 2 or later", 3], ["5", "Phase 3 or later", 5], ["6", "Filed or approved", 6]];
async function hubBench(d, ds, st) {
  const pid = st.pid, minIdx = (HUB_MINPH.find(x => x[0] === (st.minPh || "0")) || HUB_MINPH[0])[2], okPh = a => hubPi(a.phase) >= minIdx, okAct = a => st.disc || a.isActive;
  const relAll = hubRelevance(d, pid, { ta: st.ta, ind: st.ind }), rel = st.onlyWatch ? relAll.filter(r => r.configured) : relAll;
  if (!st.comps) st.comps = rel.filter(r => r.configured).slice(0, 5).map(r => r.company).concat(rel.slice(0, 5).map(r => r.company)).filter((c, i, a) => a.indexOf(c) === i).slice(0, 5);
  const comps = st.comps.filter(c => d.developers.includes(c));
  const P = d.assets.filter(a => a.developer === pid && okAct(a) && okPh(a) && (!st.ta || a.ta === st.ta) && (!st.ind || a.indication === st.ind));
  const inds = st.ind ? [st.ind] : [...new Set(d.assets.filter(a => a.developer === pid && a.isActive && (!st.ta || a.ta === st.ta)).map(a => a.indication))];
  const C = d.assets.filter(a => comps.includes(a.developer) && okAct(a) && okPh(a) && inds.includes(a.indication));
  const ALL = [...P, ...C], ins = hubInsights(d, pid, comps, P, C, st.days), cos = [pid, ...comps], byNct = new Map(ds.trials.map(t => [t.nct, t]));
  const showInds = inds.map(i => ({ i, n: ALL.filter(a => a.indication === i).length })).filter(x => x.n).sort((a, b) => b.n - a.n).slice(0, 30).map(x => x.i);
  const best = (co, ind) => ALL.filter(a => a.developer === co && a.indication === ind).reduce((m, a) => !m || hubPi(a.phase) > hubPi(m.phase) ? a : m, null);
  const CLIN = a => hubPi(a.phase) >= hubPi("Phase 1") && hubPi(a.phase) <= hubPi("Filed");
  const today = new Date().toISOString().slice(0, 10), evs = [...d.devs, ...d.regs];
  const latestDev = a => evs.filter(x => x.company === a.developer && hubInRange(x.date, st.days) && ((x.asset && x.asset === a.name) || (x.assetRef && x.assetRef === a))).sort((u, v) => v.date.localeCompare(u.date))[0];
  const regOf = a => d.regs.filter(x => x.company === a.developer && x.asset === a.name).sort((u, v) => v.date.localeCompare(u.date))[0];
  const nextMs = a => a.trials.map(n => byNct.get(n)).filter(t => t && t.pcd && (t.pcd.length === 7 ? t.pcd + "-01" : t.pcd) >= today && !/^(TERMINATED|WITHDRAWN|COMPLETED)$/.test(t.status)).sort((u, v) => u.pcd.localeCompare(v.pcd))[0];
  // positioning summary: one row per company in scope
  const sum = cos.map(c => { const a = ALL.filter(x => x.developer === c), top = a.reduce((m, x) => !m || hubPi(x.phase) > hubPi(m.phase) ? x : m, null);
    return { c, a, n: a.length, clin: a.filter(CLIN).length, late: a.filter(x => hubPi(x.phase) >= HUB_LATE).length, top, tg: new Set(a.flatMap(x => x.tgts)).size, mech: new Set(a.map(x => x.mechanism).filter(Boolean)).size,
      act: evs.filter(x => x.company === c && hubInRange(x.date, st.days) && [x.indication, ...(x.indications || [])].some(i => inds.includes(i))).length }; });
  const rows = ALL.slice().sort((a, b) => (a.developer === pid ? 0 : 1) - (b.developer === pid ? 0 : 1) || a.developer.localeCompare(b.developer) || hubPi(b.phase) - hubPi(a.phase));
  const mix = arr => { const n = arr.length || 1; return `<div class="pi-mix">${HUB_PH.map((p, i) => { const k = arr.filter(a => a.phase === p).length; return k ? `<span style="width:${k / n * 100}%;background:var(--pi-ph${i})" title="${esc(p)}: ${k}"></span>` : ""; }).join("")}</div>`; };
  const scope = `${hubShort(pid)} versus ${comps.length ? comps.map(hubShort).join(", ") : "no competitors selected"} · scope: ${st.ind || st.ta || "all indications of " + hubShort(pid)}${minIdx ? " · " + HUB_MINPH.find(x => x[2] === minIdx)[1].toLowerCase() : ""}${st.disc ? " · discontinued included" : ""} · ${ALL.length} programmes`;
  $("#main").innerHTML = `<h2>Competitor benchmarking</h2><p class="lead">The priority company against the competitors that overlap most with its pipeline, indication by indication. A programme is one drug in one indication; programmes come from ClinicalTrials.gov across the prototype’s indications. Counts describe the data; they do not rank companies.</p>${ctiDatasetBar(ds)}
    <div class="card"><div class="flex" style="gap:10px;flex-wrap:wrap;align-items:flex-end">${piPicker(d, st)}<label class="cti-fl inline">Therapeutic area<select class="in sm" id="hubTa"><option value="">All</option>${hubTAs(d, pid).map(t => `<option ${t === st.ta ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label>
      <label class="cti-fl inline">Indication<select class="in sm" id="hubInd" style="max-width:260px"><option value="">All</option>${[...new Set(d.assets.filter(a => a.developer === pid && a.isActive && (!st.ta || a.ta === st.ta)).map(a => a.indication))].sort().map(i => `<option ${i === st.ind ? "selected" : ""}>${esc(i)}</option>`).join("")}</select></label>
      <label class="cti-fl inline">Development phase<select class="in sm" id="hubMinPh">${HUB_MINPH.map(([v, l]) => `<option value="${v}" ${(st.minPh || "0") === v ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
      <div class="cti-fl" style="margin-top:10px">Competitors (relevance score; up to 8)<div class="hub-chips">${rel.slice(0, 16).map(r => `<button class="chipbtn ${comps.includes(r.company) ? "on" : ""}" data-cmp="${esc(r.company)}" title="${esc(r.basis)}">${esc(hubShort(r.company))} <b>${r.score}</b>${r.configured ? "" : " +"}</button>`).join("") || '<span class="small muted">No competitor programmes in these indications.</span>'}</div>
      <div class="flex small" style="gap:12px;margin-top:6px;flex-wrap:wrap;align-items:center"><a href="#" id="hubTop5">Top 5 by relevance</a><a href="#" id="hubClear">Clear</a><label><input type="checkbox" id="hubOnlyW" ${st.onlyWatch ? "checked" : ""}> Only companies on the watchlists</label><label><input type="checkbox" id="hubDisc" ${st.disc ? "checked" : ""}> Include discontinued programmes</label><a href="#" id="hubWhy">How relevance is scored</a><span class="muted">+ = not on a watchlist, added by overlap</span></div></div></div>
    <div class="card" style="margin-top:12px"><div class="flex"><h3 class="cti-h" style="margin:0">Positioning summary</h3><button class="btn sm right" id="hubSumX">Export</button></div><p class="small muted" style="margin:4px 0 8px">${esc(scope)}</p>
      <div class="tablewrap"><table class="qtable small"><tr><th>Company</th><th>Programmes in scope</th><th>Clinical stage</th><th>Phase 3 or later</th><th>Most advanced</th><th>Phase mix</th><th>Distinct targets / biomarkers</th><th>Distinct mechanisms</th><th>Developments in period</th></tr>
      ${sum.map(r => `<tr${r.c === pid ? ' class="pi-tarow"' : ""}><td><b>${esc(hubShort(r.c))}</b>${r.c === pid ? ' <span class="muted">(priority)</span>' : ""}</td><td>${r.n}</td><td>${r.clin}</td><td>${r.late}</td><td>${r.top ? `${hubPhaseBadge(r.top.phase)}<div class="small">${esc(r.top.name)}</div>` : '<span class="muted">None</span>'}</td><td style="min-width:130px">${r.n ? mix(r.a) : ""}</td><td>${r.tg}</td><td>${r.mech || '<span class="muted">–</span>'}</td><td>${r.act}</td></tr>`).join("")}</table></div>
      <div class="pi-legend small muted">${HUB_PH.map((p, i) => `<span><i style="background:var(--pi-ph${i})"></i>${esc(p)}</span>`).join("")}</div></div>
    <div class="card" style="margin-top:12px"><div class="flex"><h3 class="cti-h" style="margin:0">Indication by indication – most advanced programme</h3><button class="btn sm right" id="hubIndX">Export</button></div><div class="tablewrap" style="max-height:480px;margin-top:8px"><table class="qtable small hub-cmp"><tr><th>Indication</th>${cos.map(c => `<th>${esc(hubShort(c))}${c === pid ? " <span class='muted'>(priority)</span>" : ""}</th>`).join("")}</tr>
      ${showInds.map(i => `<tr><td>${esc(i)}<div class="small muted">${ALL.filter(a => a.indication === i).length} programmes</div></td>${cos.map(c => { const a = best(c, i), n = ALL.filter(x => x.developer === c && x.indication === i).length; return `<td>${a ? `${hubPhaseBadge(a.phase)}<div class="small">${esc(a.name)}${n > 1 ? ` <span class="muted">+${n - 1}</span>` : ""}</div>` : '<span class="muted">–</span>'}</td>`; }).join("")}</tr>`).join("") || `<tr><td colspan="${cos.length + 1}">No programmes in scope.</td></tr>`}</table></div></div>
    <div class="card" style="margin-top:12px"><div class="flex"><h3 class="cti-h" style="margin:0">Comparison table</h3><button class="btn sm right" id="hubCmpX">Export</button></div><p class="small muted" style="margin:4px 0 8px">Every programme in scope. Target and mechanism come from the watchlists, otherwise biomarkers named in the trial record; line of treatment as the trial titles state it; developments and regulatory status from the monitor's news; milestone = next primary completion date on ClinicalTrials.gov.</p>
      <div class="tablewrap" style="max-height:520px"><table class="qtable small"><tr><th>Company</th><th>Programme</th><th>Target / biomarker</th><th>Mechanism of action</th><th>Modality</th><th>Indication</th><th>Line of treatment</th><th>Development phase</th><th>Trials</th><th>Latest development (period)</th><th>Regulatory status</th><th>Next milestone</th></tr>
      ${rows.slice(0, 400).map(a => { const x = latestDev(a), r = regOf(a), m = nextMs(a); return `<tr${a.developer === pid ? ' class="pi-tarow"' : ""}><td>${esc(hubShort(a.developer))}</td><td><b>${esc(a.name)}</b>${a.isActive ? "" : `<div class="small muted">${esc(a.status)}</div>`}</td><td>${esc(a.tgts.join(", ") || "Not in source")}</td><td>${esc(a.mechanism || "Not in source")}</td><td class="small">${esc(a.modality)}</td><td>${esc(a.indication)}</td><td class="small">${esc(hubLot(a, byNct))}</td><td>${hubPhaseBadge(a.phase)}</td><td class="small">${a.trials.slice(0, 3).map(ctiLink).join("<br>")}${a.trials.length > 3 ? `<div class="muted">+${a.trials.length - 3}</div>` : ""}</td>
        <td class="small">${x ? `<span class="muted">${esc(x.date)}</span> ${esc(x.category)}: ${esc(x.title)}` : '<span class="muted">None in period</span>'}</td><td class="small">${r ? `${esc(r.date)} – ${esc(r.title)}` : '<span class="muted">Not in the monitor\'s news</span>'}</td><td class="small">${m ? `Primary completion ${esc(m.pcd)} <span class="muted">(${esc(ctiNice(m.pcdType || ""))})</span><div>${ctiLink(m.nct)}</div>` : '<span class="muted">None registered</span>'}</td></tr>`; }).join("") || '<tr><td colspan="12">No programmes in scope.</td></tr>'}</table></div>${rows.length > 400 ? `<div class="small muted">First 400 of ${rows.length}; the export has all.</div>` : ""}</div>
    <div class="cti-grid2"><div class="card"><h3 class="cti-h">Programmes by development phase</h3>${ctiCanvas("hubBPh", 280)}</div>
      <div class="card"><h3 class="cti-h">Programmes by target / biomarker</h3>${ctiCanvas("hubBTg", 280)}</div>
      <div class="card"><h3 class="cti-h">Pipeline distribution by modality</h3>${ctiCanvas("hubBMod", 280)}</div>
      <div class="card"><h3 class="cti-h">Clinical-stage programmes by indication</h3><p class="small muted" style="margin:0 0 4px">Phase 1 to Filed</p>${ctiCanvas("hubBInd", 280)}</div></div>
    <div class="card" style="margin-top:12px"><h3 class="cti-h">Comparative insights <span class="small muted">· transparent rules over the selected records, not a language model; each statement needs analyst review</span></h3>${[["ahead", "Where the priority company is ahead"], ["faster", "Where competitors are progressing faster"], ["similar", "Similarities in pipeline strategy"], ["diff", "Differentiated mechanisms"], ["threats", "Potential competitive threats"], ["gaps", "Potential pipeline gaps"]]
        .map(([k, l]) => `<div class="hub-ins"><b>${l}</b>${ins[k].length ? `<ul class="small">${ins[k].slice(0, 5).map(t => `<li>${esc(t)}</li>`).join("")}</ul>${ins[k].length > 5 ? `<div class="small muted">And ${ins[k].length - 5} more.</div>` : ""}` : `<div class="small muted">${k === "diff" ? "No mechanism data – add mechanism of action to the watchlist assets in Monitoring Setup." : "No pattern found for this selection."}</div>`}</div>`).join("")}</div>
    <div class="card" style="margin-top:12px"><div class="flex"><h3 class="cti-h" style="margin:0">Competitor relevance</h3><button class="btn sm right" id="hubRelX">Export</button></div><div class="tablewrap" style="max-height:360px;margin-top:8px"><table class="qtable small"><tr><th>Company</th><th>Monitoring list</th><th>Score</th><th>Programmes in scope</th><th>Shared indications</th><th>Shared targets / biomarkers</th><th>Phase 3+</th><th>Basis</th></tr>${rel.slice(0, 40).map(r => `<tr><td>${esc(r.company)}</td><td>${r.configured ? "Watchlist" : '<span class="muted">Added by overlap</span>'}</td><td><b>${r.score}</b></td><td>${r.inScope}</td><td>${r.sharedInds}</td><td>${r.sharedTargets}</td><td>${r.late}</td><td class="small">${esc(r.basis)}</td></tr>`).join("") || '<tr><td colspan="8">No overlapping companies.</td></tr>'}</table></div></div>`;
  piBindPicker(st, "bench");
  const re = () => piHubPage("bench");
  $("#hubTa").onchange = e => { st.ta = e.target.value; st.ind = ""; st.comps = null; re(); }; $("#hubInd").onchange = e => { st.ind = e.target.value; st.comps = null; re(); };
  $("#hubMinPh").onchange = e => { st.minPh = e.target.value; re(); };
  $("#hubOnlyW").onchange = e => { st.onlyWatch = e.target.checked; st.comps = null; re(); }; $("#hubDisc").onchange = e => { st.disc = e.target.checked; re(); };
  $$("[data-cmp]").forEach(b => b.onclick = () => { const c = b.dataset.cmp; st.comps = comps.includes(c) ? comps.filter(x => x !== c) : comps.length >= 8 ? comps : [...comps, c]; re(); });
  $("#hubTop5").onclick = e => { e.preventDefault(); st.comps = rel.slice(0, 5).map(r => r.company); re(); };
  $("#hubClear").onclick = e => { e.preventDefault(); st.comps = []; re(); };
  $("#hubWhy").onclick = e => { e.preventDefault(); modalShell("tags", "<div class='cim-title'>How relevance is scored</div>", `<p class="small">For each company with active programmes in the priority company's indications (in the selected area / indication):</p><p><b>score = 2 × shared indications + 3 × shared targets + 2 × shared mechanisms + min(Phase 3-or-later programmes, 3) + 1 if the company has programmes where the priority company has none</b></p><ul class="small"><li>Targets come from watchlist assets (Monitoring Setup); for other programmes the biomarkers named in the CT.gov record (EGFR, KRAS G12C, HER2…) are used instead.</li><li>Mechanisms come only from watchlist assets.</li><li>Companies marked + are not on a watchlist but overlap in this scope.</li></ul>`, ""); };
  const xAsset = a => { const x = latestDev(a), r = regOf(a), m = nextMs(a); return { Company: a.developer, Programme: a.name, "Target / biomarker": a.tgts.join("; "), Mechanism: a.mechanism || "Not in source", Modality: a.modality, Indication: a.indication, "Line of treatment": hubLot(a, byNct), Phase: a.phase, Status: a.status, Trials: a.trials.join("; "), "Latest development": x ? `${x.date} ${x.category}: ${x.title}` : "", "Regulatory status": r ? `${r.date} ${r.title}` : "", "Next milestone": m ? `Primary completion ${m.pcd} (${m.pcdType || ""}) ${m.nct}` : "" }; };
  $("#hubCmpX").onclick = () => ctiExport(rows.map(xAsset), "competitor-benchmarking", "xlsx");
  $("#hubSumX").onclick = () => ctiExport(sum.map(r => ({ Company: r.c, "Programmes in scope": r.n, "Clinical stage": r.clin, "Phase 3 or later": r.late, "Most advanced": r.top ? `${r.top.name} (${r.top.phase})` : "", "Distinct targets / biomarkers": r.tg, "Distinct mechanisms": r.mech, "Developments in period": r.act })), "benchmark-summary", "xlsx");
  $("#hubIndX").onclick = () => ctiExport(showInds.map(i => Object.fromEntries([["Indication", i], ...cos.map(c => { const a = best(c, i); return [hubShort(c), a ? `${a.name} (${a.phase})` : ""]; })])), "benchmark-by-indication", "xlsx");
  $("#hubRelX").onclick = () => ctiExport(rel.map(r => ({ Company: r.company, "Monitoring list": r.configured ? "Watchlist" : "Added by overlap", Score: r.score, "Programmes in scope": r.inScope, "Shared indications": r.sharedInds, "Shared targets / biomarkers": r.sharedTargets, "Phase 3+": r.late, Basis: r.basis })), "competitor-relevance", "xlsx");
  const labels = cos.map(hubShort), phs = HUB_PH.filter(p => ALL.some(a => a.phase === p));
  await ctiChart($("#hubBPh"), "stacked", labels, phs.map(p => ({ label: p, data: cos.map(c => ALL.filter(a => a.developer === c && a.phase === p).length) })));
  const tgC = {}; ALL.forEach(a => a.tgts.forEach(t => tgC[t] = (tgC[t] || 0) + 1)); const tgs = Object.keys(tgC).sort((a, b) => tgC[b] - tgC[a]).slice(0, 10);
  await ctiChart($("#hubBTg"), "hbar", tgs.length ? tgs : ["Not in source"], cos.map(c => ({ label: hubShort(c), data: (tgs.length ? tgs : ["x"]).map(t => ALL.filter(a => a.developer === c && a.tgts.includes(t)).length) })));
  const mods = [...new Set(ALL.map(a => a.modality))].sort();
  await ctiChart($("#hubBMod"), "stacked", labels, mods.map(m => ({ label: m, data: cos.map(c => ALL.filter(a => a.developer === c && a.modality === m).length) })));
  const clin = ALL.filter(CLIN), cinds = [...new Set(clin.map(a => a.indication))].sort((a, b) => clin.filter(x => x.indication === b).length - clin.filter(x => x.indication === a).length).slice(0, 12);
  await ctiChart($("#hubBInd"), "bar", cinds, cos.map(c => ({ label: hubShort(c), data: cinds.map(i => clin.filter(a => a.developer === c && a.indication === i).length) })));
}


/* =============== threat & opportunity radar =============== */
const HUB_RULES = ["Competitor advances an asset in the same indication", "Competitor reports clinical results", "Competitor receives regulatory approval", "Competitor enters a therapeutic area", "Competitor announces a major partnership", "Priority company stops a trial", "Emerging target or biomarker segment", "Limited disclosed clinical competition", "Potentially differentiated modality", "New external innovation", "Strategic collaboration opportunity"];
async function hubRadarPage(d, ds, st) {
  const R = hubRadar(d, st.pid, { days: st.days, scope: st.scope }), keep = x => (!st.conf || x.confidence === st.conf) && (!st.rule || x.rule === st.rule) && (!st.ta || String(x.ta).includes(st.ta));
  const T = R.threats.filter(keep), O = R.opps.filter(keep);
  const card = (x, k) => `<article class="card hub-card ${k}"><div class="flex" style="gap:6px;flex-wrap:wrap"><b>${esc(x.rule)}</b><span class="right flex" style="gap:4px"><span class="pill ${x.impact === "High" ? "v-bad" : x.impact === "Medium" ? "v-warn" : ""}">Impact: ${x.impact}</span><span class="pill">Confidence: ${x.confidence}</span></span></div>
      <div class="hub-meta small"><div><span>Competitor</span>${esc(x.competitor ? hubShort(x.competitor) : "Not applicable")}</div><div><span>Asset</span>${esc(x.asset || "–")}</div><div><span>Indication</span>${esc(x.indication || "–")}</div><div><span>Therapeutic area</span>${esc(x.ta || "–")}</div></div>
      <div class="hub-layer small"><b>Evidence</b> <span class="muted">· record</span><div>${x.ev.length ? x.ev.map(e => `${esc(e.date)} – ${esc(e.title)} (${hubEvLink(e)})`).join("<br>") : x.assets && x.assets.length ? x.assets.slice(0, 4).map(a => `${esc(a.name)} (${esc(hubShort(a.developer))}, ${esc(a.phase)}): ${a.trials.slice(0, 2).map(ctiLink).join(", ")}`).join("<br>") : '<span class="muted">Pattern across records.</span>'}</div></div>
      <div class="hub-layer small"><b>Explanation</b> <span class="muted">· ${k === "t" ? "rule's interpretation" : "hypothesis to test"}</span><div>${esc(x.explanation)}</div></div>
      <div class="hub-layer small"><b>Potential impact</b><div>${esc(k === "t" ? { High: "Could change competitive positioning in this indication within the next development cycle.", Medium: "Worth tracking; could affect positioning if the asset progresses.", Low: "Early signal; monitor for progression." }[x.impact] : { High: "Could open a meaningful position if validated.", Medium: "Could support pipeline or partnering strategy if validated.", Low: "Exploratory; validate before acting." }[x.impact])}</div></div></article>`;
  $("#main").innerHTML = `<h2>Threats & opportunities</h2><p class="lead">Fixed rules scan the CT.gov programmes and the monitor's news. Each card separates the evidence record from the rule's interpretation or hypothesis. Event rules use the selected period.</p>${ctiDatasetBar(ds)}
    <div class="card"><div class="flex" style="gap:10px;flex-wrap:wrap;align-items:flex-end">${piPicker(d, st)}<label class="cti-fl inline">Competitor scope<select class="in sm" id="hubScope"><option value="configured" ${st.scope !== "all" ? "selected" : ""}>Watchlist (or top 8 by relevance)</option><option value="all" ${st.scope === "all" ? "selected" : ""}>Any company with overlap</option></select></label>
      <label class="cti-fl inline">Therapeutic area<select class="in sm" id="hubTa"><option value="">All</option>${hubTAs(d, st.pid).map(t => `<option ${t === st.ta ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label><label class="cti-fl inline">Rule<select class="in sm" id="hubRule" style="max-width:260px"><option value="">Any rule</option>${HUB_RULES.map(r => `<option ${r === st.rule ? "selected" : ""}>${esc(r)}</option>`).join("")}</select></label>
      <label class="cti-fl inline">Confidence<select class="in sm" id="hubConf"><option value="">Any</option>${["High", "Medium", "Low"].map(c => `<option ${c === st.conf ? "selected" : ""}>${c}</option>`).join("")}</select></label></div>
      <div class="small muted" style="margin-top:6px">Competitors considered: ${esc(R.comps.slice(0, 10).map(hubShort).join(", "))}${R.comps.length > 10 ? ` and ${R.comps.length - 10} more` : ""}.</div></div>
    <div class="flex" style="margin:14px 0 6px"><h3 class="cti-h" style="margin:0">Competitive threats <span class="small muted">· ${T.length} flagged for ${esc(hubShort(st.pid))}; confidence reflects the evidence type, not verified truth</span></h3><button class="btn sm right" id="hubTX">Export</button></div>
    <div class="hub-cards">${T.slice(0, st.lim.t).map(x => card(x, "t")).join("") || '<div class="small muted">No threats match these filters.</div>'}</div>${T.length > st.lim.t ? `<button class="btn sm" id="hubTM">Show more</button>` : ""}
    <div class="flex" style="margin:18px 0 6px"><h3 class="cti-h" style="margin:0">Potential opportunities <span class="small muted">· ${O.length} hypotheses; each needs commercial and scientific validation</span></h3><button class="btn sm right" id="hubOX">Export</button></div>
    <div class="hub-cards">${O.slice(0, st.lim.o).map(x => card(x, "o")).join("") || '<div class="small muted">No opportunities match these filters.</div>'}</div>${O.length > st.lim.o ? `<button class="btn sm" id="hubOM">Show more</button>` : ""}`;
  piBindPicker(st, "radar");
  const set = (id, k) => { $("#" + id).onchange = e => { st[k] = e.target.value; st.lim = { t: 12, o: 12 }; piHubPage("radar"); }; };
  set("hubScope", "scope"); set("hubTa", "ta"); set("hubRule", "rule"); set("hubConf", "conf");
  $("#hubTM") && ($("#hubTM").onclick = () => { st.lim.t += 12; piHubPage("radar"); }); $("#hubOM") && ($("#hubOM").onclick = () => { st.lim.o += 12; piHubPage("radar"); });
  const row = (x, cls) => ({ Rule: x.rule, "Priority company": x.priority, Competitor: x.competitor, Asset: x.asset, Indication: x.indication, "Therapeutic area": x.ta, Evidence: x.ev.map(e => `${e.date} ${e.title} ${e.url || ""}`).join(" | ") || (x.assets || []).map(a => `${a.name}: ${a.trials.slice(0, 3).join(", ")}`).join(" | "), Explanation: x.explanation, Impact: x.impact, Confidence: x.confidence, "Explanation class": cls });
  $("#hubTX").onclick = () => ctiExport(T.map(x => row(x, "Rule-based interpretation")), "threats-" + hubShort(st.pid).replace(/\W+/g, "-"), "xlsx");
  $("#hubOX").onclick = () => ctiExport(O.map(x => row(x, "Hypothesis")), "opportunities-" + hubShort(st.pid).replace(/\W+/g, "-"), "xlsx");
}

