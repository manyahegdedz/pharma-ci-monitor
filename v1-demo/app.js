/* =====================================================================
   DASHBOARD UI — renders data.js through engine.js. No server, no build.
   ===================================================================== */

const $ = (s, el = document) => el.querySelector(s);
const store = {
  get(k, d) { try { const v = localStorage.getItem("ci-demo-" + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("ci-demo-" + k, JSON.stringify(v)); } catch { /* storage unavailable */ } }
};

const CFG_KEY = "cfg-v2"; // v2 = event-based framework (6 new dimensions, Critical band)
let cfg = Object.assign(structuredClone(DEFAULT_CONFIG), store.get(CFG_KEY, {}));
cfg.weights = Object.assign({}, DEFAULT_CONFIG.weights, cfg.weights);
Object.keys(cfg.weights).forEach(k => { if (!(k in DEFAULT_CONFIG.weights)) delete cfg.weights[k]; });
let overrides = store.get("overrides", {});
let N = [], D = [], E = [];
const ui = { tab: store.get("tab", "overview"), openNews: null, openTrial: null, emailSel: 0,
  nf: { q: "", company: "", indication: "", band: "", category: "", stype: "", ver: "", dups: false, last24: false } };

const TABS = [
  ["overview", "Executive overview"], ["register", "Event register"], ["news", "News intelligence"], ["trials", "Trial change tracker"],
  ["live", "Live trial check"], ["email", "Alerts & emails"], ["priority", "Priority engine"],
  ["sources", "Source health"], ["universe", "Monitoring universe"], ["qc", "QC tests"], ["arch", "How it works"]
];

const asOf = new Date(DEMO_AS_OF);
const in24h = iso => (asOf - new Date(iso)) <= 86400000 && (asOf - new Date(iso)) >= 0;
const pill = b => `<span class="pill p-${b}">${b === "None" ? "No alert" : b}</span>`;
const VER_STATES = ["Primary confirmed", "Secondary only", "Conflicting", "Unverified"];
const verPill = v => `<span class="pill ${v === "Primary confirmed" ? "v-ok" : v === "Conflicting" ? "v-bad" : "v-warn"}">${v}</span>`;
const isUrgent = b => b === "Critical" || b === "High";
const opts = (arr, sel) => [`<option value="">All</option>`, ...arr.map(a => `<option ${a === sel ? "selected" : ""}>${esc(a)}</option>`)].join("");
const uniq = arr => [...new Set(arr)].filter(x => x && x !== "—").sort();

function emailStatus(n) {
  if (n.route === "Immediate alert") return in24h(n.detected) ? "Draft – awaiting review" : "Sent (earlier run)";
  if (n.route === "Daily digest") return in24h(n.detected) ? "Queued – daily digest" : "Included in earlier digest";
  if (n.route.startsWith("Held")) return "Held – not sent";
  if (n.route.startsWith("Suppressed")) return "Suppressed";
  return "Not emailed";
}

function compute() {
  N = processNews(NEWS, cfg, overrides).map(n => ({ ...n, emailStatus: emailStatus(n) }));
  D = TRIALS.map(t => diffTrial(t, cfg));
  E = buildEventRegister(N, D);
}

/* ---------------- render dispatcher ---------------- */
function renderAll() {
  compute();
  $("#runInfo").innerHTML = `Last monitoring run: <b>${fmtIST(DEMO_AS_OF)}</b><br>Next run: ${fmtIST(new Date(asOf.getTime() + 4 * 3600000).toISOString())} · every 4 h`;
  $("#tabs").innerHTML = TABS.map(([k, l]) => `<button data-tab="${k}" class="${ui.tab === k ? "active" : ""}">${l}</button>`).join("");
  document.querySelectorAll("main section").forEach(s => s.classList.toggle("active", s.id === "t-" + ui.tab));
  const r = { overview: rOverview, register: rRegister, news: rNews, trials: rTrials, live: rLive, email: rEmail, priority: rPriority, sources: rSources, universe: rUniverse, qc: rQC, arch: rArch }[ui.tab];
  r();
}
document.addEventListener("click", e => {
  const t = e.target.closest("[data-tab]");
  if (t) { ui.tab = t.dataset.tab; store.set("tab", ui.tab); renderAll(); window.scrollTo(0, 0); }
});

function bars(map) {
  const e = Object.entries(map).sort((a, b) => b[1] - a[1]); const max = Math.max(1, ...e.map(x => x[1]));
  return e.map(([k, v]) => `<div class="bar"><div class="n" title="${esc(k)}">${esc(k)}</div><div class="t"><div class="f" style="width:${(v / max) * 100}%"></div></div><div class="c">${v}</div></div>`).join("") || `<div class="muted small">No activity</div>`;
}
function count(arr, f) { const m = {}; arr.forEach(x => { const k = f(x); if (k && k !== "—") m[k] = (m[k] || 0) + 1; }); return m; }

/* ---------------- 1. Overview ---------------- */
function rOverview() {
  const ev = N.filter(n => in24h(n.detected) && n.dupStatus === "New" && !n.isOld);
  const changed = D.filter(d => d.priority !== "None");
  const crit = ev.filter(n => n.band === "Critical").length + changed.filter(d => d.priority === "Critical").length;
  const high = ev.filter(n => n.band === "High").length + changed.filter(d => d.priority === "High").length;
  const med = ev.filter(n => n.band === "Medium").length + changed.filter(d => d.priority === "Medium").length;
  const low = ev.filter(n => n.band === "Low").length + changed.filter(d => d.priority === "Low").length;
  const held = N.filter(n => n.route.startsWith("Held"));
  const term = D.filter(d => /terminated|suspended|withdrawn/i.test(d.curr.status) && d.prev && d.prev.status !== d.curr.status).length;
  const failing = SOURCES.filter(s => s.status !== "OK").length;
  const k = (v, l, c = "") => `<div class="card kpi ${c}"><div class="v">${v}</div><div class="l">${l}</div></div>`;
  const topHigh = [...ev.filter(n => isUrgent(n.band)).map(n => ({ t: n.headline, s: `${n.company} · ${n.eventLabel}${n.mandatory ? " · mandatory override" : ""}`, b: n.band, ver: n.verification, go: "news" })),
    ...changed.filter(d => isUrgent(d.priority)).map(d => ({ t: `${d.id} – ${d.isNew ? "New trial" : d.changes.filter(c => c.priority === d.priority).map(c => c.field).join(", ")}`, s: `${d.curr.sponsor} · ${d.curr.asset} · ${d.curr.phase}`, b: d.priority, go: "trials" }))]
    .sort((a, b) => RANK[b.b] - RANK[a.b]);
  const byCo = count([...ev, ...changed.map(d => ({ company: d.curr.sponsor }))], x => x.company);
  const byInd = count([...ev, ...changed.map(d => ({ indication: d.curr.indication }))], x => x.indication);
  const cats = uniq(N.map(n => n.category)), cos = uniq(N.map(n => n.company));
  const grid = `<table><tr><th>Company</th>${cats.map(c => `<th>${c}</th>`).join("")}<th>Trial changes</th></tr>${cos.map(co => `<tr><td>${co}</td>${cats.map(c => { const v = N.filter(n => n.company === co && n.category === c && n.dupStatus === "New").length; return `<td style="background:${v ? `rgba(31,95,168,${0.12 + v * 0.18})` : "#fff"};text-align:center">${v || ""}</td>`; }).join("")}<td style="text-align:center">${D.filter(d => d.curr.sponsor === co && d.priority !== "None").length || ""}</td></tr>`).join("")}</table>`;
  $("#t-overview").innerHTML = `
    <h2>Executive intelligence overview</h2><p class="lead">Last 24 hours to ${fmtIST(DEMO_AS_OF)}. Duplicates and old items are excluded from counts.</p>
    <div class="grid kpis">
      ${k(ev.length, "News events (24 h)")}${k(crit, "Critical", "crit")}${k(high, "High priority", "high")}${k(med, "Medium priority", "med")}${k(low, "Low priority", "low")}
      ${k(held.length, "Held for analyst review")}${k(changed.length, "Trials with material changes")}${k(D.filter(d => d.isNew).length, "New trials")}${k(term, "Trial terminations / suspensions")}
      ${k(ev.filter(n => n.category === "Regulatory").length, "Regulatory developments")}${k(failing, "Sources needing attention")}
    </div>
    <div class="grid two" style="margin-top:12px">
      <div class="card"><h3>Critical &amp; high-priority developments</h3>${topHigh.map(h => `<div style="padding:8px 0;border-bottom:1px solid var(--line)" class="row"><div class="flex" style="gap:6px">${pill(h.b)}${h.ver ? verPill(h.ver) : '<span class="pill v-ok">Registry</span>'}</div><div style="margin-top:4px"><a href="#" data-tab="${h.go}">${esc(h.t)}</a></div><div class="small muted">${esc(h.s)}</div></div>`).join("") || '<div class="muted">None</div>'}</div>
      <div class="card"><h3>Needs analyst review</h3>${held.map(n => `<div style="padding:8px 0;border-bottom:1px solid var(--line)"><div class="flex" style="gap:6px">${pill(n.band)}${verPill(n.verification)}</div><div style="margin-top:4px">${esc(n.headline)}</div><div class="small muted">${esc(n.action)}</div></div>`).join("")}
        ${SOURCES.filter(s => s.status !== "OK").map(s => `<div style="padding:8px 0;border-bottom:1px solid var(--line)"><span class="pill v-bad">Source ${s.status}</span> <b>${esc(s.name)}</b><div class="small muted">${esc(s.note)}</div></div>`).join("")}</div>
      <div class="card"><h3>Companies with most activity (24 h)</h3>${bars(byCo)}</div>
      <div class="card"><h3>Indications with most activity (24 h)</h3>${bars(byInd)}</div>
    </div>
    <div class="card" style="margin-top:12px"><h3>Competitive activity map – company × development type (all stored events)</h3><div class="tablewrap">${grid}</div></div>`;
}

/* ---------------- 2. News ---------------- */
function filteredNews() {
  const f = ui.nf, q = f.q.toLowerCase();
  return N.filter(n => (f.dups || n.dupStatus === "New") && (!f.last24 || in24h(n.detected)) &&
    (!q || (n.headline + n.company + n.asset + n.indication + n.target).toLowerCase().includes(q)) &&
    (!f.company || n.company === f.company) && (!f.indication || n.indication === f.indication) && (!f.band || n.band === f.band) &&
    (!f.category || n.category === f.category) && (!f.stype || n.sourceType === f.stype) && (!f.ver || n.verification === f.ver))
    .sort((a, b) => RANK[b.band] - RANK[a.band] || b.score - a.score);
}
function rNews() {
  const f = ui.nf, list = filteredNews();
  const rows = list.map(n => {
    const tags = [n.isOld ? '<span class="tag">Old item</span>' : "", n.dupStatus === "Duplicate" ? `<span class="tag">Duplicate of ${n.dupOf}</span>` : "",
      n.coverage.length ? `<span class="tag">+${n.coverage.length} coverage</span>` : "", n.override ? '<span class="tag">Analyst override</span>' : "", n.mandatory ? '<span class="tag" style="color:#7f1d1d">Mandatory override</span>' : "", n.uncertain ? '<span class="tag" style="color:#8a5a00">Uncertain</span>' : ""].join("");
    const main = `<tr class="row ${n.dupStatus === "Duplicate" || n.isOld ? "dim" : ""}" data-news="${n.id}"><td>${pill(n.band)}</td><td>${n.score}</td><td><b>${esc(n.headline)}</b><div style="margin-top:3px">${tags}</div></td><td>${esc(n.company)}</td><td>${esc(n.asset)}</td><td>${esc(n.indication)}</td><td>${n.category}<br><span class="small muted">${esc(n.eventLabel)}</span></td><td class="small">${fmtIST(n.published)}<br><span class="muted">Event: ${esc(n.eventDate)}</span></td><td>${verPill(n.verification)}</td><td class="small">${esc(n.route)}<br><span class="muted">${n.emailStatus}</span></td></tr>`;
    return main + (ui.openNews === n.id ? `<tr><td colspan="10" style="padding:0">${newsDetail(n)}</td></tr>` : "");
  }).join("");
  $("#t-news").innerHTML = `
    <h2>News intelligence tracker</h2><p class="lead">Every item keeps its source link, publication date, event date and detection date. Click a row for the full record, scoring breakdown and analyst override.</p>
    <div class="filters">
      <input id="nf-q" placeholder="Search headline, company, asset…" value="${esc(f.q)}" style="min-width:240px">
      <select id="nf-company">${opts(uniq(N.map(n => n.company)), f.company)}</select>
      <select id="nf-indication">${opts(uniq(N.map(n => n.indication)), f.indication)}</select>
      <select id="nf-band">${opts(BANDS, f.band)}</select>
      <select id="nf-category">${opts(uniq(N.map(n => n.category)), f.category)}</select>
      <select id="nf-stype">${opts(["Primary", "Secondary"], f.stype)}</select>
      <select id="nf-ver">${opts(VER_STATES, f.ver)}</select>
      <label class="small"><input type="checkbox" id="nf-dups" ${f.dups ? "checked" : ""}> Show duplicates</label>
      <label class="small"><input type="checkbox" id="nf-last24" ${f.last24 ? "checked" : ""}> Last 24 h only</label>
      <span style="margin-left:auto" class="flex"><button class="btn" id="exportNews">Export CSV (Excel)</button><button class="btn" onclick="window.print()">Print / PDF</button></span>
    </div>
    <div class="small muted" style="margin-bottom:6px">${list.length} items · filter labels show company / indication / priority / category / source type / verification</div>
    <div class="tablewrap"><table><thead><tr><th>Priority</th><th>Score</th><th>Headline</th><th>Company</th><th>Asset</th><th>Indication</th><th>Category</th><th>Published / event</th><th>Verification</th><th>Alert route</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  ["company", "indication", "band", "category", "stype", "ver"].forEach(k => $("#nf-" + k).onchange = e => { f[k] = e.target.value; rNews(); });
  $("#nf-q").oninput = e => { f.q = e.target.value; const pos = e.target.selectionStart; rNews(); const el = $("#nf-q"); el.focus(); el.setSelectionRange(pos, pos); };
  $("#nf-dups").onchange = e => { f.dups = e.target.checked; rNews(); };
  $("#nf-last24").onchange = e => { f.last24 = e.target.checked; rNews(); };
  $("#exportNews").onclick = () => exportCSV("ci-news.csv", list, ["id", "band", "score", "scoreBand", "mandatory", "headline", "company", "asset", "trialId", "target", "modality", "indication", "phase", "category", "eventLabel", "published", "eventDate", "detected", "verification", "dupStatus", "dupOf", "clusterId", "prev", "now", "interp", "url", "route", "emailStatus"]);
  document.querySelectorAll("[data-news]").forEach(tr => tr.onclick = () => { ui.openNews = ui.openNews === tr.dataset.news ? null : tr.dataset.news; rNews(); });
  const ovSave = $("#ovSave"); if (ovSave) {
    ovSave.onclick = () => { const id = ovSave.dataset.id, b = $("#ovBand").value, r = $("#ovReason").value.trim();
      if (!b) { delete overrides[id]; } else { if (!r) { alert("Please give a reason for the override."); return; } overrides[id] = { band: b, reason: r, at: new Date().toISOString() }; }
      store.set("overrides", overrides); compute(); rNews(); };
  }
}
function newsDetail(n) {
  const src = SOURCES.find(s => s.id === n.source) || {};
  const dims = Object.keys(cfg.weights).map(k => `<div class="bar"><div class="n">${DIM_LABELS[k]} <span class="muted">(${cfg.weights[k]}%)</span></div><div class="t"><div class="f" style="width:${n.scores[k]}%"></div></div><div class="c">${n.scores[k]}</div></div>`).join("");
  return `<div class="detail"><div class="cols"><div>
    <h4>Reported facts (from source)</h4><ul>${n.facts.map(x => `<li>${esc(x)}</li>`).join("")}</ul>
    <h4>What changed</h4><div class="kv"><div>Previous position</div><div>${esc(n.prev)}</div><div>New position</div><div><b>${esc(n.now)}</b></div></div>
    <h4>Strategic relevance</h4><div class="interp"><b>Interpretation (AI / analyst, not a reported fact):</b> ${esc(n.interp)}</div>
    <h4>Recommended analyst action</h4><div>${esc(n.action)}</div>
    <h4>Sources</h4><div class="small">${n.sourceType} source: <a href="${esc(n.url)}" target="_blank" rel="noopener">${esc(n.url)}</a> <span class="muted">via ${esc(src.name || "")}</span>
      ${n.coverage.map(c => `<br>Additional coverage (${c.id}, not independent confirmation): <a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.url)}</a>`).join("")}
      ${n.dupOf ? `<br>Consolidated into event lead <b>${n.dupOf}</b> (${n.clusterId}).` : ""}</div>
  </div><div>
    <h4>Verification</h4><div>${verPill(n.verification)}${n.conflictNote ? `<div class="small" style="margin-top:4px">${esc(n.conflictNote)}</div>` : ""}</div>
    <h4>Extracted entities</h4><div class="kv"><div>Company</div><div>${esc(n.company)}</div><div>Asset</div><div>${esc(n.asset)}</div><div>Trial ID</div><div>${esc(n.trialId || "Not reported")}</div><div>Event category</div><div>${esc(n.eventCat)}</div><div>Event type</div><div>${esc(n.eventLabel)}</div><div>Target</div><div>${esc(n.target)}</div><div>Modality</div><div>${esc(n.modality)}</div><div>Indication</div><div>${esc(n.indication)}</div><div>Phase</div><div>${esc(n.phase)}</div></div>
    <h4>Dates (UTC stored, IST shown)</h4><div class="kv"><div>Published</div><div>${fmtIST(n.published)}</div><div>Event date</div><div>${esc(n.eventDate)}</div><div>First detected</div><div>${fmtIST(n.detected)}</div><div>Age at detection</div><div>${n.ageDays} days ${n.isOld ? "→ old item" : ""}</div></div>
    <h4>Priority score breakdown</h4>${dims}<div class="small" style="margin-top:4px">${esc(n.reason)} Confidence: <b>${n.confidence}</b>.</div>
    <h4>Analyst override</h4>
    ${n.override ? `<div class="small" style="margin-bottom:6px">Overridden from <b>${n.computedBand}</b> to <b>${n.override.band}</b>: “${esc(n.override.reason)}”</div>` : ""}
    <div class="flex" style="gap:6px"><select id="ovBand"><option value="">Use computed (${n.computedBand})</option>${BANDS.map(b => `<option ${n.override && n.override.band === b ? "selected" : ""}>${b}</option>`).join("")}</select>
    <input id="ovReason" placeholder="Reason (required)" value="${esc(n.override ? n.override.reason : "")}" style="flex:1;min-width:140px"><button class="btn primary" id="ovSave" data-id="${n.id}">Save</button></div>
  </div></div></div>`;
}

/* ---------------- 3. Trials ---------------- */
function changeTable(d) {
  if (d.isNew) return `<div class="small">New trial – no previous snapshot. Stored as baseline for future comparisons.</div>
    <div class="kv" style="margin-top:6px">${["phase", "status", "startDate", "pcd", "pcdType", "scd", "enrollment", "line", "primaryEndpoint", "eligibility"].map(k => `<div>${(TRIAL_FIELDS.find(f => f.key === k) || { label: k }).label}</div><div>${esc(show(d.curr[k]))}</div>`).join("")}</div>`;
  if (!d.changes.length) return `<div class="small">${esc(d.reason)}<br><span class="muted">Last updated: ${esc(d.prev.lastUpdated)} → ${esc(d.curr.lastUpdated)}</span></div>`;
  return `<table><tr><th>Parameter</th><th>Previous record</th><th>Current record</th><th>Change</th><th>Nature</th><th>Priority</th><th>Rule applied</th></tr>
    ${d.changes.map(c => `<tr class="chg-${c.priority}"><td>${esc(c.field)}</td><td>${esc(c.prev)}</td><td><b>${esc(c.curr)}</b></td><td>${esc(c.change)}</td><td class="small">${c.nature === "Material" ? "Material" : '<span class="muted">Administrative / minor</span>'}</td><td>${pill(c.priority)}</td><td class="small muted">${esc(c.why)}</td></tr>`).join("")}</table>
    <div class="note">Dates show the registry's own type (Estimated / Actual). A change to an estimated date is a revised plan, not an event that has happened.</div>`;
}
function rTrials() {
  const showAll = ui.trialAll ?? true;
  const list = D.filter(d => showAll || d.priority !== "None").sort((a, b) => RANK[b.priority] - RANK[a.priority]);
  const upcoming = D.map(d => d.curr).filter(c => c.status !== "Terminated").sort((a, b) => a.pcd.localeCompare(b.pcd)).slice(0, 5);
  const k = (v, l) => `<div class="card kpi"><div class="v">${v}</div><div class="l">${l}</div></div>`;
  const cnt = key => D.filter(d => d.changes.some(c => c.key === key)).length;
  $("#t-trials").innerHTML = `
    <h2>Clinical trial change tracker</h2><p class="lead">Previous snapshot vs current full record, field by field. Text, dates and lists are normalised before comparison; the registry's “last updated” date alone never triggers an alert.</p>
    <div class="grid kpis">${k(D.filter(d => d.isNew).length, "New trials")}${k(cnt("pcd"), "PCD changes")}${k(cnt("status"), "Status changes")}${k(cnt("enrollment"), "Enrollment changes")}${k(cnt("scd"), "SCD changes")}${k(cnt("arms") + cnt("interventions"), "Arm / intervention changes")}${k(cnt("line") + cnt("eligibility"), "Population changes")}${k(cnt("primaryEndpoint") + cnt("secondaryEndpoints"), "Endpoint changes")}${k(D.filter(d => /terminated|suspended|withdrawn/i.test(d.curr.status) && d.prev && d.prev.status !== d.curr.status).length, "Terminations / suspensions")}</div>
    <div class="filters" style="margin-top:12px"><label class="small"><input type="checkbox" id="trAll" ${showAll ? "checked" : ""}> Include trials with no material change</label>
      <span style="margin-left:auto" class="flex"><button class="btn" id="exportTr">Export changes CSV</button><button class="btn" onclick="window.print()">Print / PDF</button></span></div>
    <div class="tablewrap"><table><thead><tr><th>Priority</th><th>Registry ID</th><th>Asset / sponsor</th><th>Indication</th><th>Phase</th><th>Status</th><th>Changes</th><th>Why</th><th>Change date basis</th></tr></thead><tbody>
    ${list.map(d => `<tr class="row" data-trial="${d.id}"><td>${pill(d.priority)}</td><td><b>${d.id}</b></td><td>${esc(d.curr.asset)}<br><span class="small muted">${esc(d.curr.sponsor)}</span></td><td>${esc(d.curr.indication)}</td><td>${esc(d.curr.phase)}</td><td>${esc(d.curr.status)}</td><td>${d.isNew ? "New" : d.changes.length}</td><td class="small">${esc(d.reason)}</td><td class="small">${d.history.available ? "Version history: " + esc(d.history.note) : "First observed " + fmtIST(DEMO_AS_OF) + " (exact date not available)"}</td></tr>
      ${ui.openTrial === d.id ? `<tr><td colspan="9" class="detail"><div style="font-weight:600;margin-bottom:6px">${esc(d.curr.title)}</div>${changeTable(d)}</td></tr>` : ""}`).join("")}
    </tbody></table></div>
    <div class="card" style="margin-top:12px"><h3>Upcoming primary completion milestones</h3><table><tr><th>Registry ID</th><th>Asset</th><th>Phase</th><th>PCD</th><th>Type</th></tr>${upcoming.map(c => `<tr><td>${D.find(d => d.curr === c).id}</td><td>${esc(c.asset)}</td><td>${esc(c.phase)}</td><td>${esc(c.pcd)}</td><td>${esc(c.pcdType)}</td></tr>`).join("")}</table></div>`;
  $("#trAll").onchange = e => { ui.trialAll = e.target.checked; rTrials(); };
  document.querySelectorAll("[data-trial]").forEach(tr => tr.onclick = () => { ui.openTrial = ui.openTrial === tr.dataset.trial ? null : tr.dataset.trial; rTrials(); });
  $("#exportTr").onclick = () => exportCSV("ci-trial-changes.csv", D.flatMap(d => d.isNew ? [{ id: d.id, field: "New trial", prev: "", curr: d.curr.phase, change: "New registration", priority: d.priority }] : d.changes.map(c => ({ id: d.id, ...c }))), ["id", "field", "prev", "curr", "change", "nature", "priority", "why", "implication"]);
}

/* ---------------- 4. Live ClinicalTrials.gov ---------------- */
function rLive() {
  const snaps = store.get("snaps", {});
  $("#t-live").innerHTML = `
    <h2>Live trial check – ClinicalTrials.gov API v2</h2>
    <p class="lead">Real data. Pulls the <b>full study record</b> from the official API, normalises it and compares it with the snapshot saved in this browser the last time you checked that trial. The first check stores a baseline; later checks show field-level changes using the same rules as the tracker.</p>
    <div class="grid two">
      <div class="card"><h3>Check one trial</h3>
        <div class="flex"><input id="nct" placeholder="NCT number, e.g. NCT0XXXXXXX" style="flex:1"><button class="btn primary" id="fetchOne">Fetch &amp; compare</button></div>
        <div class="note">Line of therapy is not a structured registry field, so it is shown as “Not reported” rather than guessed from text.</div></div>
      <div class="card"><h3>Find recently updated trials</h3>
        <div class="flex"><input id="cond" placeholder="Condition, e.g. non-small cell lung cancer" style="flex:1"><input id="spons" placeholder="Sponsor (optional)" style="width:160px"><button class="btn" id="search">Search</button></div>
        <div class="note">Sorted by last update date, newest first (10 results).</div></div>
    </div>
    <div id="liveOut" style="margin-top:12px"></div>
    <div class="card" style="margin-top:12px"><h3>Snapshots saved in this browser (${Object.keys(snaps).length})</h3>
      ${Object.keys(snaps).length ? `<table><tr><th>NCT</th><th>Title</th><th>Status</th><th>Snapshot taken</th><th></th></tr>${Object.entries(snaps).map(([id, s]) => `<tr><td>${id}</td><td>${esc(s.rec.title)}</td><td>${esc(s.rec.status)}</td><td>${fmtIST(s.at)}</td><td><button class="btn" data-recheck="${id}">Re-check</button></td></tr>`).join("")}</table><button class="btn" id="clearSnaps" style="margin-top:8px">Clear saved snapshots</button>` : '<div class="muted small">None yet.</div>'}</div>`;
  $("#fetchOne").onclick = () => liveCheck($("#nct").value.trim().toUpperCase());
  $("#nct").onkeydown = e => { if (e.key === "Enter") liveCheck(e.target.value.trim().toUpperCase()); };
  $("#search").onclick = liveSearch;
  document.querySelectorAll("[data-recheck]").forEach(b => b.onclick = () => liveCheck(b.dataset.recheck));
  const cs = $("#clearSnaps"); if (cs) cs.onclick = () => { store.set("snaps", {}); rLive(); };
}
async function liveCheck(id) {
  const out = $("#liveOut");
  if (!/^NCT\d{8}$/.test(id)) { out.innerHTML = `<div class="card bad">Enter a valid NCT number (NCT followed by 8 digits).</div>`; return; }
  out.innerHTML = `<div class="card">Fetching ${id}…</div>`;
  try {
    const r = await fetch(`https://clinicaltrials.gov/api/v2/studies/${id}`);
    if (!r.ok) throw new Error(r.status === 404 ? "Trial not found" : "API error " + r.status);
    const rec = normaliseCtgov(await r.json());
    const snaps = store.get("snaps", {}), old = snaps[id];
    const d = old ? diffTrial({ id, prev: old.rec, curr: rec, history: { available: false } }, cfg) : null;
    snaps[id] = { rec, at: new Date().toISOString() }; store.set("snaps", snaps);
    const kv = ["sponsor", "phase", "status", "startDate", "pcd", "pcdType", "scd", "enrollment", "sites", "countries", "primaryEndpoint", "hasResults", "lastUpdated"]
      .map(k => `<div>${(TRIAL_FIELDS.find(f => f.key === k) || { label: { sponsor: "Sponsor", lastUpdated: "Registry last updated" }[k] || k }).label}</div><div>${esc(show(rec[k]))}</div>`).join("");
    out.innerHTML = `<div class="card"><h3>${esc(rec.title)}</h3><div class="small muted" style="margin-bottom:8px"><a href="https://clinicaltrials.gov/study/${id}" target="_blank" rel="noopener">https://clinicaltrials.gov/study/${id}</a> · Interventions: ${esc(rec.asset || "Not reported")} · Conditions: ${esc(rec.indication)}</div>
      <div class="grid two"><div class="kv">${kv}</div><div>
      <h3>${old ? `Comparison with snapshot of ${fmtIST(old.at)}` : "Baseline saved"}</h3>
      ${!old ? '<div class="small">First check of this trial in this browser – stored as baseline. Re-check later to see what changed.</div>' : `<div style="margin-bottom:6px">${pill(d.priority)} <span class="small">${esc(d.reason)}</span></div>${d.changes.length ? changeTable(d) : ""}`}
      </div></div></div>`;
    rLiveSnapsOnly();
  } catch (e) { out.innerHTML = `<div class="card"><span class="bad">Could not fetch ${id}:</span> ${esc(e.message)}. Check your internet connection. Nothing was stored.</div>`; }
}
function rLiveSnapsOnly() { const keep = $("#liveOut").innerHTML; rLive(); $("#liveOut").innerHTML = keep; }
async function liveSearch() {
  const out = $("#liveOut"), cond = $("#cond").value.trim(), sp = $("#spons").value.trim();
  if (!cond && !sp) { out.innerHTML = `<div class="card">Enter a condition or sponsor.</div>`; return; }
  out.innerHTML = `<div class="card">Searching…</div>`;
  const u = new URL("https://clinicaltrials.gov/api/v2/studies");
  if (cond) u.searchParams.set("query.cond", cond); if (sp) u.searchParams.set("query.spons", sp);
  u.searchParams.set("sort", "LastUpdatePostDate:desc"); u.searchParams.set("pageSize", "10");
  try {
    const r = await fetch(u); if (!r.ok) throw new Error("API error " + r.status);
    const js = await r.json(); const rows = (js.studies || []).map(normaliseCtgov);
    out.innerHTML = `<div class="card"><h3>${rows.length} most recently updated trials</h3><table><tr><th>NCT</th><th>Title</th><th>Sponsor</th><th>Phase</th><th>Status</th><th>Last updated</th><th></th></tr>${rows.map(x => `<tr><td>${x.nctId}</td><td>${esc(x.title)}</td><td>${esc(x.sponsor)}</td><td>${esc(x.phase)}</td><td>${esc(x.status)}</td><td>${esc(x.lastUpdated)}</td><td><button class="btn" data-check="${x.nctId}">Check</button></td></tr>`).join("")}</table></div>`;
    document.querySelectorAll("[data-check]").forEach(b => b.onclick = () => liveCheck(b.dataset.check));
  } catch (e) { out.innerHTML = `<div class="card"><span class="bad">Search failed:</span> ${esc(e.message)}</div>`; }
}

/* ---------------- 5. Emails ---------------- */
function buildEmails() {
  const list = [];
  N.filter(n => n.route === "Immediate alert").sort((a, b) => RANK[b.band] - RANK[a.band]).forEach(n => list.push({ kind: `${n.band} alert`, status: n.emailStatus, ...buildHighEmail(n), to: `${n.indication} CI group` }));
  D.filter(d => RANK[d.priority] >= RANK.Medium).sort((a, b) => RANK[b.priority] - RANK[a.priority]).forEach(d => list.push({ kind: `Trial change alert (${d.priority})`, status: isUrgent(d.priority) ? "Draft – awaiting review" : "Queued – daily digest", ...buildTrialEmail(d), to: `${d.curr.indication} CI group` }));
  const dig = N.filter(n => n.route === "Daily digest" && in24h(n.detected));
  if (dig.length) list.push({ kind: "Daily digest", status: "Draft – 07:00 IST", ...buildDigest(dig), to: "All CI subscribers" });
  N.filter(n => n.route.startsWith("Held")).forEach(n => list.push({ kind: "Held – not sent", status: "Blocked until verified", subject: `[HELD – ${n.verification.toUpperCase()}] [${n.band} if confirmed] ${n.headline}`, to: "CI analyst queue",
    html: emailShell("Held for verification – will not be sent", "#8a94a3", `<p><b>${esc(n.headline)}</b></p><p>Verification status: <b>${esc(n.verification)}</b>. ${n.conflictNote ? esc(n.conflictNote) : ""}</p><p>Review priority: <b>${n.band}</b> (${esc(n.reason)})</p><p>It will not be sent as a confirmed alert until an analyst verifies it against a primary source.</p><p>Suggested check: ${esc(n.action)}</p><p>Source: <a href="${esc(n.url)}">${esc(n.url)}</a></p>`) }));
  return list;
}
function rEmail() {
  const list = buildEmails(); const sel = list[Math.min(ui.emailSel, list.length - 1)];
  $("#t-email").innerHTML = `
    <h2>Alerts &amp; emails</h2><p class="lead"><b>Review mode is on:</b> nothing is sent automatically. Critical and High = immediate alert, Medium = daily digest, Low = weekly summary / dashboard. Unverified items are held. Duplicates are suppressed.</p>
    <div class="email-list"><div class="card" style="padding:0;max-height:75vh;overflow:auto">${list.map((m, i) => `<div class="email-item ${i === ui.emailSel ? "active" : ""}" data-em="${i}"><div class="small muted">${m.kind} · To: ${esc(m.to)}</div><div style="font-weight:600;margin:2px 0">${esc(m.subject)}</div><div class="small">${m.status}</div></div>`).join("")}</div>
    <div><div class="flex" style="margin-bottom:8px"><div class="small"><b>Subject:</b> ${esc(sel.subject)}</div><span style="margin-left:auto" class="flex"><button class="btn" id="copyHtml">Copy HTML</button><button class="btn" id="dlHtml">Download .html</button></span></div>
    <div class="card" style="background:#eef1f5">${sel.html}</div></div></div>
    <div class="card" style="margin-top:12px"><h3>Distribution rules (configurable)</h3><table><tr><th>Group</th><th>Receives</th><th>Channel</th></tr>
      <tr><td>NSCLC CI group</td><td>High + trial alerts for NSCLC</td><td>Immediate email</td></tr><tr><td>Breast cancer CI group</td><td>High + trial alerts for HER2+ BC, HR+ BC, TNBC</td><td>Immediate email</td></tr>
      <tr><td>All CI subscribers</td><td>Medium-priority developments</td><td>Daily digest 07:00 IST</td></tr><tr><td>Leadership</td><td>Weekly summary incl. Low items</td><td>Monday 09:00 IST</td></tr>
      <tr><td>CI analyst queue</td><td>Held / unverified items, failed sources</td><td>Dashboard + email</td></tr></table>
      <div class="note">Production: sent via n8n (Outlook / SMTP node) with duplicate suppression by event ID, delivery status, 3 retries on failure and an email audit log table in SQLite.</div></div>`;
  document.querySelectorAll("[data-em]").forEach(el => el.onclick = () => { ui.emailSel = +el.dataset.em; rEmail(); });
  $("#copyHtml").onclick = () => navigator.clipboard.writeText(sel.html).then(() => alert("Email HTML copied."), () => alert("Copy not allowed in this browser."));
  $("#dlHtml").onclick = () => download("email-" + (ui.emailSel + 1) + ".html", `<!doctype html><meta charset="utf-8"><title>${esc(sel.subject)}</title><body style="background:#eef1f5;padding:20px">${sel.html}</body>`, "text/html");
}

/* ---------------- 6. Priority engine ---------------- */
function rPriority() {
  const total = Object.values(cfg.weights).reduce((a, b) => a + b, 0);
  const counts = b => N.filter(n => n.dupStatus === "New" && n.band === b).length;
  const sl = (label, key, min, max, step = 1, suffix = "") => `<div class="slider"><div>${label}</div><input type="range" min="${min}" max="${max}" step="${step}" value="${cfg[key]}" data-c="${key}"><div>${cfg[key]}${suffix}</div></div>`;
  const ets = Object.entries(EVENT_TYPES).filter(([k]) => k !== "administrative");
  $("#t-priority").innerHTML = `
    <h2>Event classification &amp; priority scoring</h2><p class="lead">Priority is assigned to the <b>underlying event</b>, not the headline: (1) a 100-point weighted score, (2) a minimum priority (floor) for the event type, (3) mandatory overrides, (4) analyst override with a reason. Change a value and every tab updates.</p>
    <div class="grid two"><div class="card"><h3>100-point scoring model <span class="small muted">(total ${total}${total !== 100 ? " – normalised to 100" : ""})</span></h3>
      ${Object.keys(cfg.weights).map(k => `<div class="slider"><div>${DIM_LABELS[k]}</div><input type="range" min="0" max="50" value="${cfg.weights[k]}" data-w="${k}"><div>${cfg.weights[k]}</div></div>`).join("")}
      <h3 style="margin-top:14px">Score bands (starting thresholds – calibrate on history)</h3>
      ${sl("CRITICAL if score ≥", "critical", 70, 100)}${sl("HIGH if score ≥", "high", 50, 90)}${sl("MEDIUM if score ≥", "medium", 10, 70)}
      <div class="flex small" style="margin-top:8px">Current news events: ${BANDS.map(b => `${pill(b)} ${counts(b)}`).join(" ")}</div></div>
    <div class="card"><h3>Mandatory priority overrides</h3>
      <table><tr><th>Event</th><th>Result</th></tr>
        <tr><td>Phase 3 termination or suspension</td><td>${pill("Critical")}</td></tr>
        <tr><td>Major positive or negative Phase 3 readout</td><td>${pill("Critical")}</td></tr>
        <tr><td>FDA/EMA approval, rejection (incl. CRL) or major regulatory action</td><td>${pill("Critical")}</td></tr>
        <tr><td>Major clinical safety signal or clinical hold</td><td>${pill("Critical")}</td></tr>
        <tr><td>Unexpected discontinuation of a late-stage asset</td><td>${pill("Critical")}</td></tr>
        <tr><td>Significant acquisition or licensing involving a tracked competitor or asset</td><td>at least ${pill("High")} (Critical if score ≥ ${cfg.critical})</td></tr></table>
      <div class="note">Overrides set the <i>review</i> priority. Unverified or conflicting items are still held – a claimed hold is reviewed urgently but never sent as confirmed.</div>
      <h3 style="margin-top:14px">Trial-registry rules</h3>
      ${sl("Date shift (PCD/SCD/start) → HIGH, months", "dateHighMonths", 3, 12, 0.5)}
      ${sl("Date shift → MEDIUM (material), months", "dateMediumMonths", 1, 6, 0.5)}
      ${sl("Date shift below this = administrative, months", "dateLowMonths", 0.5, 3, 0.5)}
      ${sl("Enrolment change → HIGH, %", "enrollHighPct", 10, 60, 1, "%")}
      ${sl("Enrolment change → MEDIUM, %", "enrollMediumPct", 5, 30, 1, "%")}
      ${sl("Old item if published &gt; N days before detection", "oldItemDays", 1, 30)}
      <ul class="small" style="margin:6px 0 0;padding-left:18px">
        <li>Any overall status change, arm/cohort/intervention change, endpoint change, eligibility/line change, phase change, results posted → High.</li>
        <li>Estimated → Actual PCD (“primary completion reached”) → High. Revised estimates are labelled as plans, not events.</li>
        <li>Country change, location count ±20% → Medium. ‘Last updated’ date, whitespace or case only → administrative, no alert.</li>
        <li>New Phase 2/3 registration → High; new Phase 1 → Medium.</li></ul>
      <button class="btn" id="resetCfg" style="margin-top:12px">Reset to defaults</button></div></div>
    <div class="card" style="margin-top:12px"><h3>Event-type taxonomy (minimum priority per event type)</h3>
      <div class="tablewrap"><table><tr><th>Event type</th><th>Category</th><th>Minimum priority</th><th>Condition</th></tr>
      ${ets.map(([k, e]) => `<tr><td>${esc(e.label)}</td><td>${e.cat}</td><td>${pill(e.mandatory ? "Critical" === e.floor ? "Critical" : e.floor : e.floor)}${e.lateStage ? " → " + pill("Critical") : ""}</td><td class="small muted">${e.mandatory ? "Mandatory: " + esc(e.mandatory) : ""}${e.lateStage ? "Critical (mandatory) if Phase 3 / filed / approved: " + esc(e.lateStage) : ""}${e.assetOnly ? "Medium only when linked to a tracked asset; otherwise score decides" : ""}</td></tr>`).join("")}</table></div></div>`;
  document.querySelectorAll("[data-w]").forEach(s => s.oninput = e => { cfg.weights[s.dataset.w] = +e.target.value; e.target.nextElementSibling.textContent = e.target.value; });
  document.querySelectorAll("[data-c]").forEach(s => s.oninput = e => { cfg[s.dataset.c] = +e.target.value; e.target.nextElementSibling.textContent = e.target.value; });
  document.querySelectorAll("[data-w],[data-c]").forEach(s => s.onchange = () => { store.set(CFG_KEY, cfg); renderAll(); });
  $("#resetCfg").onclick = () => { cfg = structuredClone(DEFAULT_CONFIG); store.set(CFG_KEY, cfg); renderAll(); };
}

/* ---------------- Event register (required output for every event + audit trail) ---------------- */
function rRegister() {
  const f = ui.ef || (ui.ef = { q: "", kind: "", band: "", admin: false });
  const list = E.filter(r => (f.admin || (r.priority !== "None" && !/Administrative/.test(r.nature) && !/duplicate/.test(r.nature))) && (!f.kind || r.kind === f.kind) && (!f.band || r.priority === f.band) &&
    (!f.q || (r.company + r.asset + r.trialId + r.indication + r.eventType + r.nature).toLowerCase().includes(f.q.toLowerCase())))
    .sort((a, b) => RANK[b.priority] - RANK[a.priority]);
  const cols = [["eventId", "Event ID"], ["company", "Company"], ["asset", "Asset"], ["trialId", "Trial ID"], ["indication", "Indication"], ["phase", "Phase"], ["category", "Event category"], ["previous", "Previous information"], ["newInfo", "New information"], ["nature", "Nature of change"], ["eventDate", "Event date"], ["publicationDate", "Publication date"], ["priority", "Priority"], ["rationale", "Priority rationale"], ["implications", "Strategic implications"], ["verification", "Verification"], ["source", "Source"]];
  const ovLog = Object.entries(overrides).map(([id, o]) => ({ id, ...o }));
  $("#t-register").innerHTML = `
    <h2>Event register</h2><p class="lead">One row per event in the framework's required format – news events and individual registry field changes together. Nothing is overwritten: each comparison adds rows, and administrative updates and duplicates are kept for audit (tick the box to see them).</p>
    <div class="filters"><input id="ef-q" placeholder="Search company, asset, trial ID…" value="${esc(f.q)}" style="min-width:240px">
      <select id="ef-kind">${opts(["News", "Registry"], f.kind)}</select><select id="ef-band">${opts([...BANDS, "None"], f.band)}</select>
      <label class="small"><input type="checkbox" id="ef-admin" ${f.admin ? "checked" : ""}> Include administrative updates &amp; duplicates</label>
      <span style="margin-left:auto" class="flex"><button class="btn" id="exportE">Export CSV (Excel)</button><button class="btn" onclick="window.print()">Print / PDF</button></span></div>
    <div class="small muted" style="margin-bottom:6px">${list.length} of ${E.length} events</div>
    <div class="tablewrap"><table style="min-width:2200px"><thead><tr>${cols.map(c => `<th>${c[1]}</th>`).join("")}</tr></thead><tbody>
      ${list.map(r => `<tr>${cols.map(([k]) => k === "priority" ? `<td>${pill(r.priority)}</td>` : k === "verification" ? `<td>${verPill(r.verification)}</td>` : k === "source" ? `<td class="small"><a href="${esc(r.source)}" target="_blank" rel="noopener">link</a></td>` : `<td class="small">${esc(r[k])}</td>`).join("")}</tr>`).join("")}
    </tbody></table></div>
    <div class="card" style="margin-top:12px"><h3>Audit trail</h3>
      <table><tr><th>When (IST)</th><th>Action</th><th>Detail</th></tr>
      <tr><td>${fmtIST(DEMO_AS_OF)}</td><td>Monitoring run</td><td>${SOURCES.filter(s => s.status === "OK").length}/${SOURCES.length} sources checked successfully; ${TRIALS.length} trial records compared with their previous snapshot; ${N.length} news items processed.</td></tr>
      ${D.filter(d => d.history && d.history.available).map(d => `<tr><td>${fmtIST(DEMO_AS_OF)}</td><td>Change date from registry history</td><td>${d.id}: ${esc(d.history.note)}</td></tr>`).join("")}
      ${ovLog.map(o => `<tr><td>${fmtIST(o.at)}</td><td>Analyst override</td><td>${o.id} → ${o.band}: “${esc(o.reason)}”</td></tr>`).join("")}
      </table><div class="note">In production every row above is a record in SQLite (snapshots, changes, overrides, emails) and is never deleted.</div></div>`;
  $("#ef-q").oninput = e => { f.q = e.target.value; const pos = e.target.selectionStart; rRegister(); const el = $("#ef-q"); el.focus(); el.setSelectionRange(pos, pos); };
  $("#ef-kind").onchange = e => { f.kind = e.target.value; rRegister(); };
  $("#ef-band").onchange = e => { f.band = e.target.value; rRegister(); };
  $("#ef-admin").onchange = e => { f.admin = e.target.checked; rRegister(); };
  $("#exportE").onclick = () => exportCSV("ci-event-register.csv", list, [...cols.map(c => c[0]), "detected", "status"]);
}

/* ---------------- 7. Sources ---------------- */
function rSources() {
  const k = (v, l, c = "") => `<div class="card kpi ${c}"><div class="v">${v}</div><div class="l">${l}</div></div>`;
  const cls = s => s === "OK" ? "v-ok" : s === "Failed" ? "v-bad" : "v-warn";
  const fresh = s => s.lastOk === "—" ? "—" : ((asOf - new Date(s.lastOk)) / 3600000).toFixed(1) + " h ago";
  $("#t-sources").innerHTML = `
    <h2>Source monitoring health</h2><p class="lead">A source is only reported as monitored if the last run succeeded. Failed or blocked sources are listed, never silently dropped.</p>
    <div class="grid kpis">${k(SOURCES.length, "Configured sources")}${k(SOURCES.filter(s => s.status === "OK").length, "Monitored OK")}${k(SOURCES.filter(s => s.status === "Failed").length, "Failed", "high")}${k(SOURCES.filter(s => s.status === "Blocked").length, "Blocked (robots.txt)", "med")}${k(SOURCES.filter(s => s.status === "Needs access").length, "Needs access / licence", "med")}${k(SOURCES.filter(s => s.type === "Primary").length + " / " + SOURCES.filter(s => s.type === "Secondary").length, "Primary / secondary")}</div>
    <div class="tablewrap" style="margin-top:12px"><table><thead><tr><th>Status</th><th>Source</th><th>Type</th><th>Category</th><th>Method</th><th>Last successful run</th><th>Freshness</th><th>Items 24 h</th><th>Notes / fallback</th></tr></thead><tbody>
    ${SOURCES.map(s => `<tr><td><span class="pill ${cls(s.status)}">${s.status}</span></td><td><b>${esc(s.name)}</b><br><a class="small" href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.url)}</a></td><td>${s.type}</td><td>${s.cat}</td><td class="small">${esc(s.method)}</td><td class="small">${fmtIST(s.lastOk)}</td><td class="small">${fresh(s)}</td><td>${s.items24h}</td><td class="small">${esc(s.note)}</td></tr>`).join("")}
    </tbody></table></div><div class="note">Company source URLs use the reserved .example domain (fictional). Regulator, registry and PubMed URLs are the real public pages that would be used.</div>`;
}

/* ---------------- 8. Universe ---------------- */
function rUniverse() {
  const tbl = (h, rows) => `<div class="tablewrap" style="margin-bottom:14px"><table><tr>${h.map(x => `<th>${x}</th>`).join("")}</tr>${rows.join("")}</table></div>`;
  $("#t-universe").innerHTML = `
    <h2>Master monitoring universe</h2><p class="lead">What the system watches. Adding a row here (in production: a row in SQLite) adds it to every workflow – no redesign needed.</p>
    <h3>Indications</h3>${tbl(["ID", "Indication", "Std. name", "Synonyms (matched)", "Subtypes", "Biomarkers", "Priority", "Status"], INDICATIONS.map(i => `<tr><td>${i.id}</td><td>${i.name}</td><td>${i.std}</td><td class="small">${i.synonyms.join("; ")}</td><td class="small">${i.subtypes.join(", ")}</td><td class="small">${i.biomarkers.join(", ")}</td><td>${i.priority}</td><td>${i.status}</td></tr>`))}
    <h3>Companies</h3>${tbl(["ID", "Company", "Parent", "Type", "Newsroom (primary source)", "Therapeutic areas", "Check frequency"], COMPANIES.map(c => `<tr><td>${c.id}</td><td>${c.name}</td><td>${c.parent}</td><td>${c.type}</td><td class="small">${c.newsroom}</td><td>${c.ta}</td><td>${c.freq}</td></tr>`))}
    <h3>Assets</h3>${tbl(["ID", "Asset", "Company", "Target", "Modality", "Indications", "Highest phase"], ASSETS.map(a => `<tr><td>${a.id}</td><td><b>${a.name}</b></td><td>${a.company}</td><td>${a.target}</td><td>${a.modality}</td><td>${a.indications.join(", ")}</td><td>${a.phase}</td></tr>`))}
    <h3>Keyword dictionary (event classification)</h3>${tbl(["Category", "Keywords / phrases"], Object.entries(KEYWORDS).map(([k, v]) => `<tr><td>${k}</td><td class="small">${v.join(" · ")}</td></tr>`))}
    <div class="note">Keywords are a first-pass filter. The Claude extraction step reads the full text, so synonyms and contextual mentions (e.g. “ERBB2-positive”) are recognised without an exact keyword match.</div>`;
}

/* ---------------- 9. QC ---------------- */
function rQC() {
  const res = QC_TESTS.map(t => {
    let actual;
    if (t.kind === "trial") { const d = D.find(x => x.id === t.ref); actual = d.priority === "None" ? "No alert" : d.priority; }
    else { const n = N.find(x => x.id === t.ref);
      actual = t.kind === "news" ? n.computedBand : t.kind === "news-dup" ? (n.dupStatus === "Duplicate" ? "Duplicate" : "Not detected")
        : t.kind === "news-old" ? (n.isOld ? "Old – no alert" : "Treated as new") : (n.route.startsWith("Held") ? "Held – " + n.verification : n.route); }
    return { ...t, actual, pass: actual === t.expect };
  });
  const p = res.filter(r => r.pass).length;
  $("#t-qc").innerHTML = `
    <h2>QC tests – historical scenario checks</h2><p class="lead">Each case runs through the live engine with the current Priority-engine settings. Expected results are set by a CI analyst. If you change the thresholds, some tests may fail – that is the point.</p>
    <div class="grid kpis"><div class="card kpi"><div class="v ${p === res.length ? "ok" : "bad"}">${p}/${res.length}</div><div class="l">Scenario tests passed</div></div>
      <div class="card kpi"><div class="v">${N.filter(n => n.url).length}/${N.length}</div><div class="l">News items with source link</div></div>
      <div class="card kpi"><div class="v">${N.filter(n => n.dupStatus === "Duplicate").length}</div><div class="l">Duplicates consolidated</div></div>
      <div class="card kpi"><div class="v">${N.filter(n => n.route.startsWith("Held")).length}</div><div class="l">Unverified items blocked from alerts</div></div></div>
    <div class="tablewrap" style="margin-top:12px"><table><tr><th>Result</th><th>Scenario</th><th>Record</th><th>Expected</th><th>Engine output</th></tr>
    ${res.map(r => `<tr><td class="${r.pass ? "ok" : "bad"}">${r.pass ? "PASS" : "FAIL"}</td><td>${r.name}</td><td>${r.ref}</td><td>${r.expect}</td><td>${r.actual}</td></tr>`).join("")}</table></div>
    <div class="card" style="margin-top:12px"><h3>Accuracy rules enforced in this prototype</h3><ul class="small" style="margin:0;padding-left:18px">
      <li>Facts and interpretation are stored in separate fields and labelled differently everywhere.</li><li>Publication date, event date and detection date are separate; “Not reported” is used when unknown.</li>
      <li>A missing pipeline entry is never treated as discontinuation (see N-0012).</li><li>Change date is taken from registry version history only when available; otherwise “first observed”.</li>
      <li>Secondary coverage is linked to the primary item, not counted as independent confirmation.</li><li>Sources that failed are shown as failed, not as monitored.</li></ul></div>`;
}

/* ---------------- 10. Architecture ---------------- */
function rArch() {
  const st = (t, d) => `<div class="stage"><b>${t}</b>${d}</div>`;
  $("#t-arch").innerHTML = `
    <h2>How it works</h2><p class="lead">This page is the dashboard layer, running from local files. The production pipeline below feeds it.</p>
    <div class="pipeline">${st("1. Collect", "Python scheduler: RSS, official APIs (ClinicalTrials.gov, PubMed), permitted HTML pages. Respects robots.txt and rate limits.")}<div class="arrow">→</div>
      ${st("2. Filter", "Keyword + synonym match against the monitoring universe to drop irrelevant items before AI.")}<div class="arrow">→</div>
      ${st("3. Extract (Claude API)", "Company, asset, target, modality, indication, phase, event type, dates, facts vs interpretation. Returns JSON; ‘Not reported’ if absent.")}<div class="arrow">→</div>
      ${st("4. Dedup &amp; verify", "Cluster same event; prefer primary source; flag secondary-only and uncertain items.")}<div class="arrow">→</div>
      ${st("5. Score", "Weighted 0–100 + trial field rules → High / Medium / Low with reason.")}<div class="arrow">→</div>
      ${st("6. Store", "SQLite: companies, assets, sources, news, trials, snapshots, changes, overrides, emails, run logs.")}<div class="arrow">→</div>
      ${st("7. Deliver", "Dashboard (this page) + n8n email: immediate High alerts, daily digest, weekly summary.")}</div>
    <div class="grid two" style="margin-top:12px">
      <div class="card"><h3>Build stages</h3><table><tr><th>Stage</th><th>Status</th></tr>
        <tr><td>1. Architecture, monitoring universe, demo dashboard &amp; engine</td><td class="ok">This prototype</td></tr>
        <tr><td>2. Configure real sources (5–10) for chosen companies</td><td>Needs your input</td></tr><tr><td>3. Python collectors + SQLite</td><td>Pending</td></tr>
        <tr><td>4. Claude extraction, classification, summaries</td><td>Pending</td></tr><tr><td>5. Dedup + verification on real data</td><td>Pending</td></tr>
        <tr><td>6. Dashboard on live data</td><td>Pending</td></tr><tr><td>7. n8n email alerts (review mode first)</td><td>Pending</td></tr><tr><td>8. Historical back-test &amp; error correction</td><td>Pending</td></tr></table></div>
      <div class="card"><h3>What is real vs demo here</h3><ul class="small" style="margin:0;padding-left:18px">
        <li><b>Real and working:</b> priority engine, duplicate clustering, old-item detection, verification routing, trial field-level diff, email templates, CSV export, analyst overrides, QC tests, live ClinicalTrials.gov fetch + change comparison.</li>
        <li><b>Demo / simulated:</b> the companies, assets, news items and NCT-DEMO trials; the source health statuses; the AI extraction output (pre-filled in data.js – in production it comes from Claude).</li>
        <li><b>Not yet built:</b> scheduled collectors, SQLite storage, Claude API calls, real email sending.</li></ul></div></div>`;
}

/* ---------------- utils ---------------- */
function download(name, content, type) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([content], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
function exportCSV(name, rows, cols) {
  const cell = v => `"${String(Array.isArray(v) ? v.join("; ") : v ?? "").replace(/"/g, '""')}"`;
  download(name, "﻿" + [cols.join(","), ...rows.map(r => cols.map(c => cell(r[c])).join(","))].join("\r\n"), "text/csv");
}

renderAll();
