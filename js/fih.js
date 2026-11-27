/* =====================================================================
   FIH TRACKER TAB – First-in-Human oncology trials per quarter
   Results come from the server run (server/fih-run.mjs: meta "fih-index", "fih-<year>-<Q>").
   Analyst decisions (meta "fih-overrides") are applied here at once with FIH.applyDecisions, so a
   decision shows for everyone straight away and is kept by every later run. Rulebook: server/fih/RULEBOOK.md
   Views follow the team's original tool (quick/tool_template.html): dashboard across quarters, one tab per
   classification with the 16 rulebook columns, screening criteria, all screened trials, estimated starts,
   Part 2 landscape (PART2_RULES.md), the reviewed audit, the decision log and method & coverage.
   ===================================================================== */
const FIH_CATS = { fih: ["FIH", t => FIH.display(t.cls) === "FIH"], notfih: ["NOT FIH", t => t.cls === "NOT FIH"], notsure: ["Not sure", t => FIH.display(t.cls) === "Not sure"], excluded: ["Excluded", t => t.cls === "Excluded"] };
const FIH_TEAM_PHASES = ["EARLY_PHASE1", "PHASE1", "PHASE1/PHASE2"];
const FIH_DROP_STATUS = ["NOT_YET_RECRUITING", "WITHDRAWN", "TERMINATED"];
const FIH_GROUPS = [["sponsorClass", "Lead sponsor class"], ["startType", "Start date type"], ["status", "Study status"], ["purpose", "Primary purpose"], ["phase", "Phase"], ["oncology", "Oncology basis"]];
const FIH_UPD = [["1", "Updated in last 24 hours"], ["7", "Updated in last 7 days"], ["30", "Updated in last 30 days"]];
const FIH_COLS = [["fihAsset", "Asset / Drug Name"], ["nct", "NCT ID"], ["title", "Study Title"], ["phase", "Phase"], ["start", "Study Start Date"], ["startQ", "Start Qtr"], ["pcd", "Primary Completion (PCD)"], ["pcdQ", "PCD Qtr"],
  ["comp", "Study Completion Date"], ["status", "Study Status"], ["conditions", "Indication"], ["sponsor", "Sponsor"], ["countries", "Country"], ["cls", "FIH Classification"], ["remarks", "FIH Evidence / Remarks"], ["link", "CT.gov Link"]];
const FIH_ALLCOLS = [["nct", "NCT ID"], ["title", "Study Title"], ["sponsor", "Sponsor"], ["sponsorClass", "Sponsor class"], ["status", "Study Status"], ["start", "Study Start Date"], ["phase", "Phase"], ["purpose", "Primary purpose"], ["oncology", "Oncology basis"], ["conditions", "Conditions"], ["clsDisplay", "Classification"], ["link", "CT.gov Link"]];
const FIH_METHOD = [
  "Population: ClinicalTrials.gov, lead sponsor class INDUSTRY, study type INTERVENTIONAL, oncology by MeSH Neoplasms or cancer keywords. A trial belongs to a quarter only by its ACTUAL study start date (Rulebook s.7). Trials whose start is still ESTIMATED are listed under \"Estimated start\" as Not sure (pending actual start), except estimated starts that are already recruiting (team rule P4).",
  "Dates and study status are shown exactly as in the latest ClinicalTrials.gov record, each date marked Actual or Estimated. \"Not reported\" means the record has no value; nothing is assumed. Start and PCD quarters are derived from those dates.",
  "Asset identity (s.3): every intervention name and registry other name is searched, plus the drug code alone (e.g. VCN-01), the name in brackets (often the INN) and the name without dosage-form words. identity.json adds known aliases (e.g. UGN-501 = ICVB-1042) and corporate groups (e.g. SystImmune / Sichuan Baili). An earlier study under the same name by an unrelated company is a possible code collision and goes to Not sure.",
  "Human exposure (s.5): an earlier interventional study with an ACTUAL start (not withdrawn, enrolment above zero) or an expanded-access record counts. Earlier imaging-only studies are ignored when assessing a therapeutic. Established agents in a trial (e.g. combination partners, probe drugs such as midazolam) are not the asset being assessed.",
  "Single-study check: for every trial still \"Likely FIH\", the protocol number and the drug target named in the title or description (same sponsor) are searched for an earlier clinical study. An earlier same-sponsor study on the same target is noted (team rule P1: treated as a different asset) and stops the two single-registration shortcuts (weakly characterised identity, AdisInsight-confirmed).",
  "Exclusions (s.6): biosimilars and generics; reformulations or new delivery forms of known actives (auto-detected, verify); trials whose primary purpose is DIAGNOSTIC or whose only investigational agents are imaging agents. Companion imaging agents inside therapy trials are excluded per product, and the therapeutic is still assessed.",
  "FIH Path A, sponsor/registry confirmed (s.8): no earlier human study found, actual start, and an official statement: registry wording (\"first-in-human\", \"first time in humans\") or an official press release (newswire or company) saying first-in-human or first patient dosed. EU CTIS is also checked for each candidate.",
  "FIH Path B, single registration (team rule P1, learned from the Excel-verified Q3 2026 decisions): the only registered study of the asset after name, alias and protocol searches; Phase 1 or 1/2; industry sponsor; actual start; no earlier EU CTIS trial and no unresolved same-code match with another company. No official statement or AdisInsight check is required. Date conflicts, same-target programmes and undisclosed shared components are flagged but do not block.",
  "Team rule P2: an earlier imaging study of the same ligand in a separate trial does not block a therapeutic. Team rule P3: if an investigational product of the trial itself (including a paired imaging agent) was dosed earlier, the trial is NOT FIH.",
  "Not sure means \"Needs confirmation\": a case none of these rules or the Excel tracker settles (e.g. later-phase trials with no registered earlier study).",
  "FIH Path C, user-confirmed: analyst decision with who, when, why and evidence; shown with an \"Analyst\" badge. Reviewed audit decisions (Q3 2026) are applied before analyst decisions and shown as \"Audit-corrected\" where they changed the tool's first pass.",
  "NOT FIH always cites the earlier trial ID and its date. Not sure always states what is missing. Flags shown where relevant: China CTR Not open, AdisInsight PENDING, estimated start.",
  "Sources not yet automated: EU CTR/EudraCT, CTRI, jRCT, ISRCTN (used in the Q3 2026 audit only), ANZCTR, exchange filings, PubMed, conference abstracts. China CTR, ChiCTR and LinkedIn are Not open to plain requests. A missing record in one registry never proves that no earlier human study exists."];

const fihState = () => (S.fihf = S.fihf || { q: "", text: "", phase: "", status: "", label: "", flag: "", upd: "", sort: "fihAsset", dir: 1, crit: {}, critOpen: false, dqA: "", dqB: "", lf: {}, auditView: "audit", auditFilter: "changed", reconCat: "diff", lastCat: "" });
const fihNice = v => String(v || "").toLowerCase().replace(/_/g, " ").replace(/^./, c => c.toUpperCase());
const fihMon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fihFmt = d => { const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(d || ""); return m ? (m[3] ? m[3] + " " : "") + fihMon[+m[2] - 1] + " " + m[1] : (d || ""); };
const fihDaysAgo = d => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || ""); if (!m) return Infinity; const n = new Date(); return Math.round((Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) - Date.UTC(+m[1], +m[2] - 1, +m[3])) / 86400000); };
const fihTally = (arr, f) => { const m = {}; arr.forEach(x => [].concat(f(x) || []).forEach(v => { if (v) m[v] = (m[v] || 0) + 1; })); return Object.keys(m).sort().map(k => [k, m[k]]); };
const fihPct = (a, b) => b ? Math.round(a / b * 1000) / 10 : 0;
const fihLink = (u, l) => /^https?:\/\//.test(u || "") ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(l || u)}</a>` : "";
const fihNcts = v => esc(v).replace(/NCT\d{8}/g, m => `<a href="https://clinicaltrials.gov/study/${m}" target="_blank" rel="noopener">${m}</a>`);

async function fihLoad(force) {
  S.fih = S.fih || { q: {} };
  if (force || !S.fih.index) { S.fih.index = await db.getMeta("fih-index", []); S.fih.overrides = await db.getMeta("fih-overrides", []); (S.fih.overrides || []).forEach(o => window.FIH && FIH.tagDecision(o)); }
  return S.fih;
}
async function fihQuarter(key) {
  if (!S.fih.q[key]) { S.fih.q[key] = await db.getMeta(`fih-${key}`, null); S.fih.land = S.fih.land || {}; S.fih.land[key] = await db.getMeta(`fih-land-${key}`, {}); }
  const q = S.fih.q[key]; if (q && window.FIH) { FIH.applyDecisions(q, S.fih.overrides || []); fihPrep(q); }   // analyst decisions win, at once
  return q;
}
// screening fields for every trial (from the compiled list), so the criteria apply the same way to every tab
function fihPrep(q) {
  const sc = {}; for (const r of q.screen || []) sc[r.nct] = r; q._sc = sc;
  const cls = {}; for (const t of q.trials.concat(q.pending)) cls[t.nct] = t;
  for (const t of q.trials.concat(q.pending)) { const s0 = sc[t.nct] || {};
    t.sponsorClass = t.sponsorClass || s0.sponsorClass || "INDUSTRY"; t.purpose = t.purpose || s0.purpose || "NOT_GIVEN"; t.oncology = s0.oncology || (/MeSH/.test(t.oncologyBasis || "") ? "MeSH" : "Keyword only");
    t.lastUpdate = t.lastUpdate || s0.lastUpdate; t.startType = t.startType || s0.startType; }
  for (const r of q.screen || []) { const c = cls[r.nct]; r.cls = c ? c.cls : ""; r.likely = c ? !!c.likely : false; }
}
const fihGv = (r, k) => k === "phase" ? (r.phase || "NA") : (r[k] || "NOT_GIVEN");
function fihDefaultCrit(q) {
  const c = {}; FIH_GROUPS.forEach(([k]) => { c[k] = new Set((q.screen || []).map(r => fihGv(r, k))); });
  FIH_DROP_STATUS.forEach(s => c.status.delete(s));
  c.phase = new Set(FIH_TEAM_PHASES.filter(p => c.phase.has(p)));
  c.sponsorClass = new Set(["INDUSTRY"]);
  return c;
}
const fihCrit = q => { const f = fihState(); if (!f.crit[q.key]) f.crit[q.key] = fihDefaultCrit(q); return f.crit[q.key]; };
const fihCritPass = (c, r) => FIH_GROUPS.every(([k]) => c[k].has(fihGv(r, k)));
const fihIsDefault = q => { const d = fihDefaultCrit(q), c = fihCrit(q); return FIH_GROUPS.every(([k]) => d[k].size === c[k].size && [...d[k]].every(v => c[k].has(v))); };
const inTeamScope = t => t.sponsorClass === "INDUSTRY" && FIH_TEAM_PHASES.includes(t.phase) && !FIH_DROP_STATUS.includes(t.status);
function fihNotClassified(r) {
  if (r.sponsorClass !== "INDUSTRY") return `Not classified: lead sponsor class ${fihNice(r.sponsorClass)} (methodology covers industry trials)`;
  if (r.status === "NOT_YET_RECRUITING") return "Not classified: Not yet recruiting (out of scope)";
  if (r.status === "WITHDRAWN") return "Not classified: Withdrawn";
  if (r.startType !== "ACTUAL") return "Not classified: start date still estimated";
  return "Not classified";
}
const fihDisp = t => t.cls ? FIH.display(t.cls) + (t.likely ? " (Likely FIH)" : "") : fihNotClassified(t);
const fihCls = t => { const c = FIH.display(t.cls); return `<span class="pill fih-${c.replace(/\s+/g, "").toLowerCase()}">${esc(c)}</span>${t.likely ? '<span class="fihflag fihlikely">Likely FIH</span>' : ""}`; };
const fihDate = (d, type) => d ? `<span class="fihdt">${esc(fihFmt(d))}<span class="fihty${type === "ESTIMATED" ? " e" : ""}">${type ? esc(fihNice(type)) : "type not given"}</span></span>` : '<span class="muted">Not reported</span>';
const fihBadges = t => (t.decisionSource === "Manual" ? '<span class="fihflag fihovr" title="Analyst decision">Analyst</span>' : "") + (t.decisionSource === "Verified (own protocol check)" ? '<span class="fihflag fihovr" title="Own protocol check">Verified</span>' : "")
  + ((t.flags || []).includes("Audit-corrected") && t.preAudit ? `<span class="fihflag fihovr" title="Tool first pass: ${esc(FIH.display(t.preAudit.cls) + (t.preAudit.likely ? " (Likely FIH)" : ""))}">Audit-corrected</span>` : "");

async function pFih(cat) {
  const f = fihState();
  $("#main").innerHTML = `<h2>FIH Tracker</h2><p class="lead">First-in-Human oncology trials per quarter, classified with the team rulebook. Updated every Monday on the server; analyst decisions are kept in every later run.</p><div id="fihBody"><div class="small muted">Loading…</div></div>`;
  if (!window.FIH) { $("#fihBody").innerHTML = '<div class="banner warn">The FIH engine did not load. Reload the page.</div>'; return; }
  const st = await fihLoad();
  if (!st.index.length) {
    $("#fihBody").innerHTML = `<div class="card"><b>No FIH run yet.</b><div class="small muted" style="margin-top:4px">The tracker runs on the server every Monday for the current quarter. To run it now: GitHub › Actions › <b>FIH tracker</b> › Run workflow (optionally a year and quarter). A full quarter takes 30–60 minutes; the results then appear here.</div></div>`;
    return;
  }
  if (cat === "dash") return fihDash();
  if (cat === "log") return fihLog();
  if (!f.q || !st.index.some(e => e.key === f.q)) f.q = st.index[st.index.length - 1].key;
  const q = await fihQuarter(f.q);
  if (!q) { $("#fihBody").innerHTML = '<div class="banner warn">This quarter\'s results could not be read.</div>'; return; }
  if (f.lastCat !== cat) { Object.assign(f, { text: "", phase: "", status: "", label: "", flag: "", sort: cat === "land" ? "N" : cat === "all" ? "start" : "fihAsset", dir: 1 }); f.lastCat = cat; }   // the Updated filter is kept across tabs
  const crit = fihCrit(q), pass = r => fihCritPass(crit, r);
  const counts = Object.fromEntries(Object.entries(FIH_CATS).map(([k, [, fn]]) => [k, q.trials.filter(t => pass(t) && fn(t)).length]));
  const indexOpts = st.index.slice().reverse().map(e => `<option value="${esc(e.key)}" ${e.key === f.q ? "selected" : ""}>${esc(e.label)}${e.partial ? " (to date)" : ""} · ${e.counts ? (e.counts.assessed || 0) : ""} trials</option>`).join("");
  const review = (q.review || []).length;
  let body = "";
  if (cat === "method") body = fihMethod(q);
  else if (cat === "audit") body = fihAuditView(q);
  else if (cat === "land") body = fihLandView(q);
  else if (cat === "all") body = fihAllView(q, pass);
  else body = fihCatView(q, cat, pass);
  $("#fihBody").innerHTML = `
    <div class="flex" style="gap:12px;flex-wrap:wrap;align-items:center;margin-bottom:12px">
      <label class="fc on"><span class="fcap">Quarter</span><select id="fihQ">${indexOpts}</select></label>
      <span class="small muted">${esc(q.from)} – ${esc(q.to)}${q.partial ? " (quarter to date)" : ""} · run ${esc(fmtIST(q.ranAt))}</span>
      <span class="right flex" style="gap:6px;flex-wrap:wrap">${["method", "audit"].includes(cat) ? "" : `<button class="btn" id="fihCopy">Copy table as CSV</button><button class="btn" id="fihCsv">Download CSV</button><button class="btn" id="fihXlsx">Download Excel</button>`}
        <details class="fihmenu"><summary class="btn">Workbooks ▾</summary><div class="fihmenu-pop">
          <button class="btn ghost" data-wb="prelim">Full workbook – ${esc(q.label)} (all sheets)</button>
          <button class="btn ghost" data-wb="fihonly">FIH trials only – ${esc(q.label)}</button>
          <button class="btn ghost" data-wb="tracker">Cumulative tracker ${esc(String(q.year))} (new file)</button>
          <label class="btn ghost" style="cursor:pointer">Update my tracker ${esc(String(q.year))}… <input type="file" id="fihTrk" accept=".xlsx" hidden></label>
          ${fihLandRows(q).length ? `<button class="btn ghost" data-wb="land">Part 2 landscape – ${esc(q.label)}</button>` : ""}
          <div class="small muted" style="padding:4px 8px;max-width:300px">“Update my tracker” keeps every row and your Analyst notes, adds new trials and greys out rows no longer in the run.</div></div></details></span>
    </div>
    <div class="sctiles fihtiles">${Object.entries(FIH_CATS).map(([k, [l]]) => `<a class="stile ${cat === k ? "on" : ""}" href="#/fih/${k}"><div class="sv">${counts[k]}</div><div class="sl">${l}</div></a>`).join("")}</div>
    ${review ? `<div class="banner info" style="margin-top:10px">${review} analyst decision${review === 1 ? " differs" : "s differ"} from the tool's own finding – flagged “Tool disagrees” in the table and listed under <a href="#/fih/method">Method & coverage</a>. The decisions stay.</div>` : ""}
    ${q.screen && q.screen.length ? fihCritPanel(q) : ""}
    <div id="fihView">${body}</div>`;
  $("#fihQ").onchange = e => { f.q = e.target.value; pFih(cat); };
  fihBindCrit(q, cat);
  fihBindView(q, cat);
  $$("[data-wb]").forEach(b => b.onclick = () => { b.closest("details").open = false; fihWorkbook(b.dataset.wb, q); });
  const trk = $("#fihTrk"); if (trk) trk.onchange = e => { const fl = e.target.files[0]; e.target.closest("details").open = false; if (fl) fihWorkbook("tracker", q, fl); };
  const copy = $("#fihCopy"); if (copy) copy.onclick = async () => { const x = fihExportTable(q, cat); try { await navigator.clipboard.writeText(fihCsvText(x)); copy.textContent = `Copied ${x.list.length} rows`; } catch { copy.textContent = "Copy blocked"; } setTimeout(() => { copy.textContent = "Copy table as CSV"; }, 2500); };
  if ($("#fihCsv")) $("#fihCsv").onclick = () => { const x = fihExportTable(q, cat); download(fihFileBase(x) + ".csv", "﻿" + fihCsvText(x), "text/csv"); };
  if ($("#fihXlsx")) $("#fihXlsx").onclick = () => fihXlsxExport(q, cat);
}

/* ---------- screening criteria (apply to every tab; default = the team funnel) ---------- */
function fihFunnel(q) {
  const s1 = q.screen.filter(r => !FIH_DROP_STATUS.includes(r.status)), s2 = s1.filter(r => FIH_TEAM_PHASES.includes(r.phase)), s3 = s2.filter(r => r.sponsorClass === "INDUSTRY");
  return [q.screen.length, s1.length, s2.length, s3.length];
}
function fihCritPanel(q) {
  const f = fihState(), c = fihCrit(q), kept = q.screen.filter(r => fihCritPass(c, r)).length, fn = fihFunnel(q);
  const step = (n, l) => `<span class="fstep"><b>${n.toLocaleString()}</b> ${l}</span>`;
  return `<details class="card fihfunnel" id="fihCrit" style="margin-top:12px" ${f.critOpen ? "open" : ""}><summary><b>Screening criteria</b> <span class="small muted">· ${kept} of ${q.screen.length} ${esc(q.quarter)} trials retained</span>
      ${fihIsDefault(q) ? '<span class="small muted"> (team funnel: not Not-yet-recruiting/Withdrawn/Terminated; Phase 1, 1/2, Early Phase 1; industry sponsor)</span>' : '<span class="fihflag fihovr">custom criteria</span>'}</summary>
    <div class="fihsteps">${step(fn[0], `${esc(q.quarter)} interventional oncology trials`)}→${step(fn[1], "without Not yet recruiting, Withdrawn, Terminated")}→${step(fn[2], "Phase 1, 1/2, Early Phase 1")}→${step(fn[3], "industry sponsor")}</div>
    <div class="fihcrit">${FIH_GROUPS.map(([k, l]) => `<fieldset><legend>${l}</legend>${fihTally(q.screen, r => fihGv(r, k)).map(([v, n]) => `<label class="small"><input type="checkbox" data-g="${k}" value="${esc(v)}" ${c[k].has(v) ? "checked" : ""}> ${esc(k === "oncology" || k === "phase" ? v : fihNice(v))} <span class="muted">(${n})</span></label>`).join("")}</fieldset>`).join("")}</div>
    <div class="flex" style="gap:8px;align-items:center;margin-top:8px"><button class="btn" id="fihCritReset">Reset to default scope</button><span class="small muted">Industry trials that are recruiting or active (actual or estimated start) are classified; other retained trials are listed under All trials with the reason they are not classified. Assessed ${q.trials.length}; requests ${q.run.calls}${q.run.errors.length ? `, <span class="scwarn">${q.run.errors.length} failed</span>` : ""}.</span></div></details>`;
}
function fihBindCrit(q, cat) {
  const box = $("#fihCrit"); if (!box) return; const f = fihState();
  box.addEventListener("toggle", () => { f.critOpen = box.open; });
  box.querySelectorAll("input[data-g]").forEach(cb => cb.onchange = () => { const s = fihCrit(q)[cb.dataset.g]; if (cb.checked) s.add(cb.value); else s.delete(cb.value); pFih(cat); });
  $("#fihCritReset").onclick = () => { f.crit[q.key] = fihDefaultCrit(q); pFih(cat); };
}

/* ---------- classification tabs (and Estimated start) ---------- */
function fihPool(q, cat, pass) { return cat === "pending" ? q.pending.filter(t => { const c = fihCrit(q); return FIH_GROUPS.every(([k]) => k === "status" || c[k].has(fihGv(t, k))); }) :   // pending = not yet recruiting / withdrawn: the status step of the funnel does not apply
    q.trials.filter(t => pass(t) && (FIH_CATS[cat] ? FIH_CATS[cat][1](t) : true)); }
function fihRows(q, cat, pass) {
  const f = fihState(), s = f.text.trim().toLowerCase();
  let rows = cat === "all" ? q.screen.filter(pass) : fihPool(q, cat, pass);
  rows = rows.filter(t => (!f.phase || (t.phase || "NA") === f.phase) && (!f.status || t.status === f.status) && (!f.upd || fihDaysAgo(t.lastUpdate) <= +f.upd)
    && (!f.label || (f.label === "likely" ? t.likely : t.label === f.label)) && (!f.flag || (t.flags || []).some(x => x.indexOf(f.flag) === 0))
    && (!s || [t.fihAsset, t.nct, t.title, t.briefTitle, t.sponsor, t.conditions, t.countries, t.interventions, t.otherIds, t.remarks].join(" ").toLowerCase().includes(s)));
  const k = f.sort, dir = f.dir;
  return rows.sort((a, b) => (String(a[k] ?? "").localeCompare(String(b[k] ?? ""), undefined, { numeric: true }) || String(a.start || "").localeCompare(String(b.start || ""))) * dir);
}
const fihOpt = (id, lbl, vals, cur, fmt) => `<select class="in" id="${id}"><option value="">${lbl}: all</option>${vals.map(([v, n]) => `<option value="${esc(v)}" ${cur === v ? "selected" : ""}>${esc(fmt ? fmt(v) : v)} (${n})</option>`).join("")}</select>`;
const fihUpdSel = pool => { const f = fihState(); return `<select class="in" id="fihUpd"><option value="">Updated: any time</option>${FIH_UPD.map(([v, l]) => `<option value="${v}" ${f.upd === v ? "selected" : ""}>${l} (${pool.filter(t => fihDaysAgo(t.lastUpdate) <= +v).length})</option>`).join("")}</select>`; };
const fihTh = cols => { const f = fihState(); return `<tr>${cols.map(([k, l]) => `<th data-fsort="${k}" class="${f.sort === k ? "sorted" : ""}">${esc(l)}${f.sort === k ? (f.dir > 0 ? " ▲" : " ▼") : ""}</th>`).join("")}</tr>`; };
function fihCatView(q, cat, pass) {
  const f = fihState(), pool = fihPool(q, cat, pass), rows = fihRows(q, cat, pass);
  return `${cat === "pending" ? '<p class="small muted" style="margin:12px 0 0">Start date in this quarter is still ESTIMATED and the trial is not yet recruiting (or withdrawn). An estimated start never establishes FIH, so these are Not sure (pending actual start) and are not counted in the quarter.</p>' : ""}
    <div class="flex" style="gap:8px;flex-wrap:wrap;margin:12px 0 8px">
      <input class="in" id="fihText" type="search" placeholder="Search asset, NCT ID, sponsor, indication, country, remarks" value="${esc(f.text)}" style="flex:1;min-width:240px">
      ${fihOpt("fihPhase", "Phase", fihTally(pool, t => t.phase || "NA"), f.phase)}
      ${fihOpt("fihStatus", "Study status", fihTally(pool, t => t.status), f.status, fihNice)}
      ${fihUpdSel(pool)}
      ${cat === "fih" ? fihOpt("fihLabel", "Evidence", fihTally(pool, t => t.label), f.label) : ""}
      ${cat === "notsure" ? `<select class="in" id="fihLabel"><option value="">Sub-flag: all</option><option value="likely" ${f.label === "likely" ? "selected" : ""}>Likely FIH only (${pool.filter(t => t.likely).length})</option></select>` : ""}
      ${fihOpt("fihFlag", "Flag", fihTally(pool, t => (t.flags || []).map(x => x.split(" (")[0])), f.flag)}</div>
    <div class="small muted" style="margin-bottom:6px">${rows.length} shown · click a row (or press Enter) for the evidence</div>
    <div class="tablewrap"><table class="qtable fihtable">${fihTh(FIH_COLS)}
      ${rows.map(t => `<tr data-fih="${esc(t.nct)}" tabindex="0" class="${t.decisionSource === "Manual" ? "fihman" : ""}">
        <td class="fihw"><b>${esc(t.fihAsset || "–")}</b>${fihBadges(t)}</td><td class="nowrap">${esc(t.nct)}</td><td class="fihtitle">${esc(t.title || t.briefTitle || "")}</td><td class="nowrap">${esc(t.phase || "")}</td>
        <td>${fihDate(t.start, t.startType)}</td><td class="nowrap">${esc(t.startQ || "")}</td><td>${fihDate(t.pcd, t.pcdType)}</td><td class="nowrap">${esc(t.pcdQ || "")}</td><td>${fihDate(t.comp, t.compType)}</td>
        <td class="nowrap">${t.status ? esc(fihNice(t.status)) : '<span class="muted">Not reported</span>'}${t.lastUpdate ? `<div class="small muted">updated ${esc(fihFmt(t.lastUpdate))}</div>` : ""}</td>
        <td class="fihw">${esc(t.conditions || "")}</td><td class="fihw">${esc(t.sponsor || "")}</td><td class="fihw">${t.countries ? esc(t.countries) : '<span class="muted">Not reported</span>'}</td>
        <td>${fihCls(t)}${t.label ? `<div class="small muted">${esc(t.label.replace(/^FIH /, ""))}</div>` : ""}</td>
        <td class="small fihrem">${esc(t.remarks || "")}${(t.flags || []).length ? `<div class="fihflags">${t.flags.map(x => `<span class="fihflag">${esc(x.split(" (")[0])}</span>`).join("")}</div>` : ""}</td>
        <td class="nowrap">${fihLink(t.link, "Open")}</td></tr>`).join("") || `<tr><td colspan="${FIH_COLS.length}" class="small muted">No trials match. Clear the search or change a filter.</td></tr>`}</table></div>`;
}
function fihAllView(q, pass) {
  const f = fihState(), pool = q.screen.filter(pass), rows = fihRows(q, "all", pass);
  return `<div class="flex" style="gap:8px;flex-wrap:wrap;margin:12px 0 8px">
      <input class="in" id="fihText" type="search" placeholder="Search NCT ID, title, sponsor, condition, intervention" value="${esc(f.text)}" style="flex:1;min-width:240px">
      ${fihOpt("fihStatus", "Study status", fihTally(pool, t => t.status), f.status, fihNice)}${fihUpdSel(pool)}</div>
    <div class="small muted" style="margin-bottom:6px">${rows.length} shown · every trial compiled from ClinicalTrials.gov that passes the screening criteria; classified trials open the evidence</div>
    <div class="tablewrap"><table class="qtable fihtable">${fihTh(FIH_ALLCOLS)}
      ${rows.map(r => `<tr ${r.cls ? `data-fih="${esc(r.nct)}" tabindex="0"` : ""}><td class="nowrap">${esc(r.nct)}</td><td class="fihtitle">${esc(r.title || "")}</td><td class="fihw">${esc(r.sponsor || "")}</td><td class="nowrap">${esc(fihNice(r.sponsorClass))}</td>
        <td class="nowrap">${esc(fihNice(r.status))}${r.lastUpdate ? `<div class="small muted">updated ${esc(fihFmt(r.lastUpdate))}</div>` : ""}</td><td>${fihDate(r.start, r.startType)}</td><td class="nowrap">${esc(r.phase || "")}</td><td class="nowrap">${esc(fihNice(r.purpose))}</td><td class="nowrap">${esc(r.oncology || "")}</td>
        <td class="fihw">${esc(r.conditions || "")}</td><td>${r.cls ? fihCls(r) + (r.startType !== "ACTUAL" ? '<div class="small muted">estimated start</div>' : "") : `<span class="small muted">${esc(fihNotClassified(r))}</span>`}</td><td class="nowrap">${fihLink(r.link, "Open")}</td></tr>`).join("") || `<tr><td colspan="12" class="small muted">No trials match these criteria.</td></tr>`}</table></div>`;
}
function fihBindView(q, cat) {
  const f = fihState(), re = () => pFih(cat);
  const txt = $("#fihText");
  if (txt) { let tmr; txt.oninput = e => { f.text = e.target.value; clearTimeout(tmr); tmr = setTimeout(() => pFih(cat).then(() => { const i = $("#fihText"); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }), 250); }; }
  [["fihPhase", "phase"], ["fihStatus", "status"], ["fihLabel", "label"], ["fihFlag", "flag"], ["fihUpd", "upd"]].forEach(([id, k]) => { const el = $("#" + id); if (el) el.onchange = e => { f[k] = e.target.value; re(); }; });
  $$("[data-fsort]").forEach(th => th.onclick = () => { const k = th.dataset.fsort; f.dir = f.sort === k ? -f.dir : 1; f.sort = k; re(); });
  $$("[data-fih]").forEach(tr => { tr.onclick = e => { if (e.target.closest("a")) return; fihDetail(q, tr.dataset.fih, cat); }; tr.onkeydown = e => { if (e.key === "Enter") fihDetail(q, tr.dataset.fih, cat); }; });
  if (cat === "audit") {
    const v = $("#fihAuditView"); if (v) v.onchange = e => { f.auditView = e.target.value; re(); };
    const a = $("#fihAuditF"); if (a) a.onchange = e => { f.auditFilter = e.target.value; re(); };
    const r = $("#fihReconCat"); if (r) r.onchange = e => { f.reconCat = e.target.value; re(); };
  }
  if (cat === "land") fihBindLand(q);
}

/* ---------- method & coverage ---------- */
function fihMethod(q) {
  const cov = q.run.coverage || {}, dc = q.run.deepCheck;
  const assets = q.trials.reduce((n, t) => n + (t.assets || []).length, 0);
  return `<div class="card" style="margin-top:12px"><h3 style="margin-top:0">Sources and coverage</h3><table class="qtable">${Object.entries(cov).map(([k, v]) => `<tr><td class="nowrap"><b>${esc(k)}</b></td><td class="small ${/^(Screened|Searched)/.test(v) ? "fihok" : /Not open|PENDING|Not searched/.test(v) ? "fihgap" : ""}">${esc(v)}</td></tr>`).join("")}</table>
    ${q.run.errors.length ? `<details class="small" style="margin-top:8px"><summary>${q.run.errors.length} request(s) failed in this run</summary><pre style="white-space:pre-wrap">${esc(q.run.errors.join("\n"))}</pre></details>` : ""}</div>
    <div class="card" style="margin-top:12px"><h3 style="margin-top:0">Run</h3><table class="qtable small">
      <tr><td class="muted">Fetched and rulebook applied</td><td>${esc(fmtIST(q.ranAt))}</td></tr><tr><td class="muted">Period</td><td>${esc(q.from)} – ${esc(q.to)}${q.partial ? " (quarter to date)" : ""}</td></tr>
      <tr><td class="muted">Trials compiled / classified / pending</td><td>${(q.screen || []).length} / ${q.trials.length} / ${q.pending.length}</td></tr><tr><td class="muted">Drug assets checked</td><td>${assets}</td></tr>
      <tr><td class="muted">Single-study check</td><td>${dc ? `${dc.trialsChecked} trial(s), ${dc.calls} request(s)` : "not part of this run (older run)"}</td></tr><tr><td class="muted">Requests</td><td>${q.run.calls}${q.run.errors.length ? `, ${q.run.errors.length} failed` : ""}</td></tr></table></div>
    <div class="card" style="margin-top:12px"><h3 style="margin-top:0">Manual decisions the tool disagrees with</h3>${(q.review || []).length ? `<p class="small muted">The manual decision is kept. The tool's own evidence is shown so the team can decide whether it justifies a reassessment; nothing here is changed automatically.</p>
      <div class="tablewrap" style="max-height:none"><table class="qtable fihtable"><tr><th>NCT ID</th><th>Asset</th><th>Manual decision</th><th>Tool finds</th><th>Tool evidence</th></tr>${q.review.map(r => `<tr data-fih="${esc(r.nct)}" tabindex="0"><td class="nowrap">${esc(r.nct)}</td><td>${esc(r.asset || "")}</td><td class="nowrap">${esc(r.manual)}<div class="small muted">${esc(r.by)}</div></td><td class="nowrap">${esc(r.tool)}</td><td class="small">${fihNcts(r.toolEvidence || "")}</td></tr>`).join("")}</table></div>`
      : '<p class="small muted" style="margin:0">None: the tool\'s own findings agree with every manual decision in this quarter.</p>'}</div>
    <div class="card" style="margin-top:12px"><h3 style="margin-top:0">How the rulebook is applied</h3>${FIH_METHOD.map(m => `<p class="small" style="margin:0 0 8px">${esc(m)}</p>`).join("")}
      <p class="small muted" style="margin:0">Full rulebook: server/fih/RULEBOOK.md · decision log: <a href="#/fih/log">Decision log</a>.</p></div>`;
}

/* ---------- reviewed audit and Excel comparison ---------- */
const fihDpill = s => { const k = /^FIH/.test(s) ? "fih" : /^NOT FIH/.test(s) ? "notfih" : /^Excluded/.test(s) ? "excluded" : /^Not sure/.test(s) ? "notsure" : ""; return k ? `<span class="pill fih-${k}">${esc(s)}</span>` : `<span class="muted">${esc(s || "–")}</span>`; };
function fihAuditView(q) {
  const f = fihState(), a = q.audit;
  if (!a) return `<div class="card" style="margin-top:12px"><b>No reviewed audit for ${esc(q.label)}.</b><div class="small muted" style="margin-top:4px">The team audited Q3 2026 against the analyst workbook (142 rows), rechecking ClinicalTrials.gov, ISRCTN, EU CTIS and the analysts' cited sources. For other quarters, analyst decisions are compared with the tool's own finding under Method & coverage.</div></div>`;
  const view = f.auditView === "recon" && (a.recon || []).length ? "recon" : "audit";
  const head = `<div class="flex" style="gap:8px;flex-wrap:wrap;margin:12px 0 8px"><select class="in" id="fihAuditView"><option value="audit" ${view === "audit" ? "selected" : ""}>Audit: analyst sheet vs tool</option>${(a.recon || []).length ? `<option value="recon" ${view === "recon" ? "selected" : ""}>Excel comparison: Excel / Independent / Final</option>` : ""}</select>`;
  if (view === "recon") {
    const rc = a.recon, rows = rc.filter(r => f.reconCat === "all" || (f.reconCat === "diff" ? !/^Agree/.test(r.category) : r.category === f.reconCat));
    const exF = rc.filter(r => r.excel === "FIH").length, inF = rc.filter(r => r.independent === "FIH" && r.scope === "In scope").length, fiF = rc.filter(r => r.final === "FIH" && r.scope === "In scope").length;
    return `<p class="small muted" style="margin:12px 0 0">Independent = this tool's own research under the rulebook and team rules (before any Excel decision). Final = after Excel-verified decisions. Excel FIH: <b>${exF}</b> · Independent FIH in scope: <b>${inF}</b> · Final FIH in scope: <b>${fiF}</b>.</p>
      ${head}<select class="in" id="fihReconCat"><option value="diff" ${f.reconCat === "diff" ? "selected" : ""}>All differences (${rc.filter(r => !/^Agree/.test(r.category)).length})</option><option value="all" ${f.reconCat === "all" ? "selected" : ""}>Everything (${rc.length})</option>${fihTally(rc, r => r.category).map(([c, n]) => `<option value="${esc(c)}" ${f.reconCat === c ? "selected" : ""}>${esc(c)} (${n})</option>`).join("")}</select><span class="small muted">${rows.length} shown</span></div>
      <div class="tablewrap"><table class="qtable fihtable"><tr><th>NCT ID</th><th>Asset</th><th>Excel</th><th>Independent</th><th>Final</th><th>Finding</th><th>Scope (CT.gov)</th><th>Excel reason / earliest trial</th><th>Independent evidence</th><th>Link</th></tr>
      ${rows.map(r => `<tr ${r.scope === "In scope" && q.trials.some(t => t.nct === r.nct) ? `data-fih="${esc(r.nct)}" tabindex="0"` : ""}><td class="nowrap">${esc(r.nct)}</td><td>${esc(r.asset || "")}</td><td>${fihDpill(r.excel)}</td><td>${fihDpill(r.independent)}</td><td>${fihDpill(r.final)}</td><td><b>${esc(r.category)}</b></td>
        <td>${esc(r.scope)}<div class="small muted">${esc(fihNice(r.status))} · start ${esc(r.start)}</div></td><td class="small">${fihNcts(r.excelReason || "")}${r.excelEarliest ? `<div class="muted">Earliest: ${fihNcts(r.excelEarliest)}</div>` : ""}</td><td class="small">${fihNcts(r.independentReason || "")}</td><td>${fihLink(r.link, "Open")}</td></tr>`).join("")}</table></div>`;
  }
  const all = (a.rows || []), n = fn => all.filter(fn).length;
  const pick = { changed: r => r.changedVsTool || r.changedVsAnalyst, tool: r => r.changedVsTool, analyst: r => r.changedVsAnalyst, est: r => /^Outside/.test(r.scope), all: () => true }[f.auditFilter] || (() => true);
  const rows = all.filter(pick);
  return `<p class="small muted" style="margin:12px 0 0">${esc(a.source)}. ${n(r => r.changedVsTool)} records changed from the tool's first pass; ${n(r => r.changedVsAnalyst)} final calls differ from the analyst sheet.</p>
    ${head}<select class="in" id="fihAuditF">${[["changed", "Changed records", n(r => r.changedVsTool || r.changedVsAnalyst)], ["tool", "Changed from tool", n(r => r.changedVsTool)], ["analyst", "Differs from analyst", n(r => r.changedVsAnalyst)], ["est", "Estimated start, outside the quarter", n(r => /^Outside/.test(r.scope))], ["all", "All audited records", all.length]].map(([v, l, c]) => `<option value="${v}" ${f.auditFilter === v ? "selected" : ""}>${l} (${c})</option>`).join("")}</select><span class="small muted">${rows.length} shown</span></div>
    <div class="tablewrap"><table class="qtable fihtable"><tr><th>NCT ID</th><th>Asset</th><th>Scope</th><th>Analyst sheet</th><th>Tool first pass</th><th>Corrected</th><th>Why (evidence)</th></tr>
    ${rows.map(r => `<tr ${q.trials.concat(q.pending).some(t => t.nct === r.nct) ? `data-fih="${esc(r.nct)}" tabindex="0"` : ""}><td class="nowrap">${esc(r.nct)}</td><td>${esc(r.asset || "")}</td><td class="small muted">${esc(r.scope)}</td>
      <td>${fihDpill(r.analyst)}${r.changedVsAnalyst ? '<span class="fihflag fihovr">changed</span>' : ""}</td><td>${fihDpill(r.tool)}${r.changedVsTool ? '<span class="fihflag fihovr">changed</span>' : ""}</td><td>${fihDpill(r.corrected)}</td>
      <td class="small">${fihNcts(r.reason || "")}${[].concat(r.flags || []).map(x => `<span class="fihflag">${esc(x)}</span>`).join("")}</td></tr>`).join("") || '<tr><td colspan="7" class="small muted">No records.</td></tr>'}</table></div>`;
}

/* ---------- decision log (decision_log.ps1 → DECISION_LOG.md) ---------- */
function fihLogGroups(ov) {
  const g = {}; for (const o of ov) { const k = /Q4 2026/.test(o.by || "") ? "Q4 2026" : (o.date || "") <= "2026-11-24" ? "Q3 2026" : "Other"; (g[k] = g[k] || []).push(o); }
  return Object.keys(g).sort().map(k => [k, g[k].slice().sort((a, b) => String(a.status).localeCompare(String(b.status)) || String(a.asset).localeCompare(String(b.asset)))]);
}
async function fihLog() {
  const ov = (S.fih.overrides || []).map(o => FIH.tagDecision({ ...o }));
  const rules = fihTally(ov, o => o.rule).sort((a, b) => b[1] - a[1]);
  $("#fihBody").innerHTML = `<p class="small muted">Every manual (analyst / Excel-verified) decision the tool must honour, with the methodology rule it demonstrates. Manual decisions always win over automated findings; when the tool's own evidence disagrees, it is listed for review under Method & coverage and is never changed automatically. Decisions saved on this page are tagged the same way.</p>
    <div class="flex" style="gap:8px;margin-bottom:10px"><button class="btn" id="fihLogMd">Download DECISION_LOG.md</button><span class="small muted">${ov.length} decisions · ${rules.map(([r, n]) => `${esc(r)} ${n}`).join(" · ")}</span></div>
    <div class="card"><h3 style="margin-top:0">Lessons learned from corrections</h3><ul class="small" style="margin:0 0 0 18px;padding:0">${FIH.LESSONS.map(l => `<li>${esc(l)}</li>`).join("")}</ul></div>
    ${fihLogGroups(ov).map(([k, list]) => `<h3 style="margin:16px 0 6px">${esc(k)} (${list.length} decisions)</h3><div class="tablewrap" style="max-height:none"><table class="qtable fihtable"><tr><th>NCT ID</th><th>Asset</th><th>Decision</th><th>Rule demonstrated</th><th>Reason / evidence</th><th>By, date</th></tr>
      ${list.map(o => `<tr><td class="nowrap">${fihNcts(o.nct)}</td><td>${esc(o.asset || "")}</td><td class="nowrap">${o.status ? fihDpill(FIH.display(o.status)) : '<span class="muted">note only</span>'}</td><td class="small">${esc(o.rule)}</td><td class="small">${fihNcts(o.reason || o.note || "")}</td><td class="small nowrap">${esc(o.by || "")}<div class="muted">${esc(o.date || "")}</div></td></tr>`).join("")}</table></div>`).join("")}`;
  $("#fihLogMd").onclick = () => {
    const md = ["# FIH decision log", "", "Every manual (analyst / Excel-verified) decision the tool must honour, with the methodology rule it demonstrates. Generated by the dashboard from the team decisions (meta fih-overrides). Manual decisions always win over automated findings; when the tool's own evidence disagrees, it is listed for review in the tool (Method & coverage) and is never changed automatically.", "", "## Lessons learned from corrections", "", ...FIH.LESSONS.map(l => "- " + l), ""];
    for (const [k, list] of fihLogGroups(ov)) { md.push(`## ${k} (${list.length} decisions)`, "", "| NCT ID | Asset | Decision | Rule demonstrated | Reason / evidence | By, date |", "|---|---|---|---|---|---|");
      for (const o of list) md.push(`| ${o.nct} | ${String(o.asset || "").replace(/\|/g, "/")} | ${o.status || "note only"} | ${o.rule} | ${String(o.reason || "").replace(/\|/g, "/").replace(/[\r\n]+/g, " ")} | ${o.by}, ${o.date} |`); md.push(""); }
    download("DECISION_LOG.md", md.join("\r\n"), "text/markdown");
  };
}

/* ---------- detail panel ---------- */
function fihDetail(q, nct, cat) {
  const t = q.trials.concat(q.pending).find(x => x.nct === nct); if (!t) return;
  const ovAll = (S.fih.overrides || []).filter(o => o.nct === nct), ov = ovAll.find(o => /^(Excel|Analyst)/.test(o.by || "")), anyOv = ov || ovAll.find(o => o.status);
  const kv = (k, v) => `<tr><td class="nowrap muted">${k}</td><td>${v && String(v).trim() ? v : '<span class="muted">Not reported</span>'}</td></tr>`;
  const ids = [...new Set((`${t.remarks} ${(t.perAsset || []).join(" ")} ${(t.toolFinding || {}).remarks || ""}`.match(/NCT\d{8}/g) || []))].filter(x => x !== t.nct);
  const src = [["ClinicalTrials.gov record (this trial)", t.link], ...ids.map(x => [`Earlier / related trial ${x}`, `https://clinicaltrials.gov/study/${x}`]), ...(t.prUrl ? [[`Press release: ${String(t.prSource || "").replace(/ \[.*$/, "")}`, t.prUrl]] : []),
    ...(t.ctis || []).filter(c => c.ct).map(c => [`EU CTIS ${c.ct}`, `https://euclinicaltrials.eu/search-for-clinical-trials/?lang=en&EUCT=${c.ct}`])].filter(x => /^https:\/\//.test(x[1] || ""));
  const indep = t.preAudit ? FIH.display(t.preAudit.cls) + (t.preAudit.likely ? " (Likely FIH)" : "") : "";
  const fact = q.audit && q.audit.facts && q.audit.facts[nct];
  const dc = t.deepCheck, searches = dc ? dc.searches : (t.assets || []).filter(a => a.searched).map(a => ({ term: a.asset, scope: "Intervention names and other names, all sponsors", hits: a.searched }));
  const m = modalShell("tags", `<div><div class="small muted">${esc(t.nct)} · ${esc(t.phase || "")} · ${esc(q.label)}</div><div class="cim-title">${esc(t.fihAsset || t.briefTitle || t.title)}</div></div>`,
    `<div class="card fihcard"><div class="flex" style="gap:8px;align-items:center;flex-wrap:wrap">${fihCls(t)}<b class="small">${esc(t.label || FIH.display(t.cls))}</b></div>
      <div style="margin-top:8px">${fihNcts(t.remarks || "")}</div>
      <div class="small muted" style="margin-top:6px">Decision: <b>${esc(t.decisionSource || "Automated")}</b>${t.decision ? ` (${esc(t.decision.by)}, ${esc(t.decision.date)})` : ""}${anyOv && anyOv.status ? ` · rule: ${esc(anyOv.rule || FIH.ruleOf(anyOv))}` : ""}</div>
      ${t.toolFinding && t.toolFinding.classification !== FIH.display(t.cls) ? `<div class="small" style="margin-top:6px"><span class="fihflag">Tool's own finding: ${esc(t.toolFinding.classification)}</span> <span class="muted">${fihNcts(String(t.toolFinding.remarks || ""))}</span></div>` : ""}
      ${indep && t.auditHow ? `<div class="small muted" style="margin-top:6px">Independent classification (tool's first pass, before the reviewed audit): <b>${esc(indep)}</b>${t.preAudit.remarks && indep !== fihDisp(t) ? ` – ${fihNcts(t.preAudit.remarks)}` : ""} · audit: ${esc(t.auditHow)}</div>` : ""}
      ${(t.flags || []).length ? `<div class="fihflags" style="margin-top:8px">${t.flags.map(x => `<span class="fihflag">${esc(x)}</span>`).join("")}</div>` : ""}
      ${t.selectedDate ? `<div class="small" style="margin-top:6px"><b>Selected FIH date:</b> ${esc(t.selectedDate)}</div>` : ""}</div>
    ${src.length ? `<h4 class="tsh4">Sources</h4><ul class="small" style="margin:0 0 0 18px;padding:0">${src.map(([l, u]) => `<li>${fihLink(u, l)}</li>`).join("")}</ul>` : ""}
    ${(t.perAsset || []).length ? `<h4 class="tsh4">Per investigational product</h4><ul class="small" style="margin:0 0 0 18px;padding:0">${t.perAsset.map(x => `<li>${fihNcts(x)}</li>`).join("")}</ul>` : ""}
    ${anyOv && anyOv.rationale ? `<h4 class="tsh4">Analyst rationale</h4><ul class="small" style="margin:0 0 0 18px;padding:0">${[].concat(anyOv.rationale).map(b => `<li>${fihNcts(b)}</li>`).join("")}</ul>` : ""}
    ${dc && dc.rationale && dc.rationale.length ? `<h4 class="tsh4">Single-study check: ${esc(dc.result)}</h4><ul class="small" style="margin:0 0 0 18px;padding:0">${dc.rationale.map(b => `<li>${esc(b)}</li>`).join("")}</ul>` : dc ? `<h4 class="tsh4">Single-study check: ${esc(dc.result)}</h4>` : ""}
    ${searches.length ? `<h4 class="tsh4">Searches for an earlier clinical study</h4><table class="qtable small">${searches.map(s => `<tr><td class="nowrap"><b>${esc(s.term)}</b></td><td class="muted">${esc(s.scope)}</td><td>${fihNcts(s.hits || "")}</td></tr>`).join("")}</table>` : ""}
    ${(t.assets || []).length ? `<h4 class="tsh4">Asset checks</h4><table class="qtable small"><tr><th>Product</th><th>Result</th></tr>${t.assets.map(a => `<tr><td>${esc(a.asset)}</td><td>${esc(a.status)}${a.earlierId ? ` – ${fihNcts(a.earlierId)} (${esc(FIH.fmtD(a.earlierDate))}, ${esc(a.earlierSponsor || "")})` : ""}</td></tr>`).join("")}</table>` : ""}
    ${t.fihWording ? `<h4 class="tsh4">Registry wording</h4><div class="small"><i>“…${esc(t.fihWording)}…”</i></div>` : ""}
    ${t.prUrl ? `<h4 class="tsh4">Press release</h4><div class="small"><i>“${esc(t.prStatement)}”</i> – ${esc(t.prSource)}, ${esc(fihFmt(t.prDate))} · ${fihLink(t.prUrl, "Open source")}</div>` : ""}
    ${(t.ctis || []).length ? `<h4 class="tsh4">EU CTIS records found</h4><table class="qtable small"><tr><th>EU CT number</th><th>Title</th><th>Decision</th><th></th></tr>${t.ctis.map(c => `<tr><td class="nowrap">${esc(c.ct)}</td><td>${esc(String(c.title || "").slice(0, 140))}</td><td class="nowrap">${esc(fihFmt(c.decision || ""))}</td><td class="small">${c.sameTrial ? "this trial" : c.earlier ? "<b>before this trial</b>" : ""}</td></tr>`).join("")}</table>` : ""}
    ${fact ? `<h4 class="tsh4">Audit evidence (Q3 2026 analyst workbook)</h4><table class="qtable small">${kv("Analyst status", esc(fact.analyst))}${kv("Analyst asset", esc(fact.analystAsset))}${kv("Analyst earliest trial", fihNcts(fact.analystEarliest || ""))}${kv("Analyst rationale", fihNcts(fact.analystRationale || ""))}${kv("Analyst sources", esc(fact.analystSources))}
      ${(fact.earlierCheck || []).length ? kv("Cited trials rechecked", fact.earlierCheck.map(x => fihNcts(x)).join("<br>")) : ""}${(fact.sourceFetch || []).length ? kv("Cited sources fetched", fact.sourceFetch.map(x => esc(x)).join("<br>")) : ""}${(fact.ctis || []).length ? kv("EU CTIS recheck", fact.ctis.map(x => esc(typeof x === "string" ? x : JSON.stringify(x))).join("<br>")) : ""}</table>` : ""}
    ${(t.prHits || []).length ? `<details style="margin-top:10px"><summary class="small"><b>News items naming this sponsor (${t.prHits.length})</b></summary><table class="qtable small">${t.prHits.map(h => `<tr><td class="nowrap">${esc(fihFmt(h.date))}</td><td>${fihLink(h.url, h.quote)}<div class="muted">${esc(h.source)} · ${esc(h.official)}${h.kind ? " · <b>" + esc(h.kind) + "</b>" : ""}${h.relation ? " · " + esc(h.relation) : ""}</div></td></tr>`).join("")}</table></details>` : ""}
    <h4 class="tsh4">ClinicalTrials.gov record</h4><table class="qtable small">${kv("Study title", esc(t.title))}${kv("Acronym", esc(t.acronym))}${kv("Protocol number", esc(t.protocol))}${kv("Other registry IDs", esc(t.otherIds))}
      ${kv("Study start", fihDate(t.start, t.startType) + " " + esc(t.startQ || ""))}${kv("Primary completion", fihDate(t.pcd, t.pcdType) + " " + esc(t.pcdQ || ""))}${kv("Study completion", fihDate(t.comp, t.compType))}
      ${kv("Study status", esc(fihNice(t.status)))}${kv("Primary purpose", esc(fihNice(t.purpose)))}${kv("Enrolment", t.enrollment != null ? esc(`${t.enrollment} ${fihNice(t.enrollmentType)}`) : "")}${kv("Indication", esc(t.conditions))}${kv("Interventions", esc(t.interventions))}
      ${kv("Sponsor", esc(t.sponsor))}${kv("Collaborators", esc(t.collaborators))}${kv("Countries", esc(t.countries))}${kv("First submitted", esc(fihFmt(t.firstSubmitted)))}${kv("First posted", esc(fihFmt(t.firstPosted)))}${kv("Last update", esc(fihFmt(t.lastUpdate)))}${kv("Record", fihLink(t.link, `clinicaltrials.gov/study/${t.nct}`))}</table>
    ${q.trials.includes(t) ? `<h4 class="tsh4">Analyst decision</h4>
      <div class="form"><label>Classification</label><select class="in" id="fdStatus"><option value="">– keep the tool's result –</option>${["FIH", "NOT FIH", "Excluded", "NA - Not confirmed"].map(s => `<option value="${s}" ${ov && ov.status === s ? "selected" : ""}>${s === "NA - Not confirmed" ? "Not sure" : s}</option>`).join("")}</select>
      <label>Reason *</label><textarea class="in" id="fdReason" rows="3" placeholder="What was checked and found, e.g. AdisInsight lists this as the only clinical study; or earlier trial and date">${esc(ov ? ov.reason || "" : "")}</textarea>
      <label>Earliest exposure</label><input class="in" id="fdExp" placeholder="For NOT FIH: earlier trial ID or source and date" value="${esc(ov ? ov.earliestExposure || "" : "")}">
      <label></label><div class="flex"><button class="btn primary" id="fdSave">Save decision</button>${ov ? '<button class="btn ghost" id="fdDel">Remove decision</button>' : ""}<span id="fdMsg" class="small"></span></div></div>
      <div class="small muted">Saved for everyone at once and kept in every later run. The decision is tagged with the rule it demonstrates and the drug's codes / INN, so a later trial of the same drug is checked against it.</div>` : ""}`, "");
  const root = m && m.querySelector ? m : document;
  const save = root.querySelector("#fdSave");
  if (save) save.onclick = async () => {
    const status = root.querySelector("#fdStatus").value, reason = root.querySelector("#fdReason").value.trim(), msg = root.querySelector("#fdMsg");
    if (!status) { msg.innerHTML = '<span class="scwarn">Pick a classification, or use Remove decision.</span>'; return; }
    if (!reason) { msg.innerHTML = '<span class="scwarn">Give the reason.</span>'; return; }
    const who = (window.CI_USER && (window.CI_USER.name || window.CI_USER.email)) || "dashboard";
    const novel = (t.assets || []).filter(a => !/^Established/.test(a.status)).map(a => a.asset).join("; ") || t.fihAsset || "";
    const list = (await db.getMeta("fih-overrides", [])).filter(o => !(o.nct === nct && /^(Excel|Analyst)/.test(o.by || "")));
    // decision log (decision_log.ps1): rule demonstrated + search keys = codes / INN only, never descriptive names
    list.push(FIH.tagDecision({ nct, asset: t.fihAsset || novel, status, by: `Analyst (${who})`, date: new Date().toISOString().slice(0, 10), reason, aliases: "", earliestExposure: root.querySelector("#fdExp").value.trim() || undefined }));
    const o = list[list.length - 1]; if (!o.aliases) o.aliases = FIH.tagDecision({ asset: novel }).aliases;
    try { await db.setMeta("fih-overrides", list); S.fih.overrides = list; closePops(); pFih(cat); }
    catch (e) { msg.innerHTML = `<span class="pill v-bad">Not saved</span> ${esc(e.message)}`; }
  };
  const del = root.querySelector("#fdDel");
  if (del) del.onclick = async () => {
    if (!confirm("Remove the analyst decision? The tool's own result is shown again.")) return;
    const list = (await db.getMeta("fih-overrides", [])).filter(o => !(o.nct === nct && /^(Excel|Analyst)/.test(o.by || "")));
    await db.setMeta("fih-overrides", list); S.fih.overrides = list; closePops(); pFih(cat);
  };
}
