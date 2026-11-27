/* =====================================================================
   FIH TRACKER TAB – First-in-Human oncology trials per quarter
   Results come from the server run (server/fih-run.mjs: meta "fih-index", "fih-<year>-<Q>").
   Analyst decisions (meta "fih-overrides") are applied here at once with FIH.applyDecisions, so a
   decision shows for everyone straight away and is kept by every later run. Rulebook: server/fih/RULEBOOK.md
   ===================================================================== */
const FIH_CATS = { fih: ["FIH", t => FIH.display(t.cls) === "FIH"], notfih: ["NOT FIH", t => t.cls === "NOT FIH"], notsure: ["Not sure", t => FIH.display(t.cls) === "Not sure"], excluded: ["Excluded", t => t.cls === "Excluded"] };
const FIH_TEAM_PHASES = ["EARLY_PHASE1", "PHASE1", "PHASE1/PHASE2"];
const FIH_DROP_STATUS = ["NOT_YET_RECRUITING", "WITHDRAWN", "TERMINATED"];
const fihState = () => (S.fihf = S.fihf || { q: "", text: "", status: "", flag: "", team: true, sort: "start", dir: 1 });

async function fihLoad(force) {
  S.fih = S.fih || { q: {} };
  if (force || !S.fih.index) { S.fih.index = await db.getMeta("fih-index", []); S.fih.overrides = await db.getMeta("fih-overrides", []); }
  return S.fih;
}
async function fihQuarter(key) {
  if (!S.fih.q[key]) S.fih.q[key] = await db.getMeta(`fih-${key}`, null);
  const q = S.fih.q[key]; if (q && window.FIH) FIH.applyDecisions(q, S.fih.overrides || []);   // analyst decisions win, at once
  return q;
}
const fihCls = t => { const c = FIH.display(t.cls); return `<span class="pill fih-${c.replace(/\s+/g, "").toLowerCase()}">${esc(c)}${t.likely ? " · Likely" : ""}</span>`; };
const fihDate = (d, type) => d ? `${esc(FIH.fmtD(d))}${type === "ESTIMATED" ? ' <span class="small muted">est.</span>' : ""}` : '<span class="muted">–</span>';
const inTeamScope = t => t.sponsorClass === "INDUSTRY" && FIH_TEAM_PHASES.includes(t.phase) && !FIH_DROP_STATUS.includes(t.status);

async function pFih(cat) {
  const f = fihState();
  $("#main").innerHTML = `<h2>FIH Tracker</h2><p class="lead">First-in-Human oncology trials per quarter, classified with the team rulebook. Updated every Monday on the server; analyst decisions are kept in every later run.</p><div id="fihBody"><div class="small muted">Loading…</div></div>`;
  if (!window.FIH) { $("#fihBody").innerHTML = '<div class="banner warn">The FIH engine did not load. Reload the page.</div>'; return; }
  const st = await fihLoad();
  if (!st.index.length) {
    $("#fihBody").innerHTML = `<div class="card"><b>No FIH run yet.</b><div class="small muted" style="margin-top:4px">The tracker runs on the server every Monday for the current quarter. To run it now: GitHub › Actions › <b>FIH tracker</b> › Run workflow (optionally a year and quarter). A full quarter takes 30–60 minutes; the results then appear here.</div></div>`;
    return;
  }
  if (!f.q || !st.index.some(e => e.key === f.q)) f.q = st.index[st.index.length - 1].key;
  const q = await fihQuarter(f.q);
  if (!q) { $("#fihBody").innerHTML = '<div class="banner warn">This quarter\'s results could not be read.</div>'; return; }
  const scoped = q.trials.filter(t => !f.team || inTeamScope(t));
  const counts = Object.fromEntries(Object.entries(FIH_CATS).map(([k, [, fn]]) => [k, scoped.filter(fn).length]));
  const indexOpts = st.index.slice().reverse().map(e => `<option value="${esc(e.key)}" ${e.key === f.q ? "selected" : ""}>${esc(e.label)}${e.partial ? " (to date)" : ""}</option>`).join("");
  const funnel = (() => { const s1 = q.screen.length, s2 = q.screen.filter(r => !FIH_DROP_STATUS.includes(r.status)).length, s3 = q.screen.filter(r => !FIH_DROP_STATUS.includes(r.status) && FIH_TEAM_PHASES.includes(r.phase)).length, s4 = q.screen.filter(r => !FIH_DROP_STATUS.includes(r.status) && FIH_TEAM_PHASES.includes(r.phase) && r.sponsorClass === "INDUSTRY").length;
    return `${s1.toLocaleString()} interventional oncology trials starting in the quarter → ${s2.toLocaleString()} without Not yet recruiting / Withdrawn / Terminated → ${s3.toLocaleString()} Phase 1, 1/2 or Early Phase 1 → <b>${s4.toLocaleString()} industry-sponsored</b>`; })();
  const view = cat === "method" ? null : fihRows(q, cat);
  const review = (q.review || []).length;
  $("#fihBody").innerHTML = `
    <div class="flex" style="gap:12px;flex-wrap:wrap;align-items:center;margin-bottom:12px">
      <label class="fc on"><span class="fcap">Quarter</span><select id="fihQ">${indexOpts}</select></label>
      <span class="small muted">${esc(q.from)} – ${esc(q.to)}${q.partial ? " (quarter to date)" : ""} · run ${esc(fmtIST(q.ranAt))}</span>
      <label class="small right"><input type="checkbox" id="fihTeam" ${f.team ? "checked" : ""}> Team scope only (industry, Phase 1 / 1-2 / Early Phase 1, recruiting or active)</label>
    </div>
    <div class="sctiles fihtiles">${Object.entries(FIH_CATS).map(([k, [l]]) => `<a class="stile ${cat === k ? "on" : ""}" href="#/fih/${k}"><div class="sv">${counts[k]}</div><div class="sl">${l}</div></a>`).join("")}</div>
    ${review ? `<div class="banner info" style="margin-top:10px">${review} analyst decision${review === 1 ? " differs" : "s differ"} from the tool's own finding – flagged “Tool disagrees” in the table for review. The decisions stay.</div>` : ""}
    <details class="card fihfunnel" style="margin-top:12px"><summary><b>Screening</b> <span class="small muted">– ${funnel}</span></summary>
      <div class="small" style="margin-top:8px">Assessed: every industry trial with an actual start in the quarter, plus estimated starts already recruiting (team rule P4): ${q.trials.length}. Pending (estimated start, not yet recruiting or withdrawn): ${q.pending.length}. Requests made: ${q.run.calls}${q.run.errors.length ? `, <span class="scwarn">${q.run.errors.length} failed</span>` : ""}.</div></details>
    ${cat === "method" ? fihMethod(q) : `
    <div class="flex" style="gap:8px;flex-wrap:wrap;margin:12px 0 8px">
      <input class="in" id="fihText" type="search" placeholder="Search asset, NCT ID, sponsor, title, indication" value="${esc(f.text)}" style="flex:1;min-width:240px">
      <select class="in" id="fihStatus"><option value="">All statuses</option>${uniq(view.all.map(t => t.status)).map(s => `<option ${f.status === s ? "selected" : ""}>${esc(s)}</option>`).join("")}</select>
      <select class="in" id="fihFlag"><option value="">All flags</option>${uniq(view.all.flatMap(t => t.flags || [])).sort().map(s => `<option ${f.flag === s ? "selected" : ""}>${esc(s)}</option>`).join("")}</select>
      <button class="btn" id="fihCsv">Download CSV</button><button class="btn" id="fihXlsx">Download Excel</button></div>
    <div class="small muted" style="margin-bottom:6px">${view.rows.length} trial${view.rows.length === 1 ? "" : "s"} · click a row for the evidence${cat === "all" ? " · pending trials (estimated start, not yet recruiting) are listed here only" : ""}</div>
    <div class="tablewrap"><table class="qtable fihtable"><tr>${FIH_COLS.map(([k, l]) => `<th data-fsort="${k}" class="${f.sort === k ? "sorted" : ""}">${l}${f.sort === k ? (f.dir > 0 ? " ▲" : " ▼") : ""}</th>`).join("")}</tr>
      ${view.rows.map(t => `<tr data-fih="${esc(t.nct)}" class="${t.decisionSource === "Manual" ? "fihman" : ""}">
        <td><b>${esc(t.fihAsset || "–")}</b></td><td class="nowrap">${esc(t.nct)}</td><td class="fihtitle">${esc(t.briefTitle || t.title || "")}</td><td class="nowrap">${esc(String(t.phase || "").replace(/PHASE/g, "Ph ").replace(/EARLY_Ph 1/, "Early Ph 1"))}</td>
        <td class="nowrap">${fihDate(t.start, t.startType)}</td><td class="nowrap">${esc(t.startQ || "")}</td><td class="nowrap">${esc(String(t.status || "").replace(/_/g, " ").toLowerCase())}</td>
        <td>${esc(String(t.sponsor || ""))}</td><td>${esc(String(t.countries || "").split("; ").slice(0, 3).join(", "))}</td><td class="nowrap">${fihCls(t)}${t.decisionSource === "Manual" ? ' <span class="small muted" title="Analyst decision">✎</span>' : ""}</td>
        <td class="small">${esc(String(t.remarks || "").slice(0, 160))}${String(t.remarks || "").length > 160 ? "…" : ""}${(t.flags || []).length ? `<div class="fihflags">${t.flags.slice(0, 3).map(x => `<span class="fihflag">${esc(x)}</span>`).join("")}</div>` : ""}</td></tr>`).join("") || `<tr><td colspan="${FIH_COLS.length}" class="small muted">No trials match.</td></tr>`}</table></div>`}`;
  $("#fihQ").onchange = e => { f.q = e.target.value; pFih(cat); };
  $("#fihTeam").onchange = e => { f.team = e.target.checked; pFih(cat); };
  if (cat === "method") return;
  let tmr; $("#fihText").oninput = e => { f.text = e.target.value; clearTimeout(tmr); tmr = setTimeout(() => { pFih(cat).then(() => { const i = $("#fihText"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }); }, 250); };
  $("#fihStatus").onchange = e => { f.status = e.target.value; pFih(cat); };
  $("#fihFlag").onchange = e => { f.flag = e.target.value; pFih(cat); };
  $$("[data-fsort]").forEach(th => th.onclick = () => { const k = th.dataset.fsort; f.dir = f.sort === k ? -f.dir : 1; f.sort = k; pFih(cat); });
  $$("[data-fih]").forEach(tr => tr.onclick = () => fihDetail(q, tr.dataset.fih, cat));
  $("#fihCsv").onclick = () => fihExport(view.rows, q, "csv");
  $("#fihXlsx").onclick = () => fihExport(view.rows, q, "xlsx");
}
const FIH_COLS = [["fihAsset", "Asset"], ["nct", "NCT ID"], ["title", "Study title"], ["phase", "Phase"], ["start", "Start"], ["startQ", "Start qtr"], ["status", "Status"], ["sponsor", "Sponsor"], ["countries", "Country"], ["cls", "FIH classification"], ["remarks", "Evidence / remarks"]];
function fihRows(q, cat) {
  const f = fihState(), txt = f.text.trim().toLowerCase();
  let all = cat === "all" ? q.trials.concat(q.pending) : q.trials.filter(FIH_CATS[cat] ? FIH_CATS[cat][1] : () => true);
  // team scope: in the category views the team funnel; in All trials every industry trial (pending ones included)
  if (f.team) all = all.filter(t => cat === "all" ? t.sponsorClass === "INDUSTRY" : inTeamScope(t));
  const rows = all.filter(t => (!f.status || t.status === f.status) && (!f.flag || (t.flags || []).includes(f.flag)) &&
    (!txt || `${t.fihAsset} ${t.nct} ${t.sponsor} ${t.title} ${t.briefTitle} ${t.conditions} ${t.interventions}`.toLowerCase().includes(txt)));
  const k = f.sort, dir = f.dir;
  rows.sort((a, b) => String(a[k] ?? "").localeCompare(String(b[k] ?? ""), undefined, { numeric: true }) * dir);
  return { all, rows };
}

function fihMethod(q) {
  return `<div class="card" style="margin-top:12px"><h3 style="margin-top:0">Method</h3>
    <ol class="small" style="margin:0 0 0 18px;padding:0;line-height:1.6">
      <li><b>Screen</b> ClinicalTrials.gov for interventional oncology trials (MeSH Neoplasms or oncology words) starting in the quarter.</li>
      <li><b>Assess</b> industry trials with an actual start, and estimated starts already recruiting (team rule P4): each investigational drug, all its names, codes and hyphen variants, searched for earlier human studies (any sponsor, expanded access included).</li>
      <li><b>Check</b> news (Google News, Bing News; company name must match) for first-in-human statements, first-patient-dosed releases and earlier dosing, and the EU register (CTIS) for earlier trials.</li>
      <li><b>Apply the rulebook</b>: exclusions (biosimilars, imaging/diagnostic, reformulations, organ-impairment and prevention studies), identity and group companies, drugs reviewed in earlier quarters, team rules P1–P4.</li>
      <li><b>Analyst decisions</b> win and are kept in every later run; when the tool's own finding differs, the trial is flagged for review.</li></ol></div>
    <div class="card" style="margin-top:12px"><h3 style="margin-top:0">Coverage</h3><table class="qtable">${Object.entries(q.run.coverage || {}).map(([k, v]) => `<tr><td class="nowrap"><b>${esc(k)}</b></td><td class="small">${esc(v)}</td></tr>`).join("")}</table>
    ${q.run.errors.length ? `<details class="small" style="margin-top:8px"><summary>${q.run.errors.length} request(s) failed in this run</summary><pre style="white-space:pre-wrap">${esc(q.run.errors.join("\n"))}</pre></details>` : ""}</div>`;
}

function fihDetail(q, nct, cat) {
  const t = q.trials.concat(q.pending).find(x => x.nct === nct); if (!t) return;
  const ov = (S.fih.overrides || []).find(o => o.nct === nct && /^(Excel|Analyst)/.test(o.by || ""));
  const link = (u, l) => u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(l || u)}</a>` : "";
  const ctLink = id => /^NCT\d{8}$/.test(id || "") ? link(`https://clinicaltrials.gov/study/${id}`, id) : esc(id || "");
  const linkNcts = v => esc(v).replace(/NCT\d{8}/g, m => `<a href="https://clinicaltrials.gov/study/${m}" target="_blank" rel="noopener">${m}</a>`);
  const kv = (k, v) => v ? `<tr><td class="nowrap muted">${k}</td><td>${v}</td></tr>` : "";
  const m = modalShell("tags", `<div><div class="small muted">${esc(t.nct)} · ${esc(q.label)}</div><div class="cim-title">${esc(t.fihAsset || t.briefTitle || t.title)}</div></div>`,
    `<div class="card fihcard"><div class="flex" style="gap:8px;align-items:center">${fihCls(t)}<span class="small">${esc(t.label || "")}</span><span class="small muted right">${t.decisionSource === "Manual" ? `Analyst decision${t.decision ? `: ${esc(t.decision.by)}, ${esc(t.decision.date)}` : ""}` : "Automated"}</span></div>
      <div style="margin-top:8px">${linkNcts(t.remarks || "")}</div>
      ${(t.flags || []).length ? `<div class="fihflags" style="margin-top:8px">${t.flags.map(x => `<span class="fihflag">${esc(x)}</span>`).join("")}</div>` : ""}
      ${t.toolFinding ? `<div class="small muted" style="margin-top:8px"><b>Tool's own finding:</b> ${esc(t.toolFinding.classification)} – ${linkNcts(String(t.toolFinding.remarks || "").slice(0, 400))}</div>` : ""}
      ${t.selectedDate ? `<div class="small" style="margin-top:6px"><b>FIH date:</b> ${esc(t.selectedDate)}</div>` : ""}</div>
    ${(t.perAsset || []).length ? `<h4 class="tsh4">Per investigational product</h4><ul class="small" style="margin:0 0 0 18px;padding:0">${t.perAsset.map(x => `<li>${linkNcts(x)}</li>`).join("")}</ul>` : ""}
    ${(t.assets || []).length ? `<h4 class="tsh4">Searches</h4><table class="qtable small"><tr><th>Product</th><th>Names searched</th><th>Result</th></tr>${t.assets.map(a => `<tr><td>${esc(a.asset)}</td><td>${esc(a.searched || a.aliases || "")}</td><td>${esc(a.status)}${a.earlierId ? ` – ${ctLink(a.earlierId)} (${esc(FIH.fmtD(a.earlierDate))}, ${esc(a.earlierSponsor || "")})` : ""}</td></tr>`).join("")}</table>` : ""}
    ${t.fihWording ? `<h4 class="tsh4">Registry wording</h4><div class="small">“…${esc(t.fihWording)}…”</div>` : ""}
    ${t.prUrl ? `<h4 class="tsh4">Press release</h4><div class="small">${esc(t.prStatement)} – ${esc(t.prSource)}, ${esc(FIH.fmtD(t.prDate))} · ${link(t.prUrl, "open")}</div>` : ""}
    ${(t.ctis || []).length ? `<h4 class="tsh4">EU CTIS</h4><table class="qtable small"><tr><th>EU CT number</th><th>Title</th><th>Decision</th><th></th></tr>${t.ctis.map(c => `<tr><td class="nowrap">${esc(c.ct)}</td><td>${esc(String(c.title || "").slice(0, 120))}</td><td class="nowrap">${esc(c.decision || "")}</td><td class="small">${c.sameTrial ? "this trial" : c.earlier ? "<b>earlier</b>" : ""}</td></tr>`).join("")}</table>` : ""}
    ${(t.prHits || []).length ? `<details style="margin-top:10px"><summary class="small"><b>News found (${t.prHits.length})</b></summary><table class="qtable small">${t.prHits.map(h => `<tr><td class="nowrap">${esc(h.date)}</td><td>${link(h.url, h.quote)}<div class="muted">${esc(h.source)} · ${esc(h.official)}${h.kind ? " · " + esc(h.kind) : ""}${h.relation ? " · " + esc(h.relation) : ""}</div></td></tr>`).join("")}</table></details>` : ""}
    <h4 class="tsh4">Trial record</h4><table class="qtable small">${kv("Title", esc(t.title))}${kv("Phase", esc(t.phase))}${kv("Status", esc(t.status))}${kv("Start", fihDate(t.start, t.startType))}${kv("Primary completion", fihDate(t.pcd, t.pcdType))}${kv("Completion", fihDate(t.comp, t.compType))}
      ${kv("Indication", esc(t.conditions))}${kv("Sponsor", esc(`${t.sponsor || ""}${t.collaborators ? " · " + t.collaborators : ""}`))}${kv("Countries", esc(t.countries))}${kv("Interventions", esc(t.interventions))}${kv("Protocol", esc(t.protocol))}${kv("Other IDs", esc(t.otherIds))}${kv("Record", link(t.link, "ClinicalTrials.gov"))}</table>
    ${q.trials.includes(t) ? `<h4 class="tsh4">Analyst decision</h4>
      <div class="form"><label>Classification</label><select class="in" id="fdStatus"><option value="">– keep the tool's result –</option>${["FIH", "NOT FIH", "Excluded", "NA - Not confirmed"].map(s => `<option value="${s}" ${ov && ov.status === s ? "selected" : ""}>${s === "NA - Not confirmed" ? "Not sure" : s}</option>`).join("")}</select>
      <label>Reason *</label><textarea class="in" id="fdReason" rows="3" placeholder="What was checked and found, e.g. AdisInsight lists this as the only clinical study; or earlier trial and date">${esc(ov ? ov.reason || "" : "")}</textarea>
      <label>Earliest exposure</label><input class="in" id="fdExp" placeholder="For NOT FIH: earlier trial ID or source and date" value="${esc(ov ? ov.earliestExposure || "" : "")}">
      <label></label><div class="flex"><button class="btn primary" id="fdSave">Save decision</button>${ov ? '<button class="btn ghost" id="fdDel">Remove decision</button>' : ""}<span id="fdMsg" class="small"></span></div></div>
      <div class="small muted">Saved for everyone at once and kept in every later run. The drug names are remembered: a later trial of the same drug is checked against this decision.</div>` : ""}`, "");
  const root = m && m.querySelector ? m : document;
  const save = root.querySelector("#fdSave");
  if (save) save.onclick = async () => {
    const status = root.querySelector("#fdStatus").value, reason = root.querySelector("#fdReason").value.trim(), msg = root.querySelector("#fdMsg");
    if (!status) { msg.innerHTML = '<span class="scwarn">Pick a classification, or use Remove decision.</span>'; return; }
    if (!reason) { msg.innerHTML = '<span class="scwarn">Give the reason.</span>'; return; }
    const who = (window.CI_USER && (window.CI_USER.name || window.CI_USER.email)) || "dashboard";
    const aliases = uniq((t.assets || []).filter(a => !/^Established/.test(a.status)).flatMap(a => String(a.aliases || a.asset).split("; "))).join("; ");
    const list = (await db.getMeta("fih-overrides", [])).filter(o => !(o.nct === nct && /^(Excel|Analyst)/.test(o.by || "")));
    list.push({ nct, asset: t.fihAsset || "", status, by: `Analyst (${who})`, date: new Date().toISOString().slice(0, 10), reason, rule: "", aliases, earliestExposure: root.querySelector("#fdExp").value.trim() || undefined });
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

/* download: the rulebook's output columns (s.11), one row per trial */
async function fihExport(rows, q, kind) {
  const head = ["Asset/Drug Name", "NCT ID", "Study Title", "Phase", "Study Start Date", "Start Date Type", "Start Quarter", "Primary Completion Date (PCD)", "PCD Type", "PCD Quarter", "Study Completion Date", "Study Status", "Indication", "Sponsor", "Country", "FIH Classification", "FIH Evidence/Remarks", "Flags", "Decision", "CT.gov Link"];
  const data = rows.map(t => [t.fihAsset || "", t.nct, t.title || t.briefTitle || "", t.phase || "", t.start || "", t.startType || "", t.startQ || "", t.pcd || "", t.pcdType || "", t.pcdQ || "", t.comp || "", t.status || "", t.conditions || "", t.sponsor || "", t.countries || "", FIH.display(t.cls) + (t.likely ? " (Likely FIH)" : ""), t.remarks || "", (t.flags || []).join("; "), t.decisionSource || "", t.link || ""]);
  const name = `FIH_Tracker_${q.key}`;
  if (kind === "csv") { const c = v => `"${String(v ?? "").replace(/"/g, '""')}"`; download(name + ".csv", "﻿" + [head, ...data].map(r => r.map(c).join(",")).join("\r\n"), "text/csv"); return; }
  if (!window.XLSX) await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"; s.onload = res; s.onerror = () => rej(new Error("The Excel library could not be loaded")); document.head.appendChild(s); }).catch(e => alert(e.message + " – use Download CSV."));
  if (!window.XLSX) return;
  const ws = XLSX.utils.aoa_to_sheet([head, ...data]); ws["!cols"] = head.map((h, i) => ({ wch: [16, 12, 50, 10, 12, 10, 10, 12, 10, 10, 12, 16, 30, 26, 20, 16, 80, 30, 10, 36][i] || 14 }));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, q.label.replace(/\s/g, "_"));
  XLSX.writeFile(wb, name + ".xlsx");
}
