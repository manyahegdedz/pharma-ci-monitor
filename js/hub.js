/* =====================================================================
   COMPANY HUB – strategic company intelligence on real data
   Logic follows the "Strategic Company Intelligence Hub" prototype (competitor relevance, comparative
   insights, activity signal, threat & opportunity radar, deal comparison, report), but every record is real:
     programmes      ← Trials Intelligence dataset (ClinicalTrials.gov): lead sponsor × drug × indication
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
const hubInRange = (date, days) => !!date && Date.now() - new Date(date) <= days * 864e5 && new Date(date) <= Date.now() + 864e5;
const hubTAs = (d, pid) => [...new Set(d.assets.filter(a => a.developer === pid && a.isActive).map(a => a.ta))];
const hubLead = (P, ind) => P.filter(a => a.indication === ind).reduce((m, a) => !m || hubPi(a.phase) > hubPi(m.phase) ? a : m, null);
const hubCompetitors = (d, pid) => { const conf = d.watchCos.filter(c => c !== pid); return conf.length ? conf : hubRelevance(d, pid, {}).slice(0, 8).map(r => r.company); };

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

/* =============== page router =============== */
async function hubPage(tab) {
  ctiKillCharts(); $("#main").innerHTML = `<div class="small muted">Loading…</div>`;
  const ds = await ctiData(), st = hubS();
  if (!ds) {
    const inds = [...new Set((S.profiles || []).filter(p => !p.archived).flatMap(p => (p.indications || []).map(i => String(i.name).replace(/\s*\(.*\)$/, ""))))].slice(0, 8);
    $("#main").innerHTML = `<h2>Company Hub</h2><p class="lead">Company-level intelligence – pipeline, competitor benchmarking, threats and opportunities, deals – built from ClinicalTrials.gov and the monitor's own news.</p>
      <div class="card"><h3 style="margin-top:0">Load a ClinicalTrials.gov dataset first</h3><p class="small muted">The hub reads company pipelines from the Trials Intelligence dataset. For your watchlist, load every interventional trial (any status) for its indications${inds.length ? ": " + esc(inds.join(", ")) : ""}.</p>
      <div class="flex" style="gap:8px;flex-wrap:wrap"><button class="btn primary" id="hubLoad" ${inds.length ? "" : "disabled"}>Load trials for my watchlist indications</button><a class="btn" href="#/cti/data">Choose another dataset…</a></div><div id="ctiProg" class="small" style="margin-top:8px"></div></div>`;
    const b = $("#hubLoad"); if (b) b.onclick = () => ctiRunLoad({ cond: inds.map(i => `"${i}"`).join(" OR "), studyType: "INTERVENTIONAL", statuses: [], phases: [], max: 15000 }, $("#ctiProg"), () => hubPage(tab));
    return;
  }
  const d = hubBuild(ds);
  if (!d.developers.length) { $("#main").innerHTML = `<h2>Company Hub</h2>${ctiDatasetBar(ds)}<div class="card">No industry-sponsored drug programmes in this dataset. Load a broader scope in Trials Intelligence › Data & Methodology.</div>`; return; }
  if (!st.pid || !d.developers.includes(st.pid)) st.pid = d.watchCos[0] || hubRankDevs(d)[0];
  const fn = { overview: hubOverview, bench: hubBench, radar: hubRadarPage, deals: hubDeals, report: hubReport }[tab] || hubOverview;
  return fn(d, ds, st);
}
const hubRankDevs = d => { const n = new Map(); d.assets.forEach(a => a.isActive && n.set(a.developer, (n.get(a.developer) || 0) + 1)); return [...n.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]); };
function hubPicker(d, st) {
  const ranked = hubRankDevs(d), wl = d.watchCos.filter(c => ranked.includes(c));
  return `<label class="cti-fl inline">Priority company<select class="in" id="hubPid" style="min-width:260px">${wl.length ? `<optgroup label="Watchlist companies">${wl.map(c => `<option ${c === st.pid ? "selected" : ""}>${esc(c)}</option>`).join("")}</optgroup>` : ""}<optgroup label="Industry sponsors by active programmes">${ranked.filter(c => !wl.includes(c)).slice(0, 300).map(c => `<option ${c === st.pid ? "selected" : ""}>${esc(c)}</option>`).join("")}</optgroup></select></label>
    <label class="cti-fl inline">Period<select class="in sm" id="hubDays">${[[90, "Last 3 months"], [180, "Last 6 months"], [365, "Last 12 months"], [730, "Last 2 years"]].map(([v, l]) => `<option value="${v}" ${+st.days === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>`;
}
function hubBindPicker(st, tab) { $("#hubPid").onchange = e => { st.pid = e.target.value; st.comps = null; st.ta = ""; st.ind = ""; hubPage(tab); }; $("#hubDays").onchange = e => { st.days = +e.target.value; hubPage(tab); }; }
const hubPhaseBadge = p => `<span class="hub-ph" style="--w:${Math.max(1, hubPi(p) + 1) / HUB_PH.length * 100}%">${esc(p || "–")}</span>`;
const hubEvLink = x => x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(/^NCT/.test(x.id) ? x.id.replace(/-stop$/, "") : x.src)}</a>` : esc(x.src || "");

/* =============== 1. Overview (company workspace) =============== */
async function hubOverview(d, ds, st) {
  const pid = st.pid, A = d.assets.filter(a => a.developer === pid), act = A.filter(a => a.isActive), late = act.filter(a => hubPi(a.phase) >= HUB_LATE);
  const devs = [...d.devs, ...d.regs].filter(x => x.company === pid && hubInRange(x.date, st.days)).sort((a, b) => b.date.localeCompare(a.date)), deals = d.deals.filter(x => x.companies.includes(pid) && hubInRange(x.date, st.days));
  // activity signal by therapeutic area (prototype: 2×late + 2×deals + moves + developments, last 12 months)
  const rows = hubTAs(d, pid).map(ta => { const a = act.filter(x => x.ta === ta), lt = a.filter(x => hubPi(x.phase) >= HUB_LATE).length, dl = d.deals.filter(x => x.companies.includes(pid) && x.tas.includes(ta) && hubInRange(x.date, 365)).length,
    starts = d.devs.filter(x => x.company === pid && x.ta === ta && x.category === "Trial initiation" && hubInRange(x.date, 365)).length, news = [...d.devs, ...d.regs].filter(x => x.company === pid && x.ta === ta && x.category !== "Trial initiation" && hubInRange(x.date, 365)).length;
    return { ta, assets: a.length, late: lt, deals: dl, moves: starts, devs: news, score: lt * 2 + dl * 2 + starts + news }; }).sort((a, b) => b.score - a.score);
  const max = Math.max(1, ...rows.map(r => r.score)); rows.forEach(r => r.signal = r.score >= max * .66 ? "Strong" : r.score >= max * .33 ? "Moderate" : "Limited");
  const byInd = new Map(); act.forEach(a => (byInd.get(a.indication) || byInd.set(a.indication, []).get(a.indication)).push(a));
  const indRows = [...byInd.entries()].map(([ind, arr]) => ({ ind, ta: arr[0].ta, lead: arr.reduce((m, a) => hubPi(a.phase) > hubPi(m.phase) ? a : m), n: arr.length, arr })).sort((a, b) => hubPi(b.lead.phase) - hubPi(a.lead.phase) || b.n - a.n);
  $("#main").innerHTML = `<h2>Company Hub</h2><p class="lead">One company's pipeline, activity and deals, from ClinicalTrials.gov and the monitor's news. Pick any industry sponsor in the loaded dataset.</p>${ctiDatasetBar(ds)}
    <div class="card"><div class="flex" style="gap:10px;flex-wrap:wrap;align-items:flex-end">${hubPicker(d, st)}</div></div>
    <div class="sctiles cti-kpis" style="margin-top:12px">${[["Active programmes", act.length], ["Phase 3 or later", late.length], ["Indications", byInd.size], ["Therapeutic areas", rows.length], ["Developments (period)", devs.length], ["Deals (period)", deals.length]].map(([l, v]) => `<div class="stile"><div class="sv">${ctiFmt(v)}</div><div class="sl">${l}</div></div>`).join("")}</div>
    <div class="cti-grid2"><div class="card"><h3 class="cti-h">Pipeline by indication</h3><p class="small muted" style="margin:0 0 8px">A programme = one drug in one indication (MeSH term); phase = the highest phase among its trials that were not terminated or withdrawn.</p>
      <div class="tablewrap" style="max-height:440px"><table class="qtable small"><tr><th>Indication</th><th>Lead programme</th><th>Phase</th><th>Programmes</th></tr>${indRows.slice(0, 80).map(r => `<tr><td>${esc(r.ind)}<div class="muted">${esc(r.ta)}</div></td><td><b>${esc(r.lead.name)}</b>${r.lead.tgts.length ? `<div class="muted">${esc(r.lead.tgts.join(", "))}</div>` : ""}</td><td>${hubPhaseBadge(r.lead.phase)}</td><td>${r.n}</td></tr>`).join("") || '<tr><td colspan="4">No active programmes.</td></tr>'}</table></div></div>
      <div class="card"><h3 class="cti-h">Programmes by phase</h3>${ctiCanvas("hubPh", 220)}<h3 class="cti-h" style="margin-top:14px">Activity signal by therapeutic area</h3><p class="small muted" style="margin:0 0 6px">Score = 2 × Phase 3-or-later programmes + 2 × deals + trial starts + news developments, last 12 months. Strong ≥ 66% of the top score, Moderate ≥ 33%. A signal of attention, not a statement of strategy.</p>
      <table class="qtable small"><tr><th>Therapeutic area</th><th>Programmes</th><th>Ph3+</th><th>Deals</th><th>Trial starts</th><th>News</th><th>Score</th><th>Signal</th></tr>${rows.map(r => `<tr><td>${esc(r.ta)}</td><td>${r.assets}</td><td>${r.late}</td><td>${r.deals}</td><td>${r.moves}</td><td>${r.devs}</td><td><b>${r.score}</b></td><td><span class="pill ${r.signal === "Strong" ? "v-ok" : ""}">${r.signal}</span></td></tr>`).join("")}</table></div></div>
    <div class="card" style="margin-top:12px"><div class="flex"><h3 class="cti-h" style="margin:0">Recent developments</h3><button class="btn sm right" id="hubDevX">Export</button></div><div class="tablewrap" style="max-height:380px;margin-top:8px"><table class="qtable small"><tr><th>Date</th><th>Type</th><th>Development</th><th>Programme</th><th>Indication</th><th>Source</th></tr>${devs.slice(0, 150).map(x => `<tr><td class="nowrap">${esc(x.date)}</td><td>${esc(x.category)}</td><td>${esc(x.title)}</td><td>${esc(x.asset || "–")}</td><td>${esc(x.indication || "–")}</td><td>${hubEvLink(x)}</td></tr>`).join("") || '<tr><td colspan="6">No developments in this period.</td></tr>'}</table></div></div>
    <div class="card" style="margin-top:12px"><h3 class="cti-h">All programmes</h3><div class="tablewrap" style="max-height:380px"><table class="qtable small"><tr><th>Programme</th><th>Indication</th><th>Phase</th><th>Status</th><th>Target / biomarker</th><th>Mechanism</th><th>Modality</th><th>Trials</th></tr>${A.sort((a, b) => hubPi(b.phase) - hubPi(a.phase)).slice(0, 300).map(a => `<tr><td><b>${esc(a.name)}</b></td><td>${esc(a.indication)}</td><td>${hubPhaseBadge(a.phase)}</td><td class="small">${esc(a.status)}</td><td>${esc(a.tgts.join(", ") || "Not in source")}</td><td>${esc(a.mechanism || "Not in source")}</td><td class="small">${esc(a.modality)}</td><td class="small">${a.trials.slice(0, 3).map(ctiLink).join(", ")}${a.trials.length > 3 ? ` +${a.trials.length - 3}` : ""}</td></tr>`).join("")}</table></div><button class="btn sm" id="hubAX" style="margin-top:8px">Export programmes</button></div>`;
  hubBindPicker(st, "overview");
  $("#hubDevX").onclick = () => ctiExport(devs.map(x => ({ Date: x.date, Type: x.category, Development: x.title, Programme: x.asset, Indication: x.indication, Source: x.url || x.src })), "company-hub-developments", "xlsx");
  $("#hubAX").onclick = () => ctiExport(A.map(hubAssetRow), "company-hub-programmes", "xlsx");
  const ph = HUB_PH.filter(p => act.some(a => a.phase === p)); await ctiChart($("#hubPh"), "bar", ph, [{ label: "Active programmes", data: ph.map(p => act.filter(a => a.phase === p).length) }]);
}
const hubAssetRow = a => ({ Company: a.developer, Programme: a.name, Indication: a.indication, "Therapeutic area": a.ta, Phase: a.phase, Status: a.status, "Target / biomarker": a.tgts.join("; "), "Target source": a.watch && a.target ? "Watchlist" : a.tgts.length ? "Biomarker named in CT.gov record" : "", Mechanism: a.mechanism || "Not in source", Modality: a.modality, "Modality source": a.modalitySource, Trials: a.trials.join("; "), "Last update": a.lastUpdate });

/* =============== 2. Competitor benchmarking =============== */
async function hubBench(d, ds, st) {
  const pid = st.pid, rel = hubRelevance(d, pid, { ta: st.ta, ind: st.ind });
  if (!st.comps) st.comps = rel.filter(r => r.configured).slice(0, 5).map(r => r.company).concat(rel.slice(0, 5).map(r => r.company)).filter((c, i, a) => a.indexOf(c) === i).slice(0, 5);
  const comps = st.comps.filter(c => d.developers.includes(c));
  const P = d.assets.filter(a => a.developer === pid && a.isActive && (!st.ta || a.ta === st.ta) && (!st.ind || a.indication === st.ind));
  const inds = st.ind ? [st.ind] : [...new Set(P.map(a => a.indication))];
  const C = d.assets.filter(a => comps.includes(a.developer) && a.isActive && inds.includes(a.indication));
  const ins = hubInsights(d, pid, comps, P, C, st.days), cos = [pid, ...comps];
  const showInds = inds.map(i => ({ i, n: [...P, ...C].filter(a => a.indication === i).length })).sort((a, b) => b.n - a.n).slice(0, 25).map(x => x.i);
  const best = (co, ind) => [...P, ...C].filter(a => a.developer === co && a.indication === ind).reduce((m, a) => !m || hubPi(a.phase) > hubPi(m.phase) ? a : m, null);
  $("#main").innerHTML = `<h2>Competitor benchmarking</h2><p class="lead">Competitors are chosen by pipeline overlap with the priority company and recalculated for each area and indication.</p>${ctiDatasetBar(ds)}
    <div class="card"><div class="flex" style="gap:10px;flex-wrap:wrap;align-items:flex-end">${hubPicker(d, st)}<label class="cti-fl inline">Therapeutic area<select class="in sm" id="hubTa"><option value="">All</option>${hubTAs(d, pid).map(t => `<option ${t === st.ta ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label>
      <label class="cti-fl inline">Indication<select class="in sm" id="hubInd" style="max-width:260px"><option value="">All</option>${[...new Set(d.assets.filter(a => a.developer === pid && a.isActive && (!st.ta || a.ta === st.ta)).map(a => a.indication))].sort().map(i => `<option ${i === st.ind ? "selected" : ""}>${esc(i)}</option>`).join("")}</select></label></div>
      <div class="cti-fl" style="margin-top:10px">Competitors (relevance score; up to 8)<div class="hub-chips">${rel.slice(0, 16).map(r => `<button class="chipbtn ${comps.includes(r.company) ? "on" : ""}" data-cmp="${esc(r.company)}">${esc(hubShort(r.company))} <b>${r.score}</b></button>`).join("") || '<span class="small muted">No competitor programmes in these indications.</span>'}</div>
      <div class="flex small" style="gap:10px;margin-top:6px"><a href="#" id="hubTop5">Top 5 by relevance</a><a href="#" id="hubWhy">How relevance is scored</a></div></div></div>
    <div class="card" style="margin-top:12px"><h3 class="cti-h">Most advanced programme per indication</h3><div class="tablewrap" style="max-height:480px"><table class="qtable small hub-cmp"><tr><th>Indication</th>${cos.map(c => `<th>${esc(hubShort(c))}${c === pid ? " <span class='muted'>(priority)</span>" : ""}</th>`).join("")}</tr>
      ${showInds.map(i => `<tr><td>${esc(i)}</td>${cos.map(c => { const a = best(c, i); return `<td>${a ? `${hubPhaseBadge(a.phase)}<div class="small">${esc(a.name)}</div>` : '<span class="muted">–</span>'}</td>`; }).join("")}</tr>`).join("") || `<tr><td colspan="${cos.length + 1}">No programmes in scope.</td></tr>`}</table></div></div>
    <div class="cti-grid2"><div class="card"><h3 class="cti-h">Active programmes by phase</h3>${ctiCanvas("hubBPh", 280)}</div>
      <div class="card"><h3 class="cti-h">Comparative insights <span class="small muted">· rule-based reading of the records</span></h3>${[["ahead", "Where the priority company is ahead"], ["faster", "Where competitors are progressing faster"], ["similar", "Similarities in pipeline strategy"], ["diff", "Differentiated mechanisms"], ["threats", "Potential competitive threats"], ["gaps", "Potential pipeline gaps"]]
        .map(([k, l]) => `<div class="hub-ins"><b>${l}</b>${ins[k].length ? `<ul class="small">${ins[k].slice(0, 5).map(t => `<li>${esc(t)}</li>`).join("")}</ul>${ins[k].length > 5 ? `<div class="small muted">And ${ins[k].length - 5} more.</div>` : ""}` : `<div class="small muted">${k === "diff" ? "No mechanism data – add mechanism of action to the watchlist assets in Monitoring Setup." : "No pattern found for this selection."}</div>`}</div>`).join("")}</div></div>
    <div class="card" style="margin-top:12px"><div class="flex"><h3 class="cti-h" style="margin:0">Competitor relevance</h3><button class="btn sm right" id="hubRelX">Export</button></div><div class="tablewrap" style="max-height:360px;margin-top:8px"><table class="qtable small"><tr><th>Company</th><th>Monitoring list</th><th>Score</th><th>Programmes in scope</th><th>Shared indications</th><th>Shared targets / biomarkers</th><th>Phase 3+</th><th>Basis</th></tr>${rel.slice(0, 40).map(r => `<tr><td>${esc(r.company)}</td><td>${r.configured ? "Watchlist" : '<span class="muted">Added by overlap</span>'}</td><td><b>${r.score}</b></td><td>${r.inScope}</td><td>${r.sharedInds}</td><td>${r.sharedTargets}</td><td>${r.late}</td><td>${esc(r.basis)}</td></tr>`).join("")}</table></div></div>`;
  hubBindPicker(st, "bench");
  $("#hubTa").onchange = e => { st.ta = e.target.value; st.ind = ""; st.comps = null; hubPage("bench"); }; $("#hubInd").onchange = e => { st.ind = e.target.value; st.comps = null; hubPage("bench"); };
  $$("[data-cmp]").forEach(b => b.onclick = () => { const c = b.dataset.cmp; st.comps = comps.includes(c) ? comps.filter(x => x !== c) : comps.length >= 8 ? comps : [...comps, c]; hubPage("bench"); });
  $("#hubTop5").onclick = e => { e.preventDefault(); st.comps = rel.slice(0, 5).map(r => r.company); hubPage("bench"); };
  $("#hubWhy").onclick = e => { e.preventDefault(); modalShell("tags", "<div class='cim-title'>How relevance is scored</div>", `<p class="small">For each company with active programmes in the priority company's indications (in the selected area / indication):</p><p><b>score = 2 × shared indications + 3 × shared targets + 2 × shared mechanisms + min(Phase 3-or-later programmes, 3) + 1 if the company has programmes where the priority company has none</b></p><ul class="small"><li>Targets come from watchlist assets (Monitoring Setup); for other programmes the biomarkers named in the CT.gov record (EGFR, KRAS G12C, HER2…) are used instead.</li><li>Mechanisms come only from watchlist assets – CT.gov does not record them.</li><li>A drug belongs to the industry lead sponsor with the most trials of it, so comparator and combination drugs are not credited to the trial sponsor.</li></ul>`, ""); };
  $("#hubRelX").onclick = () => ctiExport(rel.map(r => ({ Company: r.company, "Monitoring list": r.configured ? "Watchlist" : "Added by overlap", Score: r.score, "Programmes in scope": r.inScope, "Shared indications": r.sharedInds, "Shared targets / biomarkers": r.sharedTargets, "Phase 3+": r.late, Basis: r.basis })), "competitor-relevance", "xlsx");
  const phs = HUB_PH.filter(p => [...P, ...C].some(a => a.phase === p));
  await ctiChart($("#hubBPh"), "stacked", cos.map(hubShort), phs.map(p => ({ label: p, data: cos.map(c => [...P, ...C].filter(a => a.developer === c && a.phase === p).length) })));
}

/* =============== 3. Threat & opportunity radar =============== */
const HUB_RULES = ["Competitor advances an asset in the same indication", "Competitor reports clinical results", "Competitor receives regulatory approval", "Competitor enters a therapeutic area", "Competitor announces a major partnership", "Priority company stops a trial", "Emerging target or biomarker segment", "Limited disclosed clinical competition", "Potentially differentiated modality", "New external innovation", "Strategic collaboration opportunity"];
async function hubRadarPage(d, ds, st) {
  const R = hubRadar(d, st.pid, { days: st.days, scope: st.scope }), keep = x => (!st.conf || x.confidence === st.conf) && (!st.rule || x.rule === st.rule) && (!st.ta || String(x.ta).includes(st.ta));
  const T = R.threats.filter(keep), O = R.opps.filter(keep);
  const card = (x, k) => `<article class="card hub-card ${k}"><div class="flex" style="gap:6px;flex-wrap:wrap"><b>${esc(x.rule)}</b><span class="right flex" style="gap:4px"><span class="pill ${x.impact === "High" ? "v-bad" : x.impact === "Medium" ? "v-warn" : ""}">Impact: ${x.impact}</span><span class="pill">Confidence: ${x.confidence}</span></span></div>
      <div class="hub-meta small"><div><span>Competitor</span>${esc(x.competitor ? hubShort(x.competitor) : "Not applicable")}</div><div><span>Asset</span>${esc(x.asset || "–")}</div><div><span>Indication</span>${esc(x.indication || "–")}</div><div><span>Therapeutic area</span>${esc(x.ta || "–")}</div></div>
      <div class="hub-layer small"><b>Evidence</b> <span class="muted">· record</span><div>${x.ev.length ? x.ev.map(e => `${esc(e.date)} – ${esc(e.title)} (${hubEvLink(e)})`).join("<br>") : x.assets && x.assets.length ? x.assets.slice(0, 4).map(a => `${esc(a.name)} (${esc(hubShort(a.developer))}, ${esc(a.phase)}): ${a.trials.slice(0, 2).map(ctiLink).join(", ")}`).join("<br>") : '<span class="muted">Pattern across records.</span>'}</div></div>
      <div class="hub-layer small"><b>Explanation</b> <span class="muted">· ${k === "t" ? "rule's interpretation" : "hypothesis to test"}</span><div>${esc(x.explanation)}</div></div>
      <div class="hub-layer small"><b>Potential impact</b><div>${esc(k === "t" ? { High: "Could change competitive positioning in this indication within the next development cycle.", Medium: "Worth tracking; could affect positioning if the asset progresses.", Low: "Early signal; monitor for progression." }[x.impact] : { High: "Could open a meaningful position if validated.", Medium: "Could support pipeline or partnering strategy if validated.", Low: "Exploratory; validate before acting." }[x.impact])}</div></div></article>`;
  $("#main").innerHTML = `<h2>Threat & opportunity radar</h2><p class="lead">Fixed rules scan the CT.gov programmes and the monitor's news. Each card separates the evidence record from the rule's interpretation or hypothesis. Event rules use the selected period.</p>${ctiDatasetBar(ds)}
    <div class="card"><div class="flex" style="gap:10px;flex-wrap:wrap;align-items:flex-end">${hubPicker(d, st)}<label class="cti-fl inline">Competitor scope<select class="in sm" id="hubScope"><option value="configured" ${st.scope !== "all" ? "selected" : ""}>Watchlist (or top 8 by relevance)</option><option value="all" ${st.scope === "all" ? "selected" : ""}>Any company with overlap</option></select></label>
      <label class="cti-fl inline">Therapeutic area<select class="in sm" id="hubTa"><option value="">All</option>${hubTAs(d, st.pid).map(t => `<option ${t === st.ta ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label><label class="cti-fl inline">Rule<select class="in sm" id="hubRule" style="max-width:260px"><option value="">Any rule</option>${HUB_RULES.map(r => `<option ${r === st.rule ? "selected" : ""}>${esc(r)}</option>`).join("")}</select></label>
      <label class="cti-fl inline">Confidence<select class="in sm" id="hubConf"><option value="">Any</option>${["High", "Medium", "Low"].map(c => `<option ${c === st.conf ? "selected" : ""}>${c}</option>`).join("")}</select></label></div>
      <div class="small muted" style="margin-top:6px">Competitors considered: ${esc(R.comps.slice(0, 10).map(hubShort).join(", "))}${R.comps.length > 10 ? ` and ${R.comps.length - 10} more` : ""}.</div></div>
    <div class="flex" style="margin:14px 0 6px"><h3 class="cti-h" style="margin:0">Competitive threats <span class="small muted">· ${T.length} flagged for ${esc(hubShort(st.pid))}; confidence reflects the evidence type, not verified truth</span></h3><button class="btn sm right" id="hubTX">Export</button></div>
    <div class="hub-cards">${T.slice(0, st.lim.t).map(x => card(x, "t")).join("") || '<div class="small muted">No threats match these filters.</div>'}</div>${T.length > st.lim.t ? `<button class="btn sm" id="hubTM">Show more</button>` : ""}
    <div class="flex" style="margin:18px 0 6px"><h3 class="cti-h" style="margin:0">Potential opportunities <span class="small muted">· ${O.length} hypotheses; each needs commercial and scientific validation</span></h3><button class="btn sm right" id="hubOX">Export</button></div>
    <div class="hub-cards">${O.slice(0, st.lim.o).map(x => card(x, "o")).join("") || '<div class="small muted">No opportunities match these filters.</div>'}</div>${O.length > st.lim.o ? `<button class="btn sm" id="hubOM">Show more</button>` : ""}`;
  hubBindPicker(st, "radar");
  const set = (id, k) => { $("#" + id).onchange = e => { st[k] = e.target.value; st.lim = { t: 12, o: 12 }; hubPage("radar"); }; };
  set("hubScope", "scope"); set("hubTa", "ta"); set("hubRule", "rule"); set("hubConf", "conf");
  $("#hubTM") && ($("#hubTM").onclick = () => { st.lim.t += 12; hubPage("radar"); }); $("#hubOM") && ($("#hubOM").onclick = () => { st.lim.o += 12; hubPage("radar"); });
  const row = (x, cls) => ({ Rule: x.rule, "Priority company": x.priority, Competitor: x.competitor, Asset: x.asset, Indication: x.indication, "Therapeutic area": x.ta, Evidence: x.ev.map(e => `${e.date} ${e.title} ${e.url || ""}`).join(" | ") || (x.assets || []).map(a => `${a.name}: ${a.trials.slice(0, 3).join(", ")}`).join(" | "), Explanation: x.explanation, Impact: x.impact, Confidence: x.confidence, "Explanation class": cls });
  $("#hubTX").onclick = () => ctiExport(T.map(x => row(x, "Rule-based interpretation")), "threats-" + hubShort(st.pid).replace(/\W+/g, "-"), "xlsx");
  $("#hubOX").onclick = () => ctiExport(O.map(x => row(x, "Hypothesis")), "opportunities-" + hubShort(st.pid).replace(/\W+/g, "-"), "xlsx");
}

/* =============== 4. Deals =============== */
async function hubDeals(d, ds, st) {
  const inWin = d.deals.filter(x => hubInRange(x.date, st.days)).sort((a, b) => b.date.localeCompare(a.date));
  const cos = [st.pid, ...hubCompetitors(d, st.pid).slice(0, 7)], sum = hubDealSummary(cos, inWin);
  $("#main").innerHTML = `<h2>Deals</h2><p class="lead">Acquisitions, licensing and collaborations from the monitor's analysed news. Values are only what the source states; “Not disclosed” is never filled in.</p>${ctiDatasetBar(ds)}
    <div class="card"><div class="flex" style="gap:10px;flex-wrap:wrap;align-items:flex-end">${hubPicker(d, st)}</div></div>
    <div class="card" style="margin-top:12px"><div class="flex"><h3 class="cti-h" style="margin:0">Company comparison</h3><button class="btn sm right" id="hubSX">Export</button></div><div class="tablewrap" style="margin-top:8px"><table class="qtable small"><tr>${Object.keys(sum[0]).map(h => `<th>${esc(h)}</th>`).join("")}</tr>${sum.map(r => `<tr>${Object.entries(r).map(([k, v]) => `<td>${k === "Company" ? `<b>${esc(hubShort(v))}</b>` : /\(\$m\)/.test(k) ? (v ? hubFmtM(v) : "–") : esc(v ?? "–")}</td>`).join("")}</tr>`).join("")}</table></div>
      <div class="small muted">Companies: the priority company and its monitored competitors. Sums include only deals whose source states a value (USD).</div></div>
    <div class="card" style="margin-top:12px"><div class="flex"><h3 class="cti-h" style="margin:0">All deals in the period (${inWin.length})</h3><button class="btn sm right" id="hubDX">Export</button></div><div class="tablewrap" style="max-height:520px;margin-top:8px"><table class="qtable small"><tr><th>Date</th><th>Deal</th><th>Type</th><th>Parties</th><th>Terms as stated</th><th>Area</th><th>Source</th></tr>${inWin.map(x => `<tr class="${x.companies.includes(st.pid) ? "hub-hl" : ""}"><td class="nowrap">${esc(x.date)}</td><td>${esc(x.title)}</td><td>${esc(x.type)}</td><td>${esc(x.parties.join(", "))}</td><td>${esc(x.terms)}</td><td>${esc(x.tas.join(", ") || "–")}</td><td>${hubEvLink(x)}</td></tr>`).join("") || '<tr><td colspan="7">No deals in this period.</td></tr>'}</table></div></div>`;
  hubBindPicker(st, "deals");
  $("#hubSX").onclick = () => ctiExport(sum, "deal-comparison", "xlsx");
  $("#hubDX").onclick = () => ctiExport(inWin.map(x => ({ Date: x.date, Deal: x.title, Type: x.type, Parties: x.parties.join("; "), "Terms as stated": x.terms, "Stated total ($m)": x.total, "Stated upfront ($m)": x.upfront, "Therapeutic area": x.tas.join("; "), Source: x.url })), "deals", "xlsx");
}

/* =============== 5. Report =============== */
async function hubReport(d, ds, st) {
  const pid = st.pid, sec = st.repSec = st.repSec || { pipe: true, bench: true, radar: true, deals: true, dev: true };
  const build = () => {
    const e = esc, tbl = (h, rows) => `<table><tr>${h.map(x => `<th>${e(x)}</th>`).join("")}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="${h.length}">None.</td></tr>`}</table>`;
    const act = d.assets.filter(a => a.developer === pid && a.isActive).sort((a, b) => hubPi(b.phase) - hubPi(a.phase)), rel = hubRelevance(d, pid, {}), comps = rel.slice(0, 5).map(r => r.company);
    const P = act, C = d.assets.filter(a => comps.includes(a.developer) && a.isActive && P.some(p => p.indication === a.indication)), ins = hubInsights(d, pid, comps, P, C, st.days), R = hubRadar(d, pid, { days: st.days, scope: "configured" });
    const S_ = [];
    S_.push(`<h2>Summary</h2><p>${e(hubShort(pid))} has ${act.length} active drug programmes in this dataset (${act.filter(a => hubPi(a.phase) >= HUB_LATE).length} at Phase 3 or later) across ${new Set(act.map(a => a.indication)).size} indications. The radar flags ${R.threats.length} threat(s) and ${R.opps.length} opportunity hypothesis(es) for the last ${st.days} days.</p>`);
    if (sec.pipe) S_.push(`<h2>Pipeline</h2>${tbl(["Programme", "Indication", "Phase", "Target / biomarker", "Trials"], act.slice(0, 60).map(a => [`<b>${e(a.name)}</b>`, e(a.indication), e(a.phase), e(a.tgts.join(", ") || "Not in source"), a.trials.slice(0, 3).map(n => `<a href="https://clinicaltrials.gov/study/${n}">${n}</a>`).join(", ")]))}`);
    if (sec.bench) S_.push(`<h2>Competitor benchmarking</h2>${tbl(["Company", "Relevance", "Basis"], rel.slice(0, 8).map(r => [e(r.company), r.score, e(r.basis)]))}${[["ahead", "Ahead"], ["faster", "Competitors progressing faster"], ["threats", "Competitive threats"], ["gaps", "Pipeline gaps"]].map(([k, l]) => ins[k].length ? `<h3>${l}</h3><ul>${ins[k].slice(0, 6).map(t => `<li>${e(t)}</li>`).join("")}</ul>` : "").join("")}`);
    if (sec.radar) S_.push(`<h2>Threats (rule-based interpretation)</h2>${tbl(["Rule", "Competitor", "Indication", "Impact", "Confidence", "Explanation"], R.threats.slice(0, 20).map(x => [e(x.rule), e(hubShort(x.competitor) || "–"), e(x.indication), x.impact, x.confidence, e(x.explanation)]))}<h2>Opportunities (hypotheses)</h2>${tbl(["Rule", "Asset", "Indication", "Impact", "Explanation"], R.opps.slice(0, 15).map(x => [e(x.rule), e(x.asset), e(x.indication), x.impact, e(x.explanation)]))}`);
    if (sec.deals) S_.push(`<h2>Deals</h2>${tbl(["Date", "Deal", "Type", "Terms as stated"], d.deals.filter(x => x.companies.includes(pid) && hubInRange(x.date, st.days)).map(x => [x.date, e(x.title), e(x.type), e(x.terms)]))}`);
    if (sec.dev) S_.push(`<h2>Recent developments</h2>${tbl(["Date", "Type", "Development", "Source"], [...d.devs, ...d.regs].filter(x => x.company === pid && hubInRange(x.date, st.days)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 40).map(x => [x.date, e(x.category), e(x.title), x.url ? `<a href="${e(x.url)}">${e(/^NCT/.test(x.id) ? x.id.replace(/-stop$/, "") : x.src)}</a>` : e(x.src)]))}`);
    S_.push(`<h2>Method and sources</h2><p>Programmes: ClinicalTrials.gov (${e(ds.label)}, loaded ${e(fmtIST(ds.loadedAt))}${ds.truncated ? `, first ${ds.trials.length} of ${ds.totalAvailable} studies` : ""}); one programme = one drug in one indication, owned by the industry lead sponsor with the most trials of it. Targets and mechanisms from the monitor's watchlists, otherwise biomarkers named in the trial record. Developments, approvals and deals from the monitor's analysed news. Threats are rule-based interpretations; opportunities are hypotheses to validate. Nothing is estimated.</p>`);
    return `<!doctype html><html><head><meta charset="utf-8"><title>${e(hubShort(pid))} – company intelligence report</title><style>body{font:13px/1.5 system-ui,Segoe UI,Arial,sans-serif;color:#101828;max-width:960px;margin:24px auto;padding:0 20px}h1{font-size:22px;margin:0}h2{font-size:16px;margin:22px 0 8px;border-bottom:1px solid #e4e7ec;padding-bottom:4px}h3{font-size:13px;margin:12px 0 4px}table{border-collapse:collapse;width:100%;margin:6px 0}th,td{border:1px solid #e4e7ec;padding:5px 7px;text-align:left;vertical-align:top}th{background:#f8fafc;font-size:12px}a{color:#2747a8}.sub{color:#667085}</style></head><body><h1>${e(pid)} – company intelligence report</h1><div class="sub">Pharma CI Monitor · ${new Date().toISOString().slice(0, 10)} · period: last ${st.days} days</div>${S_.join("")}</body></html>`;
  };
  $("#main").innerHTML = `<h2>Report</h2><p class="lead">A formatted company report from the same rules and records. Download it as an HTML file (opens in Word or any browser) or print it to PDF.</p>${ctiDatasetBar(ds)}
    <div class="card"><div class="flex" style="gap:10px;flex-wrap:wrap;align-items:flex-end">${hubPicker(d, st)}<div class="cti-fl inline">Sections<div class="flex" style="gap:10px;flex-wrap:wrap">${[["pipe", "Pipeline"], ["bench", "Benchmarking"], ["radar", "Threats & opportunities"], ["deals", "Deals"], ["dev", "Developments"]].map(([k, l]) => `<label class="small"><input type="checkbox" data-rs="${k}" ${sec[k] ? "checked" : ""}> ${l}</label>`).join("")}</div></div>
      <button class="btn primary" id="hubRD">Download HTML</button><button class="btn" id="hubRP">Print / PDF</button></div></div>
    <iframe id="hubRF" class="hub-rep" title="Report preview"></iframe>`;
  hubBindPicker(st, "report");
  const html = build(); $("#hubRF").srcdoc = html;
  $$("[data-rs]").forEach(c => c.onchange = () => { sec[c.dataset.rs] = c.checked; hubPage("report"); });
  $("#hubRD").onclick = () => download(`${hubShort(pid).replace(/\W+/g, "-")}-company-report.html`, html, "text/html");
  $("#hubRP").onclick = () => { const f = $("#hubRF"); f.contentWindow.focus(); f.contentWindow.print(); };
}
