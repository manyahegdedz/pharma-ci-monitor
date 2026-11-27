/* =====================================================================
   PEOPLE, SCORING CHECK, QUICK SUGGESTIONS
   - pPeople():      admins invite people, set analyst / admin, deactivate
                     leavers and see who can open which indication (database mode)
   - pScoreCheck():  an analyst rates a sample of recent items; the page
                     measures how often the dashboard's priority agrees and
                     suggests which development types to raise or lower
   - suggestBox():   in the profile form, proposes drugs and companies for an
                     indication from ClinicalTrials.gov (public registry)
   ===================================================================== */

/* ---------------- People (Settings › People) ---------------- */
async function pPeople() {
  $("#main").innerHTML = `<h2>People</h2><p class="lead">Who may sign in, their role, and which indications each person can open.</p><div id="stbody"></div>`;
  const box = $("#stbody");
  if (!db.cloud) { box.innerHTML = `<div class="card"><b>Only with the shared database.</b><div class="small muted" style="margin-top:4px">This dashboard stores its data in this browser only, so there are no accounts. Connect the database (see supabase/README.md) to add people.</div></div>`; return; }
  const me = window.CI_USER || {};
  if (me.role !== "admin") { box.innerHTML = `<div class="card"><b>Admins only.</b><div class="small muted" style="margin-top:4px">Ask an admin to add people or change roles.</div></div>`; return; }
  box.innerHTML = '<div class="small muted">Loading…</div>';
  let data; try { data = await window.cloudPeople(); } catch (e) { box.innerHTML = `<div class="banner warn">Could not load people: ${esc(e.message)}</div>`; return; }
  const { users, invites, access } = data, byEmail = Object.fromEntries(users.map(u => [u.email, u]));
  const pname = id => (S.profiles.find(p => p.id === id) || {}).name || id;
  const LV = { owner: "Owner", editor: "Editor", viewer: "Viewer" };
  const pending = invites.filter(i => !byEmail[i.email]);
  const q = (S.peopleQ || "").toLowerCase();
  const shown = users.filter(u => !q || `${u.name || ""} ${u.email}`.toLowerCase().includes(q));
  const indsOf = u => u.role === "admin" ? '<span class="small muted">All indications (admin)</span>'
    : (access.filter(a => a.user_id === u.id).map(a => `<span class="pill acc-${a.access}" title="${esc(LV[a.access])}">${esc(pname(a.profile_id))} · ${LV[a.access]}</span>`).join(" ") || '<span class="small muted">None shared yet</span>');
  box.innerHTML = `
    <div class="card"><h3 style="margin-top:0">Invite someone</h3>
      <div class="flex" style="flex-wrap:wrap;gap:8px"><input class="in" id="pvEmail" type="email" placeholder="work email, e.g. first.last@company.com" style="flex:1;min-width:240px">
        <select class="in" id="pvRole"><option value="analyst">Analyst – sees indications shared with them</option><option value="admin">Admin – everything</option></select>
        <button class="btn primary" id="pvAdd">Add to invite list</button></div>
      <div id="pvMsg" class="small" style="margin-top:6px"></div>
      <details class="small" style="margin-top:10px"><summary>Then create their account (once, in Supabase)</summary>
        <ol style="margin:6px 0 0 18px;padding:0"><li>Supabase › <b>Authentication › Users › Add user › Create new user</b>: the same email, a password, tick <b>Auto Confirm User</b>.</li>
        <li>Give them the password in person or by phone – never by email or chat.</li><li>They sign in once; then share indications with them (Profiles › ⋯ › Share…).</li></ol>
        <div class="muted" style="margin-top:4px">Accounts are created in Supabase because that needs the secret key, which never goes into the dashboard.</div></details></div>
    ${pending.length ? `<div class="card"><h3 style="margin-top:0">Invited – not signed in yet (${pending.length})</h3><table class="qtable"><tr><th>Email</th><th>Role</th><th>Invited</th><th></th></tr>
      ${pending.map(i => `<tr><td>${esc(i.email)}</td><td>${i.role === "admin" ? "Admin" : "Analyst"}</td><td class="small">${fmtIST(i.added_at)}</td><td style="text-align:right"><button class="btn sm ghost" data-unv="${esc(i.email)}">Cancel invite</button></td></tr>`).join("")}</table></div>` : ""}
    <div class="card"><div class="flex"><h3 style="margin:0">Members (${users.length})</h3><input class="in right" id="pvQ" type="search" placeholder="Search people" value="${esc(S.peopleQ || "")}" style="width:240px"></div>
      <table class="qtable" style="margin-top:10px"><tr><th>Person</th><th>Role</th><th>Indications</th><th>Last active</th><th></th></tr>
      ${shown.map(u => `<tr class="${u.active ? "" : "muted"}"><td><b>${esc(u.name || u.email)}</b>${u.id === me.id ? ' <span class="small muted">(you)</span>' : ""}<div class="small muted">${esc(u.email)}</div></td>
        <td><select class="in sm" data-pvrole="${u.id}" ${u.id === me.id ? 'disabled title="Another admin must change your role"' : ""}><option value="analyst" ${u.role !== "admin" ? "selected" : ""}>Analyst</option><option value="admin" ${u.role === "admin" ? "selected" : ""}>Admin</option></select></td>
        <td style="max-width:420px">${indsOf(u)}</td><td class="small">${u.last_seen ? fmtIST(u.last_seen) : "never"}</td>
        <td style="text-align:right;white-space:nowrap">${u.id === me.id ? "" : u.active ? `<button class="btn sm ghost" data-pvoff="${u.id}" title="Blocks sign-in to the data at once; nothing is deleted">Deactivate</button>` : `<button class="btn sm" data-pvon="${u.id}">Reactivate</button>`}</td></tr>`).join("") || '<tr><td colspan="5" class="small muted">No one matches.</td></tr>'}</table>
      <div class="small muted" style="margin-top:8px">Deactivating someone blocks their access to all data straight away; their account and history stay. To remove the account itself, delete it in Supabase › Authentication › Users.</div></div>`;
  const msg = (ok, t) => { $("#pvMsg").innerHTML = `<span class="pill ${ok ? "v-ok" : "v-bad"}">${ok ? "Done" : "Not saved"}</span> ${esc(t)}`; };
  const act = async (fn, okText) => { try { await fn(); S.peopleMsg = okText; pPeople(); } catch (e) { alert(e.message); } };
  $("#pvAdd").onclick = async () => {
    const email = $("#pvEmail").value.trim().toLowerCase();
    if (!EMAIL_RX.test(email)) return msg(false, "Enter a valid email address.");
    if (byEmail[email]) return msg(false, "This person already has an account – change their role below.");
    try { await window.cloudInvite(email, $("#pvRole").value); S.peopleMsg = `${email} is on the invite list. Now create their account in Supabase (see below).`; pPeople(); } catch (e) { msg(false, e.message); }
  };
  $("#pvEmail").onkeydown = e => { if (e.key === "Enter") $("#pvAdd").click(); };
  if (S.peopleMsg) { msg(true, S.peopleMsg); S.peopleMsg = ""; }
  $("#pvQ").oninput = e => { S.peopleQ = e.target.value; clearTimeout(S.peopleT); S.peopleT = setTimeout(() => { pPeople().then(() => { const i = $("#pvQ"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }); }, 250); };
  $$("[data-unv]").forEach(b => b.onclick = () => confirm(`Cancel the invitation for ${b.dataset.unv}?`) && act(() => window.cloudUninvite(b.dataset.unv), "Invitation cancelled."));
  $$("[data-pvrole]").forEach(s => s.onchange = () => {
    const u = users.find(x => x.id === s.dataset.pvrole);
    if (!confirm(s.value === "admin" ? `Make ${u.email} an admin? Admins see and change every indication and manage people.` : `Make ${u.email} an analyst? They will only see indications shared with them.`)) { s.value = u.role; return; }
    act(() => window.cloudSetMember(u.id, { role: s.value }), "Role changed. It applies the next time they open the dashboard.");
  });
  $$("[data-pvoff]").forEach(b => b.onclick = () => { const u = users.find(x => x.id === b.dataset.pvoff);
    if (confirm(`Deactivate ${u.email}? They lose access to all data at once. You can reactivate them later.`)) act(() => window.cloudSetMember(u.id, { active: false }), "Deactivated."); });
  $$("[data-pvon]").forEach(b => b.onclick = () => act(() => window.cloudSetMember(b.dataset.pvon, { active: true }), "Reactivated."));
}

/* ---------------- Scoring check (Settings › Scoring check) ---------------- */
const SC_LEVELS = ["High", "Medium", "Low", "Not relevant"];
const scKey = () => "scoreCheck" + (window.CI_USER ? "-" + window.CI_USER.id : "");   // each person keeps their own ratings
async function pScoreCheck() {
  $("#main").innerHTML = `<h2>Scoring check</h2><p class="lead">Rate a sample of recent items as you would. The dashboard compares your ratings with its own priority and shows where to adjust the alert rules.</p><div id="stbody"></div>`;
  const store = await db.getMeta(scKey(), { ratings: {} }), R = store.ratings || {};
  const pool = (S.events || []).filter(e => e.relevance === "Relevant" && (S.pid === "all" || e.profileId === S.pid || (S.pid === "P-global")) && Date.now() - new Date(evDate(e)) < 60 * DAY);
  // a fresh sample: up to 10 per priority, newest first, skipping items already rated
  if (!S.scSample || S.scSample.pid !== S.pid) {
    const seen = new Set(), uniqPool = pool.filter(e => !seen.has(e.id) && seen.add(e.id));   // an item matched to several indications counts once
    const pick = b => uniqPool.filter(e => (e.computedBand || e.band) === b && !R[e.id]).sort((a, z) => new Date(evDate(z)) - new Date(evDate(a))).slice(0, 10).map(e => e.id);
    S.scSample = { pid: S.pid, ids: [...pick("High"), ...pick("Medium"), ...pick("Low")] };
  }
  const evById = Object.fromEntries((S.events || []).map(e => [e.id, e]));
  const sample = S.scSample.ids.map(id => evById[id]).filter(Boolean);
  const rated = Object.entries(R).map(([id, r]) => ({ id, ...r })).filter(r => r.computed);
  const m = scoreStats(rated);
  const pct = x => x == null ? "–" : Math.round(x * 100) + "%";
  const cell = (c, r) => { const n = rated.filter(x => x.computed === c && x.rating === r).length; return `<td class="${c === r ? "scok" : n ? "scbad" : ""}">${n || ""}</td>`; };
  $("#stbody").innerHTML = `
    <div class="sctiles">
      <div class="stile"><div class="sv">${rated.length}</div><div class="sl">items rated</div></div>
      <div class="stile"><div class="sv">${pct(m.agree)}</div><div class="sl">same priority as you</div></div>
      <div class="stile"><div class="sv">${pct(m.highPrec)}</div><div class="sl">of High alerts you agree are High</div></div>
      <div class="stile"><div class="sv">${pct(m.highRecall)}</div><div class="sl">of your High items the dashboard marked High</div></div></div>
    ${rated.length < 20 ? `<div class="banner info" style="margin-top:12px">Rate at least 20 items for a reliable picture (${rated.length} so far). Ratings are saved as you go.</div>` : ""}
    ${m.tips.length ? `<div class="card" style="margin-top:12px"><h3 style="margin-top:0">Suggested adjustments</h3>${m.tips.map(t => `<div class="sctip">${t}</div>`).join("")}
      <div class="small muted" style="margin-top:6px">Change priorities in <a href="#/settings/rules">Settings › Alert rules</a> (all indications) or in an indication's form under “Advanced: priority per development type”.</div></div>` : ""}
    <div class="card" style="margin-top:12px"><div class="flex"><h3 style="margin:0">Rate these items (${sample.filter(e => !R[e.id]).length} left)</h3>
      <span class="right flex"><button class="btn sm" id="scNew">New sample</button>${rated.length ? '<button class="btn sm ghost" id="scReset">Clear my ratings</button>' : ""}</span></div>
      <div class="small muted" style="margin:4px 0 10px">Click a headline to read it. The dashboard's priority is hidden until you rate, so it does not sway you.</div>
      ${sample.length ? `<table class="qtable sctable">${sample.map(e => { const r = R[e.id]; return `<tr data-ev="${e.id}"><td><b class="sch">${esc(e.headline || e.title || "")}</b><div class="small muted">${esc(e.eventLabel || "")} · ${esc(e.sourceName || "")} · ${fmtIST(evDate(e))}</div></td>
        <td class="scbtns">${SC_LEVELS.map(l => `<button class="btn sm ${r && r.rating === l ? "primary" : ""}" data-scr="${e.id}|${l}">${l}</button>`).join("")}
        ${r ? `<div class="small ${r.rating === r.computed ? "" : "scwarn"}">Dashboard said: <b>${esc(r.computed)}</b></div>` : ""}</td></tr>`; }).join("")}</table>`
      : `<div class="small muted">No unrated items in the last 60 days for this scope. Pick another indication at the top, or come back after the next collection.</div>`}</div>
    ${rated.length ? `<div class="card" style="margin-top:12px"><h3 style="margin-top:0">Your rating vs the dashboard</h3>
      <table class="qtable scmatrix"><tr><th>Dashboard ↓ · You →</th>${SC_LEVELS.map(l => `<th>${l}</th>`).join("")}</tr>
      ${["High", "Medium", "Low"].map(c => `<tr><th>${c}</th>${SC_LEVELS.map(r => cell(c, r)).join("")}</tr>`).join("")}</table>
      <div class="small muted" style="margin-top:6px">Green: you agree. Red: you disagree – the larger the number, the more that rule needs tuning.</div></div>` : ""}`;
  $$("[data-scr]").forEach(b => b.onclick = async ev => { ev.stopPropagation(); const [id, l] = b.dataset.scr.split("|"), e = evById[id];
    // saves are chained and re-read the stored ratings, so quick clicks never overwrite each other
    S.scSave = (S.scSave || Promise.resolve()).then(async () => {
      const cur = (await db.getMeta(scKey(), { ratings: {} })).ratings || {};
      cur[id] = { rating: l, computed: e.computedBand || e.band, type: e.guideType || e.eventType || "", label: e.eventLabel || "", at: new Date().toISOString() };
      await db.setMeta(scKey(), { ratings: cur });
    });
    await S.scSave; if (parseRoute().tab !== "check") return; const y = window.scrollY; await pScoreCheck(); window.scrollTo(0, y); });
  $("#scNew").onclick = () => { S.scSample = null; pScoreCheck(); };
  $("#scReset") && ($("#scReset").onclick = async () => { if (!confirm("Clear all your ratings?")) return; await db.setMeta(scKey(), { ratings: {} }); S.scSample = null; pScoreCheck(); });
}
/* agreement, High precision / recall and per-type suggestions from ratings */
function scoreStats(rated) {
  const n = rated.length, rank = { High: 3, Medium: 2, Low: 1, "Not relevant": 0 };
  const agree = n ? rated.filter(r => r.rating === r.computed).length / n : null;
  const cH = rated.filter(r => r.computed === "High"), uH = rated.filter(r => r.rating === "High");
  const highPrec = cH.length ? cH.filter(r => r.rating === "High").length / cH.length : null;
  const highRecall = uH.length ? uH.filter(r => r.computed === "High").length / uH.length : null;
  const tips = [], byType = {};
  rated.forEach(r => { const t = byType[r.label || r.type || "Other"] = byType[r.label || r.type || "Other"] || { up: 0, down: 0, irr: 0, n: 0 };
    t.n++; const d = rank[r.rating] - rank[r.computed]; if (r.rating === "Not relevant") t.irr++; else if (d > 0) t.up++; else if (d < 0) t.down++; });
  Object.entries(byType).filter(([, t]) => t.n >= 3).sort((a, b) => (b[1].up + b[1].down + b[1].irr) - (a[1].up + a[1].down + a[1].irr)).forEach(([k, t]) => {
    if (t.up / t.n >= 0.5) tips.push(`<b>${esc(k)}</b>: you rated ${t.up} of ${t.n} higher than the dashboard – consider raising its priority.`);
    else if (t.down / t.n >= 0.5) tips.push(`<b>${esc(k)}</b>: you rated ${t.down} of ${t.n} lower – consider lowering its priority to cut noise.`);
    if (t.irr / t.n >= 0.4) tips.push(`<b>${esc(k)}</b>: ${t.irr} of ${t.n} were not relevant to you – add exclude words to the watchlist, or switch “Match when” to the stricter option.`);
  });
  if (highPrec != null && cH.length >= 5 && highPrec < 0.6) tips.unshift(`Only ${Math.round(highPrec * 100)}% of the items marked <b>High</b> deserve it in your view – High alerts are emailed at once, so this is the first thing to tune.`);
  if (highRecall != null && uH.length >= 5 && highRecall < 0.6) tips.unshift(`The dashboard missed ${uH.length - uH.filter(r => r.computed === "High").length} of your ${uH.length} High items – they were not emailed straight away.`);
  return { agree, highPrec, highRecall, tips: tips.slice(0, 8) };
}

/* ---------------- Suggestions for a new indication (profile form) ---------------- */
function suggestBox(p) {
  if (p.kind === "global") return "";
  return `<div class="sgbox"><button class="btn sm" id="sgGo" type="button">${IC.search || ""} Suggest drugs and companies</button>
    <span class="small muted">from active phase 2–3 trials on ClinicalTrials.gov for the indication above</span><div id="sgOut"></div></div>`;
}
function bindSuggest(p, redraw) {
  const b = $("#sgGo"); if (!b) return;
  b.onclick = async () => {
    const ind = ((p.indications[0] || {}).name || "").trim(), out = $("#sgOut");
    if (!ind) { out.innerHTML = '<div class="small scwarn">Type the indication first.</div>'; return; }
    out.innerHTML = '<div class="small muted">Looking up trials…</div>';
    try { S.sg = { ind, ...(await ctgovSuggest(ind)) }; } catch (e) { out.innerHTML = `<div class="small scwarn">Could not reach ClinicalTrials.gov (${esc(e.message)}). Type the names instead.</div>`; return; }
    drawSuggest(p, redraw);
  };
  if (S.sg && S.sg.ind === ((p.indications[0] || {}).name || "").trim()) drawSuggest(p, redraw);
}
function drawSuggest(p, redraw) {
  const out = $("#sgOut"), sg = S.sg, have = k => wList(p, k).map(normName);
  const chip = (k, x) => have(k).includes(normName(x.name)) ? `<span class="sgchip on">${IC.check} ${esc(x.name)}</span>` : `<button class="sgchip" type="button" data-sg="${k}|${esc(x.name)}" title="In ${x.n} trial${x.n === 1 ? "" : "s"}">+ ${esc(x.name)} <span class="muted">${x.n}</span></button>`;
  out.innerHTML = !sg.drugs.length && !sg.companies.length ? `<div class="small muted">No active phase 2–3 industry trials found for “${esc(sg.ind)}”. Try the full disease name.</div>`
    : `<div class="small muted" style="margin:6px 0">${sg.trials} trials found. Click to add; the number is how many trials name it.</div>
      ${sg.drugs.length ? `<div class="sgrow"><b class="small">Drugs</b><div>${sg.drugs.map(x => chip("drugs", x)).join("")}</div></div>` : ""}
      ${sg.companies.length ? `<div class="sgrow"><b class="small">Companies</b><div>${sg.companies.map(x => chip("companies", x)).join("")}</div></div>` : ""}
      <div class="small muted">Check each name – registries list code names and generics as written by the sponsor.</div>`;
  out.querySelectorAll("[data-sg]").forEach(c => c.onclick = () => { const [k, ...n] = c.dataset.sg.split("|"); wSet(p, k, [...wList(p, k), n.join("|")]); redraw(); });
}
/* top drugs and industry sponsors in active phase 2–3 interventional trials for a condition */
async function ctgovSuggest(cond) {
  const u = new URL("https://clinicaltrials.gov/api/v2/studies");
  u.searchParams.set("query.cond", cond);
  u.searchParams.set("filter.overallStatus", "RECRUITING|ACTIVE_NOT_RECRUITING|NOT_YET_RECRUITING|ENROLLING_BY_INVITATION");
  u.searchParams.set("filter.advanced", "AREA[Phase](PHASE2 OR PHASE3) AND AREA[StudyType]INTERVENTIONAL");
  u.searchParams.set("fields", "NCTId,Condition,InterventionName,InterventionType,LeadSponsorName,LeadSponsorClass");
  u.searchParams.set("pageSize", "300");
  const r = await fetch(u); if (!r.ok) throw new Error("HTTP " + r.status);
  let studies = (await r.json()).studies || [];
  // "Small Cell Lung Cancer" also matches "Non-Small Cell…" trials: keep only trials that name the condition itself
  if (!/\bnon\b/i.test(cond) && /small cell/i.test(cond)) studies = studies.filter(s => (((s.protocolSection || {}).conditionsModule || {}).conditions || []).some(c => /small cell/i.test(c) && !/non[\s-]*small/i.test(c)));
  const NOT_DRUG = /placebo|standard|\+|\bcombined with\b|\bplus\b|\band\b|regimen|therapy$|treatment$|best supportive|chemotherapy$|^chemo|saline|vehicle|observation|surgery|radiation|radiotherapy|investigator'?s choice|physician'?s choice/i;
  // standard chemotherapy backbones appear in most oncology trials and are not worth watching on their own
  const BACKBONE = /^(carboplatin|cisplatin|oxaliplatin|paclitaxel|nab-?paclitaxel|docetaxel|etoposide|pemetrexed|gemcitabine|irinotecan|topotecan|vinorelbine|cyclophosphamide|doxorubicin|fluorouracil|5-?fu|capecitabine|leucovorin|dexamethasone|prednisone)$/i;
  const drugs = {}, cos = {};
  for (const s of studies) {
    const ps = s.protocolSection || {}, iv = (ps.armsInterventionsModule || {}).interventions || [], sp = ((ps.sponsorCollaboratorsModule || {}).leadSponsor) || {};
    const seen = new Set();
    for (const i of iv) { if (!/DRUG|BIOLOGICAL/.test(i.type || "") || !i.name || NOT_DRUG.test(i.name)) continue;
      const name = i.name.replace(/\s*\(.*?\)\s*/g, " ").replace(/\s+(injection|tablets?|capsules?|for injection|iv|sc)$/i, "").trim(); const k = normName(name);
      if (!k || seen.has(k) || name.length > 40 || BACKBONE.test(name)) continue; seen.add(k); (drugs[k] = drugs[k] || { name, n: 0 }).n++; }
    if (sp.class === "INDUSTRY" && sp.name) { const k = normName(sp.name); (cos[k] = cos[k] || { name: sp.name, n: 0 }).n++; }
  }
  const top = (o, k) => Object.values(o).sort((a, b) => b.n - a.n).slice(0, k);
  return { trials: studies.length, drugs: top(drugs, 15), companies: top(cos, 12) };
}

/* ---------------- Settings › Data with the shared database ----------------
   Everyone can download a backup of what they can see. Only admins may replace (import) or
   delete the shared data – it affects every user – and deleting needs the word DELETE typed in. */
function sDataShared() {
  const admin = (window.CI_USER || {}).role === "admin";
  const snaps = Object.values(S.snaps || {}).reduce((s, a) => s + a.length, 0);
  $("#stbody").innerHTML = `<div class="banner info" style="margin-bottom:10px">The data is stored in the <b>shared database</b>, not on this PC. ${admin ? "Import and delete change it for <b>every user</b>." : "Only admins can import or delete data."}</div>
    <div class="grid two"><div class="card"><h3>Backup</h3><p class="small">Download everything you can see (indications, collected items, trial history, labels, notes, settings) as one file.</p>
      <div class="flex"><button class="btn" id="exp">Download backup (.json)</button>${admin ? `<label class="btn">Restore from backup… <input type="file" id="imp" accept=".json" style="display:none"></label>` : ""}</div><div id="dmsg" class="small"></div></div>
    <div class="card"><h3>Stored</h3><div class="kv"><div>Indications</div><div>${S.profiles.length}</div><div>Collected items</div><div>${S.raws}</div><div>Trials</div><div>${(S.trials || []).length}</div><div>Trial snapshots</div><div>${snaps}</div><div>Label versions</div><div>${(S.labels || []).length}</div><div>Developments (computed)</div><div>${(S.events || []).length}</div></div>
      ${admin ? `<div class="flex" style="margin-top:8px"><button class="btn danger" id="wipe">Delete all collected data…</button></div>` : ""}</div></div>`;
  $("#exp").onclick = async () => { $("#dmsg").textContent = "Preparing…"; try { download(`ci-monitor-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await db.exportAll()), "application/json"); $("#dmsg").textContent = ""; } catch (e) { $("#dmsg").textContent = "Not downloaded: " + e.message; } };
  if (!admin) return;
  $("#imp").onchange = async e => { const f = e.target.files[0]; if (!f) return;
    if (prompt(`Restoring REPLACES the shared data for every user with the contents of “${f.name}”.\n\nType RESTORE to continue.`) !== "RESTORE") return;
    $("#dmsg").textContent = "Restoring…";
    try { const data = JSON.parse(await f.text()); delete data.meta; await db.importAll(data); location.reload(); } catch (err) { $("#dmsg").textContent = "Not restored: " + err.message; } };
  $("#wipe").onclick = async () => {
    if (prompt("This deletes all collected items, trial history, label versions and run logs from the SHARED database, for every user. Indications, notes and settings are kept. It cannot be undone – download a backup first.\n\nType DELETE to continue.") !== "DELETE") return;
    for (const s of ["raw", "trials", "snapshots", "labels", "runs"]) await db.clear(s);
    for (const p of S.profiles) { await db.del("meta", "ctgov-baseline-" + p.id); await db.del("meta", "openfda-baseline-" + p.id); }
    await db.del("meta", "lastBrowserRun"); location.reload();
  };
}

/* Settings pages that apply to everyone (Alert rules, Summary): with the shared database only admins change them;
   others see them read-only. The database refuses the change too (supabase/006_admin_settings.sql). */
const isAdminUser = () => !db.cloud || (window.CI_USER || {}).role === "admin";
function adminOnlyPage(fn) {
  return async () => {
    await fn();
    if (isAdminUser()) return;
    const m = $("#main"); if (!m) return;
    m.querySelectorAll("input,select,textarea,button").forEach(el => { el.disabled = true; el.title = "Only admins can change settings that apply to everyone"; });
    m.querySelectorAll("[contenteditable]").forEach(el => el.setAttribute("contenteditable", "false"));
    m.insertAdjacentHTML("afterbegin", `<div class="banner info" style="margin-bottom:12px">These settings apply to everyone, so only admins can change them. You can view them here; to change one, ask an admin.</div>`);
  };
}
