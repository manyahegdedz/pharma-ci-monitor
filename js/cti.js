/* =====================================================================
   TRIALS INTELLIGENCE – screens (data engine: js/ctiengine.js, ClinicalTrials.gov only)
   Overview · Ask · Trial Explorer · Site Intelligence · Company Intelligence · Dashboard Builder ·
   Saved Analyses · Data & Methodology. Every number shown comes from CTI.aggregate / CTI.kpis.
   Storage: the loaded dataset and change history are cached in this browser (IndexedDB "pharma-cti");
   saved filters, dashboards and the sponsor mapping are shared settings (db meta "cti-…").
   ===================================================================== */
const CTI_PAL = ["#2747A8", "#0F766E", "#B45309", "#7C3AED", "#BE123C", "#0369A1", "#4D7C0F", "#9333EA", "#C2410C", "#475569", "#0E7490", "#A16207"];
const CTI_STATUSES = ["RECRUITING", "NOT_YET_RECRUITING", "ACTIVE_NOT_RECRUITING", "ENROLLING_BY_INVITATION", "COMPLETED", "SUSPENDED", "TERMINATED", "WITHDRAWN", "UNKNOWN"];
const CTI_PHASES = ["EARLY_PHASE1", "PHASE1", "PHASE2", "PHASE3", "PHASE4", "NA"];
const ctiNice = v => String(v ?? "").replace(/_/g, " ").toLowerCase().replace(/^\w/, c => c.toUpperCase()).replace(/\bphase(\d)/gi, "Phase $1").replace(/^Early phase1$/i, "Early Phase 1").replace(/^Na$/, "Not applicable");
const ctiFmt = n => n == null ? "–" : Number(n).toLocaleString("en-GB");
const ctiU = a => [...new Set(a.filter(x => x != null && x !== ""))];
const ctiS = () => (S.cti = S.cti || { f: {}, ask: [], widgets: null, cmp: [], applyMapping: false, page: 0, sort: ["lastUpdate", -1], sel: new Set() });

/* ---------- browser cache (IndexedDB) ---------- */
const ctiIdb = {
  open() { return this.p || (this.p = new Promise((res, rej) => { const r = indexedDB.open("pharma-cti", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); })); },
  async get(k) { const d = await this.open(); return new Promise(res => { const q = d.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); }); },
  async set(k, v) { const d = await this.open(); return new Promise((res, rej) => { const tx = d.transaction("kv", "readwrite"); tx.objectStore("kv").put(v, k); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
};
async function ctiData() {
  const st = ctiS();
  if (!st.ds) { try { st.ds = await ctiIdb.get("dataset") || null; } catch { st.ds = null; } if (st.ds && !st.ds.sites.every(x => "facilityRaw" in x)) st.ds.sites.forEach(x => { x.facilityRaw = x.facility; x.facility = CTI.cleanFacility(x.facility) || CTI.NR; }); }
  if (!st.meta) { st.meta = { map: await db.getMeta("cti-sponsorMap", {}), saved: await db.getMeta("cti-saved", []), dashboards: await db.getMeta("cti-dashboards", []) }; try { st.changes = await ctiIdb.get("changes") || []; st.questions = await ctiIdb.get("questions") || []; } catch { st.changes = []; st.questions = []; } }
  return st.ds;
}
const ctiCtx = () => ({ mapping: ctiS().meta ? ctiS().meta.map : {}, applyMapping: ctiS().applyMapping });
/* The data is chosen automatically – never a sample: every interventional ClinicalTrials.gov study (any status, any phase, no cap) for the
   indications on the monitoring watchlists. It is cached in this browser and refreshed from CT.gov when older than a day. */
const CTI_REFRESH_H = 24;
function ctiWatchInds() { return [...new Set((S.profiles || []).filter(p => !p.archived && !p.draft).flatMap(p => (p.indications || []).map(i => String(i.name || "").replace(/\s*\(.*\)$/, "").trim())).filter(Boolean))].sort(); }
function ctiAutoScope() { const inds = ctiWatchInds(); return inds.length ? { cond: inds.map(i => `"${i}"`).join(" OR "), studyType: "INTERVENTIONAL", statuses: [], phases: [], max: 100000, inds } : null; }
let CTI_LOADING = null, CTI_PROG = null;
function ctiAutoLoad(sc, prog) { if (prog) CTI_PROG = prog; if (!CTI_LOADING) CTI_LOADING = ctiRunLoad(sc).finally(() => { CTI_LOADING = null; }); return CTI_LOADING; }
/* Returns the data for the current watchlist, loading or refreshing it automatically; shows progress while the first load runs. */
async function ctiReady(title) {
  const ds = await ctiData(), sc = ctiAutoScope();
  if (!sc) { $("#main").innerHTML = `<h2>${esc(title)}</h2><div class="card"><b>No indications on the watchlist yet.</b><p class="small muted" style="margin:6px 0 0">This section analyses every ClinicalTrials.gov trial for the indications in your monitoring profiles. Add indications in Monitoring Setup and the data loads automatically.</p></div>`; return null; }
  const key = CTI.scopeKey(sc);
  if (ds && ds.key === key) {
    if (Date.now() - new Date(ds.loadedAt) > CTI_REFRESH_H * 3600000) ctiAutoLoad(sc, null).then(ok => { if (ok && /^#\/(cti\/|pi360\/(priority|bench|radar))/.test(location.hash)) render(); });
    return ds;
  }
  $("#main").innerHTML = `<h2>${esc(title)}</h2><div class="card"><b>Loading ClinicalTrials.gov data for your watchlist indications</b><p class="small muted" style="margin:6px 0">${esc(sc.inds.join(", "))} – every interventional study, any status. The first load takes a minute or two; after that it opens at once and refreshes itself daily.</p><div id="ctiProg" class="small"></div></div>`;
  const ok = await ctiAutoLoad(sc, $("#ctiProg"));
  return ok ? ctiS().ds : null;
}

/* ---------- charts (Chart.js, loaded when first needed) and map (Leaflet) ---------- */
async function ctiLib(kind) {
  if (kind === "chart" && !window.Chart) await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js"; s.onload = res; s.onerror = () => rej(new Error("The chart library could not be loaded")); document.head.appendChild(s); });
  if (kind === "map" && !window.L) {
    const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css"; document.head.appendChild(l);
    await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"; s.onload = res; s.onerror = () => rej(new Error("The map library could not be loaded")); document.head.appendChild(s); });
  }
}
let CTI_CHARTS_LIVE = [];
function ctiKillCharts() { CTI_CHARTS_LIVE.forEach(c => { try { c.destroy(); } catch { } }); CTI_CHARTS_LIVE = []; }
async function ctiChart(el, type, labels, datasets, opts = {}) {
  if (!el) return; try { await ctiLib("chart"); } catch (e) { el.outerHTML = `<div class="small muted">${esc(e.message)}</div>`; return; }
  const horiz = type === "hbar", kind = { hbar: "bar", bar: "bar", stacked: "bar", line: "line", pie: "pie", donut: "doughnut" }[type] || "bar";
  const round = type === "pie" || type === "donut";
  const ds = datasets.map((d, i) => ({ borderWidth: round ? 1 : 0, borderRadius: kind === "bar" ? 3 : 0, tension: .25, pointRadius: 2, ...d,
    backgroundColor: d.backgroundColor || (round ? labels.map((_, j) => CTI_PAL[j % CTI_PAL.length]) : CTI_PAL[i % CTI_PAL.length]), borderColor: round ? "#fff" : (d.borderColor || CTI_PAL[i % CTI_PAL.length]) }));
  const c = new Chart(el, { type: kind, data: { labels, datasets: ds }, options: { responsive: true, maintainAspectRatio: false, indexAxis: horiz ? "y" : "x", animation: false,
    plugins: { legend: { display: round || datasets.length > 1, position: round ? "right" : "bottom", labels: { boxWidth: 10, font: { size: 11 } } }, tooltip: { callbacks: { label: x => `${x.dataset.label ? x.dataset.label + ": " : ""}${ctiFmt(x.raw)}` } } },
    scales: round ? {} : { x: { stacked: type === "stacked", ticks: { font: { size: 11 }, callback: function (v) { const l = this.getLabelForValue ? this.getLabelForValue(v) : v; return horiz ? ctiFmt(v) : String(l).length > 18 ? String(l).slice(0, 17) + "…" : l; } }, grid: { display: horiz } },
      y: { stacked: type === "stacked", ticks: { font: { size: 11 }, callback: function (v) { const l = this.getLabelForValue ? this.getLabelForValue(v) : v; return horiz ? (String(l).length > 26 ? String(l).slice(0, 25) + "…" : l) : ctiFmt(v); } }, grid: { display: !horiz } } }, ...opts } });
  CTI_CHARTS_LIVE.push(c); return c;
}
const ctiCanvas = (id, h = 260) => `<div class="cti-chart" style="height:${h}px"><canvas id="${id}"></canvas></div>`;
async function ctiMap(el, sites, valueOf) {
  if (!el) return; try { await ctiLib("map"); } catch (e) { el.innerHTML = `<div class="small muted">${esc(e.message)}</div>`; return; }
  const pts = new Map(); for (const st of sites) { if (st.lat == null || st.lon == null) continue; const k = `${st.facility}|${st.lat.toFixed(3)}|${st.lon.toFixed(3)}`; const x = pts.get(k) || pts.set(k, { st, ncts: new Set() }).get(k); x.ncts.add(st.nct); }
  const m = L.map(el, { scrollWheelZoom: false, worldCopyJump: true }).setView([25, 10], 2);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 12, attribution: "© OpenStreetMap contributors" }).addTo(m);
  const arr = [...pts.values()].sort((a, b) => b.ncts.size - a.ncts.size).slice(0, 2500), max = Math.max(1, ...arr.map(x => x.ncts.size));
  for (const x of arr) L.circleMarker([x.st.lat, x.st.lon], { radius: 3 + 9 * Math.sqrt(x.ncts.size / max), color: "#2747A8", weight: 1, fillOpacity: .45 })
    .bindPopup(`<b>${esc(x.st.facility)}</b><br>${esc(x.st.city)}, ${esc(x.st.country)}<br>${x.ncts.size} trial${x.ncts.size === 1 ? "" : "s"}`).addTo(m);
  const missing = sites.filter(s => s.lat == null).length;
  return { shown: arr.length, missing };
}

/* ---------- shared UI pieces ---------- */
function ctiDatasetBar(ds) {
  // not shown on the Trials Intelligence pages (Ask answers name their own data; exports carry the details) – only on the Intelligence 360° priority-company tabs
  if (!ds || !ds.piKey) return "";
  return `<div class="cti-dsbar small"><span><b>Dataset:</b> ${esc(ds.label)} · ${ctiFmt(ds.trials.length)} trials${ds.noSites || ds.piKey ? "" : ` · ${ctiFmt(ds.sites.length)} site records`}</span>
    <span class="muted">ClinicalTrials.gov, loaded ${esc(fmtIST(ds.loadedAt))}${ds.truncated ? ` · <span class="scwarn" title="ClinicalTrials.gov did not return every matching study; it is tried again at the next refresh">only ${ctiFmt(ds.trials.length)} of ${ctiFmt(ds.totalAvailable)} matching studies</span>` : ""}</span></div>`;
}
async function ctiRunLoad(scope) {
  const st = ctiS(), out = h => { if (CTI_PROG && CTI_PROG.isConnected) CTI_PROG.innerHTML = h; };
  out("Connecting to ClinicalTrials.gov…");
  try {
    const ds = await CTI.load(scope, (n, total) => { out( `<div class="cti-progress"><i style="width:${total ? Math.min(100, 100 * n / Math.min(total, scope.max || total)) : 10}%"></i></div>Loaded ${ctiFmt(n)}${total != null ? ` of ${ctiFmt(Math.min(total, scope.max || total))}` : ""} studies…`); });
    if (!ds.trials.length) { out(`<span class="scwarn">ClinicalTrials.gov returned no studies for these indications${ds.errors.length ? " (" + esc(ds.errors[0]) + ")" : ""}. It will be tried again next time this page opens.</span>`); return false; }
    if (scope.inds) ds.label = `Watchlist indications: ${scope.inds.join(", ")} – all interventional studies, any status`;
    // change history against the previous load of the same scope
    let prev = null; try { prev = await ctiIdb.get("snap:" + ds.key); } catch { }
    const ch = CTI.diff(prev, ds); st.changes = [...ch, ...(st.changes || [])].slice(0, 5000);
    try { await ctiIdb.set("snap:" + ds.key, CTI.snapshotOf(ds)); await ctiIdb.set("dataset", ds); await ctiIdb.set("changes", st.changes); } catch (e) { console.warn("cache", e); }
    if (!st.ds || st.ds.key !== ds.key) { st.f = {}; st.page = 0; } st.ds = ds;
    out(`<span class="pill v-ok">Loaded</span> ${ctiFmt(ds.trials.length)} trials, ${ctiFmt(ds.sites.length)} site records.`);
    return true;
  } catch (e) { out(`<span class="pill v-bad">Not loaded</span> ClinicalTrials.gov could not be reached (${esc(e.message)}). It will be tried again next time this page opens.`); return false; }
}
function ctiExport(rows, name, kind) {
  const head = Object.keys(rows[0] || { "No rows": "" });
  if (kind === "csv" || !window.XLSX) {
    if (kind === "xlsx" && !window.XLSX) { const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"; s.onload = () => ctiExport(rows, name, "xlsx"); s.onerror = () => ctiExport(rows, name, "csv"); document.head.appendChild(s); return; }
    const c = v => `"${String(v ?? "").replace(/"/g, '""')}"`; download(name + ".csv", "﻿" + [head, ...rows.map(r => head.map(h => r[h]))].map(r => r.map(c).join(",")).join("\r\n"), "text/csv"); return;
  }
  const ws = XLSX.utils.json_to_sheet(rows); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Data"); XLSX.writeFile(wb, name + ".xlsx");
}
const ctiTrialRow = t => ({ "NCT ID": t.nct, "Study title": t.title, Acronym: t.acronym, "Lead sponsor": t.sponsor, "Sponsor type": t.sponsorClass, Collaborators: t.collaborators.join("; "), Phase: t.phase, "Study type": t.studyType,
  "Overall status": t.status, Conditions: t.conditions.join("; "), "Disease (MeSH)": t.diseases.join("; "), "Therapeutic area": t.tas.join("; "), Biomarkers: t.biomarkers.join("; "), Interventions: t.interventions.map(i => `${i.name} [${i.type}]`).join("; "),
  Therapy: t.therapy, Enrollment: t.enrollment ?? "Not reported", "Enrollment type": t.enrollmentType, "Start date": t.start, "Start type": t.startType, "Primary completion": t.pcd, "Completion": t.comp, "Countries": t.countries.length, "Sites": t.siteCount, "Last update": t.lastUpdate, "CT.gov link": t.url });
const ctiLink = n => `<a href="https://clinicaltrials.gov/study/${esc(n)}" target="_blank" rel="noopener">${esc(n)}</a>`;

/* =============== page router =============== */
async function ctiPage(tab) {
  ctiKillCharts();
  $("#main").innerHTML = `<div class="small muted">Loading…</div>`;
  const ds = await ctiReady({ overview: "Trials Intelligence", ask: "Ask", explorer: "Trial Explorer", sites: "Site Intelligence", companies: "Company Intelligence", builder: "Dashboard Builder", saved: "Saved Analyses", data: "Data & Methodology" }[tab] || "Trials Intelligence");
  if (!ds) return;
  const fn = { ask: ctiAsk, explorer: ctiExplorer, sites: ctiSites, companies: ctiCompanies, builder: ctiBuilder, saved: ctiSaved }[tab] || ctiAsk;
  return fn(ds);
}

/* =============== 1. Overview =============== */
async function ctiOverview(ds) {
  const st = ctiS();
  $("#main").innerHTML = `<h2>Trials Intelligence</h2><p class="lead">ClinicalTrials.gov analytics: ask a question in plain words, or explore and build your own dashboard. Every number comes from ClinicalTrials.gov records for your watchlist indications.</p>
    <div class="cti-entry">
      <div class="card cti-askcard"><h3>Ask a question</h3><div class="flex" style="gap:8px"><input class="in" id="ctiOvQ" placeholder="e.g. Which companies have the most recruiting breast cancer trials?" style="flex:1"><button class="btn primary" id="ctiOvGo">Ask</button></div>
        <div class="cti-ex small">${["How many Phase 3 trials are recruiting for NSCLC?", "Rank companies by planned enrollment in each disease area", "Which hospitals in the United States have the most recruiting trials?"].map(q => `<button class="chipbtn" data-ovq="${esc(q)}">${esc(q)}</button>`).join("")}</div></div>
      <div class="card cti-askcard"><h3>Explore & build</h3><p class="small muted" style="margin:0 0 10px">Filter trials by phase, status, sponsor, disease, site and more; chart any metric by any dimension.</p>
        <div class="flex" style="gap:8px;flex-wrap:wrap"><a class="btn" href="#/cti/explorer">Trial Explorer</a><a class="btn" href="#/cti/builder">Dashboard Builder</a><a class="btn" href="#/cti/sites">Site Intelligence</a><a class="btn" href="#/cti/companies">Company Intelligence</a></div></div></div>
    <div id="ctiOvBody"></div>`;
  const go = q => { st.pendingQ = q; location.hash = "#/cti/ask"; };
  $("#ctiOvGo").onclick = () => $("#ctiOvQ").value.trim() && go($("#ctiOvQ").value.trim());
  $("#ctiOvQ").onkeydown = e => { if (e.key === "Enter" && e.target.value.trim()) go(e.target.value.trim()); };
  $$("[data-ovq]").forEach(b => b.onclick = () => go(b.dataset.ovq));
  const f = st.ovf = st.ovf || { q: "", from: "", to: "" };
  const set = CTI.apply(ds, { title: f.q, startFrom: f.from, startTo: f.to });
  const k = CTI.kpis(set), ctx = ctiCtx();
  $("#ctiOvBody").innerHTML = `${ctiDatasetBar(ds)}
    <div class="flex cti-ovf" style="gap:8px;flex-wrap:wrap;margin:10px 0"><input class="in" id="ctiOvS" type="search" placeholder="Search titles, acronyms" value="${esc(f.q)}" style="min-width:240px">
      <label class="small">Study start from <input class="in" type="date" id="ctiOvF" value="${esc(f.from)}"></label><label class="small">to <input class="in" type="date" id="ctiOvT" value="${esc(f.to)}"></label></div>
    <div class="sctiles cti-kpis">${[["Trials", k.trials], ["Recruiting", k.recruiting], ["Active, not recruiting", k.active], ["Completed", k.completed], ["Unique lead sponsors", k.sponsors], ["Countries", k.countries], ["Listed facilities", k.facilities]].map(([l, v]) => `<div class="stile"><div class="sv">${ctiFmt(v)}</div><div class="sl">${l}</div></div>`).join("")}</div>
    <div class="cti-grid">${[["ovPhase", "Trials by phase"], ["ovStatus", "Trials by recruitment status"], ["ovTa", "Trials by therapeutic area"], ["ovSponsor", "Top lead sponsors (trials)"], ["ovCountry", "Top countries (trials with a site there)"], ["ovYear", "Trials registered per year"], ["ovIv", "Trials by intervention type"]]
      .map(([id, t]) => `<div class="card"><h3 class="cti-h">${t}</h3>${ctiCanvas(id)}</div>`).join("")}</div>
    <p class="small muted">A trial can appear in several groups (two phases, therapeutic areas or countries), so group totals can exceed the number of trials. See Data & Methodology.</p>`;
  const deb = fn => { let t; return e => { clearTimeout(t); t = setTimeout(() => fn(e), 300); }; };
  $("#ctiOvS").oninput = deb(e => { f.q = e.target.value; ctiPage("overview").then(() => { const i = $("#ctiOvS"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }); });
  $("#ctiOvF").onchange = e => { f.from = e.target.value; ctiPage("overview"); }; $("#ctiOvT").onchange = e => { f.to = e.target.value; ctiPage("overview"); };
  const bar = async (id, dim, type, n, sortKey) => { let rows = CTI.aggregate(set, dim, ctx); rows = sortKey ? rows.sort((a, b) => String(a.key).localeCompare(String(b.key))) : CTI.rank(rows, "trials", n || 12); await ctiChart($("#" + id), type, rows.map(r => dim === "phase" || dim === "status" || dim === "ivType" ? ctiNice(r.key) : r.key), [{ label: "Trials", data: rows.map(r => r.trials) }]); };
  await bar("ovPhase", "phase", "bar", 12, 1); await bar("ovStatus", "status", "hbar"); await bar("ovTa", "ta", "hbar", 12); await bar("ovSponsor", "company", "hbar", 12); await bar("ovCountry", "country", "hbar", 12);
  await bar("ovYear", "regYear", "line", 60, 1); await bar("ovIv", "ivType", "donut");
}

/* =============== 2. Ask (rule-based interpretation; numbers from the engine) =============== */
const CTI_COND = [["nsclc|non[- ]small[- ]cell", "non-small[- ]cell lung|nsclc", null, "non-small cell lung cancer"], ["\\bsclc\\b|small[- ]cell lung", "small[- ]cell lung|sclc", "non[- ]small", "small cell lung cancer"],
  ["breast", "breast", null, "breast cancer"], ["tnbc|triple[- ]negative", "triple[- ]negative|tnbc", null, "triple-negative breast cancer"], ["pancrea|pdac", "pancrea", null, "pancreatic cancer"], ["prostate|mcrpc|crpc", "prostat", null, "prostate cancer"],
  ["melanoma", "melanoma", null, "melanoma"], ["myeloma", "myeloma", null, "multiple myeloma"], ["lymphoma|dlbcl", "lymphoma", null, "lymphoma"], ["\\baml\\b|acute myeloid", "acute myeloid|\\baml\\b", null, "acute myeloid leukaemia"],
  ["\\bcll\\b|chronic lymphocytic", "chronic lymphocytic|\\bcll\\b", null, "chronic lymphocytic leukaemia"], ["leuk(a)?emia", "leuk(a)?emia", null, "leukaemia"], ["colorectal|\\bcrc\\b|colon cancer|rectal cancer", "colorectal|colon|rectal", null, "colorectal cancer"],
  ["gastric|stomach", "gastric|stomach", null, "gastric cancer"], ["ovarian", "ovar", null, "ovarian cancer"], ["\\bhcc\\b|hepatocellular|liver cancer", "hepatocellular|liver", null, "liver cancer"], ["bladder|urothelial", "bladder|urothelial", null, "bladder / urothelial cancer"],
  ["renal cell|\\brcc\\b|kidney cancer", "renal cell|kidney", null, "kidney cancer"], ["glioblastoma|\\bgbm\\b|glioma", "gliom|glioblastoma", null, "glioma"], ["head and neck|hnscc", "head and neck|squamous cell carcinoma of head", null, "head and neck cancer"],
  ["cervical cancer", "cervi", null, "cervical cancer"], ["endometrial", "endometri", null, "endometrial cancer"], ["(o)?esophag", "esophag|oesophag", null, "oesophageal cancer"], ["lung cancer", "lung", null, "lung cancer"],
  // common non-oncology conditions, so a question about them is searched precisely (not as a whole therapeutic area)
  ["type 2 diabetes|type ii diabetes|\\bt2dm?\\b", "type 2 diabetes|type ii diabetes|t2dm", null, "type 2 diabetes"], ["type 1 diabetes|\\bt1dm?\\b", "type 1 diabetes|t1dm", null, "type 1 diabetes"],
  ["obesity|overweight", "obes|overweight", null, "obesity"], ["heart failure", "heart failure", null, "heart failure"], ["atrial fibrillation", "atrial fibrillation", null, "atrial fibrillation"],
  ["hypertension", "hypertension", null, "hypertension"], ["alzheimer", "alzheimer", null, "Alzheimer disease"], ["parkinson", "parkinson", null, "Parkinson disease"], ["multiple sclerosis", "multiple sclerosis", null, "multiple sclerosis"],
  ["migraine", "migraine", null, "migraine"], ["schizophren", "schizophren", null, "schizophrenia"], ["depress", "depress", null, "depression"], ["rheumatoid arthritis", "rheumatoid arthritis", null, "rheumatoid arthritis"],
  ["psoriatic arthritis", "psoriatic arthritis", null, "psoriatic arthritis"], ["psoriasis", "psoriasis", null, "psoriasis"], ["atopic dermatitis|eczema", "atopic dermatitis|eczema", null, "atopic dermatitis"],
  ["ulcerative colitis", "ulcerative colitis", null, "ulcerative colitis"], ["crohn", "crohn", null, "Crohn disease"], ["lupus|\\bsle\\b", "lupus", null, "systemic lupus erythematosus"],
  ["asthma", "asthma", null, "asthma"], ["\\bcopd\\b|chronic obstructive", "copd|chronic obstructive", null, "COPD"], ["idiopathic pulmonary fibrosis|\\bipf\\b", "idiopathic pulmonary fibrosis|ipf", null, "idiopathic pulmonary fibrosis"],
  ["chronic kidney disease|\\bckd\\b", "chronic kidney|ckd", null, "chronic kidney disease"], ["\\bmash\\b|\\bnash\\b|steatohepatitis", "mash|nash|steatohepatitis", null, "steatohepatitis"],
  ["\\bhiv\\b", "hiv", null, "HIV"], ["hepatitis b", "hepatitis b", null, "hepatitis B"], ["covid", "covid|sars-cov-2", null, "COVID-19"], ["influenza", "influenza", null, "influenza"], ["\\brsv\\b|respiratory syncytial", "rsv|respiratory syncytial", null, "respiratory syncytial virus"],
  ["sickle cell", "sickle cell", null, "sickle cell disease"], ["hemophilia|haemophilia", "h(a)?emophilia", null, "hemophilia"]];
/* drug classes and targets named in a question: searched on ClinicalTrials.gov as a term (e.g. "GLP-1") */
const CTI_CLASS = [["glp-?1", "GLP-1"], ["pd-?l1", "PD-L1"], ["pd-?1", "PD-1"], ["her2", "HER2"], ["egfr", "EGFR"], ["kras", "KRAS"], ["car[- ]?t\\b", "CAR-T"], ["antibody[- ]drug conjugate|\\badcs?\\b", "antibody-drug conjugate"],
  ["bispecific", "bispecific"], ["cdk ?4/6", "CDK4/6"], ["sglt-?2", "SGLT2"], ["\\bjak\\b", "JAK inhibitor"], ["\\bbtk\\b", "BTK inhibitor"], ["\\bparp\\b", "PARP inhibitor"], ["claudin ?18|cldn18", "claudin 18.2"], ["trop-?2", "TROP2"], ["dll3", "DLL3"], ["bcma", "BCMA"]];
const CTI_TA = [["oncolog|cancer|tumou?r|neoplasm|carcinoma", "Oncology"], ["cardio|heart|cardiac", "Cardiovascular"], ["neurolog|alzheimer|parkinson|epilep", "Neurology"], ["psychiatr|depress|schizo", "Psychiatry"],
  ["infect|viral|virus|hiv|covid|bacterial", "Infectious disease"], ["immunolog|autoimmun|lupus|rheumatoid", "Immunology"], ["diabet|metabolic|obesity|endocrin", "Metabolic & endocrine"], ["respirat|asthma|copd", "Respiratory"], ["dermatolog|psoria|atopic", "Dermatology"], ["ophthalm|retina|eye disease", "Ophthalmology"], ["haematolog|hematolog|anemia|anaemia", "Haematology"]];
const CTI_CO_ALIAS = { "bms": "Bristol-Myers Squibb", "bristol": "Bristol-Myers Squibb", "boehringer": "Boehringer Ingelheim", "merck": "Merck Sharp & Dohme", "msd": "Merck Sharp & Dohme", "astrazeneca": "AstraZeneca", "az": "AstraZeneca", "pfizer": "Pfizer",
  "roche": "Hoffmann-La Roche", "genentech": "Genentech", "novartis": "Novartis", "janssen": "Janssen", "j&j": "Janssen", "johnson": "Janssen", "gsk": "GlaxoSmithKline", "glaxosmithkline": "GlaxoSmithKline", "lilly": "Eli Lilly", "amgen": "Amgen", "sanofi": "Sanofi",
  "abbvie": "AbbVie", "takeda": "Takeda", "daiichi": "Daiichi Sankyo", "astellas": "Astellas", "bayer": "Bayer", "gilead": "Gilead", "regeneron": "Regeneron", "beigene": "BeiGene", "hengrui": "Jiangsu HengRui", "seagen": "Seagen", "eisai": "Eisai", "ipsen": "Ipsen", "servier": "Servier" };
/* ---------- live search: a question that names a disease, therapeutic area, company, drug or country is answered from
   ClinicalTrials.gov itself (all registered interventional studies for that question), not only from the watchlist data ---------- */
const CTI_COUNTRIES = ["United States", "United Kingdom", "Canada", "Mexico", "Brazil", "Argentina", "Chile", "Colombia", "Peru", "Germany", "France", "Italy", "Spain", "Portugal", "Netherlands", "Belgium", "Switzerland", "Austria", "Poland",
  "Czechia", "Hungary", "Romania", "Bulgaria", "Greece", "Sweden", "Norway", "Denmark", "Finland", "Ireland", "Israel", "Turkey", "Egypt", "South Africa", "Saudi Arabia", "United Arab Emirates", "India", "China", "Japan", "Korea", "Taiwan",
  "Hong Kong", "Singapore", "Malaysia", "Thailand", "Vietnam", "Philippines", "Indonesia", "Australia", "New Zealand", "Russia", "Ukraine"];
const CTI_DRUG_RX = /\b[a-z]{3,}(?:mab|nib|lisib|ciclib|parib|rafenib|tinib|glutide|gliflozin|gliptin|statin|sartan|pril|previr|buvir|ercept|acept|kinra|platin|taxel|rubicin|mycin|oxacin|azole|prazole|olol|dipine|parin|xaban|gatran|lukast|semide|thiazide|setron|tecan|mustine|degib|tegib|siran|rsen|dimab)\b/g;
const CTI_TA_TERM = { Oncology: "cancer", Cardiovascular: "cardiovascular disease", Neurology: "nervous system disease", Psychiatry: "mental disorder", "Infectious disease": "infection", Immunology: "autoimmune disease",
  "Metabolic & endocrine": "diabetes OR obesity OR metabolic disease", Respiratory: "respiratory tract disease", Dermatology: "skin disease", Ophthalmology: "eye disease", Haematology: "hematologic disease" };
const CTI_LIVE_MAX = 20000;
function ctiLiveScope(p) {
  const f = p.f, sc = { studyType: "INTERVENTIONAL", statuses: f.status || [], phases: f.phase || [], max: CTI_LIVE_MAX }, desc = [];
  if (f.condRx && p.condLabel) { sc.cond = `"${p.condLabel}"`; desc.push(`condition “${p.condLabel}”`); }
  else if (f.ta && f.ta[0]) { sc.cond = CTI_TA_TERM[f.ta[0]] || f.ta[0]; desc.push(`therapeutic area ${f.ta[0]} (searched as “${sc.cond}”)`); }
  if ((p.coNames || []).length) { sc.spons = p.coNames.map(c => `"${c}"`).join(" OR "); desc.push(`sponsor ${p.coNames.join(" or ")}`); }
  const drug = (p.drugCands || [])[0]; if (drug) { sc.intr = drug; desc.push(`intervention “${drug}”`); }
  if (p.classTerm) { sc.term = `"${p.classTerm}"`; desc.push(`term “${p.classTerm}”`); }
  if (f.country && f.country.length) { sc.locn = f.country.join(" OR "); desc.push(`a site in ${f.country.join(" or ")}`); }
  if (!sc.cond && !sc.spons && !sc.intr && !sc.locn && !sc.term) return null;
  if (sc.statuses.length) desc.push(`status ${sc.statuses.map(ctiNice).join(" or ")}`);
  if (sc.phases.length) desc.push(sc.phases.map(ctiNice).join(" or "));
  sc.desc = desc; return sc;
}
const CTI_LIVE = new Map();
async function ctiLiveLoad(sc, progEl) {
  const key = JSON.stringify([sc.cond, sc.spons, sc.intr, sc.locn, sc.term, sc.statuses, sc.phases]), hit = CTI_LIVE.get(key);
  if (hit && Date.now() - new Date(hit.loadedAt) < 6 * 3600000) return hit;
  const out = h => { if (progEl && progEl.isConnected) progEl.innerHTML = h; };
  out("Connecting to ClinicalTrials.gov…");
  const ds = await CTI.load(sc, (n, total) => out(`<div class="cti-progress"><i style="width:${total ? Math.min(100, 100 * n / Math.min(total, CTI_LIVE_MAX)) : 10}%"></i></div>Loaded ${ctiFmt(n)}${total != null ? ` of ${ctiFmt(Math.min(total, CTI_LIVE_MAX))}` : ""} studies…`));
  ds.label = `Live ClinicalTrials.gov search for this question – ${sc.desc.join(", ")}; interventional studies`;
  ds.live = true; CTI_LIVE.set(key, ds); if (CTI_LIVE.size > 6) CTI_LIVE.delete(CTI_LIVE.keys().next().value);
  return ds;
}
/* for the Intelligence 360° research assistant (runs in a frame and calls this through window.parent) */
window.ctiLiveSummary = async (q, progEl) => {
  const base = (await ctiData()) || { trials: [], sites: [] }, p = ctiParse(q, base);
  if (p.limit) return { none: p.limit };
  const sc = ctiLiveScope(p);
  if (!sc) return { none: "The question names no disease, therapeutic area, company, drug or country, so ClinicalTrials.gov was not searched." };
  const ds = await ctiLiveLoad(sc, progEl), p2 = ctiParse(q, ds);
  if (p2.companies.length) p2.f.sponsor = p2.companies.flatMap(c => c.sponsors);
  const set = CTI.apply(ds, p2.f), k = CTI.kpis(set), agg = dim => CTI.rank(CTI.aggregate(set, dim, ctiCtx()), "trials", 8).map(r => [dim === "phase" || dim === "status" ? ctiNice(r.key) : r.key, r.trials]);
  return { desc: sc.desc, total: ds.totalAvailable, loaded: ds.trials.length, truncated: ds.truncated, errors: ds.errors, matching: set.trials.length, k, phase: agg("phase"), status: agg("status"), sponsors: agg("company"),
    recent: set.trials.slice().sort((a, b) => String(b.lastUpdate).localeCompare(String(a.lastUpdate))).slice(0, 10).map(t => ({ nct: t.nct, title: t.title, sponsor: t.sponsor, phase: ctiNice(t.phase), status: ctiNice(t.status), url: t.url })) };
};
window.ctiOpenAsk = q => { ctiS().pendingQ = q; if (location.hash === "#/cti/ask") ctiPage("ask"); else location.hash = "#/cti/ask"; };
function ctiParse(q, ds) {
  const t = " " + q.toLowerCase().replace(/[’']/g, "'") + " ", f = {}, notes = [], out = { f, notes, metric: "trials", dim: null, dim2: null, top: 10, intent: "rank" };
  // phases
  const ph = []; if (/early phase\s*(1|i)\b/.test(t)) ph.push("EARLY_PHASE1"); if (/phase\s*(1|i)\s*\/\s*(2|ii)\b|phase\s*1\/2/.test(t)) ph.push("PHASE1", "PHASE2");
  else { if (/phase\s*(1|i)\b(?!\s*\/)/.test(t) && !/early phase/.test(t)) ph.push("PHASE1"); if (/phase\s*(2|ii)\b/.test(t)) ph.push("PHASE2"); }
  if (/phase\s*(3|iii)\b/.test(t)) ph.push("PHASE3"); if (/phase\s*(4|iv)\b/.test(t)) ph.push("PHASE4"); if (ph.length) f.phase = ctiU(ph);
  // statuses
  const ss = []; if (/not yet recruiting/.test(t)) ss.push("NOT_YET_RECRUITING"); if (/active,? not recruiting/.test(t)) ss.push("ACTIVE_NOT_RECRUITING");
  if (/\brecruiting\b/.test(t.replace(/not yet recruiting|active,? not recruiting|not recruiting to recruiting/g, ""))) ss.push("RECRUITING"); if (/\bcompleted\b/.test(t)) ss.push("COMPLETED"); if (/terminated/.test(t)) ss.push("TERMINATED"); if (/suspended/.test(t)) ss.push("SUSPENDED"); if (/withdrawn/.test(t)) ss.push("WITHDRAWN");
  if (/currently active|\bactive\b(?!,? not)/.test(t) && !ss.length) ss.push("RECRUITING", "ACTIVE_NOT_RECRUITING", "ENROLLING_BY_INVITATION", "NOT_YET_RECRUITING");
  if (ss.length && !/changed from/.test(t)) f.status = ctiU(ss);
  // condition (most specific first), else therapeutic area
  const cond = CTI_COND.find(([rx]) => new RegExp(rx, "i").test(t));
  if (cond) { f.condRx = cond[1]; if (cond[2]) f.condNot = cond[2]; out.condLabel = cond[3]; }
  else { const ta = CTI_TA.find(([rx]) => new RegExp(rx, "i").test(t)); if (ta) { f.ta = [ta[1]]; out.condLabel = ta[1].toLowerCase(); } }
  // countries (from the dataset) + common aliases
  const countries = ctiU(ds.sites.map(x => x.country)); const cts = [];
  if (/\b(us|usa|u\.s\.|united states|american)\b/.test(t)) cts.push("United States"); if (/\b(uk|united kingdom|britain)\b/.test(t)) cts.push("United Kingdom");
  [...countries, ...CTI_COUNTRIES].forEach(c => { if (c.length > 3 && t.includes(" " + c.toLowerCase())) cts.push(c); }); if (cts.length) f.country = ctiU(cts);
  // companies: aliases + any lead sponsor whose distinctive first word appears
  const sponsors = ctiU(ds.trials.map(x => x.sponsor)), hits = [];
  for (const [a, name] of Object.entries(CTI_CO_ALIAS)) if (new RegExp(`[^a-z]${a.replace(/[.*+?^${}()|[\]\\&]/g, "\\$&")}[^a-z]`).test(t)) hits.push(name);
  const GENERIC = /^(university|hospital|national|institute|the|centre|center|medical|cancer|clinical|research|foundation|college|children|memorial|general|first|second|third|affiliated|peking|sun|zhejiang|fudan|shanghai|beijing|tata|mayo|sichuan|china|chinese|korea|seoul|tokyo|m\.d\.|memorial|oncology|pharmaceutical|pharmaceuticals|pharma|therapeutics|biotech|biotechnology|health|healthcare|sciences|science|bio|group|company|companies|trials|trial|study|studies|cooperative|network|lung|breast|active|recruiting|planned|patients|global|international|society|alliance|hospitals)$/i;
  const COUNTRY_W = new Set(CTI_COUNTRIES.map(c => c.toLowerCase().split(" ")[0]));   // "Japan Clinical Oncology Group" is not meant by "in Japan"
  for (const sp of sponsors) { const w = (sp.toLowerCase().match(/[a-z][a-z&.-]{3,}/) || [""])[0]; if (w && !GENERIC.test(w) && !COUNTRY_W.has(w) && !(cond && new RegExp(cond[0], "i").test(" " + w + " ")) && new RegExp(`[^a-z]${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[^a-z]`).test(t)) hits.push(sp); }
  const coNames0 = ctiU(hits), coNames = coNames0.filter(n => !coNames0.some(o => o !== n && n.toLowerCase().includes(o.toLowerCase())));   /* "Novartis Pharmaceuticals" is part of "Novartis" */ const matchSp = name => sponsors.filter(sp => sp.toLowerCase().includes(name.toLowerCase()) || name.toLowerCase().includes(sp.toLowerCase().split(/[ ,]/)[0]) && sp.length > 3 && name.toLowerCase().split(" ")[0] === sp.toLowerCase().split(/[ ,]/)[0]);
  out.companies = coNames.map(n => ({ name: n, sponsors: ctiU(matchSp(n)) })).filter(c => c.sponsors.length);
  // drug
  const DRUG_STOP = /^(trials?|cancer|cancers|the|patients|each|company|companies|recruiting|phase|disease|this|that|which|sites?|hospitals?|active|clinical|planned|enrollment|enrolment|oncology|tumou?rs?|any|all|most|highest|countries|country|sponsors?|studies|study|interventional|people|participants|type|stage|advanced|metastatic|adults?|children|pediatric|paediatric|women|men|line|first|second|treatment|therapy|therapies|newly|relapsed|refractory|early|late|chronic|acute|severe|moderate|mild)$/;
  const condWords = cond ? new RegExp(cond[0], "i") : null;
  const dm = t.match(/(?:for|of|with|drug|using)\s+(?:the drug\s+)?([a-z0-9][a-z0-9-]{3,})/g);
  if (dm) for (const m of dm) { const w = m.split(/\s+/).pop(); if (DRUG_STOP.test(w) || (condWords && condWords.test(" " + w + " ")) || CTI_TA.some(([rx]) => new RegExp(rx).test(w))) continue; const wr = new RegExp("\\b" + w + "\\b", "i"); /* w is only letters, digits and hyphens */ if (ds.trials.some(x => x.interventions.some(i => wr.test(`${i.name} ${i.otherNames.join(" ")}`)))) { f.intervention = w; break; } }
  // for the live ClinicalTrials.gov search: company names as written in the question, and words that look like drug names
  // (generic-name stems such as -mab / -nib / -glutide, or codes such as MK-3475 / BNT327) even when they are not in the loaded data
  out.coNames = coNames;
  const cls = CTI_CLASS.find(([rx]) => new RegExp(rx, "i").test(t)); if (cls) out.classTerm = cls[1];
  out.drugCands = ctiU([f.intervention, ...(t.match(CTI_DRUG_RX) || []), ...(t.match(/\b[a-z]{2,5}-?\d{3,6}[a-z]?\b/g) || []).filter(w => !/^(covid|phase|nct)/.test(w))].filter(Boolean));
  if (/pharmaceutical|pharma|biotech|industry/.test(t)) { f.sponsorClass = ["INDUSTRY"]; notes.push("“Pharmaceutical / biotech companies” = lead sponsors that CT.gov classes as Industry; universities, cooperative groups and government sponsors are left out."); }
  // metric
  if (/planned (patient )?enrol|planned patient|patients? planned|estimated enrol/.test(t)) out.metric = "planned";
  else if (/enrol|participants/.test(t)) out.metric = "enrollment";
  else if (/number of (active )?(clinical[- ]trial )?sites|most (active )?sites|site count/.test(t)) out.metric = "sites";
  else if (/most recruiting|largest number of recruiting|recruiting trials/.test(t) && !f.status) out.metric = "recruiting";
  // grouping
  if (/compare|versus|\bvs\.?\b/.test(t) && out.companies.length >= 2) out.intent = "compare";
  else if (/changed from|recently changed|status change|switched/.test(t)) out.intent = "changes";
  else if (/countr/.test(t) && /which|top|most|rank|highest|by country/.test(t)) out.dim = "country";
  else if (/hospital|site|facilit|centre|center|institution/.test(t) && /which|top|most|rank|list|participat/.test(t)) out.dim = "hospital";
  else if (/countr/.test(t) && /which|top|most|rank|by country/.test(t)) out.dim = "country";
  else if (/compan|sponsor|pharma|biotech|manufacturer/.test(t) && /which|top|most|rank|highest|largest|by compan|conducting/.test(t)) out.dim = "company";
  else if (/by phase|per phase|each phase/.test(t)) out.dim = "phase";
  else if (/by status|per status/.test(t)) out.dim = "status";
  else if (/over time|trend|per year|by year|each year|registered/.test(t)) out.dim = "regYear";
  else if (/how many|number of|count/.test(t)) out.intent = "count";
  else if (/show|list|all .*trials|which trials|what trials|find trials/.test(t) || (f.intervention && !out.dim)) out.intent = "list";
  if (out.dim === "company" && /each (disease|therapeutic) area|by (disease|therapeutic) area|in each indication|per indication|each indication/.test(t)) { out.dim2 = "company"; out.dim = /indication/.test(t) ? "disease" : "ta"; }
  if (out.metric === "sites" && !out.dim && out.intent !== "count") out.dim = "country";
  const nm = t.match(/top\s+(\d{1,2})/); if (nm) out.top = +nm[1];
  if (out.dim === "hospital" && f.country && f.country.length) { f.country = f.country; }
  // clarification / limitations
  if (/specific drug|a drug\b/.test(t) && !f.intervention) out.clarify = { q: "Which drug? Type its name or code, for example “pembrolizumab” or “BNT327”." };
  else if (out.intent === "rank" && !out.dim) out.clarify = { q: "How should I break this down?", opts: [["company", "By company"], ["country", "By country"], ["hospital", "By hospital"], ["phase", "By phase"], ["count", "Just count the trials"]] };
  if (/cost|price|revenue|sales|budget|success rate|probability/.test(t)) out.limit = "ClinicalTrials.gov does not hold costs, sales, budgets or success probabilities, so this cannot be answered from CT.gov data.";
  if (/site recruitment|sites? recruiting/.test(t)) notes.push("Site recruitment status is taken from each location's own status in the record, not from the trial's overall status.");
  return out;
}
function ctiDescribe(f, p) {
  const b = [];
  if (p && p.condLabel && f.condRx) b.push(`condition: ${p.condLabel} (matched on the record's conditions/MeSH terms)`);
  if (f.ta) b.push(`therapeutic area: ${f.ta.join(", ")} (from CT.gov MeSH terms)`);
  if (f.phase) b.push(`phase: ${f.phase.map(ctiNice).join(" or ")}`); if (f.status) b.push(`overall status: ${f.status.map(ctiNice).join(" or ")}`);
  if (f.sponsorClass) b.push(`sponsor type: ${f.sponsorClass.map(ctiNice).join(", ")}`); if (f.country) b.push(`country: ${f.country.join(", ")}`); if (f.sponsor) b.push(`lead sponsor: ${f.sponsor.slice(0, 4).join("; ")}${f.sponsor.length > 4 ? "…" : ""}`); if (f.intervention) b.push(`intervention name contains “${f.intervention}”`);
  return b.length ? b.join(" · ") : "no filters (the whole dataset)";
}
async function ctiAsk(ds) {
  const st = ctiS();
  $("#main").innerHTML = `<h2>Ask</h2><p class="lead">Ask in plain words. A question that names a disease, therapeutic area, company, drug or country searches all of ClinicalTrials.gov for it; other questions use your watchlist data. The question is turned into filters, a metric and a grouping – nothing is estimated.</p>
    <div class="card"><div class="flex" style="gap:8px"><input class="in" id="ctiQ" placeholder="Ask about trials, companies, hospitals, countries or enrollment" style="flex:1;font-size:15px"><button class="btn primary" id="ctiGo">Analyse</button><button class="btn ghost" id="ctiClear">Clear</button></div>
      <div class="cti-ex small">${["Which pharmaceutical companies have the highest planned patient enrollment in oncology trials?", "Rank companies by planned enrollment in each disease area", "Which hospitals in the United States have the highest number of recruiting trials?", "How many Phase 3 trials are currently recruiting for NSCLC?", "Compare BMS and Boehringer Ingelheim clinical-trial activity", "Which companies are conducting the most pancreatic cancer trials?", "Which countries have the highest number of active clinical-trial sites?", "Identify trials that recently changed from not recruiting to recruiting"].map(q => `<button class="chipbtn" data-ex="${esc(q)}">${esc(q)}</button>`).join("")}</div>
      ${(st.questions || []).length ? `<div class="small muted" style="margin-top:8px">Recent: ${st.questions.slice(0, 6).map(q => `<a href="#" data-rq="${esc(q)}">${esc(q.length > 60 ? q.slice(0, 58) + "…" : q)}</a>`).join(" · ")}</div>` : ""}</div>
    ${ds ? ctiDatasetBar(ds) : ""}<div id="ctiAns"></div>`;
  const run = async q => { if (!q) return; $("#ctiQ").value = q; st.questions = ctiU([q, ...(st.questions || [])]).slice(0, 20); try { await ctiIdb.set("questions", st.questions); } catch { } if (ds) ctiAnswer(ds, q); };
  $("#ctiGo").onclick = () => run($("#ctiQ").value.trim()); $("#ctiQ").onkeydown = e => { if (e.key === "Enter") run(e.target.value.trim()); };
  $("#ctiClear").onclick = () => { $("#ctiQ").value = ""; $("#ctiAns").innerHTML = ""; ctiKillCharts(); };
  $$("[data-ex]").forEach(b => b.onclick = () => run(b.dataset.ex)); $$("[data-rq]").forEach(a => a.onclick = e => { e.preventDefault(); run(a.dataset.rq); });
  if (st.pendingQ) { const q = st.pendingQ; st.pendingQ = null; run(q); }
}
async function ctiAnswer(ds, q, override, live) {
  ctiKillCharts();
  const box = $("#ctiAns"), p = ctiParse(q, ds); Object.assign(p, override || {});
  if (p.limit) { box.innerHTML = `<div class="card"><b>Not available in ClinicalTrials.gov</b><p class="small" style="margin:6px 0 0">${esc(p.limit)}</p></div>`; return; }
  if (p.clarify && !override) {
    box.innerHTML = `<div class="card cti-clar"><b>${esc(p.clarify.q)}</b>${p.clarify.opts ? `<div class="flex" style="gap:6px;flex-wrap:wrap;margin-top:8px">${p.clarify.opts.map(([k, l]) => `<button class="btn sm" data-cl="${k}">${l}</button>`).join("")}</div>` : ""}</div>`;
    $$("[data-cl]").forEach(b => b.onclick = () => ctiAnswer(ds, q, b.dataset.cl === "count" ? { intent: "count", clarify: null } : { dim: b.dataset.cl, intent: "rank", clarify: null })); return;
  }
  // live search: the question names something ClinicalTrials.gov can be searched for → answer from all registered trials for it
  if (!live && p.intent !== "changes") {
    const sc = ctiLiveScope(p);
    if (sc) {
      box.innerHTML = `<div class="card"><b>Searching ClinicalTrials.gov</b><p class="small muted" style="margin:6px 0">${esc(sc.desc.join(" · "))} – all registered interventional studies</p><div id="ctiLiveProg" class="small"></div></div>`;
      let lds = null; try { lds = await ctiLiveLoad(sc, $("#ctiLiveProg")); } catch (e) { box.innerHTML = `<div class="card"><b>ClinicalTrials.gov could not be searched</b><p class="small" style="margin:6px 0 0">${esc(e.message)}. Try again in a moment.</p></div>`; return; }
      if (!lds.trials.length) { box.innerHTML = `<div class="card"><b>ClinicalTrials.gov has no interventional studies for this search.</b><p class="small" style="margin:6px 0 0">Searched for: ${esc(sc.desc.join(" · "))}.${lds.errors.length ? " Problem: " + esc(lds.errors[0]) : ""}</p></div>`; return; }
      return ctiAnswer(lds, q, override, sc);
    }
  }
  const ctx = ctiCtx();
  if (p.companies.length && p.intent !== "compare") p.f.sponsor = p.companies.flatMap(c => c.sponsors);
  const set = CTI.apply(ds, p.f), mDef = CTI.METRICS[p.metric], limits = [...p.notes];
limits.push(`Data: ${ds.label}${ds.truncated ? ` – only the first ${ctiFmt(ds.trials.length)} of ${ctiFmt(ds.totalAvailable)} matching studies were loaded, so counts and rankings reflect that sample; ask a narrower question (add a phase, status, country or company) for complete counts.` : "."}`);
  if (!live) limits.push("The question named no disease, therapeutic area, company, drug or country to search ClinicalTrials.gov for, so it was answered from your watchlist data.");
  if (!set.trials.length) {
    box.innerHTML = `<div class="card"><b>No trials match this question.</b><p class="small" style="margin:6px 0">Filters applied: ${esc(ctiDescribe(p.f, p))}.</p><p class="small muted" style="margin:0">${live ? `ClinicalTrials.gov returned ${ctiFmt(ds.trials.length)} studies for the search (${esc(live.desc.join(" · "))}), but none matches every filter above.` : `The question was answered from your watchlist data (${esc(ctiWatchInds().join(", "))}). Name a disease, company, drug or country to search all of ClinicalTrials.gov.`}</p></div>`;
    return;
  }
  let html = "", chart = null, table = [], ncts = [], direct = "", findings = [];
  const mVal = r => r[p.metric], fmtM = r => p.metric === "planned" ? `${ctiFmt(r.planned)} planned participants (sum of ESTIMATED study enrollment)` : p.metric === "enrollment" ? `${ctiFmt(r.enrollment)} participants (${ctiFmt(r.enrollmentDetail.planned)} planned, ${ctiFmt(r.enrollmentDetail.actual)} actual${r.enrollmentDetail.unknown ? `, ${r.enrollmentDetail.unknown} not reported` : ""})` : `${ctiFmt(mVal(r))} ${p.metric === "trials" ? "trials" : (CTI.METRICS[p.metric] || "").toLowerCase().replace(/^number of /, "")}`;
  if (p.metric === "enrollment" || p.metric === "planned") limits.push(CTI.METHOD[p.metric], CTI.METHOD.enrollment);
  if (p.intent === "changes") {
    const ch = (ctiS().changes || []).filter(c => c.field === "Overall status" && c.now === "RECRUITING" && /NOT_YET_RECRUITING|ACTIVE_NOT_RECRUITING|ENROLLING_BY_INVITATION|SUSPENDED|WITHDRAWN/.test(c.prev));
    if (!ch.length) { box.innerHTML = `<div class="card"><b>No status changes recorded yet.</b><p class="small" style="margin:6px 0 0">Changes are detected by comparing each daily automatic refresh with the previous one. ClinicalTrials.gov's API does not provide past statuses in the study record, so changes appear from the next refresh onwards.</p></div>`; return; }
    direct = `${ch.length} trial${ch.length === 1 ? "" : "s"} changed to Recruiting since an earlier refresh.`; table = ch.map(c => ({ "NCT ID": c.nct, Title: c.title, From: ctiNice(c.prev), To: ctiNice(c.now), "Detected": c.detected, Link: c.source })); ncts = ch.map(c => c.nct);
    html = `<table class="qtable">${table.slice(0, 200).map(r => `<tr><td>${ctiLink(r["NCT ID"])}</td><td>${esc(r.Title)}</td><td>${esc(r.From)} → ${esc(r.To)}</td><td class="nowrap">${esc(r.Detected)}</td></tr>`).join("")}</table>`;
  } else if (p.intent === "compare") {
    const rows = p.companies.slice(0, 4).map(c => { const sub = CTI.apply(ds, { ...p.f, sponsor: c.sponsors }); const k = CTI.kpis(sub); const ag = CTI.aggregate(sub, "phase", ctx); const enr = CTI.aggregate(sub, "sponsorClass", ctx).reduce((a, r) => ({ s: a.s + r.enrollment, pl: a.pl + r.enrollmentDetail.planned }), { s: 0, pl: 0 }); return { name: c.name, sponsors: c.sponsors, k, ag, enr, ncts: sub.trials.map(t => t.nct) }; });
    direct = rows.map(r => `${r.name}: ${ctiFmt(r.k.trials)} trials (${ctiFmt(r.k.recruiting)} recruiting) in ${ctiFmt(r.k.countries)} countries`).join("; ") + ".";
    table = rows.map(r => ({ Company: r.name, "Sponsor names counted": r.sponsors.join("; "), Trials: r.k.trials, Recruiting: r.k.recruiting, "Active, not recruiting": r.k.active, Completed: r.k.completed, Countries: r.k.countries, Facilities: r.k.facilities, "Enrollment (sum of study totals)": r.enr.s }));
    const phases = ctiU(rows.flatMap(r => r.ag.map(a => a.key))).sort();
    chart = { type: "bar", labels: phases.map(ctiNice), sets: rows.map(r => ({ label: r.name, data: phases.map(ph => (r.ag.find(a => a.key === ph) || { trials: 0 }).trials) })), title: "Trials by phase" };
    ncts = rows.flatMap(r => r.ncts); findings = rows.map(r => `${r.name}: lead sponsor names counted – ${r.sponsors.slice(0, 3).join("; ")}${r.sponsors.length > 3 ? "…" : ""} (no parent-company merging).`);
    html = `<table class="qtable">${["Company", "Trials", "Recruiting", "Active, not recruiting", "Completed", "Countries", "Facilities", "Enrollment (sum of study totals)"].map(h => `<th>${h}</th>`).join("")}${table.map(r => `<tr><td><b>${esc(r.Company)}</b></td>${["Trials", "Recruiting", "Active, not recruiting", "Completed", "Countries", "Facilities", "Enrollment (sum of study totals)"].map(h => `<td>${ctiFmt(r[h])}</td>`).join("")}</tr>`).join("")}</table>`;
  } else if (p.intent === "count" || p.intent === "list") {
    const k = CTI.kpis(set); const ph = CTI.aggregate(set, "phase", ctx).sort((a, b) => String(a.key).localeCompare(b.key));
    direct = `${ctiFmt(k.trials)} trial${k.trials === 1 ? "" : "s"} match (${ctiFmt(k.recruiting)} recruiting), from ${ctiFmt(k.sponsors)} lead sponsors, with ${ctiFmt(k.sites)} listed sites in ${ctiFmt(k.countries)} countries.`;
    findings = CTI.rank(CTI.aggregate(set, "company", ctx), "trials", 3).map(r => `${r.key}: ${r.trials} trial${r.trials === 1 ? "" : "s"}`);
    chart = { type: "bar", labels: ph.map(r => ctiNice(r.key)), sets: [{ label: "Trials", data: ph.map(r => r.trials) }], title: "Matching trials by phase" };
    ncts = set.trials.map(t => t.nct); table = set.trials.map(ctiTrialRow);
    html = `<table class="qtable"><tr><th>NCT ID</th><th>Title</th><th>Sponsor</th><th>Phase</th><th>Status</th><th>Enrollment</th></tr>${set.trials.slice(0, 100).map(t => `<tr><td>${ctiLink(t.nct)}</td><td>${esc(t.title)}</td><td>${esc(t.sponsor)}</td><td>${esc(ctiNice(t.phase))}</td><td>${esc(ctiNice(t.status))}</td><td class="nowrap">${t.enrollment == null ? "Not reported" : ctiFmt(t.enrollment) + " " + ctiNice(t.enrollmentType).toLowerCase()}</td></tr>`).join("")}</table>${set.trials.length > 100 ? `<div class="small muted">First 100 of ${ctiFmt(set.trials.length)} – download for all.</div>` : ""}`;
  } else if (p.dim2) {
    const groups = CTI.within(set, p.dim, p.dim2, p.metric, 5, ctx);
    direct = `Top companies by ${p.metric === "enrollment" ? "planned / reported enrollment" : CTI.METRICS[p.metric].toLowerCase()} within each ${CTI.DIMS[p.dim].toLowerCase()} (${groups.length} groups).`;
    findings = groups.slice(0, 4).map(g => `${g.group}: ${g.rows[0] ? `${g.rows[0].key} leads with ${fmtM(g.rows[0])}` : "no data"}`);
    table = groups.flatMap(g => g.rows.map((r, i) => ({ [CTI.DIMS[p.dim]]: g.group, Rank: i + 1, Company: r.key, Value: mVal(r), Trials: r.trials, "Planned enrollment": r.enrollmentDetail.planned, "Actual enrollment": r.enrollmentDetail.actual, "Enrollment not reported (trials)": r.enrollmentDetail.unknown, "NCT IDs": r.ncts.join("; ") })));
    ncts = ctiU(groups.flatMap(g => g.rows.flatMap(r => r.ncts)));
    if (p.dim === "ta" || p.dim === "disease") limits.push("A trial whose conditions map to several therapeutic areas / MeSH terms is counted in each of them (classification from the record's MeSH tree).");
    html = groups.map(g => `<div class="cti-group"><h4>${esc(g.group)} <span class="small muted">· ${g.groupTrials} trials</span></h4><table class="qtable"><tr><th>#</th><th>Company</th><th>${esc(mDef)}</th><th>Trials</th><th>Contributing trials</th></tr>${g.rows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.key)}</td><td>${p.metric === "enrollment" ? `${ctiFmt(r.enrollment)}<div class="small muted">${ctiFmt(r.enrollmentDetail.planned)} planned · ${ctiFmt(r.enrollmentDetail.actual)} actual${r.enrollmentDetail.unknown ? ` · ${r.enrollmentDetail.unknown} not reported` : ""}</div>` : ctiFmt(mVal(r))}</td><td>${r.trials}</td><td class="small">${r.ncts.slice(0, 6).map(ctiLink).join(", ")}${r.ncts.length > 6 ? ` +${r.ncts.length - 6}` : ""}</td></tr>`).join("")}</table></div>`).join("");
  } else {
    const rows = CTI.rank(CTI.aggregate(set, p.dim, ctx).filter(r => r.key !== CTI.NR || p.dim !== "hospital"), p.metric, p.top);
    if (CTI.SITE_DIMS.includes(p.dim)) limits.push(`${CTI.DIMS[p.dim]} figures are site-level: a trial is counted once per ${p.dim === "hospital" ? "facility" : p.dim} where it lists a site. ${p.metric === "enrollment" ? "Enrollment is the study's total (usually worldwide), not the enrollment at that " + p.dim + "." : ""}`);
    direct = rows.length ? `${rows[0].key} ranks first with ${fmtM(rows[0])}${rows[1] ? `, followed by ${rows[1].key} (${ctiFmt(mVal(rows[1]))})${rows[2] ? ` and ${rows[2].key} (${ctiFmt(mVal(rows[2]))})` : ""}` : ""}.` : "No groups found.";
    findings = rows.slice(0, 3).map((r, i) => `#${i + 1} ${r.key}: ${fmtM(r)} across ${r.trials} trial${r.trials === 1 ? "" : "s"}${p.dim !== "company" ? `, ${r.sponsors} sponsor${r.sponsors === 1 ? "" : "s"}` : ""}`);
    chart = { type: p.dim === "regYear" || p.dim === "year" ? "line" : "hbar", labels: rows.map(r => p.dim === "phase" || p.dim === "status" ? ctiNice(r.key) : r.key), sets: [{ label: CTI.METRICS[p.metric], data: rows.map(mVal) }], title: `${CTI.METRICS[p.metric]} by ${CTI.DIMS[p.dim].toLowerCase()}` };
    if (p.dim === "regYear" || p.dim === "year") { rows.sort((a, b) => String(a.key).localeCompare(b.key)); chart.labels = rows.map(r => r.key); chart.sets[0].data = rows.map(mVal); }
    table = rows.map((r, i) => ({ Rank: i + 1, [CTI.DIMS[p.dim]]: r.key, [CTI.METRICS[p.metric]]: mVal(r), Trials: r.trials, Recruiting: r.recruiting, "Unique sponsors": r.sponsors, Sites: r.sites, "Planned enrollment": r.enrollmentDetail.planned, "Actual enrollment": r.enrollmentDetail.actual, "NCT IDs": r.ncts.join("; ") }));
    ncts = ctiU(rows.flatMap(r => r.ncts));
    html = `<table class="qtable"><tr><th>#</th><th>${esc(CTI.DIMS[p.dim])}</th><th>${esc(CTI.METRICS[p.metric])}</th><th>Trials</th><th>Recruiting</th><th>Sponsors</th><th>Contributing trials</th></tr>${rows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.key)}</td><td>${p.metric === "enrollment" ? `${ctiFmt(r.enrollment)}<div class="small muted">${ctiFmt(r.enrollmentDetail.planned)} planned · ${ctiFmt(r.enrollmentDetail.actual)} actual</div>` : ctiFmt(mVal(r))}</td><td>${r.trials}</td><td>${r.recruiting}</td><td>${r.sponsors}</td><td class="small">${r.ncts.slice(0, 5).map(ctiLink).join(", ")}${r.ncts.length > 5 ? ` +${r.ncts.length - 5}` : ""}</td></tr>`).join("")}</table>`;
  }
  const label = { company: "company", hospital: "hospital", country: "country" };
  box.innerHTML = `<div class="card cti-answer">
      <div class="cti-sec"><div class="cti-lbl">A · Answer</div><div class="cti-direct">${esc(direct)}</div></div>
      ${findings.length ? `<div class="cti-sec"><div class="cti-lbl">B · Key findings</div><ul class="small">${findings.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
      ${chart ? `<div class="cti-sec"><div class="cti-lbl">C · ${esc(chart.title)}</div>${ctiCanvas("ctiAChart", Math.max(220, Math.min(460, 28 * chart.labels.length + 60)))}</div>` : ""}
      <div class="cti-sec"><div class="cti-lbl">D · Supporting table</div><div class="tablewrap">${html}</div></div>
      <div class="cti-sec"><div class="cti-lbl">E · Method and filters</div><div class="small">Filters: ${esc(ctiDescribe(p.f, p))}${p.companies.length ? ` · companies: ${esc(p.companies.map(c => c.name).join(", "))} (matched lead sponsor names, no parent merging${ctiS().applyMapping ? " – verified mapping on" : ""})` : ""}.<br>Metric: ${esc(mDef || "")} – ${esc(CTI.METHOD[p.metric] || "")}${p.dim ? `<br>Grouped by ${esc(CTI.DIMS[p.dim].toLowerCase())}${p.dim2 ? `, then ${esc(CTI.DIMS[p.dim2].toLowerCase())} ranked within each` : ""}.` : ""}<br>Base: ${ctiFmt(set.trials.length)} matching trials, ${ctiFmt(set.sites.length)} site records.</div></div>
      <div class="cti-sec"><div class="cti-lbl">F · Source trials (${ctiFmt(ncts.length)})</div><div class="small cti-ncts">${ncts.slice(0, 60).map(ctiLink).join(" ")}${ncts.length > 60 ? ` … and ${ctiFmt(ncts.length - 60)} more in the download` : ""}</div></div>
      <div class="cti-sec"><div class="cti-lbl">G · Limitations</div><ul class="small">${ctiU(limits).map(x => `<li>${esc(x)}</li>`).join("")}<li>The question was interpreted by rules (no AI model): check the filters above match what you meant.</li></ul></div>
      <div class="cti-sec"><div class="cti-lbl">H · Export</div><div class="flex" style="gap:8px"><button class="btn sm" id="ctiAx">Excel</button><button class="btn sm" id="ctiAc">CSV</button><button class="btn sm" id="ctiAt">Contributing trials (Excel)</button></div></div></div>`;
  if (chart) await ctiChart($("#ctiAChart"), chart.type, chart.labels, chart.sets);
  const nm = "trials-intelligence-" + new Date().toISOString().slice(0, 10);
  $("#ctiAx").onclick = () => ctiExport(table, nm, "xlsx"); $("#ctiAc").onclick = () => ctiExport(table, nm, "csv");
  $("#ctiAt").onclick = () => { const set2 = new Set(ncts); ctiExport(ds.trials.filter(t => set2.has(t.nct)).map(ctiTrialRow), nm + "-trials", "xlsx"); };
}

/* =============== 3. Trial Explorer =============== */
const CTI_FIELDS = [
  ["Trial", [["nct", "NCT ID(s)", "text"], ["title", "Study title / acronym", "text"], ["status", "Overall status", "check", CTI_STATUSES], ["studyType", "Study type", "check"], ["phase", "Phase", "check", CTI_PHASES], ["ivType", "Intervention type", "check"],
    ["startFrom", "Start from", "date"], ["startTo", "Start to", "date"], ["pcdFrom", "Primary completion from", "date"], ["pcdTo", "Primary completion to", "date"], ["compFrom", "Completion from", "date"], ["compTo", "Completion to", "date"], ["updFrom", "Last update from", "date"], ["updTo", "Last update to", "date"]]],
  ["Disease", [["ta", "Therapeutic area", "check"], ["disease", "Disease / indication (MeSH)", "pick"], ["cancer", "Cancer type", "pick"], ["biomarker", "Biomarker (in record)", "pick"]]],
  ["Company and asset", [["sponsor", "Lead sponsor", "pick"], ["collaborator", "Collaborator", "pick"], ["sponsorClass", "Sponsor type", "check"], ["intervention", "Drug / intervention name", "text"], ["therapy", "Mono / combination", "check", ["Monotherapy", "Combination", "Not applicable"]]]],
  ["Geography and site", [["country", "Country", "pick"], ["state", "State", "text"], ["city", "City", "text"], ["hospital", "Hospital / facility", "text"], ["siteStatus", "Site recruitment status", "check"]]]];
function ctiOptions(ds, k) {
  const c = (arr) => { const m = new Map(); arr.forEach(v => m.set(v, (m.get(v) || 0) + 1)); return [...m.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]); };
  switch (k) {
    case "studyType": return c(ds.trials.map(t => t.studyType)); case "ivType": return c(ds.trials.flatMap(t => t.interventionTypes)); case "ta": return c(ds.trials.flatMap(t => t.tas));
    case "disease": return c(ds.trials.flatMap(t => t.diseases)); case "cancer": return c(ds.trials.flatMap(t => t.cancerTypes)); case "biomarker": return c(ds.trials.flatMap(t => t.biomarkers));
    case "sponsor": return c(ds.trials.map(t => t.sponsor)); case "collaborator": return c(ds.trials.flatMap(t => t.collaborators)); case "sponsorClass": return c(ds.trials.map(t => t.sponsorClass));
    case "country": return c(ds.sites.map(x => x.country)); case "siteStatus": return c(ds.sites.map(x => x.siteStatus)); default: return [];
  }
}
function ctiFilterPanel(ds, f) {
  return `<div class="cti-fp">${CTI_FIELDS.map(([grp, fields]) => `<details class="cti-fg" ${grp === "Trial" ? "open" : ""}><summary>${grp}${fields.some(([k]) => f[k] && (f[k].length || String(f[k]).trim())) ? ' <span class="cti-dot"></span>' : ""}</summary>${fields.map(([k, l, type, fixed]) => {
    if (type === "text") return `<label class="cti-fl">${l}<input class="in sm" data-ft="${k}" value="${esc(f[k] || "")}"></label>`;
    if (type === "date") return `<label class="cti-fl">${l}<input class="in sm" type="date" data-ft="${k}" value="${esc(f[k] || "")}"></label>`;
    const opts = (fixed || ctiOptions(ds, k)).filter(o => fixed || true);
    if (type === "check") return `<div class="cti-fl">${l}<div class="cti-checks">${opts.slice(0, 14).map(o => `<label><input type="checkbox" data-fc="${k}" value="${esc(o)}" ${(f[k] || []).includes(o) ? "checked" : ""}> ${esc(ctiNice(o))}</label>`).join("")}</div></div>`;
    return `<div class="cti-fl">${l}<input class="in sm" list="dl-${k}" data-fp="${k}" placeholder="type and press Enter"><datalist id="dl-${k}">${opts.slice(0, 400).map(o => `<option value="${esc(o)}">`).join("")}</datalist><div class="cti-chips">${(f[k] || []).map(v => `<span class="chip">${esc(v)} <b data-fx="${k}|${esc(v)}">×</b></span>`).join("")}</div></div>`;
  }).join("")}</details>`).join("")}
    <div class="cti-fl">Combine filters<div class="gradios"><button class="${f.join !== "OR" ? "on" : ""}" data-join="AND">All must match (AND)</button><button class="${f.join === "OR" ? "on" : ""}" data-join="OR">Any may match (OR)</button></div></div></div>`;
}
function ctiBindFilters(ds, f, rerender) {
  $$("[data-ft]").forEach(i => i.onchange = () => { f[i.dataset.ft] = i.value; rerender(); });
  $$("[data-fc]").forEach(i => i.onchange = () => { const k = i.dataset.fc; f[k] = $$(`[data-fc="${k}"]`).filter(x => x.checked).map(x => x.value); if (!f[k].length) delete f[k]; rerender(); });
  $$("[data-fp]").forEach(i => i.onkeydown = e => { if (e.key === "Enter" && i.value.trim()) { const k = i.dataset.fp; f[k] = ctiU([...(f[k] || []), i.value.trim()]); rerender(); } });
  $$("[data-fp]").forEach(i => i.onchange = () => { const k = i.dataset.fp, v = i.value.trim(); if (v && ctiOptions(ds, k).includes(v)) { f[k] = ctiU([...(f[k] || []), v]); rerender(); } });
  $$("[data-fx]").forEach(b => b.onclick = () => { const [k, ...v] = b.dataset.fx.split("|"); f[k] = (f[k] || []).filter(x => x !== v.join("|")); if (!f[k].length) delete f[k]; rerender(); });
  $$("[data-join]").forEach(b => b.onclick = () => { f.join = b.dataset.join; rerender(); });
}
async function ctiExplorer(ds) {
  const st = ctiS();
  const f = st.f, set = CTI.apply(ds, f), within = (st.within || "").toLowerCase();
  let rows = within ? set.trials.filter(t => `${t.nct} ${t.title} ${t.sponsor} ${t.conditions.join(" ")} ${t.interventions.map(i => i.name).join(" ")}`.toLowerCase().includes(within)) : set.trials;
  const [sk, sd] = st.sort, val = t => sk === "countries" ? t.countries.length : sk === "enrollment" ? (t.enrollment ?? -1) : sk === "interventions" ? t.interventions.map(i => i.name).join(", ") : sk === "collaborators" ? t.collaborators.join(", ") : sk === "conditions" ? t.conditions.join(", ") : t[sk] ?? "";
  rows = rows.slice().sort((a, b) => { const x = val(a), y = val(b); return (typeof x === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * sd; });
  const per = 100, pages = Math.max(1, Math.ceil(rows.length / per)); st.page = Math.min(st.page, pages - 1);
  const COLS = [["nct", "NCT ID"], ["title", "Study title"], ["sponsor", "Lead sponsor"], ["collaborators", "Collaborators"], ["phase", "Phase"], ["studyType", "Type"], ["status", "Status"], ["conditions", "Indication"], ["interventions", "Intervention"], ["enrollment", "Enrollment"], ["start", "Start"], ["pcd", "Primary completion"], ["countries", "Countries"], ["lastUpdate", "Last update"]];
  $("#main").innerHTML = `<h2>Trial Explorer</h2><p class="lead">Filter the ClinicalTrials.gov records for your watchlist indications, open any trial and its sites, and download the results.</p>${ctiDatasetBar(ds)}
    <div class="cti-ex-wrap"><aside>${ctiFilterPanel(ds, f)}<div class="flex" style="gap:6px;margin-top:10px;flex-wrap:wrap"><button class="btn sm" id="ctiClr">Clear all</button><button class="btn sm" id="ctiSave">Save filters…</button></div></aside>
    <section><div class="flex" style="gap:8px;flex-wrap:wrap;align-items:center"><b>${ctiFmt(set.trials.length)}</b> <span class="small muted">trials · ${ctiFmt(set.sites.length)} site records match</span>
      <input class="in sm right" id="ctiWithin" type="search" placeholder="Search within results" value="${esc(st.within || "")}" style="width:220px"><button class="btn sm" id="ctiExpSel">Export selected (${st.sel.size})</button><button class="btn sm" id="ctiExpAll">Export all (Excel)</button></div>
      <div class="tablewrap" style="margin-top:8px"><table class="qtable cti-tbl"><tr><th><input type="checkbox" id="ctiAll"></th>${COLS.map(([k, l]) => `<th data-srt="${k}" class="${sk === k ? "sorted" : ""}">${l}${sk === k ? (sd > 0 ? " ▲" : " ▼") : ""}</th>`).join("")}</tr>
      ${rows.slice(st.page * per, st.page * per + per).map(t => `<tr><td><input type="checkbox" data-sel="${t.nct}" ${st.sel.has(t.nct) ? "checked" : ""}></td><td class="nowrap"><a href="#" data-open="${t.nct}">${t.nct}</a></td><td class="cti-tt">${esc(t.title)}</td><td>${esc(t.sponsor)}</td><td class="small">${esc(t.collaborators.slice(0, 2).join("; "))}${t.collaborators.length > 2 ? "…" : ""}</td>
        <td class="nowrap">${esc(ctiNice(t.phase))}</td><td class="small">${esc(ctiNice(t.studyType))}</td><td class="small">${esc(ctiNice(t.status))}</td><td class="small">${esc(t.conditions.slice(0, 2).join("; "))}</td><td class="small">${esc(t.interventions.slice(0, 2).map(i => i.name).join("; "))}</td>
        <td class="nowrap">${t.enrollment == null ? "Not reported" : ctiFmt(t.enrollment) + `<span class="small muted"> ${t.enrollmentType === "ACTUAL" ? "actual" : t.enrollmentType === "ESTIMATED" ? "planned" : ""}</span>`}</td><td class="nowrap">${esc(t.start || "–")}</td><td class="nowrap">${esc(t.pcd || "–")}</td><td>${t.countries.length}</td><td class="nowrap">${esc(t.lastUpdate)}</td></tr>`).join("") || `<tr><td colspan="15" class="small muted">No trials match.</td></tr>`}</table></div>
      ${pages > 1 ? `<div class="flex" style="gap:6px;margin-top:8px"><button class="btn sm" id="ctiPrev" ${st.page ? "" : "disabled"}>← Previous</button><span class="small">Page ${st.page + 1} of ${pages}</span><button class="btn sm" id="ctiNext" ${st.page < pages - 1 ? "" : "disabled"}>Next →</button></div>` : ""}</section></div>`;
  const re = () => { st.page = 0; ctiPage("explorer"); };
  ctiBindFilters(ds, f, re);
  $("#ctiClr").onclick = () => { st.f = {}; st.within = ""; re(); };
  $("#ctiSave").onclick = () => ctiSaveFilters(f);
  let tmr; $("#ctiWithin").oninput = e => { st.within = e.target.value; clearTimeout(tmr); tmr = setTimeout(() => ctiPage("explorer").then(() => { const i = $("#ctiWithin"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }), 300); };
  $$("[data-srt]").forEach(th => th.onclick = () => { const k = th.dataset.srt; st.sort = [k, st.sort[0] === k ? -st.sort[1] : 1]; ctiPage("explorer"); });
  $$("[data-sel]").forEach(c => c.onchange = () => { c.checked ? st.sel.add(c.dataset.sel) : st.sel.delete(c.dataset.sel); $("#ctiExpSel").textContent = `Export selected (${st.sel.size})`; });
  $("#ctiAll").onchange = e => { $$("[data-sel]").forEach(c => { c.checked = e.target.checked; e.target.checked ? st.sel.add(c.dataset.sel) : st.sel.delete(c.dataset.sel); }); $("#ctiExpSel").textContent = `Export selected (${st.sel.size})`; };
  $("#ctiExpSel").onclick = () => { if (!st.sel.size) return alert("Tick the trials to export first."); ctiExport(ds.trials.filter(t => st.sel.has(t.nct)).map(ctiTrialRow), "ctgov-selected-trials", "xlsx"); };
  $("#ctiExpAll").onclick = () => ctiExport(rows.map(ctiTrialRow), "ctgov-filtered-trials", "xlsx");
  $("#ctiPrev") && ($("#ctiPrev").onclick = () => { st.page--; ctiPage("explorer"); }); $("#ctiNext") && ($("#ctiNext").onclick = () => { st.page++; ctiPage("explorer"); });
  $$("[data-open]").forEach(a => a.onclick = e => { e.preventDefault(); ctiTrial(ds, a.dataset.open); });
}
async function ctiSaveFilters(f) {
  const name = prompt("Name for this filter combination:"); if (!name) return;
  const st = ctiS(); const list = (await db.getMeta("cti-saved", [])).filter(x => x.name !== name);
  list.push({ name, filters: JSON.parse(JSON.stringify(f)), dataset: st.ds ? st.ds.label : "", by: (window.CI_USER || {}).name || "", at: new Date().toISOString() });
  await db.setMeta("cti-saved", list); st.meta.saved = list; alert(`Saved “${name}”. Open it from Saved Analyses.`);
}
/* trial profile (full record fetched on open) */
async function ctiTrial(ds, nct) {
  const t = ds.trials.find(x => x.nct === nct), sites = ds.sites.filter(x => x.nct === nct);
  const kv = (k, v) => `<tr><td class="muted nowrap">${k}</td><td>${v || "Not reported"}</td></tr>`;
  const m = modalShell("tags", `<div><div class="small muted">${esc(nct)}${t.acronym ? " · " + esc(t.acronym) : ""}</div><div class="cim-title">${esc(t.title)}</div></div>`,
    `<table class="qtable small">${kv("Official title", esc(t.officialTitle))}${kv("Lead sponsor", esc(`${t.sponsor} (${ctiNice(t.sponsorClass)})`))}${kv("Collaborators", esc(t.collaborators.join("; ")))}${kv("Study type / phase", esc(`${ctiNice(t.studyType)} · ${ctiNice(t.phase)}`))}
      ${kv("Overall status", esc(ctiNice(t.status)))}${kv("Conditions", esc(t.conditions.join("; ")))}${kv("Disease (MeSH)", esc(t.diseases.join("; ")) + ` <span class="muted">· ${esc(t.diseaseSource)}</span>`)}${kv("Therapeutic area", esc(t.tas.join("; ")))}${kv("Biomarkers in record", esc(t.biomarkers.join(", ")))}
      ${kv("Interventions", t.interventions.map(i => `${esc(i.name)} <span class="muted">(${esc(ctiNice(i.type))}${i.otherNames.length ? "; also " + esc(i.otherNames.join(", ")) : ""})</span>`).join("<br>"))}${kv("Enrollment", t.enrollment == null ? "" : `${ctiFmt(t.enrollment)} (${esc(ctiNice(t.enrollmentType))})`)}
      ${kv("Start", esc(`${t.start} ${t.startType ? "(" + ctiNice(t.startType) + ")" : ""}`))}${kv("Primary completion", esc(`${t.pcd} ${t.pcdType ? "(" + ctiNice(t.pcdType) + ")" : ""}`))}${kv("Completion", esc(`${t.comp} ${t.compType ? "(" + ctiNice(t.compType) + ")" : ""}`))}${kv("Last update", esc(t.lastUpdate))}${kv("Record", `<a href="${t.url}" target="_blank" rel="noopener">Open on ClinicalTrials.gov</a>`)}</table>
     <div id="ctiFull" class="small muted" style="margin:10px 0">Loading outcomes and eligibility from ClinicalTrials.gov…</div>
     <h4 class="tsh4">Sites (${sites.length})</h4><div class="small muted">Site status is each location's own status in the record (not the trial's overall status). Contact persons are not shown.</div>
     <div class="tablewrap" style="max-height:300px"><table class="qtable small"><tr><th>Facility</th><th>City</th><th>State</th><th>Country</th><th>Site status</th></tr>${sites.map(x => `<tr><td>${esc(x.facility)}</td><td>${esc(x.city)}</td><td>${esc(x.state)}</td><td>${esc(x.country)}</td><td>${esc(ctiNice(x.siteStatus))}</td></tr>`).join("") || '<tr><td colspan="5">No locations listed.</td></tr>'}</table></div>`, "");
  try {
    const full = await CTI.fetchFull(nct), ps = full.protocolSection || {}, om = ps.outcomesModule || {}, em = ps.eligibilityModule || {};
    const el = m.querySelector("#ctiFull"); if (!el) return;
    el.className = "small";
    el.innerHTML = `<h4 class="tsh4">Primary outcome${(om.primaryOutcomes || []).length === 1 ? "" : "s"}</h4><ul>${(om.primaryOutcomes || []).map(o => `<li>${esc(o.measure)}${o.timeFrame ? ` <span class="muted">(${esc(o.timeFrame)})</span>` : ""}</li>`).join("") || "<li>Not reported</li>"}</ul>
      <h4 class="tsh4">Eligibility</h4><div>Sex: ${esc(em.sex || "Not reported")} · Ages: ${esc(em.minimumAge || "–")} to ${esc(em.maximumAge || "–")} · Healthy volunteers: ${em.healthyVolunteers == null ? "Not reported" : em.healthyVolunteers ? "yes" : "no"}</div>`;
  } catch (e) { const el = m.querySelector("#ctiFull"); if (el) el.textContent = "Outcomes and eligibility could not be loaded (" + e.message + "); open the record on ClinicalTrials.gov."; }
}

/* =============== 4. Site Intelligence =============== */
// facility names some sponsors use instead of the hospital's name – they cannot be ranked or matched as hospitals
const CTI_GENERIC_SITE = /^(?:[a-z&.\- ]{0,30}\s)?(?:research|investigative|investigational|investigator|clinical|study|trial)\s+(?:site|facility)\b[^a-z]*(?:\d+|[a-z]?\d+)?\s*$|^(?:local institution|site|study site)(?:\s*[#\d-].*)?$/i;
const ctiNamedSite = x => x.facility !== CTI.NR && !CTI_GENERIC_SITE.test(String(x.facility).trim());
async function ctiSites(ds) {
  const st = ctiS();
  const sf = st.sf = st.sf || { q: "", country: "", city: "", sponsor: "", disease: "", phase: "", siteStatus: "", cmp: [], sort: "trials" };
  const f = { ...st.f }; if (sf.country) f.country = [sf.country]; if (sf.city) f.city = sf.city; if (sf.sponsor) f.sponsor = [sf.sponsor]; if (sf.disease) f.disease = [sf.disease]; if (sf.phase) f.phase = [sf.phase]; if (sf.siteStatus) f.siteStatus = [sf.siteStatus]; if (sf.q) f.hospital = sf.q;
  const set = CTI.apply(ds, f), byNct = new Map(set.trials.map(t => [t.nct, t]));
  const hosp = new Map(); for (const x of set.sites) { const k = `${x.facility}|${x.city}|${x.country}`; const h = hosp.get(k) || hosp.set(k, { facility: x.facility, city: x.city, state: x.state, country: x.country, ncts: new Set(), sponsors: new Set(), rec: 0, dis: new Map() }).get(k); h.ncts.add(x.nct); const t = byNct.get(x.nct); if (t) { h.sponsors.add(t.sponsor); t.diseases.slice(0, 2).forEach(d => h.dis.set(d, (h.dis.get(d) || 0) + 1)); } if (x.siteStatus === "RECRUITING") h.rec++; }
  let list = [...hosp.values()].filter(h => ctiNamedSite(h)); const unnamed = set.sites.filter(x => !ctiNamedSite(x)).length;
  list.sort((a, b) => sf.sort === "sponsors" ? b.sponsors.size - a.sponsors.size : sf.sort === "rec" ? b.rec - a.rec : b.ncts.size - a.ncts.size);
  const sel = (id, label, opts, v) => `<label class="cti-fl inline">${label}<select class="in sm" id="${id}"><option value="">All</option>${opts.slice(0, 300).map(o => `<option ${o === v ? "selected" : ""} value="${esc(o)}">${esc(ctiNice(o) === o.toLowerCase() ? o : (id === "sfPh" || id === "sfSt" ? ctiNice(o) : o))}</option>`).join("")}</select></label>`;
  // competitor overlap: hospitals where every chosen sponsor runs at least one trial
  const cmp = sf.cmp.filter(Boolean); let overlap = []; const unnamedBy = new Map();
  if (cmp.length >= 2) { const per = new Map(); for (const x of CTI.apply(ds, { ...f, sponsor: undefined }).sites) { const t = ds.trials.find(y => y.nct === x.nct); if (!t || !cmp.includes(t.sponsor)) continue; if (!ctiNamedSite(x)) { unnamedBy.set(t.sponsor, (unnamedBy.get(t.sponsor) || 0) + 1); continue; } const k = `${x.facility} · ${x.city}, ${x.country}`; const m = per.get(k) || per.set(k, new Map()).get(k); m.set(t.sponsor, (m.get(t.sponsor) || new Set()).add(t.nct)); } overlap = [...per.entries()].filter(([, m]) => cmp.every(c => m.has(c))).map(([k, m]) => ({ k, m })).sort((a, b) => [...b.m.values()].reduce((s, v) => s + v.size, 0) - [...a.m.values()].reduce((s, v) => s + v.size, 0)); }
  $("#main").innerHTML = `<h2>Site Intelligence</h2><p class="lead">Every listed study location as its own record, linked to its trial. Site status is the location's own status; counts here are trials per site, never sites as trials.</p>${ctiDatasetBar(ds)}
    <div class="card"><div class="flex" style="gap:8px;flex-wrap:wrap;align-items:flex-end"><label class="cti-fl inline">Hospital<input class="in sm" id="sfQ" type="search" value="${esc(sf.q)}" placeholder="name contains"></label>
      ${sel("sfCo", "Country", ctiOptions(ds, "country"), sf.country)}<label class="cti-fl inline">City<input class="in sm" id="sfCi" value="${esc(sf.city)}"></label>${sel("sfSp", "Sponsor", ctiOptions(ds, "sponsor"), sf.sponsor)}${sel("sfDi", "Indication", ctiOptions(ds, "disease"), sf.disease)}${sel("sfPh", "Phase", CTI_PHASES, sf.phase)}${sel("sfSt", "Site status", ctiOptions(ds, "siteStatus"), sf.siteStatus)}</div>
      ${Object.keys(st.f).length ? `<div class="small muted" style="margin-top:6px">Trial Explorer filters also apply (${Object.keys(st.f).length}). <a href="#" id="sfClr">Clear them</a></div>` : ""}</div>
    <div class="sctiles cti-kpis" style="margin-top:12px">${[["Facilities", list.length], ["Site records", set.sites.length], ["Trials", set.trials.length], ["Recruiting site records", set.sites.filter(x => x.siteStatus === "RECRUITING").length], ["Site status not reported", set.sites.filter(x => x.siteStatus === CTI.NR).length]].map(([l, v]) => `<div class="stile"><div class="sv">${ctiFmt(v)}</div><div class="sl">${l}</div></div>`).join("")}</div>
    <div class="cti-grid2"><div class="card"><div class="flex"><h3 class="cti-h" style="margin:0">Hospitals</h3><select class="in sm right" id="sfSort"><option value="trials" ${sf.sort === "trials" ? "selected" : ""}>Most trials</option><option value="sponsors" ${sf.sort === "sponsors" ? "selected" : ""}>Most sponsors</option><option value="rec" ${sf.sort === "rec" ? "selected" : ""}>Most recruiting sites</option></select><button class="btn sm" id="sfExp">Export</button></div>
      <div class="tablewrap" style="max-height:520px;margin-top:8px"><table class="qtable small"><tr><th>Hospital / facility</th><th>City</th><th>Country</th><th>Trials</th><th>Sponsors</th><th>Recruiting sites</th><th>Top indications</th></tr>${list.slice(0, 300).map(h => `<tr><td><b>${esc(h.facility)}</b></td><td>${esc(h.city)}</td><td>${esc(h.country)}</td><td>${h.ncts.size}</td><td>${h.sponsors.size}</td><td>${h.rec}</td><td>${esc([...h.dis.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([d, n]) => `${d} (${n})`).join("; "))}</td></tr>`).join("") || '<tr><td colspan="7">No sites match.</td></tr>'}</table></div>${list.length > 300 ? `<div class="small muted">First 300 of ${ctiFmt(list.length)} – export for all.</div>` : ""}${unnamed ? `<div class="small muted">${ctiFmt(unnamed)} site records have no hospital name in CT.gov (e.g. “Research Site”) or none at all, so they are left out of this list; they are still counted in country and city figures.</div>` : ""}</div>
      <div class="card"><h3 class="cti-h">Map of listed locations</h3><div id="sfMap" class="cti-map"></div><div id="sfMapNote" class="small muted"></div></div></div>
    <div class="card" style="margin-top:12px"><h3 class="cti-h">Competitor overlap</h3><p class="small muted" style="margin:0 0 8px">Pick two or more lead sponsors: hospitals where each of them runs at least one trial.</p>
      <div class="flex" style="gap:6px;flex-wrap:wrap">${[0, 1, 2, 3].map(i => `<select class="in sm" data-cmp="${i}"><option value="">${i < 2 ? "Sponsor " + (i + 1) : "(optional)"}</option>${ctiOptions(ds, "sponsor").slice(0, 300).map(o => `<option ${sf.cmp[i] === o ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>`).join("")}</div>
      ${cmp.length >= 2 ? `<div class="tablewrap" style="margin-top:8px;max-height:360px"><table class="qtable small"><tr><th>Hospital</th>${cmp.map(c => `<th>${esc(c)}</th>`).join("")}</tr>${overlap.slice(0, 200).map(o => `<tr><td>${esc(o.k)}</td>${cmp.map(c => `<td>${o.m.get(c).size} <span class="muted">(${[...o.m.get(c)].slice(0, 3).map(ctiLink).join(", ")})</span></td>`).join("")}</tr>`).join("") || `<tr><td colspan="${cmp.length + 1}">No hospital hosts trials of all ${cmp.length}.</td></tr>`}</table></div><div class="small muted">${overlap.length} shared hospital${overlap.length === 1 ? "" : "s"}.${[...unnamedBy].map(([c, n]) => ` ${esc(c)} lists ${ctiFmt(n)} site record${n === 1 ? "" : "s"} without a hospital name (e.g. “Research Site”), which cannot be matched.`).join("")}</div>` : ""}</div>`;
  const re = () => ctiPage("sites");
  const bind = (id, k) => { const el = $("#" + id); if (el) el.onchange = () => { sf[k] = el.value; re(); }; };
  bind("sfCo", "country"); bind("sfCi", "city"); bind("sfSp", "sponsor"); bind("sfDi", "disease"); bind("sfPh", "phase"); bind("sfSt", "siteStatus"); bind("sfSort", "sort");
  let tmr; $("#sfQ").oninput = e => { sf.q = e.target.value; clearTimeout(tmr); tmr = setTimeout(() => re().then(() => { const i = $("#sfQ"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }), 350); };
  $("#sfClr") && ($("#sfClr").onclick = e => { e.preventDefault(); st.f = {}; re(); });
  $$("[data-cmp]").forEach(s => s.onchange = () => { sf.cmp[+s.dataset.cmp] = s.value; re(); });
  $("#sfExp").onclick = () => ctiExport(list.map(h => ({ Hospital: h.facility, City: h.city, State: h.state, Country: h.country, Trials: h.ncts.size, "Unique sponsors": h.sponsors.size, "Recruiting site records": h.rec, "NCT IDs": [...h.ncts].join("; ") })), "ctgov-hospitals", "xlsx");
  const r = await ctiMap($("#sfMap"), set.sites); if (r) $("#sfMapNote").textContent = `${ctiFmt(r.shown)} locations shown${r.missing ? `; ${ctiFmt(r.missing)} site records have no coordinates in CT.gov and are not on the map` : ""}. Circle size = trials at the facility.`;
}

/* =============== 5. Company Intelligence =============== */
async function ctiCompanies(ds) {
  const st = ctiS();
  const cf = st.cf = st.cf || { co: "", role: "lead", cmp: [] }, ctx = ctiCtx(), map = st.meta.map || {};
  const names = ctiU([...ctiOptions(ds, "sponsor"), ...ctiOptions(ds, "collaborator")]);
  const pick = (co, role) => { const nameMatch = n => CTI.companyOf(n, map, st.applyMapping) === co || n === co; return { trials: ds.trials.filter(t => (role !== "collab" && nameMatch(t.sponsor)) || (role !== "lead" && t.collaborators.some(nameMatch))), sites: [] }; };
  const withSites = s => { const k = new Set(s.trials.map(t => t.nct)); s.sites = ds.sites.filter(x => k.has(x.nct)); return s; };
  if (!cf.co) cf.co = CTI.rank(CTI.aggregate(ds, "company", ctx), "trials", 1)[0]?.key || "";
  const set = withSites(pick(cf.co, cf.role)), k = CTI.kpis(set), enr = set.trials.reduce((a, t) => { if (t.enrollment == null) a.u++; else if (t.enrollmentType === "ACTUAL") a.a += t.enrollment; else a.p += t.enrollment; return a; }, { a: 0, p: 0, u: 0 });
  const cmpSets = cf.cmp.filter(Boolean).map(c => ({ c, s: withSites(pick(c, cf.role)) }));
  $("#main").innerHTML = `<h2>Company Intelligence</h2><p class="lead">Any lead sponsor or collaborator with trials in your watchlist indications. Names are used as written in CT.gov; subsidiaries are merged only through the verified mapping below.</p>${ctiDatasetBar(ds)}
    <div class="card"><div class="flex" style="gap:8px;flex-wrap:wrap;align-items:flex-end"><label class="cti-fl inline">Company<input class="in" id="cfCo" list="dl-cf" value="${esc(cf.co)}" style="min-width:300px"><datalist id="dl-cf">${names.slice(0, 600).map(o => `<option value="${esc(o)}">`).join("")}</datalist></label>
      <label class="cti-fl inline">Role<select class="in sm" id="cfRole"><option value="lead" ${cf.role === "lead" ? "selected" : ""}>Lead sponsor</option><option value="collab" ${cf.role === "collab" ? "selected" : ""}>Collaborator</option><option value="either" ${cf.role === "either" ? "selected" : ""}>Either</option></select></label>
      <label class="small"><input type="checkbox" id="cfMap" ${st.applyMapping ? "checked" : ""}> Apply verified parent-company mapping</label></div></div>
    <div class="sctiles cti-kpis" style="margin-top:12px">${[["Trials", k.trials], ["Recruiting", k.recruiting], ["Completed", k.completed], ["Countries", k.countries], ["Facilities", k.facilities], ["Planned enrollment", enr.p], ["Actual enrollment", enr.a]].map(([l, v]) => `<div class="stile"><div class="sv">${ctiFmt(v)}</div><div class="sl">${l}</div></div>`).join("")}</div>
    ${enr.u ? `<div class="small muted">${enr.u} trial(s) without enrollment in the record are not counted in enrollment. Enrollment totals are study-level and not unique patients.</div>` : ""}
    <div class="cti-grid">${[["cpPh", "By phase"], ["cpSt", "By status"], ["cpTa", "Therapeutic areas"], ["cpDi", "Top indications (MeSH)"], ["cpIv", "Top interventions"], ["cpCo", "Top countries"]].map(([id, t]) => `<div class="card"><h3 class="cti-h">${t}</h3>${ctiCanvas(id, 240)}</div>`).join("")}</div>
    <div class="card" style="margin-top:12px"><h3 class="cti-h">Recently updated trials</h3><div class="tablewrap" style="max-height:340px"><table class="qtable small"><tr><th>NCT</th><th>Title</th><th>Phase</th><th>Status</th><th>Last update</th></tr>${set.trials.slice().sort((a, b) => b.lastUpdate.localeCompare(a.lastUpdate)).slice(0, 25).map(t => `<tr><td>${ctiLink(t.nct)}</td><td>${esc(t.title)}</td><td>${esc(ctiNice(t.phase))}</td><td>${esc(ctiNice(t.status))}</td><td class="nowrap">${esc(t.lastUpdate)}</td></tr>`).join("")}</table></div><button class="btn sm" id="cfExp" style="margin-top:8px">Export this company's trials</button></div>
    <div class="card" style="margin-top:12px"><h3 class="cti-h">Compare companies</h3><div class="flex" style="gap:6px;flex-wrap:wrap">${[0, 1, 2].map(i => `<input class="in sm" list="dl-cf" data-cc="${i}" value="${esc(cf.cmp[i] || "")}" placeholder="add a company">`).join("")}</div>
      ${cmpSets.length ? `<div class="tablewrap" style="margin-top:8px"><table class="qtable small"><tr><th></th><th>${esc(cf.co)}</th>${cmpSets.map(x => `<th>${esc(x.c)}</th>`).join("")}</tr>${[["Trials", s => s.trials.length], ["Recruiting", s => s.trials.filter(t => t.status === "RECRUITING").length], ["Phase 3", s => s.trials.filter(t => t.phases.includes("PHASE3")).length], ["Countries", s => CTI.kpis(s).countries], ["Facilities", s => CTI.kpis(s).facilities], ["Planned enrollment", s => s.trials.filter(t => t.enrollmentType !== "ACTUAL").reduce((a, t) => a + (t.enrollment || 0), 0)]].map(([l, fn]) => `<tr><td class="muted">${l}</td><td>${ctiFmt(fn(set))}</td>${cmpSets.map(x => `<td>${ctiFmt(fn(x.s))}</td>`).join("")}</tr>`).join("")}</table></div>${ctiCanvas("cpCmp", 260)}` : ""}</div>
    <details class="card" style="margin-top:12px"><summary><b>Sponsor mapping</b> <span class="small muted">– parent companies; applied only when marked Verified and switched on above</span></summary>
      <div class="tablewrap" style="max-height:420px;margin-top:8px"><table class="qtable small"><tr><th>Sponsor name in CT.gov</th><th>Trials</th><th>Parent company</th><th>Verification source</th><th>Status</th></tr>${CTI.rank(CTI.aggregate(ds, "company", { mapping: {}, applyMapping: false }), "trials", 150).map(r => { const m = map[r.key.toLowerCase()] || {}; return `<tr><td>${esc(r.key)}</td><td>${r.trials}</td><td><input class="in sm" data-mp="${esc(r.key)}" data-mf="parent" value="${esc(m.parent || "")}"></td><td><input class="in sm" data-mp="${esc(r.key)}" data-mf="source" value="${esc(m.source || "")}" placeholder="e.g. annual report URL"></td><td><select class="in sm" data-mp="${esc(r.key)}" data-mf="status">${["Unverified", "Verified", "Rejected"].map(o => `<option ${(m.status || "Unverified") === o ? "selected" : ""}>${o}</option>`).join("")}</select></td></tr>`; }).join("")}</table></div>
      <div class="flex" style="margin-top:8px"><button class="btn sm primary" id="cfMapSave">Save mapping</button><span class="small muted" id="cfMapMsg"></span></div></details>`;
  const re = () => ctiPage("companies");
  $("#cfCo").onchange = e => { cf.co = e.target.value; re(); }; $("#cfRole").onchange = e => { cf.role = e.target.value; re(); }; $("#cfMap").onchange = e => { st.applyMapping = e.target.checked; re(); };
  $$("[data-cc]").forEach(i => i.onchange = () => { cf.cmp[+i.dataset.cc] = i.value.trim(); re(); });
  $("#cfExp").onclick = () => ctiExport(set.trials.map(ctiTrialRow), "ctgov-" + cf.co.replace(/\W+/g, "-").slice(0, 40), "xlsx");
  $("#cfMapSave").onclick = async () => { const nm = { ...map }; $$("[data-mp]").forEach(i => { const k = i.dataset.mp.toLowerCase(); nm[k] = nm[k] || { original: i.dataset.mp }; nm[k][i.dataset.mf] = i.value.trim(); }); Object.keys(nm).forEach(k => { if (!nm[k].parent && (nm[k].status || "Unverified") === "Unverified" && !nm[k].source) delete nm[k]; });
    try { await db.setMeta("cti-sponsorMap", nm); st.meta.map = nm; $("#cfMapMsg").textContent = "Saved."; } catch (e) { $("#cfMapMsg").textContent = "Not saved: " + e.message; } };
  const bar = async (id, s, dim, type, n) => { const rows = CTI.rank(CTI.aggregate(s, dim, ctx), "trials", n || 10); await ctiChart($("#" + id), type, rows.map(r => dim === "phase" || dim === "status" ? ctiNice(r.key) : r.key), [{ label: "Trials", data: rows.map(r => r.trials) }]); };
  await bar("cpPh", set, "phase", "bar"); await bar("cpSt", set, "status", "donut"); await bar("cpTa", set, "ta", "hbar"); await bar("cpDi", set, "disease", "hbar"); await bar("cpCo", set, "country", "hbar");
  const ivs = new Map(); set.trials.forEach(t => ctiU(t.interventions.filter(i => i.type === "DRUG" || i.type === "BIOLOGICAL").map(i => i.name)).forEach(n => ivs.set(n, (ivs.get(n) || 0) + 1)));
  const iv = [...ivs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10); await ctiChart($("#cpIv"), "hbar", iv.map(x => x[0]), [{ label: "Trials", data: iv.map(x => x[1]) }]);
  if (cmpSets.length) { const phs = CTI_PHASES; const all = [{ c: cf.co, s: set }, ...cmpSets]; await ctiChart($("#cpCmp"), "bar", phs.map(ctiNice), all.map(x => ({ label: x.c, data: phs.map(p => x.s.trials.filter(t => t.phases.includes(p)).length) }))); }
}

/* =============== 6. Dashboard Builder =============== */
const CTI_CHARTS = { bar: "Bar", hbar: "Horizontal bar", line: "Line", pie: "Pie", donut: "Donut", stacked: "Stacked bar", map: "Geographic map", table: "Data table" };
function ctiCompatible(w) {
  if (w.dataset === "sites" && !CTI.SITE_DIMS.includes(w.dim) && w.metric !== "sites") return "Site-level records can only be grouped by country, state, city, hospital or site status (or measured as number of sites).";
  if (w.chart === "line" && !["year", "regYear"].includes(w.dim)) return "A line chart needs a time dimension (start year or registration year).";
  if (w.chart === "map" && !["hospital", "city", "country"].includes(w.dim)) return "A map needs a geographic grouping (country, city or hospital).";
  if (w.chart === "stacked" && w.dim === "status") return "Stacked bars split each group by recruitment status – pick another grouping.";
  if ((w.chart === "pie" || w.chart === "donut") && ["enrollment"].includes(w.metric) && CTI.SITE_DIMS.includes(w.dim)) return "Enrollment cannot be split by site location as parts of a whole (it is study-level).";
  return "";
}
async function ctiBuilder(ds) {
  const st = ctiS();
  st.widgets = st.widgets || [{ id: 1, title: "Trials by phase", dataset: "all", metric: "trials", dim: "phase", chart: "bar", top: 12, wide: false }, { id: 2, title: "Top sponsors by planned enrollment", dataset: "filtered", metric: "enrollment", dim: "company", chart: "hbar", top: 10, wide: false }];
  const nw = st.nw = st.nw || { dataset: "filtered", metric: "trials", dim: "company", chart: "hbar", top: 10 };
  const sel = (k, obj, o) => `<select class="in sm" data-nw="${k}">${Object.entries(o).map(([v, l]) => `<option value="${v}" ${obj[k] === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  const DSETS = { all: "All trials (dataset)", filtered: "Filtered trials (Explorer filters)", recruiting: "Recruiting trials", sites: "Site-level records" };
  const why = ctiCompatible(nw);
  $("#main").innerHTML = `<h2>Dashboard Builder</h2><p class="lead">Pick a dataset, a metric, a grouping and a chart. Charts are only created when the combination makes sense.</p>${ctiDatasetBar(ds)}
    <div class="card cti-nw"><div class="flex" style="gap:8px;flex-wrap:wrap;align-items:flex-end"><label class="cti-fl inline">Dataset${sel("dataset", nw, DSETS)}</label><label class="cti-fl inline">Metric${sel("metric", nw, CTI.METRICS)}</label><label class="cti-fl inline">Group by${sel("dim", nw, CTI.DIMS)}</label><label class="cti-fl inline">Chart${sel("chart", nw, CTI_CHARTS)}</label>
      <label class="cti-fl inline">Top<input class="in sm" type="number" min="3" max="50" data-nw="top" value="${nw.top}" style="width:70px"></label><button class="btn primary" id="nwAdd" ${why ? "disabled" : ""}>Add chart</button></div>${why ? `<div class="small scwarn" style="margin-top:6px">${esc(why)}</div>` : ""}</div>
    <div class="flex" style="gap:8px;margin:12px 0;flex-wrap:wrap"><input class="in sm" id="dbName" placeholder="Dashboard name" value="${esc(st.dbName || "")}"><button class="btn sm" id="dbSave">Save dashboard</button><span class="small muted" id="dbMsg"></span></div>
    <div class="cti-board">${st.widgets.map((w, i) => `<div class="card cti-w ${w.wide ? "wide" : ""}" data-w="${w.id}"><div class="flex cti-wh"><input class="cti-wt" data-wt="${w.id}" value="${esc(w.title)}"><span class="right flex" style="gap:4px"><button class="btn sm ghost" data-wu="${w.id}" ${i ? "" : "disabled"} title="Move up">↑</button><button class="btn sm ghost" data-wd="${w.id}" ${i < st.widgets.length - 1 ? "" : "disabled"} title="Move down">↓</button><button class="btn sm ghost" data-ws="${w.id}" title="Wide / narrow">${w.wide ? "⇥⇤" : "⇤⇥"}</button><button class="btn sm ghost" data-wx="${w.id}" title="Remove">×</button></span></div>
      <div class="small muted">${esc(DSETS[w.dataset])} · ${esc(CTI.METRICS[w.metric])} by ${esc(CTI.DIMS[w.dim].toLowerCase())}</div><div id="w-${w.id}" class="cti-wbody"></div></div>`).join("") || '<div class="small muted">No charts yet – add one above.</div>'}</div>`;
  $$("[data-nw]").forEach(i => i.onchange = () => { nw[i.dataset.nw] = i.dataset.nw === "top" ? Math.max(3, Math.min(50, +i.value || 10)) : i.value; ctiPage("builder"); });
  $("#nwAdd").onclick = () => { const id = Math.max(0, ...st.widgets.map(w => w.id)) + 1; st.widgets.push({ id, ...nw, title: `${CTI.METRICS[nw.metric]} by ${CTI.DIMS[nw.dim].toLowerCase()}`, wide: nw.chart === "map" || nw.chart === "table" }); ctiPage("builder"); };
  const mv = (id, d) => { const i = st.widgets.findIndex(w => w.id === id), j = i + d; if (j < 0 || j >= st.widgets.length) return; [st.widgets[i], st.widgets[j]] = [st.widgets[j], st.widgets[i]]; ctiPage("builder"); };
  $$("[data-wu]").forEach(b => b.onclick = () => mv(+b.dataset.wu, -1)); $$("[data-wd]").forEach(b => b.onclick = () => mv(+b.dataset.wd, 1));
  $$("[data-ws]").forEach(b => b.onclick = () => { const w = st.widgets.find(x => x.id === +b.dataset.ws); w.wide = !w.wide; ctiPage("builder"); });
  $$("[data-wx]").forEach(b => b.onclick = () => { st.widgets = st.widgets.filter(x => x.id !== +b.dataset.wx); ctiPage("builder"); });
  $$("[data-wt]").forEach(i => i.onchange = () => { st.widgets.find(x => x.id === +i.dataset.wt).title = i.value; });
  $("#dbName").oninput = e => { st.dbName = e.target.value; };
  $("#dbSave").onclick = async () => { const name = ($("#dbName").value || "").trim(); if (!name) { $("#dbMsg").textContent = "Give the dashboard a name."; return; } const list = (await db.getMeta("cti-dashboards", [])).filter(d => d.name !== name); list.push({ name, widgets: st.widgets, filters: st.f, by: (window.CI_USER || {}).name || "", at: new Date().toISOString() }); try { await db.setMeta("cti-dashboards", list); st.meta.dashboards = list; $("#dbMsg").textContent = "Saved – open it any time from Saved Analyses."; } catch (e) { $("#dbMsg").textContent = "Not saved: " + e.message; } };
  for (const w of st.widgets) await ctiWidget(ds, w);
}
async function ctiWidget(ds, w) {
  const el = $("#w-" + w.id); if (!el) return; const ctx = ctiCtx(), why = ctiCompatible(w); if (why) { el.innerHTML = `<div class="small scwarn">${esc(why)}</div>`; return; }
  let set = w.dataset === "filtered" ? CTI.apply(ds, ctiS().f) : w.dataset === "recruiting" ? CTI.apply(ds, { status: ["RECRUITING"] }) : { trials: ds.trials, sites: ds.sites };
  let rows = CTI.aggregate(set, w.dim, ctx); const time = ["year", "regYear"].includes(w.dim);
  rows = time ? rows.filter(r => r.key !== CTI.NR).sort((a, b) => String(a.key).localeCompare(b.key)) : CTI.rank(rows, w.metric, w.top || 10);
  const lbl = r => ["phase", "status", "ivType", "siteStatus", "sponsorClass"].includes(w.dim) ? ctiNice(r.key) : r.key;
  if (w.chart === "table") { el.innerHTML = `<div class="tablewrap" style="max-height:340px"><table class="qtable small"><tr><th>${esc(CTI.DIMS[w.dim])}</th><th>${esc(CTI.METRICS[w.metric])}</th><th>Trials</th></tr>${rows.map(r => `<tr><td>${esc(lbl(r))}</td><td>${ctiFmt(r[w.metric])}</td><td>${r.trials}</td></tr>`).join("")}</table></div>`; return; }
  if (w.chart === "map") { el.innerHTML = `<div class="cti-map" id="wm-${w.id}"></div>`; const keep = new Set(rows.flatMap(r => r.ncts)); await ctiMap($("#wm-" + w.id), set.sites.filter(x => keep.has(x.nct))); return; }
  el.innerHTML = ctiCanvas("wc-" + w.id, w.chart === "hbar" ? Math.max(220, 26 * rows.length + 50) : 260);
  if (w.chart === "stacked") { const sts = ctiU(set.trials.map(t => t.status)); const byKey = new Map(rows.map(r => [r.key, new Set(r.ncts)])); await ctiChart($("#wc-" + w.id), "stacked", rows.map(lbl), sts.map(sv => ({ label: ctiNice(sv), data: rows.map(r => set.trials.filter(t => t.status === sv && byKey.get(r.key).has(t.nct)).length) }))); return; }
  await ctiChart($("#wc-" + w.id), w.chart, rows.map(lbl), [{ label: CTI.METRICS[w.metric], data: rows.map(r => r[w.metric]) }]);
}

/* =============== 7. Saved Analyses =============== */
async function ctiSaved(ds) {
  const st = ctiS(); st.meta.saved = await db.getMeta("cti-saved", []); st.meta.dashboards = await db.getMeta("cti-dashboards", []);
  $("#main").innerHTML = `<h2>Saved Analyses</h2><p class="lead">Saved filter combinations and dashboards are shared with your team; recent questions stay in this browser.</p>
    <div class="cti-grid2"><div class="card"><h3 class="cti-h">Filter combinations</h3>${st.meta.saved.length ? `<table class="qtable small">${st.meta.saved.map((x, i) => `<tr><td><b>${esc(x.name)}</b><div class="muted">${esc(Object.keys(x.filters).filter(k => k !== "join").join(", ") || "no filters")}${x.by ? " · " + esc(x.by) : ""} · ${esc(fmtIST(x.at))}</div></td><td class="nowrap"><button class="btn sm" data-sf="${i}">Open</button> <button class="btn sm ghost" data-sfx="${i}">Delete</button></td></tr>`).join("")}</table>` : '<div class="small muted">None yet – save one from the Trial Explorer.</div>'}</div>
    <div class="card"><h3 class="cti-h">Dashboards</h3>${st.meta.dashboards.length ? `<table class="qtable small">${st.meta.dashboards.map((x, i) => `<tr><td><b>${esc(x.name)}</b><div class="muted">${x.widgets.length} chart(s)${x.by ? " · " + esc(x.by) : ""} · ${esc(fmtIST(x.at))}</div></td><td class="nowrap"><button class="btn sm" data-sd="${i}">Open</button> <button class="btn sm ghost" data-sdx="${i}">Delete</button></td></tr>`).join("")}</table>` : '<div class="small muted">None yet – save one from the Dashboard Builder.</div>'}</div></div>
    <div class="card" style="margin-top:12px"><h3 class="cti-h">Recent questions</h3>${(st.questions || []).length ? `<ul class="small">${st.questions.map(q => `<li><a href="#" data-sq="${esc(q)}">${esc(q)}</a></li>`).join("")}</ul>` : '<div class="small muted">No questions asked yet.</div>'}</div>`;
  $$("[data-sf]").forEach(b => b.onclick = () => { st.f = JSON.parse(JSON.stringify(st.meta.saved[+b.dataset.sf].filters)); location.hash = "#/cti/explorer"; });
  $$("[data-sd]").forEach(b => b.onclick = () => { const d = st.meta.dashboards[+b.dataset.sd]; st.widgets = JSON.parse(JSON.stringify(d.widgets)); st.f = JSON.parse(JSON.stringify(d.filters || {})); st.dbName = d.name; location.hash = "#/cti/builder"; });
  $$("[data-sfx]").forEach(b => b.onclick = async () => { if (!confirm("Delete this saved filter combination?")) return; const l = st.meta.saved.filter((_, i) => i !== +b.dataset.sfx); await db.setMeta("cti-saved", l); ctiPage("saved"); });
  $$("[data-sdx]").forEach(b => b.onclick = async () => { if (!confirm("Delete this dashboard?")) return; const l = st.meta.dashboards.filter((_, i) => i !== +b.dataset.sdx); await db.setMeta("cti-dashboards", l); ctiPage("saved"); });
  $$("[data-sq]").forEach(a => a.onclick = e => { e.preventDefault(); st.pendingQ = a.dataset.sq; location.hash = "#/cti/ask"; });
}

/* =============== 8. Data & Methodology =============== */
async function ctiDataPage(ds) {
  const st = ctiS(), sc = ctiAutoScope() || {};
  $("#main").innerHTML = `<h2>Data & Methodology</h2><p class="lead">Source: the official ClinicalTrials.gov API (v2) only – no other registry and no sample data. The data is selected and refreshed automatically.</p>
    <div class="card"><h3 class="cti-h">Data in use</h3><table class="qtable small"><tr><td class="muted">Indications</td><td>${esc((sc.inds || []).join(", "))} <span class="muted">– from the monitoring profiles; add or remove an indication there and this data follows.</span></td></tr>
      <tr><td class="muted">Studies included</td><td>Every interventional study for these indications, any recruitment status, any phase, no cap</td></tr>
      <tr><td class="muted">Last update from CT.gov</td><td>${esc(fmtIST(ds.loadedAt))} <span class="muted">– refreshed automatically when older than ${CTI_REFRESH_H} hours</span></td></tr>
      <tr><td class="muted">Studies</td><td>${ctiFmt(ds.trials.length)}${ds.totalAvailable != null ? ` of ${ctiFmt(ds.totalAvailable)} matching on CT.gov` : ""}${ds.truncated ? ' <span class="scwarn">(CT.gov did not return every study – tried again at the next refresh)</span>' : ""}</td></tr>
      <tr><td class="muted">Site records</td><td>${ctiFmt(ds.sites.length)}</td></tr><tr><td class="muted">Requests</td><td>${ds.pages} page(s)${ds.errors.length ? ` · <span class="scwarn">${ds.errors.length} problem(s): ${esc(ds.errors.slice(0, 2).join("; "))}</span>` : " · no errors"}</td></tr></table></div>
    <div class="card" style="margin-top:12px"><h3 class="cti-h">How each metric is calculated</h3><table class="qtable small">${Object.entries(CTI.METRICS).map(([k, l]) => `<tr><td class="nowrap"><b>${esc(l)}</b></td><td>${esc(CTI.METHOD[k])}</td></tr>`).join("")}</table></div>
    <div class="card" style="margin-top:12px"><h3 class="cti-h">Data structures</h3><ul class="small">
      <li><b>Trial master</b> – one row per NCT ID: titles, acronym, lead sponsor and class, collaborators, study type, phase(s), overall status, conditions, interventions, enrollment value and type, start / primary completion / completion dates with their types, last update, CT.gov link.</li>
      <li><b>Site master</b> – one row per listed location, linked by NCT ID: facility, city, state, country, the location's own recruitment status, coordinates (when CT.gov provides them). Contact persons, e-mails and phone numbers are deliberately not stored.</li>
      <li><b>Sponsor mapping</b> – original name → parent company, verification source and status; applied only when Verified and switched on (Company Intelligence).</li>
      <li><b>Disease classification</b> – therapeutic area and disease from the record's own MeSH terms (CT.gov derived section); without MeSH terms the condition text is kept and marked “not standardised”. Indications are never inferred from a drug's known uses.</li>
      <li><b>Change history</b> – overall status, primary completion date, enrollment and phase compared with the previous automatic refresh (stored in this browser).</li></ul>
      <h3 class="cti-h">Rules</h3><ul class="small"><li>Missing values are shown as “Not reported”; nothing is estimated or invented.</li><li>Site status is never taken from the trial's overall status; sites are never counted as trials.</li><li>A Phase 1 study is not assumed to be first-in-human (see the FIH Tracker for that).</li><li>A sponsor is not assumed to be the manufacturer; collaborators are not counted as lead sponsors.</li><li>Planned (estimated) and actual enrollment are kept apart; enrollment is a study-level, usually worldwide total, not unique patients and not a country's share.</li><li>Ask interprets questions with rules (no AI model); the filters it applied are always shown with the answer.</li></ul></div>
    <div class="card" style="margin-top:12px"><div class="flex"><h3 class="cti-h" style="margin:0">Change history (${ctiFmt((st.changes || []).length)})</h3>${(st.changes || []).length ? '<button class="btn sm right" id="chExp">Export</button>' : ""}</div>${(st.changes || []).length ? `<div class="tablewrap" style="max-height:340px;margin-top:8px"><table class="qtable small"><tr><th>NCT</th><th>Field</th><th>Previous</th><th>New</th><th>Detected</th></tr>${st.changes.slice(0, 300).map(c => `<tr><td>${ctiLink(c.nct)}</td><td>${esc(c.field)}</td><td>${esc(ctiNice(c.prev))}</td><td>${esc(ctiNice(c.now))}</td><td class="nowrap">${esc(c.detected)}</td></tr>`).join("")}</table></div>` : '<div class="small muted">Changes appear from the next daily refresh onwards.</div>'}</div>`;
  $("#chExp") && ($("#chExp").onclick = () => ctiExport(st.changes.map(c => ({ "NCT ID": c.nct, Title: c.title, Field: c.field, Previous: c.prev, New: c.now, Detected: c.detected, Source: c.source })), "ctgov-change-history", "xlsx"));
}
