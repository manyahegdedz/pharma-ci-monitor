/* =====================================================================
   INTELLIGENCE 360° – LIVE DATA
   The Intelligence 360° page (pi360/index.html) shipped with its own
   demonstration dataset. When it runs inside this dashboard it calls
   pi360Live(window) just before it starts, and this file replaces that
   dataset with records built from the monitor's own data:
     companies and drugs  ← monitoring profiles (watchlists)
     clinical trials      ← ClinicalTrials.gov records the collector holds
     news / regulatory / deals / results / publications ← analysed news items
     change log           ← registry changes the monitor detected
   Nothing is invented: fields the monitor does not hold stay empty and the
   page shows them as not disclosed. Patents, financials and the early-stage
   sample profiles have no live source here and are left empty.
   ===================================================================== */
function pi360Live(w) {
  const t0 = performance.now();
  const PI = w.PI, today = new Date().toISOString().slice(0, 10);
  const slug = s => String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "").slice(0, 40) || "x";
  const ymd = d => { const s = String(d || ""); return /^\d{4}-\d\d-\d\d/.test(s) ? s.slice(0, 10) : ""; };
  const uniqA = a => [...new Set(a.filter(Boolean))];
  const lc = s => String(s || "").toLowerCase();
  const wordIn = (hay, needle) => { const n = lc(needle).trim(); if (n.length < 3) return false; const h = lc(hay), i = h.indexOf(n); if (i < 0) return false; const b = h[i - 1], a = h[i + n.length]; return !(b && /[a-z0-9]/.test(b)) && !(a && /[a-z0-9]/.test(a)); };

  // ---------- reference lists (kept from the page: they are taxonomies, not data) ----------
  const TA = PI.TA, MOD = PI.MOD, STAGES = PI.STAGES;
  const taId = name => { const n = lc(name); const t = TA.find(x => lc(x.name) === n || x.id === slug(name)) || TA.find(x => n && lc(x.name).includes(n.split(" ")[0])); return t ? t.id : (TA[0] || {}).id || "oncology"; };
  const modId = name => { const n = lc(name); if (!n) return ""; const m = MOD.find(x => lc(x.name) === n || x.id === slug(name)) || MOD.find(x => n.includes(lc(x.name).split(" ")[0]) || lc(x.name).includes(n)); return m ? m.id : ""; };
  const stageOf = ph => { const p = lc(ph); if (/approved|marketed|phase\s*4/.test(p)) return "Approved"; if (/registration|filed|bla|nda|maa/.test(p)) return "Registration";
    if (/phase\s*2\s*\/\s*(phase\s*)?3|2\/3/.test(p)) return "Phase 2/3"; if (/phase\s*3/.test(p)) return "Phase 3"; if (/phase\s*1\s*\/\s*(phase\s*)?2|1\/2/.test(p)) return "Phase 1/2";
    if (/phase\s*2/.test(p)) return "Phase 2"; if (/phase\s*1|early phase/.test(p)) return "Phase 1"; if (/preclinical/.test(p)) return "Preclinical"; return ""; };
  const RANK = ["", "Discovery", "Preclinical", "Phase 1", "Phase 1/2", "Phase 2", "Phase 2/3", "Phase 3", "Registration", "Approved"];
  const higher = (a, b) => RANK.indexOf(a) >= RANK.indexOf(b) ? a : b;

  // ---------- companies and drugs from the monitoring profiles ----------
  const profiles = (S.profiles || []).filter(p => !p.archived && !p.draft);
  const coMap = new Map(), coByName = new Map();
  for (const p of profiles) for (const c of p.companies || []) {
    const id = slug(c.name); if (!coMap.has(id)) coMap.set(id, { id, name: c.name, short: c.name, aliases: uniqA([...(c.aliases || []), ...(c.previousNames || [])]), kind: c.role || "Tracked company", hq: "", country: "", founded: "", listing: "", tickers: [], web: c.newsroom ? (String(c.newsroom).match(/^https?:\/\/[^/]+/) || [""])[0] : "", tas: [], modfocus: [], model: "", desc: "", leaders: [], src: [], strategy: [], subs: (c.subsidiaries || []).map(String), v: "R", profiles: [] });   // R = entered on a watchlist, not re-checked against a source
    const co = coMap.get(id); co.profiles.push(p.name); co.tas = uniqA([...co.tas, ...(p.therapyAreas || []).map(taId)]);
    [c.name, ...(c.aliases || []), ...(c.previousNames || []), ...(c.subsidiaries || [])].forEach(n => n && coByName.set(lc(n), id));
  }
  // Intelligence 360° covers only the priority companies: Bristol Myers Squibb and Boehringer Ingelheim, plus any company added under
  // Intelligence 360° › Priority companies (meta "pi-priority"). Other companies, their drugs, trials and news are left out.
  const focus = (S.piPrio && S.piPrio.length ? S.piPrio : (typeof PI_PRIO_DEFAULT !== "undefined" ? PI_PRIO_DEFAULT : ["Bristol Myers Squibb", "Boehringer Ingelheim"]));
  const sameName = (a, b) => typeof hubSameCo === "function" ? hubSameCo(a, b) : lc(a) === lc(b);
  for (const f of focus) if (![...coMap.values()].some(c => [c.name, ...c.aliases].some(n => sameName(n, f)))) {   // added from ClinicalTrials.gov, not on a watchlist
    const id = slug(f); coMap.set(id, { id, name: f, short: f, aliases: [], kind: "Priority company", hq: "", country: "", founded: "", listing: "", tickers: [], web: "", tas: [], modfocus: [], model: "", desc: "", leaders: [], src: [], strategy: [], subs: [], v: "R", profiles: [] }); coByName.set(lc(f), id); }
  for (const [id, c] of [...coMap]) if (!focus.some(f => [c.name, ...c.aliases, ...c.subs].some(n => sameName(n, f)))) coMap.delete(id);
  for (const [n, id] of [...coByName]) if (!coMap.has(id)) coByName.delete(n);
  const coIdOf = name => coByName.get(lc(name)) || [...coByName.entries()].find(([n]) => n.length > 3 && (wordIn(name, n)))?.[1] || "";

  const indMap = new Map();
  const indId = name => { if (!name || /^Not specific/i.test(name)) return ""; const id = slug(name); if (!indMap.has(id)) indMap.set(id, { id, name: String(name).replace(/\s*\(.*\)$/, ""), ta: "oncology", parent: "" }); return id; };
  for (const p of profiles) for (const i of p.indications || []) { const id = indId(i.name); if (id) indMap.get(id).ta = taId((p.therapyAreas || [])[0] || "Oncology"); }

  const asMap = new Map(), asNames = [];
  for (const p of profiles) for (const a of p.assets || []) {
    const id = slug(a.name); const names = uniqA([a.name, a.generic, a.brand, ...(a.codes || []), ...(a.aliases || [])]);
    if (!asMap.has(id)) asMap.set(id, { id, name: a.name, brand: a.brand || "", codes: uniqA(a.codes || []), aliases: uniqA((a.aliases || []).filter(x => x !== a.brand)), prev: [], combos: uniqA(a.combos || []),
      inds: [], ta: [taId(a.ta || (p.therapyAreas || [])[0] || "Oncology")], v: "R", src: [], family: "", owner: coIdOf(a.company) || slug(a.company || ""), orig: coIdOf(a.company) || slug(a.company || ""),
      target: a.target || "", tg: a.target || "", tgId: slug(a.target || ""), moa: a.moa || "", mods: uniqA([modId(a.modality)]), cls: "", stage: stageOf(a.phase), status: "", route: "", reg: "" });
    const as = asMap.get(id); const ii = indId(a.indication); if (ii && !as.inds.some(x => x.i === ii)) as.inds.push({ i: ii, stage: stageOf(a.phase), note: a.subIndication || "", src: [], v: "S" });
    names.forEach(n => asNames.push([lc(n), id]));
  }
  for (const [id, a] of [...asMap]) if (!coMap.has(a.owner)) asMap.delete(id);   // only the priority companies' drugs
  for (let i = asNames.length - 1; i >= 0; i--) if (!asMap.has(asNames[i][1])) asNames.splice(i, 1);
  const asIdsIn = text => uniqA(asNames.filter(([n]) => wordIn(text, n)).map(x => x[1]));

  // ---------- sources (every link the monitor actually holds) ----------
  const SRC = { ctgov: ["ClinicalTrials.gov API v2 (records held by the collector)", "ClinicalTrials.gov", "https://clinicaltrials.gov/data-api/api", "registry", today],
    fdalabel: ["FDA drug labels (openFDA)", "U.S. FDA", "https://open.fda.gov/apis/drug/label/", "regulator", null] };
  const srcId = s => { const id = "n" + slug(s.url || s.name).slice(-24) + String((s.url || "").length); if (!SRC[id]) SRC[id] = [s.title || s.headline || s.name, String(s.name || "").replace(/ \(via .*$/, ""), s.url || null,
      /regulator|fda|ema/i.test(`${s.cat} ${s.name}`) ? "regulator" : /registry|clinicaltrials/i.test(`${s.cat} ${s.name}`) ? "registry" : s.type === "Primary" ? "company" : "media", ymd(s.published)]; return id; };

  // ---------- clinical trials held by the collector, kept when they involve a tracked company or drug ----------
  const PI_SPONSOR = {}, counts = {};
  const TR = [];
  for (const t of S.trials || []) {
    const c = t.current || {}; if (!c.nctId) continue;
    const sponsorCo = coIdOf(c.sponsor), collabCo = (c.collaborators || []).map(coIdOf).filter(Boolean);
    const asIds = asIdsIn([c.title, ...(c.interventions || []), ...(c.interventionAliases || [])].join(" | "));
    if (!sponsorCo && !collabCo.length && !asIds.length) continue;   // priority company sponsors or collaborates, or one of its drugs is tested
    if (sponsorCo) PI_SPONSOR[c.sponsor] = sponsorCo;
    (c.collaborators || []).forEach(n => { const id = coIdOf(n); if (id) PI_SPONSOR[n] = id; });
    const st = stageOf(c.phase), inds = uniqA((c.conditions || []).map(x => [...indMap.values()].find(i => wordIn(x, i.name) || wordIn(i.name, x))?.id));
    TR.push({ id: c.nctId, nct: c.nctId, acr: c.acronym || "", title: c.title || "", sponsor: c.sponsor || "", collab: c.collaborators || [], interventions: c.interventions || [], conditions: c.conditions || [],
      phase: c.phase && c.phase !== "Not reported" ? c.phase : "", status: c.status || "", type: "Interventional", alloc: /randomi/i.test(c.design || "") ? "randomized" : /non.?random/i.test(c.design || "") ? "non-randomized" : "",
      mask: (String(c.design || "").match(/(none|single|double|triple|quadruple)/i) || [""])[0].toLowerCase(), arms: (c.arms || []).map(a => typeof a === "string" ? { l: a, t: "", i: [] } : a),
      primary: c.primaryEndpoint ? [c.primaryEndpoint] : [], secondary: c.secondaryEndpoints || [], assets: asIds, bio: "", coIds: uniqA([sponsorCo, ...collabCo]), countries: c.countries || [],
      firstPosted: ymd(c.firstPosted), hasResults: !!c.hasResults, inds, lastUpdate: ymd(c.lastUpdated), lot: "", minAge: "", n: +c.enrollment || 0, nsites: +c.sites || 0, ntype: c.enrollmentType || "",
      pcd: ymd(c.pcd), scd: ymd(c.scd), sex: "", src: ["ctgov"], start: ymd(c.startDate), ta: (inds[0] && indMap.get(inds[0]).ta) || "oncology", v: "P" });
    // drug stage and indications from its trials
    for (const a of asIds) { const as = asMap.get(a); if (!as) continue; as.stage = higher(as.stage, st);
      inds.forEach(i => { const x = as.inds.find(y => y.i === i); if (x) x.stage = higher(x.stage, st); else as.inds.push({ i, stage: st, note: "", src: ["ctgov"], v: "P" }); }); }
    if (sponsorCo && !/completed|terminated|withdrawn|unknown/i.test(c.status || "")) { const k = /early/i.test(c.phase || "") ? "EARLY_PHASE1" : st === "Phase 3" || st === "Phase 2/3" ? "PHASE3" : st === "Phase 2" || st === "Phase 1/2" ? "PHASE2" : st === "Phase 1" ? "PHASE1" : /phase\s*4/i.test(c.phase || "") ? "PHASE4" : "";
      if (k) { counts[sponsorCo] = counts[sponsorCo] || { EARLY_PHASE1: 0, PHASE1: 0, PHASE2: 0, PHASE3: 0, PHASE4: 0 }; counts[sponsorCo][k]++; } }
  }
  // approved drugs: an FDA label naming the drug
  for (const l of S.labels || []) for (const id of asIdsIn(`${l.brand || ""} | ${l.generic || ""}`)) { const as = asMap.get(id); if (as) { as.stage = "Approved"; as.status = as.status || `FDA label: ${l.brand || l.generic}`; if (!as.brand && l.brand) as.brand = String(l.brand).toUpperCase(); as.src = uniqA([...as.src, "fdalabel"]); } }

  // ---------- news items → events, regulatory, deals, results, publications ----------
  const TYPE = { reg_decision: "Drug approval", reg_milestone: "Regulatory", safety_action: "Regulatory", pivotal_readout: "Clinical results", early_data: "Clinical results", trial_stopped: "Clinical trial update",
    timeline_shift: "Clinical trial update", registry_change: "Clinical trial update", major_deal: "Partnerships", small_deal: "Partnerships", earnings: "Financial results", publication: "Scientific publication",
    guideline: "Guideline update", preclinical: "Preclinical data", biosimilar: "Drug approval", company_news: "Company news" };
  const since = Date.now() - 365 * 864e5, seen = new Map();
  for (const e of S.events || []) {   // one record per story (an item can sit in several profiles; keep the highest level)
    if (e.relevance !== "Relevant" || e.dismissed) continue;
    const d = ymd(e.eventDate) || ymd(e.published) || ymd(e.firstSeen); if (!d || new Date(d) < since) continue;
    const k = e.id, prev = seen.get(k); if (!prev || ["Low", "Medium", "High"].indexOf(e.band) > ["Low", "Medium", "High"].indexOf(prev.band)) seen.set(k, e);
  }
  const items = [...seen.values()].sort((a, b) => String(ymd(b.eventDate) || ymd(b.published)).localeCompare(String(ymd(a.eventDate) || ymd(a.published))));
  const EV = [], RG = [], DL = [], RS = [], PUBS = [], CH = [];
  // verification, in the page's own codes: P = the official source (company, regulator, registry) is among the sources;
  // U = reported by media / wires only, not confirmed by the parties
  const vOf = e => e.verification === "Primary confirmed" || e.kind === "Registry" ? "P" : "U";
  const trSet = new Set(TR.map(t => t.nct));
  for (const e of items) {
    const co = uniqA((e.companies || []).map(coIdOf)), as = uniqA([...asIdsIn([e.headline, ...(e.trackedAssets || []), ...(e.assets || [])].join(" | "))]);
    if (!co.length && !as.length && !(e.trialIds || []).some(t => trSet.has(t))) continue;   // only items about a tracked company, drug or trial
    const bd = typeof briefData === "function" ? briefData(e) : null;
    const d = ymd(e.eventDate) || ymd(e.published), pd = ymd(e.published) || d;
    const ind = uniqA([indId(bd && bd.tags.ind[0]), indId(e.indication)]).filter(i => indMap.has(i));
    const src = (e.sources || []).slice(0, 6).map(s => srcId({ ...s, title: e.headline }));
    const sum = (bd && bd.what) || (e.summary || [])[0] || "";
    const g = e.guideType || "", v = vOf(e);
    EV.push({ id: e.id, d, pd, h: e.headline, type: e.kind === "Registry" ? "Clinical trial update" : TYPE[g] || "Company news", imp: e.band, v, co, as, ind, tr: e.trialIds || [], src, sum, early: g === "early_data" || g === "preclinical" });
    if (/^(reg_decision|reg_milestone|safety_action|biosimilar)$/.test(g)) {
      const T = `${e.headline} ${String(e.text || "").slice(0, 2000)}`;
      const auth = /\bFDA\b|Food and Drug Administration|approved in (the )?(US|U\.S\.)/i.test(T) ? "FDA" : /\bCHMP\b|\bEMA\b|European Commission|\bEU\b/.test(T) ? "EMA / EC" : /\bPMDA\b|Japan/i.test(T) ? "PMDA" : /\bNMPA\b|China/i.test(T) ? "NMPA" : /\bMHRA\b/.test(T) ? "MHRA" : /Health Canada/i.test(T) ? "Health Canada" : "Regulator";
      if (as[0]) RG.push({ id: "rg-" + e.id, auth, type: bd ? bd.cat : e.eventLabel, as: as[0], ind: ind[0] || "", d: d || null, note: e.headline, v, src });   // the page files regulatory items under a drug
    }
    if (/^(major_deal|small_deal)$/.test(g)) {
      const fin = bd && bd.findings.find(f => f[0] === "Financial terms");
      DL.push({ id: "dl-" + e.id, t: e.headline, type: bd && /Acquisition/.test(bd.cat) ? "Acquisition" : "Licensing / collaboration", parties: co, as, d, dp: "day", val: { amt: fin ? fin[1] : "Not disclosed in the source", kind: fin ? "disclosed" : "undisclosed" }, v, src, status: "Announced" });
    }
    const trK = (e.trialIds || []).find(t => trSet.has(t)) || "";
    if (/^(pivotal_readout|early_data)$/.test(g) && bd && trK) bd.findings.filter(f => f[0] === "Efficacy").slice(0, 2).forEach((f, i) =>   // the page files results under a trial
      RS.push({ id: `rs-${e.id}-${i}`, tr: trK, as: as[0] || "", ind: ind[0] || "", ep: "Reported result (source wording)", arm: "", val: f[1], hr: "", p: "", pop: "", set: "", n: 0, cut: null, fu: null, kind: "efficacy", d, v, src }));
    if (g === "publication") PUBS.push({ id: "pb-" + e.id, t: e.headline, j: String((e.sources[0] || {}).name || "").replace(/ \(via .*$/, ""), doi: "", tr: trK, as: as[0] || "", d, kind: "Article", v, src });
    if (e.kind === "Registry" && trK) (e.changes || []).forEach(c => CH.push({ d, ent: "tr:" + trK, f: c.field, from: String(c.prev ?? ""), to: String(c.curr ?? ""), src: ["ctgov"], note: c.why || "" }));
    // latest news per drug
    for (const a of as) { const x = asMap.get(a); if (x && (!x.latest || x.latest.d < d)) x.latest = { d, t: e.headline, src: src.slice(0, 1) }; }
  }
  // (other companies named in the news are not added: Intelligence 360° covers the priority companies only)
  for (const ev of EV) if (!ev.co.length) { const e = seen.get(ev.id); ev.co = uniqA((e.companies || []).map(coIdOf)); }
  for (const c of coMap.values()) { c.modfocus = uniqA([...asMap.values()].filter(a => a.owner === c.id).flatMap(a => a.mods)); delete c.profiles; }
  for (const a of asMap.values()) { a.status = a.status || (a.stage ? `${a.stage} (highest stage in the monitor’s data)` : "Stage not in the monitor’s data"); a.inds.forEach(x => { x.stage = x.stage || a.stage || ""; }); }
  // defaults the page opens on (instead of its demonstration company and drug): the most-reported tracked company and drug
  const cnt = k => { const m = {}; EV.forEach(e => e[k].forEach(x => m[x] = (m[x] || 0) + 1)); return Object.entries(m).sort((a, b) => b[1] - a[1]).map(x => x[0]); };
  const topCo = cnt("co").find(id => coMap.has(id) && !coMap.get(id).stub) || [...coMap.keys()][0] || "", topAs = cnt("as").find(id => asMap.has(id)) || [...asMap.keys()][0] || "";
  const aliasTests = [...asMap.values()].flatMap(a => [...a.codes.slice(0, 1), a.brand].filter(Boolean).map(q => [q, a.id])).slice(0, 5);
  const DEF = { co: topCo, as: topAs, ind: [...indMap.keys()][0] || "", aliasTests };

  // ---------- hand over (copied into the page's own realm) ----------
  const live = { SNAP: today, S: SRC, TA, IND: [...indMap.values()], MOD, STAGES, CO: [...coMap.values()], AS: [...asMap.values()], EV, RG, DL, RS, PUBS, FN: [], CH, PT: [], DUP_FEED: [], EA: [], EST: PI.EST, INST: [] };   // EST = early-stage definitions (reference list)
  // a 360° page the dashboard cannot reach directly (dashboard opened from a folder: Chrome/Edge treat each file as its own site) gets the same data by message
  if (w.__remote) return { live, DEF, TR, counts, PI_SPONSOR, at: (window.CI_COLLECTED || {}).generatedAt || new Date().toISOString(), today };
  const copy = x => w.JSON.parse(JSON.stringify(x));
  Object.keys(PI).forEach(k => { delete PI[k]; });
  Object.assign(PI, copy(live));
  w.PI_DEF = copy(DEF); w.PI_TRIALS = copy(TR); w.PI_COUNTS = copy(counts); w.PI_SPONSOR = copy(PI_SPONSOR); w.PI_LIVE = { at: (window.CI_COLLECTED || {}).generatedAt || new Date().toISOString(), ms: Math.round(performance.now() - t0) };
  // the page's own wording about its demonstration dataset, reworded for live data wherever it appears on screen
  const WORDS = [[/Demonstration data mode/g, "Live data · Pharma CI Monitor"], [/the Pharma Intelligence 360° demonstration dataset/g, "Pharma CI Monitor’s live data"], [/\(demonstration data\)/g, "(live data from Pharma CI Monitor)"],
    [/This reflects the demonstration dataset, not the absence of news\./g, "Pharma CI Monitor has not collected news on this yet."], [/coverage gaps in the demonstration data/g, "coverage gaps in the monitor’s data"],
    [/the demonstration dataset/g, "the monitor’s data"], [/in this demonstration/g, "in this build"], [/profiled in this demonstration/g, "on a Pharma CI Monitor watchlist"]];
  const reword = root => { const it = w.document.createTreeWalker(root, w.NodeFilter.SHOW_TEXT); let n; while ((n = it.nextNode())) { if (!/emonstration/.test(n.nodeValue)) continue; let v = n.nodeValue; WORDS.forEach(([a, b]) => { v = v.replace(a, b); }); if (v !== n.nodeValue) n.nodeValue = v; } };
  new w.MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(x => { if (x.nodeType === 1) reword(x); else if (x.nodeType === 3 && x.parentNode) reword(x.parentNode); }))).observe(w.document.documentElement, { childList: true, subtree: true });
  w.document.addEventListener("DOMContentLoaded", () => reword(w.document.body));
  const lbl = w.document.querySelector(".mode"); if (lbl) { lbl.textContent = `Live data from Pharma CI Monitor · ${today}`; lbl.title = "Built from the monitor's profiles, collected news and ClinicalTrials.gov records each time this page opens"; }
  return { companies: PI.CO.length, assets: PI.AS.length, trials: TR.length, events: EV.length };
}

/* Opened from a folder (file://), Chrome and Edge do not let the 360° page reach the dashboard window, so it asks by message:
   it sends its reference lists (therapeutic areas, modalities, stages, early-stage definitions) and gets the live dataset back. */
window.addEventListener("message", ev => {
  const fr = document.getElementById("pi360frame"), m = ev.data || {};
  if (!fr || ev.source !== fr.contentWindow) return;
  if (m.pi360Need) { let data = null; try { data = pi360Live({ __remote: true, PI: m.pi360Need }); } catch (e) { console.warn("Intelligence 360: live data not built", e); }
    fr.contentWindow.postMessage({ pi360Data: data }, "*"); }
  if (m.pi360Nav && window.pi360Nav) window.pi360Nav(m.pi360Nav[0], m.pi360Nav[1]);
});
