/* =====================================================================
   MONITORING CONFIGURATION
   - Profile management dashboard (Global + indication / client profiles)
   - Profile editor: 6 expandable sections (basic info, keywords, assets,
     companies, websites & sources, events & alerts)
   - Import wizard for client Excel/CSV lists (upload → preview → map →
     validate → review uncertain matches → import, never silently overwrite)
   ===================================================================== */

/* ---------- small helpers ---------- */
const getP = (o, path) => path.split(".").reduce((a, k) => (a == null ? a : a[k]), o);
const setP = (o, path, v) => { const ks = path.split("."), last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; };
const listStr = v => (Array.isArray(v) ? v : []).join(", ");
const strList = s => String(s || "").split(/[;,\n|]/).map(x => x.trim()).filter(Boolean);
const inp = (path, ph, w) => `<input class="in" data-bind="${path}" value="${esc(getP(S.editor, path) ?? "")}" placeholder="${esc(ph || "")}" style="width:${w || "100%"}">`;
const linp = (path, ph, w) => `<input class="in" data-bindlist="${path}" value="${esc(listStr(getP(S.editor, path)))}" placeholder="${esc(ph || "comma-separated")}" style="width:${w || "100%"}">`;
const chips = (path, ph) => `<div class="chips" data-chips="${path}">${(getP(S.editor, path) || []).map((c, i) => `<span class="chip">${esc(c)} <b data-chipdel="${path}|${i}">×</b></span>`).join("")}<input placeholder="${esc(ph || "type and press Enter")}"></div>`;
const normName = s => String(s || "").toLowerCase().replace(/[®™©]/g, "").replace(/[^a-z0-9]/g, "");
function similarity(a, b) {
  a = normName(a); b = normName(b); if (!a || !b) return 0; if (a === b) return 1;
  const m = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]); for (let j = 1; j <= b.length; j++) m[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return 1 - m[a.length][b.length] / Math.max(a.length, b.length);
}

function blankProfile(kind = "indication") {
  return migrateProfile({ id: "P-" + Date.now().toString(36), kind, name: "", description: "", clientName: "", therapyAreas: [], frequencyHours: 12, active: false, draft: true, kwMigrated: true, kw: [], trialIds: [], events: {},
    indications: [{ name: "", synonyms: [], exclude: [], subtypes: [], ta: "Oncology", parent: "" }], keywords: { extra: [], events: [], boolean: [], exclude: [], groups: [] },
    companies: [], assets: [], apiSources: { ctgov: true, pubmed: true, openfda: true },
    sources: [{ id: "S-gn-" + Date.now().toString(36), name: "Google News – indication (secondary)", url: "", auto: "indication", method: "rss", type: "Secondary", cat: "News", company: "", enabled: true }],
    alerts: {}, isNew: true });
}

/* ---------- 4. Profile management dashboard ---------- */
async function sProfiles() {
  if (S.editor) return profileEditor();
  const lastRuns = {}; for (const p of S.profiles) lastRuns[p.id] = await db.getMeta("lastRun-" + p.id, null);
  const colTimes = p => p.sources.map(s => S.collector && (S.collector.sources || {})[s.id]).filter(c => c && c.lastOk).map(c => c.lastOk);
  const lastMon = p => [lastRuns[p.id], ...colTimes(p)].filter(Boolean).sort().pop();
  const fresh = p => S.events.filter(e => e.profileId === p.id && e.relevance === "Relevant" && !e.dismissed && Date.now() - new Date(e.firstSeen) < 86400000 && /New|Update/.test(e.novelty)).length;
  // profile cards: status, 12-week trend, key numbers, Open / Edit and a ⋯ menu for everything else
  const weeks = weeksBack(12);
  const relOf = p => S.events.filter(e => e.profileId === p.id && e.relevance === "Relevant" && !e.dismissed);
  const spark = evs => { const v = weeks.map(w => evs.filter(e => { const t = new Date(evDate(e)); return t >= w && t < +w + 7 * DAY; }).length), max = Math.max(1, ...v), W = 140, H = 34;
    const pts = v.map((x, i) => [i * (W / (v.length - 1)), H - 3 - (x / max) * (H - 6)]);
    return `<svg viewBox="0 0 ${W} ${H}" class="pspark" aria-hidden="true"><path d="${pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("")} L${W},${H} L0,${H} Z" fill="var(--accent-soft)"/><path d="${pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("")}" fill="none" stroke="var(--accent)" stroke-width="1.8" stroke-linejoin="round"/></svg>`; };
  // database mode: what this person may do with each indication (the database enforces it too)
  const acc = p => db.cloud && window.cloudAccess ? window.cloudAccess(p.id, p) : "owner";
  const canEd = p => ["owner", "editor"].includes(acc(p)), canOwn = p => acc(p) === "owner";
  const accTag = p => db.cloud && acc(p) !== "owner" ? `<span class="pill acc-${acc(p)}" title="${acc(p) === "editor" ? "You can change this indication" : "You can see this indication's news and alerts"}">${acc(p) === "editor" ? "Editor" : "Viewer"}</span> ` : "";
  const menu = p => { const g = p.kind === "global";
    return `<details class="pmenu"><summary title="More actions">${IC.more}</summary><div class="pm">
      ${canEd(p) ? `<button data-edit="${p.id}">Edit</button><button data-pause="${p.id}">${profStatus(p) === "Active" ? "Pause monitoring" : "Resume monitoring"}</button>` : ""}<button data-hist="${p.id}">Change history</button>
      ${db.cloud && !g && canOwn(p) ? `<button data-share="${p.id}">Share…</button>` : ""}
      ${g || !canOwn(p) ? "" : `<hr><button class="danger" data-delp="${p.id}">Delete…</button>`}</div></details>`; };
  const card = p => { const evs = relOf(p), d30 = evs.filter(e => Date.now() - new Date(evDate(e)) < 30 * DAY).length, f = fresh(p), n = peopleOf(p).length;
    return `<div class="pcard ${profStatus(p) === "Paused" ? "arch" : ""}">
      <div class="ph"><div class="pt"><b>${esc(p.name)}</b><div class="small muted">${esc(p.indications.map(i => i.name).join(", ") || "No indication yet")}</div></div><span>${accTag(p)}${statusPill(p)}</span></div>
      <div class="pmid"><div><div class="pv">${d30}</div><div class="pl">developments · 30 days</div>${f ? `<div class="pnew">${f} new today</div>` : ""}</div>${spark(evs)}</div>
      <div class="pf"><span class="small muted">${IC.mail} ${n ? `${n} recipient${n === 1 ? "" : "s"}` : "no email recipients"}</span>
        <span class="right flex">${canEd(p) ? `<button class="btn sm" data-edit="${p.id}">Edit</button>` : ""}${profStatus(p) === "Active" ? `<button class="btn sm primary" data-view="${p.id}">Open</button>` : ""}${menu(p)}</span></div></div>`; };
  const glob = S.profiles.find(p => p.kind === "global"), inds = S.profiles.filter(p => p.kind !== "global");
  const cnt = st => S.profiles.filter(p => p.kind !== "global" && profStatus(p) === st).length;
  const js = S.justSaved && S.profiles.find(p => p.id === S.justSaved);
  $("#stbody").innerHTML = `${js ? `<div class="banner info">Saved “${esc(js.name)}” – status: ${profStatus(js)}.</div>` : ""}
    <div class="flex" style="margin-bottom:12px"><button class="btn primary" id="newP">+ New profile</button><button class="btn" id="impReg" title="China Drug Trials (CDE) spreadsheet or WHO ICTRP export">Import registry data…</button>
      <span class="small muted right">${["Active", "Paused"].map(st => [st, cnt(st)]).filter(x => x[1]).map(([st, n]) => `${n} ${st.toLowerCase()}`).join(" · ")}</span></div>
    ${glob ? `<div class="pglob"><span class="gi">${IC.globe}</span><div><b>${esc(glob.name)}</b> ${statusPill(glob)}<div class="small muted">Everything relevant across all areas: every profile's matches plus major pharma events from official sources.</div></div>
      <div class="gst"><div><b>${relOf(glob).filter(e => Date.now() - new Date(evDate(e)) < 30 * DAY).length}</b><span>30 days</span></div><div><b>${fresh(glob)}</b><span>new today</span></div></div>
      <span class="flex">${canEd(glob) ? `<button class="btn sm" data-edit="${glob.id}">Edit</button>` : ""}<button class="btn sm primary" data-view="${glob.id}">Open</button>${menu(glob)}</span></div>` : ""}
    <div class="pgrid">${inds.map(card).join("")}
      <button class="pcard pnewc" id="newP2"><span class="pplus">+</span><b>Monitor a new indication</b><span class="small muted">One short form: the names to watch and who gets the alerts.</span></button></div>`;
  $("#newP2").onclick = () => $("#newP").click();
  $("#impReg") && ($("#impReg").onclick = () => openImport("china", null));
  $("#newP").onclick = () => { S.editor = blankProfile(); S.edOpen = { s1: true }; S.edStep = 0; sProfiles(); };
  $$("[data-cfg]").forEach(a => a.onclick = e => { e.preventDefault(); const [step, pid] = a.dataset.cfg.split("|"); S.editor = structuredClone(S.profiles.find(p => p.id === pid)); S.edStep = +step; S.edOpen = {}; S.justSaved = null; sProfiles(); window.scrollTo(0, 0); });
  $$("[data-view]").forEach(b => b.onclick = async () => { S.pid = b.dataset.view; await db.setMeta("activeProfile", S.pid); go("dash", "main"); });
  $$("[data-edit]").forEach(b => b.onclick = () => { S.editor = structuredClone(S.profiles.find(p => p.id === b.dataset.edit)); S.edOpen = { s1: true }; S.edStep = 0; sProfiles(); });
  $("#togArch") && ($("#togArch").onclick = e => { e.preventDefault(); S.showArch = !S.showArch; sProfiles(); });
  $$("[data-arch]").forEach(b => b.onclick = async () => { const p = S.profiles.find(x => x.id === b.dataset.arch), old = structuredClone(p);
    if (!p.archived && !confirm(`Archive “${p.name}”?\n\nIt stops being collected and alerted and is hidden from the scope list. Configuration and history are kept; you can restore it later.`)) return;
    p.archived = !p.archived; p.active = false; recordHistory(old, p); p.updated = new Date().toISOString(); await db.put("profiles", p); if (S.pid === p.id) S.pid = "all"; await rebuild(); render(); });
  $$("[data-pause]").forEach(b => b.onclick = async () => { const p = S.profiles.find(x => x.id === b.dataset.pause), old = structuredClone(p); const resume = profStatus(p) !== "Active";
    p.active = resume; if (resume) { p.draft = false; p.archived = false; } recordHistory(old, p); p.updated = new Date().toISOString(); await db.put("profiles", p); writeCollectorConfig(); await rebuild(); render(); if (resume) runNow([p]); });
  $$("[data-hist]").forEach(b => b.onclick = () => { const p = S.profiles.find(x => x.id === b.dataset.hist);
    modalShell("tags", `<div><div class="small muted">Change history</div><div class="cim-title">${esc(p.name)}</div></div>`, (p.history || []).length ? `<table class="qtable"><tr><th>When</th><th>What changed</th></tr>${p.history.slice().reverse().slice(0, 40).map(h => `<tr><td class="small" style="white-space:nowrap">${fmtIST(h.at)}</td><td class="small">${h.changes.map(esc).join("<br>")}</td></tr>`).join("")}</table>` : '<div class="muted small">No changes recorded yet.</div>', ""); });
  $$("[data-dup]").forEach(b => b.onclick = async () => { const p = structuredClone(S.profiles.find(x => x.id === b.dataset.dup)); p.id = "P-" + Date.now().toString(36); p.kind = "indication"; p.name += " (copy)"; p.seed = false; p.active = false; p.draft = true; p.archived = false; p.history = [{ at: new Date().toISOString(), changes: [`Duplicated from “${S.profiles.find(x => x.id === b.dataset.dup).name}” – saved as a draft`] }]; p.sources.forEach(s => (s.id = s.id + "-" + p.id.slice(-5))); await db.put("profiles", p); S.profiles.push(p); sProfiles(); });
  $$("[data-share]").forEach(b => b.onclick = () => openShare(b.dataset.share));
  $$("[data-delp]").forEach(b => b.onclick = async () => { const p = S.profiles.find(x => x.id === b.dataset.delp); if (!confirm(`Delete profile “${p.name}”? Stored articles are kept (they may belong to other profiles); this profile's configuration is removed.`)) return; await db.del("profiles", p.id); S.profiles = S.profiles.filter(x => x.id !== p.id); if (S.pid === p.id) S.pid = "P-global"; writeCollectorConfig(); await rebuild(); render(); });
}

/* Share an indication (database mode): who may see or change it. Owners and admins only; the database enforces it. */
async function openShare(pid) {
  const p = S.profiles.find(x => x.id === pid); if (!p) return;
  let members, rows;
  try { [members, rows] = await Promise.all([window.cloudMembers(), window.cloudSharing(pid)]); }
  catch (e) { alert("Could not load sharing: " + e.message + "\n\nIf this mentions profile_access, run supabase/002_indication_access.sql in the Supabase SQL Editor."); return; }
  const me = window.CI_USER || {}, level = Object.fromEntries(rows.map(r => [r.user_id, r.access]));
  const LV = { viewer: "Viewer", editor: "Editor", owner: "Owner" };
  const HINT = "Viewer sees news and alerts · Editor can also change it · Owner can also share and delete";
  const admins = members.filter(u => u.role === "admin"), others = members.filter(u => u.role !== "admin");
  const who = u => `<b>${esc(u.name || u.email)}</b>${u.id === me.id ? ' <span class="small muted">(you)</span>' : ""}<div class="small muted">${esc(u.email)}${u.active ? "" : " · inactive"}</div>`;
  const opts = cur => Object.entries(LV).map(([v, l]) => `<option value="${v}" ${cur === v ? "selected" : ""}>${l}</option>`).join("");
  const m = modalShell("tags", `<div><div class="small muted">Share indication</div><div class="cim-title">${esc(p.name)}</div></div>`,
    `<div class="shsearch"><input class="in" id="shQ" type="search" placeholder="Add people – search by name or email" autocomplete="off"><div id="shRes" class="shres"></div></div>
     <div class="small muted" style="margin:6px 0 14px">${HINT}</div>
     <div class="small" style="font-weight:600;margin-bottom:4px">People with access</div><div id="shList"></div>
     <div id="shMsg" class="small" style="margin-top:8px"></div>`, "");
  const root = m && m.querySelectorAll ? m : document, $r = s => root.querySelector(s);
  const say = (ok, t) => { $r("#shMsg").innerHTML = ok ? `<span class="pill v-ok">Saved</span> ${esc(t)}` : `<span class="pill v-bad">Not saved</span> ${esc(t)}`; };
  const save = async (uid, access) => {
    try { await window.cloudSetShare(pid, uid, access); if (access) level[uid] = access; else delete level[uid]; say(true, "It applies the next time they open the dashboard."); return true; }
    catch (e) { say(false, e.message); return false; }
  };
  const list = () => {
    const withAcc = others.filter(u => level[u.id]).sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));
    $r("#shList").innerHTML = `<table class="qtable shlist">
      ${withAcc.map(u => `<tr><td>${who(u)}</td><td class="shact"><select class="in sm" data-shu="${u.id}" ${u.id === me.id ? 'disabled title="Ask another owner or an admin to change your own access"' : ""}>${opts(level[u.id])}</select>${u.id === me.id ? "" : `<button class="btn sm ghost" data-shx="${u.id}" title="Remove access">Remove</button>`}</td></tr>`).join("")}
      ${admins.length ? `<tr><td>${admins.map(who).join('<div style="height:6px"></div>')}</td><td class="small muted shact">Admin – sees all indications</td></tr>` : ""}
      ${!withAcc.length ? `<tr><td colspan="2" class="small muted">Not shared with anyone yet – search above to add people.</td></tr>` : ""}</table>`;
    root.querySelectorAll("[data-shu]").forEach(sel => sel.onchange = () => save(sel.dataset.shu, sel.value));
    root.querySelectorAll("[data-shx]").forEach(b => b.onclick = async () => { if (await save(b.dataset.shx, null)) { list(); find(); } });
  };
  const find = () => {
    const q = $r("#shQ").value.trim().toLowerCase(), box = $r("#shRes");
    if (!q) { box.innerHTML = ""; return; }
    const hits = others.filter(u => !level[u.id] && u.active && `${u.name || ""} ${u.email}`.toLowerCase().includes(q)).slice(0, 6);
    box.innerHTML = hits.length ? hits.map(u => `<div class="shhit"><div>${who(u)}</div><span class="flex"><select class="in sm" data-sha="${u.id}">${opts("viewer")}</select><button class="btn sm primary" data-shadd="${u.id}">Add</button></span></div>`).join("")
      : `<div class="shhit small muted">No one else matches. Only people with an account appear here – an admin adds them to the invite list and creates their account in Supabase.</div>`;
    box.querySelectorAll("[data-shadd]").forEach(b => b.onclick = async () => { const uid = b.dataset.shadd;
      if (await save(uid, box.querySelector(`[data-sha="${uid}"]`).value)) { $r("#shQ").value = ""; find(); list(); } });
  };
  $r("#shQ").oninput = find; list(); setTimeout(() => $r("#shQ").focus(), 50);
}

/* ---------- profile editor (expandable sections) ---------- */
function section(id, title, hint, body) {
  const open = (S.edOpen || {})[id];
  return `<details class="card" style="margin-bottom:8px" data-sec-id="${id}" ${open ? "open" : ""}><summary style="cursor:pointer;font-weight:600;color:var(--navy)">${title} <span class="small muted" style="font-weight:400">${hint || ""}</span></summary><div style="margin-top:10px">${body}</div></details>`;
}
function profileEditor() {
  const p = S.editor, g = p.kind === "global", taOpts = [...new Set([...THERAPY_AREAS, ...p.therapyAreas, ...p.indications.map(i => i.ta)])].filter(Boolean);
  const kwF = S.kwGroup || "";
  const kws = (p.kw || []).map((k, i) => ({ ...k, i })).filter(k => !kwF || k.group === kwF);
  // Section 1
  const s1 = `<div class="form"><label>Profile name *</label>${inp("name", g ? "Global Monitoring" : "e.g. SCLC Monitoring")}
    <label>Client / project (optional)</label>${inp("clientName", "e.g. Client X – SCLC landscape")}
    <label>Description</label>${inp("description")}
    <label>Status</label><div>${statusPill(p)} <span class="small muted">${p.isNew ? "New profiles are saved as a draft until you activate them in step 7." : "Change it in step 7 “Review &amp; activate” or from the profile list."}</span></div>
    <label>Monitoring frequency</label><select class="in" data-bind="frequencyHours" data-num="1" style="width:200px">${[2, 4, 6, 12, 24].map(h => `<option value="${h}" ${p.frequencyHours === h ? "selected" : ""}>${h === 12 ? "Twice a day (every 12 hours)" : "Every " + h + " hours"}</option>`).join("")}</select>
    ${g ? `<label>Scope</label><div class="small">All therapeutic areas, indications, companies and assets. Indication profiles' keywords, assets and companies are included automatically; add global-only items below.</div>` :
    `<label>Therapeutic areas</label><div>${THERAPY_AREAS.map(t => `<label class="small" style="margin-right:10px"><input type="checkbox" data-ta="${t}" ${p.therapyAreas.includes(t) ? "checked" : ""}> ${t}</label>`).join("")}<div style="margin-top:6px">${chips("therapyAreas", "add a custom therapeutic area + Enter")}</div></div>`}</div>
    ${g ? "" : p.indications.map((ind, i) => `<div class="card" style="margin-top:8px;background:#fbfcfe"><div class="form">
      <label>${i === 0 ? "Primary indication *" : "Additional indication"}</label>${inp(`indications.${i}.name`, "e.g. Small Cell Lung Cancer")}
      <label>Hierarchy</label><div class="flex"><select class="in" data-bind="indications.${i}.ta">${taOpts.map(t => `<option ${ind.ta === t ? "selected" : ""}>${esc(t)}</option>`).join("")}</select> › ${inp(`indications.${i}.parent`, "disease group, e.g. Lung Cancer (optional)", "240px")} › <b>${esc(ind.name || "indication")}</b></div>
      <label>Sub-indications</label><div>${ind.subtypes.map((s, j) => `<div class="flex" style="margin-bottom:4px">${inp(`indications.${i}.subtypes.${j}.name`, "e.g. ES-SCLC", "180px")}<div style="flex:1">${chips(`indications.${i}.subtypes.${j}.terms`, "terms that identify it + Enter")}</div><button class="btn sm danger" data-rm="indications.${i}.subtypes|${j}">×</button></div>`).join("")}<button class="btn sm" data-addrow="indications.${i}.subtypes">+ Sub-indication</button></div>
      </div>${i > 0 ? `<button class="btn sm danger" data-rm="indications|${i}">Remove indication</button>` : ""}</div>`).join("") + `<button class="btn sm" data-addrow="indications" style="margin-top:6px">+ Another indication</button>`}`;
  // Section 2
  const s2 = `<div class="flex" style="margin-bottom:8px">${[["", "All groups"], ...KW_GROUPS.map(k => [k[0], k[1]])].map(([k, l]) => `<button class="btn sm ${kwF === k ? "primary" : ""}" data-kwf="${k}">${esc(l)} (${(p.kw || []).filter(x => !k || x.group === k).length})</button>`).join("")}</div>
    ${kwF ? `<div class="small muted" style="margin-bottom:6px">${esc((KW_GROUPS.find(x => x[0] === kwF) || [])[2] || "")}</div>` : ""}
    <div class="tablewrap" style="max-height:300px"><table><tr><th>On</th><th>Keyword (exact phrase)</th><th>Group</th><th></th></tr>
    ${kws.map(k => `<tr><td><input type="checkbox" data-bindchk="kw.${k.i}.enabled" ${k.enabled ? "checked" : ""}></td><td><input class="in" data-bind="kw.${k.i}.term" value="${esc(k.term)}" style="width:100%"></td>
      <td><select class="in" data-bind="kw.${k.i}.group">${KW_GROUPS.map(gr => `<option value="${gr[0]}" ${k.group === gr[0] ? "selected" : ""}>${esc(gr[1])}</option>`).join("")}</select></td><td><button class="btn sm danger" data-rm="kw|${k.i}">×</button></td></tr>`).join("") || '<tr><td colspan="4" class="muted small">No keywords in this group yet.</td></tr>'}</table></div>
    <div class="grid two" style="margin-top:8px"><div><b class="small">Add one</b><div class="flex"><input class="in" id="kwOne" placeholder='e.g. "extensive-stage SCLC"' style="flex:1"><select class="in" id="kwOneG">${KW_GROUPS.map(gr => `<option value="${gr[0]}" ${(kwF || "primary") === gr[0] ? "selected" : ""}>${esc(gr[1])}</option>`).join("")}</select><button class="btn sm" id="kwAdd">Add</button></div></div>
      <div><b class="small">Bulk paste (one per line or comma-separated)</b><textarea class="in" id="kwBulk" style="min-height:52px"></textarea><div class="flex"><select class="in" id="kwBulkG">${KW_GROUPS.map(gr => `<option value="${gr[0]}" ${(kwF || "secondary") === gr[0] ? "selected" : ""}>${esc(gr[1])}</option>`).join("")}</select><button class="btn sm" id="kwBulkAdd">Add all</button><button class="btn sm" id="kwImport">Upload Excel / CSV…</button></div></div></div>
    <div style="margin-top:10px">${suggestionsBox(p)}</div><div class="small muted" style="margin-top:6px">AND / OR / NOT combinations are in step 3 “Search conditions”.</div> <button class="btn sm primary" id="kwPreview">Preview effective search logic</button><div id="kwPrevOut" style="margin-top:8px"></div>`;
  // Section 3
  const s3 = `<div class="tablewrap" style="max-height:380px"><table class="qtable"><tr><th>Asset name *</th><th>Dev. codes</th><th>Generic</th><th>Brand</th><th>Other names</th><th>Company</th><th>Target</th><th>Mechanism</th><th>Modality</th><th>Indication</th><th>Sub-ind.</th><th>Phase</th><th>Combination partners</th><th>Source / reference</th><th title="Mainly developed for this indication">Focus</th><th></th></tr>
    ${p.assets.map((a, i) => `<tr${a.reviewFlag ? ' style="background:var(--warn-bg)"' : ""}><td>${inp(`assets.${i}.name`, "", "150px")}${a.reviewFlag ? `<div class="small" style="color:#8a5a00">${esc(a.reviewFlag)}</div>` : ""}</td><td>${linp(`assets.${i}.codes`, "", "110px")}</td><td>${inp(`assets.${i}.generic`, "", "120px")}</td><td>${inp(`assets.${i}.brand`, "", "100px")}</td><td>${linp(`assets.${i}.aliases`, "", "120px")}</td><td>${inp(`assets.${i}.company`, "", "130px")}</td>
      <td>${inp(`assets.${i}.target`, "", "100px")}</td><td>${inp(`assets.${i}.moa`, "", "120px")}</td><td>${inp(`assets.${i}.modality`, "", "120px")}</td><td>${inp(`assets.${i}.indication`, "", "120px")}</td><td>${inp(`assets.${i}.subIndication`, "", "90px")}</td><td>${inp(`assets.${i}.phase`, "", "80px")}</td><td>${linp(`assets.${i}.combos`, "", "120px")}</td><td>${inp(`assets.${i}.reference`, "", "120px")}</td>
      <td><input type="checkbox" data-bindchk="assets.${i}.focus" ${a.focus ? "checked" : ""}></td><td><button class="btn sm danger" data-rm="assets|${i}">×</button></td></tr>`).join("") || '<tr><td colspan="16" class="muted small">No assets yet.</td></tr>'}</table></div>
    <div class="flex" style="margin-top:8px"><button class="btn sm" data-addrow="assets">+ Asset</button><textarea class="in" id="asBulk" placeholder="Bulk paste asset names, one per line" style="min-height:34px;width:260px"></textarea><button class="btn sm" id="asBulkAdd">Add pasted names</button><button class="btn sm" data-imp="assets">Upload client asset list (Excel / CSV)…</button></div>
    <p class="small muted">All names, codes, generic and brand names map to the same asset. Imported lists go through a review step; similar-but-not-identical names are flagged, never merged automatically.</p>`;
  // Section 4
  const s4 = `<div class="tablewrap" style="max-height:340px"><table class="qtable"><tr><th>Company *</th><th>Role</th><th>Aliases / previous names</th><th>Subsidiaries</th><th>Partners (dev. / licensing)</th><th>Acquired by</th><th>Acquired companies</th><th>Press releases URL</th><th>IR URL</th><th>Pipeline URL</th><th></th></tr>
    ${p.companies.map((c, i) => `<tr><td>${inp(`companies.${i}.name`, "", "150px")}</td><td><select class="in" data-bind="companies.${i}.role">${COMPANY_ROLES.map(r => `<option ${c.role === r ? "selected" : ""}>${r}</option>`).join("")}</select></td>
      <td>${linp(`companies.${i}.aliases`, "", "150px")}</td><td>${linp(`companies.${i}.subsidiaries`, "", "120px")}</td><td>${linp(`companies.${i}.partners`, "", "130px")}</td><td>${inp(`companies.${i}.acquiredBy`, "", "110px")}</td><td>${linp(`companies.${i}.acquisitions`, "", "120px")}</td>
      <td>${inp(`companies.${i}.newsroom`, "https://…", "170px")}</td><td>${inp(`companies.${i}.ir`, "https://…", "150px")}</td><td>${inp(`companies.${i}.pipeline`, "https://…", "150px")}</td><td><button class="btn sm danger" data-rm="companies|${i}">×</button></td></tr>`).join("") || '<tr><td colspan="11" class="muted small">No companies yet.</td></tr>'}</table></div>
    <div class="flex" style="margin-top:8px"><button class="btn sm" data-addrow="companies">+ Company</button><textarea class="in" id="coBulk" placeholder="Bulk paste company names, one per line" style="min-height:34px;width:260px"></textarea><button class="btn sm" id="coBulkAdd">Add pasted names</button><button class="btn sm" data-imp="companies">Upload company list (Excel / CSV)…</button></div>
    <p class="small muted">Subsidiaries and previous names count as the company. Press-release, IR and pipeline URLs become primary sources when you save.</p>`;
  // Section 5
  const s5 = `${g ? "" : `<b class="small">Official APIs (read directly by the dashboard)</b>${API_SOURCES.map(a => `<label style="display:block;margin:4px 0"><input type="checkbox" data-api="${a.key}" ${p.apiSources[a.key] ? "checked" : ""}> ${esc(a.name)} <span class="small muted">· ${a.url}</span></label>`).join("")}`}
    <div class="tablewrap" style="margin-top:6px"><table class="qtable"><tr><th>On</th><th>Name</th><th>URL / domain / RSS feed</th><th>Category</th><th>Type</th><th>Method</th><th>Every</th><th>Access · last successful</th><th></th></tr>${p.sources.map((s, i) => { const c = S.collector && (S.collector.sources || {})[s.id]; return `<tr><td><input type="checkbox" data-bindchk="sources.${i}.enabled" ${s.enabled ? "checked" : ""}></td><td>${inp(`sources.${i}.name`, "", "170px")}</td>
      <td>${s.auto ? `<span class="small muted">auto Google News query (${esc(s.auto)})</span>` : `${inp(`sources.${i}.url`, "https://…", "250px")}<div class="small"><label><input type="radio" name="sc${i}" data-scope="${i}" value="page" ${s.scope !== "domain" ? "checked" : ""}> page / feed</label> <label><input type="radio" name="sc${i}" data-scope="${i}" value="domain" ${s.scope === "domain" ? "checked" : ""}> whole domain</label></div>`}</td>
      <td><select class="in" data-bind="sources.${i}.cat">${SOURCE_CATS.map(c2 => `<option value="${c2[0]}" ${s.cat === c2[0] ? "selected" : ""}>${esc(c2[1])}</option>`).join("")}</select></td>
      <td><select class="in" data-bind="sources.${i}.type"><option ${s.type === "Primary" ? "selected" : ""}>Primary</option><option ${s.type === "Secondary" ? "selected" : ""}>Secondary</option></select></td>
      <td><select class="in" data-bind="sources.${i}.method"><option value="html" ${s.method === "html" ? "selected" : ""}>Web page</option><option value="rss" ${s.method === "rss" ? "selected" : ""}>RSS / Atom</option></select></td>
      <td><select class="in" data-bind="sources.${i}.frequencyHours" data-num="1">${[2, 4, 6, 12, 24, 48, 168].map(h => `<option value="${h}" ${+s.frequencyHours === h ? "selected" : ""}>${h < 48 ? h + " h" : h / 24 + " d"}</option>`).join("")}</select></td>
      <td class="small" style="min-width:190px">${srcStatusText(s)}<div>${c && c.lastOk ? "Last OK " + fmtIST(c.lastOk) : ""}</div><button class="btn sm" data-check="${i}">Check access</button><div id="chk${i}"></div></td><td><button class="btn sm danger" data-rm="sources|${i}">×</button></td></tr>`; }).join("")}</table></div>
    <div class="flex" style="margin-top:6px"><button class="btn sm" data-addrow="sources">+ Website / domain / RSS feed</button><button class="btn sm" data-imp="websites">Upload website list (Excel / CSV)…</button></div>
    ${g ? "" : `<div class="form" style="margin-top:10px"><label>Specific clinical trial IDs</label><div>${linp("trialIds", "NCT01234567, NCT07654321")}<div class="small muted">Tracked with full change history even if outside the indication search. <button class="btn sm" data-imp="trials">Upload trial ID list…</button></div></div></div>`}
    <p class="small muted">Sources are read with an RSS feed if offered, page links, the page's data file or the sitemap – respecting robots.txt. Sites that refuse automated access show as <b>Blocked</b> and are never worked around.</p>`;
  // Section 6
  const s6 = `${recipientsEditor(p)}<details style="margin-top:16px"><summary class="small">Advanced: priority per development type (optional)</summary><div class="tablewrap" style="max-height:360px"><table class="qtable"><tr><th>Track</th><th>Development category</th><th>Priority for this profile</th></tr>
    ${Object.entries(EVENT_TYPES).filter(([k, e]) => k !== "news_mention" && !e.disabled).map(([k, e]) => { const pe = p.events[k] || {}; return `<tr><td><input type="checkbox" data-evtrack="${k}" ${pe.track === false ? "" : "checked"}></td><td>${esc(e.label)} <span class="small muted">${esc(e.cat)}</span></td>
      <td><select class="in" data-evfloor="${k}"><option value="">Default (${e.floor || "score decides"}${e.mandatory || e.lateStage ? "; mandatory overrides apply" : ""})</option>${["High", "Medium", "Low"].map(b => `<option ${pe.floor === b ? "selected" : ""}>${b}</option>`).join("")}</select></td></tr>`; }).join("")}</table></div></details>`;
  // one page: indication + name, search line, drugs & companies, email recipients; everything else folded under "More detail"
  const ind = p.indications[0] || { subtypes: [] };
  const apiOn = API_SOURCES.filter(a => (p.apiSources || {})[a.key]), webOn = p.sources.filter(s => s.enabled);
  const subs = g ? "" : `<div class="form"><label>Sub-indications</label><div>${(ind.subtypes || []).map((s, j) => `<div class="flex" style="margin-bottom:4px">${inp(`indications.0.subtypes.${j}.name`, "e.g. ES-SCLC", "180px")}<div style="flex:1">${chips(`indications.0.subtypes.${j}.terms`, "terms that identify it + Enter")}</div><button class="btn sm danger" data-rm="indications.0.subtypes|${j}">×</button></div>`).join("")}<button class="btn sm" data-addrow="indications.0.subtypes">+ Sub-indication</button></div></div>`;
  const prio = s6.slice(s6.indexOf('<div class="tablewrap"'), s6.lastIndexOf("</details>"));
  // this profile's own High / Medium / Low per event type (stored in p.tierMap; only differences from the default are kept)
  const ptm = p.tierMap || {}, nChanged = Object.keys(ptm).length;
  const tierRows = Object.entries(GUIDE_TYPES).map(([k, gt]) => { const def = profileTierBase(k), v = ptm[k] || def, changed = v !== def;
    return `<tr class="${changed ? "gchanged" : ""}"><td><span class="gtype" title="${esc(gt.examples)}">${esc(gt.label)}</span><div class="small muted">${esc(gt.examples)}</div>${changed ? `<span class="gnote" style="margin-left:0">changed for this profile; default is ${def}</span>` : ""}</td>${TIERS.map(x => `<td class="gc"><label class="gdot gdot-${x} ${v === x ? "on" : ""}" title="${x}"><input type="radio" name="pt-${k}" data-ptier="${k}" value="${x}" ${v === x ? "checked" : ""}></label></td>`).join("")}</tr>`; }).join("");
  const tierSec = `<div style="margin-top:18px" id="ptSec"><div class="flex"><h4 class="tsh4" style="margin:0">Priority levels – what is High, Medium and Low</h4>${nChanged ? `<span class="pill v-warn">${nChanged} changed</span>` : ""}<span class="right"><button class="btn sm" id="ptReset" ${nChanged ? "" : "disabled"}>Reset to defaults</button></span></div>
      <div class="small muted" style="margin:4px 0 8px">Choose the level for each type of development in this profile. Alerts, the news feed and emails follow these levels. They apply to this profile only; other profiles are not affected.</div>
      <table class="gmap"><tr><th>Event type</th>${TIERS.map(x => `<th class="gc">${x}</th>`).join("")}</tr>${tierRows}</table></div>`;
  const page = `<div class="card pform">
      ${g ? `<div class="form"><label>Name</label>${inp("name", "Global Monitoring")}</div>` : `<div class="pfrow"><div><label class="slbl">Indication *</label>${inp("indications.0.name", "e.g. Small Cell Lung Cancer")}</div>
        <div><label class="slbl">Profile name</label>${inp("name", ind.name || "same as the indication")}</div></div>${suggestBox(p)}`}
      <div style="margin-top:16px">${watchlistSection(p).replace('<div id="sAdv"></div>', `<div id="sAdv"><h4 class="tsh4">Drugs</h4>${s3}<h4 class="tsh4">Companies</h4>${s4}</div>`)}</div>
      ${tierSec}
      <div style="margin-top:18px">${recipientsEditor(p)}</div>
      <div class="small muted" style="margin-top:16px">${IC.globe} Watching ${apiOn.length + webOn.length} sources automatically: ${apiOn.map(a => a.name).join(", ")}${webOn.length ? `, ${webOn.length} news feeds and company newsrooms` : ""}. News checked twice a day (07:30 and 19:30); trial registries, PubMed and FDA labels ${(p.frequencyHours || 12) === 12 ? "twice a day" : "every " + p.frequencyHours + " hours"}.</div>
      <details class="pmore" style="margin-top:14px"><summary>More detail – sub-indications and sources (optional)</summary>
        ${subs}<h4 class="tsh4">Sources</h4>${s5}</details></div>`;
  const head = `<div class="flex" style="margin-bottom:10px;position:sticky;top:var(--toph,96px);background:var(--bg);padding:6px 0;z-index:5"><h3 style="margin:0">${p.isNew ? "New indication" : esc(p.name)}</h3>${p.isNew ? "" : statusPill(p)}<span class="right flex"><button class="btn" id="edCancel">Cancel</button><button class="btn primary" id="edSave">${p.isNew ? IC.check + " Save &amp; start monitoring" : "Save"}</button></span></div>`;
  $("#stbody").innerHTML = head + page;
  bindEditor();
}
/* level a profile starts from for one event type: the team default */
const profileTierBase = k => GUIDE_TYPES[k].tier;
function srcStatusText(s) { const c = S.collector && (S.collector.sources || {})[s.id]; return c ? `<span class="pill ${c.status === "OK" ? "v-ok" : c.status === "Blocked" ? "v-bad" : "v-warn"}">${esc(c.status)}</span> <span class="muted">${esc(c.method || "")}${c.status !== "OK" ? " – " + esc(c.error || "") : ""}</span>` : '<span class="muted">not collected yet</span>'; }
function bindEditor() {
  const p = S.editor, redraw = () => { const y = window.scrollY; profileEditor(); window.scrollTo(0, y); };
  $$("[data-sec-id]").forEach(d => d.ontoggle = () => { S.edOpen = S.edOpen || {}; S.edOpen[d.dataset.secId] = d.open; });
  $$("[data-bind]").forEach(el => el.onchange = el.oninput = () => { setP(p, el.dataset.bind, el.dataset.num ? +el.value : el.value); if (/^sources\.\d+\.url$/.test(el.dataset.bind)) { const i = el.dataset.bind.split(".")[1]; p.sources[i].method = /\.xml|\.rss|\/feed|rss/i.test(el.value) ? "rss" : "html"; } if (/^kw\.\d+\.group$/.test(el.dataset.bind)) redraw(); });
  $$("[data-bindlist]").forEach(el => el.onchange = () => setP(p, el.dataset.bindlist, strList(el.value)));
  $$("[data-bindbool]").forEach(el => el.onchange = () => setP(p, el.dataset.bindbool, el.value === "true"));
  $$("[data-bindchk]").forEach(el => el.onchange = () => setP(p, el.dataset.bindchk, el.checked));
  $$("[data-ta]").forEach(el => el.onchange = () => { p.therapyAreas = el.checked ? [...new Set([...p.therapyAreas, el.dataset.ta])] : p.therapyAreas.filter(t => t !== el.dataset.ta); redraw(); });
  $$("[data-api]").forEach(el => el.onchange = () => (p.apiSources[el.dataset.api] = el.checked));
  $$("[data-scope]").forEach(el => el.onchange = () => (p.sources[+el.dataset.scope].scope = el.value));
  $$("[data-chips] input").forEach(inp2 => inp2.onkeydown = e => { if (e.key === "Enter" && inp2.value.trim()) { e.preventDefault(); const path = inp2.parentElement.dataset.chips; setP(p, path, [...(getP(p, path) || []), ...strList(inp2.value)]); redraw(); } });
  $$("[data-chipdel]").forEach(b => b.onclick = () => { const [path, i] = b.dataset.chipdel.split("|"); getP(p, path).splice(+i, 1); redraw(); });
  $$("[data-rm]").forEach(b => b.onclick = () => { const [path, i] = b.dataset.rm.split("|"); getP(p, path).splice(+i, 1); redraw(); });
  $$("[data-addrow]").forEach(b => b.onclick = () => { const path = b.dataset.addrow;
    const blank = { indications: { name: "", synonyms: [], exclude: [], subtypes: [], ta: p.therapyAreas[0] || "Oncology", parent: "" },
      companies: { name: "", role: "Competitor", aliases: [], previousNames: [], newsroom: "", subsidiaries: [], partners: [], acquiredBy: "", acquisitions: [], ir: "", pipeline: "" },
      assets: { name: "", generic: "", brand: "", codes: [], aliases: [], company: "", partners: [], target: "", moa: "", modality: "", ta: p.therapyAreas[0] || "", indication: (p.indications[0] || {}).name || "", subIndication: "", phase: "", combos: [], reference: "Manual entry", focus: false },
      sources: { id: "S-" + Date.now().toString(36), name: "", url: "", method: "html", type: "Primary", cat: "Company", company: "", enabled: true, frequencyHours: 12, scope: "page" },
      "keywords.boolean": newCombination() }[path] || { name: "", terms: [] };
    getP(p, path).push(blank); redraw(); });
  $$("[data-kwf]").forEach(b => b.onclick = () => { S.kwGroup = b.dataset.kwf; S.edOpen.s2 = true; redraw(); });
  const addKw = (terms, group) => { let n = 0; for (const t of terms) { if (!t || p.kw.some(k => k.term.toLowerCase() === t.toLowerCase() && k.group === group)) continue; p.kw.push(newKw(t, group)); n++; } S.edOpen.s2 = true; redraw(); return n; };
  if ($("#kwAdd")) $("#kwAdd").onclick = () => addKw([$("#kwOne").value.trim().replace(/^"|"$/g, "")], $("#kwOneG").value);
  if ($("#kwBulkAdd")) $("#kwBulkAdd").onclick = () => addKw(strList($("#kwBulk").value).map(t => t.replace(/^"|"$/g, "")), $("#kwBulkG").value);
  if ($("#kwImport")) $("#kwImport").onclick = () => openImport("keywords", p);
  $$("[data-imp]").forEach(b => b.onclick = () => openImport(b.dataset.imp, p));
  if ($("#asBulkAdd")) $("#asBulkAdd").onclick = () => { for (const n of strList($("#asBulk").value)) if (!p.assets.some(a => normName(a.name) === normName(n))) p.assets.push({ name: n, generic: "", brand: "", codes: [], aliases: [], company: "", partners: [], target: "", moa: "", modality: "", ta: p.therapyAreas[0] || "", indication: (p.indications[0] || {}).name || "", subIndication: "", phase: "", combos: [], reference: "Bulk paste", focus: false }); S.edOpen.s3 = true; redraw(); };
  if ($("#coBulkAdd")) $("#coBulkAdd").onclick = () => { for (const n of strList($("#coBulk").value)) if (!p.companies.some(c => normName(c.name) === normName(n))) p.companies.push({ name: n, role: "Competitor", aliases: [], previousNames: [], newsroom: "", subsidiaries: [], partners: [], acquiredBy: "", acquisitions: [], ir: "", pipeline: "" }); S.edOpen.s4 = true; redraw(); };
  $$("[data-evtrack]").forEach(el => el.onchange = () => { p.events[el.dataset.evtrack] = { ...(p.events[el.dataset.evtrack] || {}), track: el.checked }; });
  $$("[data-evfloor]").forEach(el => el.onchange = () => { p.events[el.dataset.evfloor] = { ...(p.events[el.dataset.evfloor] || {}), floor: el.value }; });
  $$("[data-ptier]").forEach(el => el.onchange = () => { const k = el.dataset.ptier; p.tierMap = { ...(p.tierMap || {}) };
    if (el.value === profileTierBase(k)) delete p.tierMap[k]; else p.tierMap[k] = el.value; redraw(); });
  if ($("#ptReset")) $("#ptReset").onclick = () => { p.tierMap = {}; redraw(); };
  if ($("#kwPreview")) $("#kwPreview").onclick = () => kwPreview(p);
  $$("[data-check]").forEach(b => b.onclick = () => checkSource(p.sources[+b.dataset.check], $("#chk" + b.dataset.check)));
  $("#edCancel").onclick = () => { if (confirm("Discard unsaved changes?")) { S.editor = null; rSettings(); } };
  $("#edSave").onclick = () => { S.saveMode = ""; saveProfile(); };
  bindWatchlist(p, redraw); bindReview(p); bindRecipients(p, redraw); bindSuggest(p, redraw);
  $$("[data-step]").forEach(b => b.onclick = () => { S.edStep = +b.dataset.step; profileEditor(); window.scrollTo(0, 0); });
}

/* effective search logic + test against stored articles */
function kwPreview(p) {
  const q = s => /\s/.test(s) ? `"${s}"` : s, grp = g => (p.kw || []).filter(k => k.enabled && k.group === g).map(k => q(k.term));
  const prim = [...p.indications.map(i => i.name).filter(Boolean).map(q), ...grp("primary"), ...grp("synonym")];
  const assets = p.assets.filter(a => a.focus).flatMap(a => assetNames(a)).map(q), combos = p.keywords.boolean.filter(b => b.enabled !== false && b.query).map(b => `(${b.query})`);
  const others = S.profiles.filter(x => x.kind !== "global" && x.id !== p.id);
  const logic = p.kind === "global" ? `RELEVANT IF  the article is relevant to any indication profile (${others.map(x => x.name).join(", ") || "none yet"})
   OR  it mentions a tracked asset of any profile (any indication)
   OR  it is a significant pharma/biotech event (approval, readout, trial start/stop, deal, M&A, safety, earnings…)
       AND ( a configured company is named  OR  it comes from an official source  OR  ≥2 global clinical/regulatory keywords match )
EXCLUDE IF  ( ${grp("exclusion").join(" OR ") || "—"} )   (only Global's own exclusions – profile exclusions such as NSCLC for SCLC do not apply globally)
GLOBAL KEYWORDS:  ${[...grp("clinical"), ...grp("secondary"), ...grp("primary")].join(", ") || "—"}`
  : `RELEVANT IF  ( ${[...new Set(prim)].join(" OR ") || "—"} )${assets.length ? `\n   OR  indication-focused asset: ( ${assets.slice(0, 20).join(" OR ")}${assets.length > 20 ? " …" : ""} )` : ""}${combos.length ? `\n   OR  ${combos.join("\n   OR  ")}` : ""}
   AND relevance score ≥ 4  (primary keyword in headline +4, each mention +1, tracked asset +2, company +1, secondary +1, clinical keyword with a primary match +1)
EXCLUDE IF  ( ${[...grp("exclusion")].join(" OR ") || "—"} )  unless a primary keyword is in the headline or a tracked asset is named
NEVER RELEVANT ON THEIR OWN:  ${[...grp("secondary"), ...grp("clinical")].slice(0, 15).join(", ") || "—"}`;
  void others;
  const raws = S.rawList || [], res = raws.map(r => ({ r, x: extract(r, profileView(p, S.profiles)) }));
  const rel = res.filter(o => o.x.relevance === "Relevant"), men = res.filter(o => o.x.relevance !== "Relevant" && o.x.relevance !== "Irrelevant"), exc = res.filter(o => o.x.excludedBy && o.x.relevance === "Irrelevant");
  $("#kwPrevOut").innerHTML = `<pre>${esc(logic)}</pre><div class="small">Test on ${raws.length} stored articles (unsaved settings included): <b>${rel.length} relevant</b> · ${men.length} mention only · ${exc.length} removed by exclusions.</div>
    ${rel.slice(0, 6).map(o => `<div class="src small">${IC.check} ${esc(o.x.title)} <span class="muted">– matched by ${esc(o.x.matched.slice(0, 4).map(m => m.term).join(", "))}</span></div>`).join("")}${exc.slice(0, 3).map(o => `<div class="src small">${IC.x} ${esc(o.x.title)} <span class="muted">– excluded by “${esc(o.x.excludedBy)}”</span></div>`).join("")}`;
}

async function checkSource(s, out) {
  if (!s.url && !s.auto) { out.innerHTML = '<span class="pill v-bad">No URL</span>'; return; }
  const url = s.auto ? googleNewsUrl(S.editor, s.auto) : (/^https?:/.test(s.url) ? s.url : "https://" + s.url);
  try { new URL(url); } catch { out.innerHTML = '<span class="pill v-bad">Invalid URL</span>'; return; }
  out.innerHTML = "Checking…";
  try { const r = await fetch(url, { method: "GET" }); out.innerHTML = `<span class="pill v-ok">Readable in browser (HTTP ${r.status})</span>`; }
  catch { out.innerHTML = `<span class="pill v-info">Collector source</span> <span class="muted">Not readable directly by web pages; the local collector fetches it (robots.txt respected) and reports OK / Blocked after its next run.</span>`; }
}
function googleNewsUrl(p, kind) {
  const q2 = s => /\s/.test(s) ? `"${s}"` : s;
  const terms = kind === "global" ? kwTerms(p, "clinical").slice(0, 10)
    : kind === "assets" ? p.assets.flatMap(a => assetNames(a).slice(0, 2)).slice(0, 14)
    : [...p.indications.map(i => i.name), ...kwTerms(p, "primary", "synonym")].filter(Boolean).slice(0, 10);
  if (!terms.length) return "";
  return `https://news.google.com/rss/search?q=${encodeURIComponent("(" + terms.map(q2).join(" OR ") + ")" + (kind === "global" ? " (pharma OR biotech OR drug)" : "") + " when:" + (kind === "global" ? "7d" : "30d"))}&hl=en-US&gl=US&ceid=US:en`;
}
async function saveProfile() {
  const p = S.editor, g = p.kind === "global";
  syncBuilders(p); syncRecipients(p);
  const badMail = (p.alerts.people || []).find(x => x.email && !EMAIL_RX.test(x.email)); if (badMail) { alert(`Check the email address “${badMail.email}”.`); S.edStep = 3; return profileEditor(); }
  if (!g && !p.indications.some(i => i.name.trim())) { alert("Enter the indication."); return profileEditor(); }
  if (!p.name.trim()) p.name = g ? "Global Monitoring" : p.indications[0].name.trim();   // the name defaults to the indication
  if (p.isNew) S.saveMode = "activate";   // a new indication starts monitoring when saved
  p.search = ""; delete p.searchEdited;   // watchlists use names only (Design Guide): no Boolean search line
  const bad = p.keywords.boolean.find(b => b.query && validateBoolean(b.query)); if (bad) { alert(`Keyword combination “${bad.name}” is invalid: ${validateBoolean(bad.query)}`); S.edOpen.s2 = true; return profileEditor(); }
  p.indications = p.indications.filter(i => i.name.trim()); p.companies = p.companies.filter(c => c.name.trim()); p.assets = p.assets.filter(a => a.name.trim()); p.kw = p.kw.filter(k => k.term.trim());
  p.trialIds = [...new Set((p.trialIds || []).map(t => t.toUpperCase()).filter(t => /^NCT\d{8}$/.test(t)))];
  for (const c of p.companies) for (const [url, label, cat] of [[c.newsroom, "Press releases", "Company"], [c.ir, "Investor relations", "IR"], [c.pipeline, "Pipeline page", "Company"]])
    if (url && !p.sources.some(s => s.url === url)) p.sources.push({ id: "S-" + (c.name + "-" + label).toLowerCase().replace(/\W+/g, "-") + "-" + p.id.slice(-4), name: `${c.name} – ${label}`, url, method: /\.xml|rss|feed/i.test(url) ? "rss" : "html", type: "Primary", cat, company: c.name, enabled: true, frequencyHours: p.frequencyHours, scope: "page" });
  applySaveMode(p); recordHistory(S.profiles.find(x => x.id === p.id), p);
  migrateProfile(p); delete p.isNew; p.updated = new Date().toISOString(); p.created = p.created || p.updated; S.edStep = 0;
  await db.put("profiles", p);
  const i = S.profiles.findIndex(x => x.id === p.id); if (i >= 0) S.profiles[i] = p; else S.profiles.push(p);
  const wasNew = !S.profiles.some(x => x.id === p.id) || S.edOnlyKey === "profiles"; S.editor = null; if (!p.draft && !p.archived) { S.pid = p.id; await db.setMeta("activeProfile", p.id); } if (wasNew && parseRoute().tab === "profiles") S.justSaved = p.id;
  await rebuild(); render();
  writeCollectorConfig();   // the website collector picks up this profile's news feeds and newsrooms on its next run
  if (!g && p.active) runNow([p]);
}

/* =====================================================================
   5. IMPORT WIZARD – client Excel / CSV lists
   ===================================================================== */
const IMPORT_TYPES = {
  keywords: { label: "Keywords", fields: [["term", "Keyword *"], ["group", "Group (primary/synonym/secondary/asset/company/clinical/exclusion)"]], guess: { term: /keyword|term|search|word/i, group: /group|type|category/i } },
  assets: { label: "Assets", fields: [["name", "Asset name *"], ["codes", "Development code(s)"], ["generic", "Generic name"], ["brand", "Brand name"], ["aliases", "Other names"], ["company", "Company"], ["target", "Target"], ["moa", "Mechanism of action"], ["modality", "Modality"], ["indication", "Indication"], ["subIndication", "Sub-indication"], ["phase", "Development phase"], ["combos", "Combination partners"], ["reference", "Source / reference"]],
    guess: { name: /^(asset|drug|product|name|asset name|drug name)$/i, codes: /code|cmpd|compound/i, generic: /generic|inn/i, brand: /brand|trade/i, aliases: /alias|other name|synonym/i, company: /company|sponsor|developer|owner/i, target: /target/i, moa: /mechanism|moa/i, modality: /modality|type/i, indication: /^indication|disease/i, subIndication: /sub/i, phase: /phase|stage/i, combos: /combin|partner drug/i, reference: /source|reference|ref/i } },
  companies: { label: "Companies", fields: [["name", "Company *"], ["role", "Role"], ["aliases", "Aliases / previous names"], ["subsidiaries", "Subsidiaries"], ["partners", "Partners"], ["acquiredBy", "Acquired by"], ["newsroom", "Press release URL"], ["ir", "IR URL"]],
    guess: { name: /^(company|name|sponsor|organisation|organization)/i, role: /role|type|relationship/i, aliases: /alias|previous|former|aka/i, subsidiaries: /subsidiar/i, partners: /partner/i, acquiredBy: /acquir|parent/i, newsroom: /press|news/i, ir: /investor|^ir/i } },
  indications: { label: "Indications", fields: [["name", "Indication *"], ["ta", "Therapeutic area"], ["parent", "Disease group"], ["subtypes", "Sub-indications"], ["synonyms", "Synonyms"]], guess: { name: /indication|disease/i, ta: /therap|area|^ta$/i, parent: /group|parent/i, subtypes: /sub/i, synonyms: /synonym|abbrev|alias/i } },
  trials: { label: "Clinical trial IDs", fields: [["id", "Trial ID (NCT…) *"]], guess: { id: /nct|trial|id|registry/i } },
  websites: { label: "Websites / sources", fields: [["url", "URL / domain / RSS *"], ["name", "Name"], ["cat", "Category"], ["type", "Primary / Secondary"]], guess: { url: /url|link|website|domain|feed/i, name: /name|title|source/i, cat: /categor/i, type: /type|primary/i } }
};
function openImport(type, profile) { S.impReturn = S.stab || "profiles"; S.imp = { step: 1, type, profileId: profile && !profile.isNew ? profile.id : (S.pid !== "all" ? S.pid : "P-global"), fromEditor: !!profile }; S.impEditorBackup = S.editor; S.editor = null; S.stab = "import"; rSettings(); }
function parseCsv(text) {
  const rows = [], row = [], push = () => { rows.push(row.splice(0)); }; let cur = "", q = false;
  const delim = (text.split("\n")[0].match(/;/g) || []).length > (text.split("\n")[0].match(/,/g) || []).length ? ";" : text.split("\n")[0].includes("\t") ? "\t" : ",";
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === delim) { row.push(cur); cur = ""; } else if (c === "\n") { row.push(cur.replace(/\r$/, "")); cur = ""; push(); } else cur += c; }
  if (cur || row.length) { row.push(cur.replace(/\r$/, "")); push(); }
  return rows.filter(r => r.some(x => String(x).trim()));
}
async function readSheet(file) {
  if (/\.(xlsx|xls|xlsm)$/i.test(file.name)) {
    await loadScript("https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js");
    const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
    return { sheets: wb.SheetNames, get: n => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: "", raw: false }).filter(r => r.some(x => String(x).trim())) };
  }
  if (/\.xml$/i.test(file.name)) {   // e.g. the WHO ICTRP export: <Trial><TrialID>…</TrialID>…</Trial>
    const doc = new DOMParser().parseFromString(await file.text(), "application/xml"), recs = [...doc.documentElement.children].filter(n => n.children.length);
    const heads = [...new Set(recs.flatMap(r => [...r.children].map(ch => ch.tagName)))];
    const rows = [heads.map(h => h.replace(/_/g, " ")), ...recs.map(r => heads.map(h => { const n = [...r.children].find(ch => ch.tagName === h); return n ? n.textContent.trim() : ""; }))];
    return { sheets: ["XML"], get: () => rows };
  }
  const rows = parseCsv(await file.text()); return { sheets: ["CSV"], get: () => rows };
}
function sImport() {
  const st = S.imp || (S.imp = { step: 1, type: "assets", profileId: S.pid !== "all" ? S.pid : "P-global" });
  const T = IMPORT_TYPES[st.type], prof = S.profiles.find(p => p.id === st.profileId);
  const steps = ["Upload", "Preview", "Map columns", "Validate", "Review", "Import"];
  let body = "";
  if (st.step === 1) body = `<div class="form"><label>Import into profile *</label><select class="in" id="imProf">${S.profiles.map(p => `<option value="${p.id}" ${p.id === st.profileId ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select>
    <label>What does the file contain? *</label><select class="in" id="imType">${Object.entries(IMPORT_TYPES).map(([k, v]) => `<option value="${k}" ${k === st.type ? "selected" : ""}>${v.label}</option>`).join("")}</select>
    <label>File *</label><div><input type="file" id="imFile" accept=".csv,.txt,.tsv,.xlsx,.xls,.xml"><div class="small muted">CSV / TSV / Excel (.xlsx). Excel needs internet the first time to load the reader. The original file content is kept with each imported record.</div></div>
    <label></label><div><button class="btn primary" id="imNext1">Upload &amp; preview →</button> <span id="imMsg" class="small"></span></div></div>`;
  if (st.step === 2) body = `<div class="flex"><span class="small">File: <b>${esc(st.fileName)}</b> · ${st.rows.length} data rows</span>${st.sheets.length > 1 ? `<select class="in" id="imSheet">${st.sheets.map(s => `<option ${s === st.sheet ? "selected" : ""}>${esc(s)}</option>`).join("")}</select>` : ""}<label class="small"><input type="checkbox" id="imHdr" ${st.hasHeader ? "checked" : ""}> first row is a header</label></div>
    <div class="tablewrap" style="margin-top:6px;max-height:320px"><table class="qtable"><tr>${st.headers.map(h => `<th>${esc(h)}</th>`).join("")}</tr>${st.rows.slice(0, 12).map(r => `<tr>${st.headers.map((_, i) => `<td class="small">${esc(r[i] ?? "")}</td>`).join("")}</tr>`).join("")}</table></div>`;
  if (st.step === 3) body = `<p class="small muted">Match each application field to a column of the file. Unmapped fields stay empty.</p><div class="form">${T.fields.map(([f, l]) => `<label>${esc(l)}</label><select class="in" data-map="${f}"><option value="">— not in file —</option>${st.headers.map((h, i) => `<option value="${i}" ${st.map[f] === i ? "selected" : ""}>${esc(h)}</option>`).join("")}</select>`).join("")}
    ${st.type === "keywords" ? `<label>Default group</label><select class="in" id="imKwG">${KW_GROUPS.map(g => `<option value="${g[0]}" ${st.kwGroup === g[0] ? "selected" : ""}>${esc(g[1])}</option>`).join("")}</select>` : ""}</div>`;
  if (st.step === 4) { const v = st.val; body = `<div class="grid kpis">${[["Rows", v.items.length], ["New", v.items.filter(x => x.status === "new").length], ["Already in profile", v.items.filter(x => x.status === "exists").length], ["Duplicates in file", v.items.filter(x => x.status === "dup").length], ["Missing required", v.items.filter(x => x.status === "missing").length], ["Need review", v.items.filter(x => x.status === "review").length]].map(([l, n]) => `<div class="card kpi"><div class="v">${n}</div><div class="l">${l}</div></div>`).join("")}</div>
    <div class="tablewrap" style="margin-top:8px;max-height:360px"><table class="qtable"><tr><th>Row</th><th>Value</th><th>Status</th><th>Detail</th></tr>${v.items.map(x => `<tr><td>${x.row}</td><td>${esc(x.key)}</td><td><span class="pill ${x.status === "new" ? "v-ok" : x.status === "review" ? "v-warn" : x.status === "exists" ? "v-info" : "v-bad"}">${x.status}</span></td><td class="small">${esc(x.note || "")}</td></tr>`).join("")}</table></div>`; }
  if (st.step === 5) { const rev = st.val.items.filter(x => x.status === "review" || x.status === "exists"); body = rev.length ? `<p class="small muted">Similar or identical entries already exist. Nothing is merged automatically – choose for each. “Map to existing” only <b>adds</b> new names/codes and fills empty fields; existing values are kept unless you tick “overwrite”.</p>
    <div class="tablewrap" style="max-height:420px"><table class="qtable"><tr><th>Row</th><th>Imported</th><th>Existing match</th><th>Similarity</th><th>Decision</th></tr>${rev.map(x => `<tr><td>${x.row}</td><td>${esc(x.key)}<div class="small muted">${esc(x.detail || "")}</div></td><td>${esc(x.match || "—")}</td><td>${x.sim != null ? Math.round(x.sim * 100) + "%" : "exact"}</td>
      <td><select class="in" data-dec="${x.row}"><option value="">— choose —</option><option value="new" ${x.dec === "new" ? "selected" : ""}>Add as new entry</option><option value="map" ${x.dec === "map" ? "selected" : ""}>Map to existing (add names only)</option><option value="overwrite" ${x.dec === "overwrite" ? "selected" : ""}>Map and overwrite existing fields</option><option value="skip" ${x.dec === "skip" ? "selected" : ""}>Skip</option></select></td></tr>`).join("")}</table></div>` : '<div class="banner info">Nothing needs review – no similar or existing entries were found.</div>'; }
  if (st.step === 6) { const items = st.val.items.filter(x => x.status === "new" || (["review", "exists"].includes(x.status) && x.dec && x.dec !== "skip")); const ow = items.filter(x => x.dec === "overwrite").length;
    body = `<p>Ready to import into <b>${esc(prof.name)}</b>: <b>${items.filter(x => x.status === "new" || x.dec === "new").length}</b> new ${esc(T.label.toLowerCase())}, <b>${items.filter(x => x.dec === "map").length}</b> merged into existing (names added only), <b>${ow}</b> overwriting existing fields. Skipped: ${st.val.items.length - items.length}.</p>
    ${ow ? '<div class="banner">You chose to overwrite existing values for some entries. You will be asked to confirm.</div>' : ""}<button class="btn primary" id="imDo">Import now</button> <span id="imDone" class="small"></span>`; }
  $("#stbody").innerHTML = `<div class="card"><div class="flex"><h3 style="margin:0">Import wizard – ${esc(T.label)}${prof ? " → " + esc(prof.name) : ""}</h3>${S.impEditorBackup ? '<button class="btn sm right" id="imBack">← Back to the profile editor</button>' : ""}</div>
    <div class="steps" style="margin-top:10px">${steps.map((s, i) => `<button class="${st.step === i + 1 ? "active" : ""}" ${i + 1 > st.step ? "disabled" : `data-imstep="${i + 1}"`}>Step ${i + 1}: ${s}</button>`).join("")}</div>${body}
    <div class="flex" style="margin-top:12px">${st.step > 1 ? '<button class="btn" id="imPrev">← Back</button>' : ""}${st.step > 1 && st.step < 6 ? '<button class="btn primary right" id="imNext">Next →</button>' : ""}</div></div>`;
  bindImport();
}
function bindImport() {
  const st = S.imp, T = IMPORT_TYPES[st.type];
  $$("[data-imstep]").forEach(b => b.onclick = () => { st.step = +b.dataset.imstep; sImport(); });
  $("#imPrev") && ($("#imPrev").onclick = () => { st.step--; sImport(); });
  $("#imBack") && ($("#imBack").onclick = () => { const back = S.impReturn || "profiles"; const ed = S.impEditorBackup; S.impEditorBackup = null; S.stab = back; if (back === "profiles") { S.edOnlyKey = null; } S.editor = ed; rSettings(); });
  if (st.step === 1) {
    $("#imType").onchange = e => (st.type = e.target.value); $("#imProf").onchange = e => (st.profileId = e.target.value);
    $("#imNext1").onclick = async () => { const f = $("#imFile").files[0]; if (!f) return ($("#imMsg").innerHTML = '<span class="pill v-bad">Choose a file</span>');
      try { $("#imMsg").textContent = "Reading…"; const wb = await readSheet(f); Object.assign(st, { fileName: f.name, wb, sheets: wb.sheets, sheet: wb.sheets[0], hasHeader: true, map: {}, kwGroup: "primary" }); loadSheet(); st.step = 2; sImport(); }
      catch (e) { $("#imMsg").innerHTML = `<span class="pill v-bad">Could not read the file</span> ${esc(e.message)}`; } };
  }
  if (st.step === 2) { $("#imSheet") && ($("#imSheet").onchange = e => { st.sheet = e.target.value; loadSheet(); sImport(); }); $("#imHdr").onchange = e => { st.hasHeader = e.target.checked; loadSheet(); sImport(); }; }
  if (st.step === 3) { $$("[data-map]").forEach(el => el.onchange = () => (st.map[el.dataset.map] = el.value === "" ? undefined : +el.value)); $("#imKwG") && ($("#imKwG").onchange = e => (st.kwGroup = e.target.value)); }
  if (st.step === 5) $$("[data-dec]").forEach(el => el.onchange = () => { st.val.items.find(x => String(x.row) === el.dataset.dec).dec = el.value; });
  $("#imNext") && ($("#imNext").onclick = () => {
    if (st.step === 2) { // auto-guess the mapping from header names
      st.map = st.map || {}; T.fields.forEach(([f]) => { if (st.map[f] === undefined) { const i = st.headers.findIndex(h => (T.guess[f] || /^$/).test(String(h).trim())); if (i >= 0) st.map[f] = i; } });
      if (st.map[T.fields[0][0]] === undefined && st.headers.length === 1) st.map[T.fields[0][0]] = 0;
    }
    if (st.step === 3) { if (st.map[T.fields[0][0]] === undefined) return alert(`Map the required field “${T.fields[0][1]}”.`); validateImport(); }
    if (st.step === 5) { const open = st.val.items.filter(x => (x.status === "review" || x.status === "exists") && !x.dec); if (open.length) return alert(`Choose a decision for ${open.length} row(s) – nothing is merged without your decision.`); }
    st.step++; sImport();
  });
  $("#imDo") && ($("#imDo").onclick = doImport);
}
function loadSheet() { const st = S.imp, all = st.wb.get(st.sheet); st.headers = st.hasHeader ? all[0].map((h, i) => String(h || `Column ${i + 1}`)) : all[0].map((_, i) => `Column ${i + 1}`); st.rows = st.hasHeader ? all.slice(1) : all; }
function validateImport() {
  const st = S.imp, T = IMPORT_TYPES[st.type], p = S.profiles.find(x => x.id === st.profileId), key = T.fields[0][0], seen = new Set();
  if (T.ext) { st.val = { items: extValidate(st, st.rows) }; return; }   // registry records (js/registries.js)
  const val = (r, f) => st.map[f] === undefined ? "" : String(r[st.map[f]] ?? "").trim();
  const items = st.rows.map((r, i) => {
    const rec = Object.fromEntries(T.fields.map(([f]) => [f, val(r, f)])), k = rec[key], row = i + (st.hasHeader ? 2 : 1);
    const original = Object.fromEntries(st.headers.map((h, j) => [h, r[j] ?? ""]));
    const it = { row, key: k, rec, original };
    if (!k) return { ...it, status: "missing", note: `Required field “${T.fields[0][1]}” is empty` };
    const nk = normName(k); if (seen.has(nk)) return { ...it, status: "dup", note: "Duplicate of an earlier row in the file" }; seen.add(nk);
    if (st.type === "assets") {
      const names = [k, ...strList(rec.codes), rec.generic, rec.brand, ...strList(rec.aliases)].filter(Boolean);
      const exact = p.assets.find(a => assetNames(a).some(n => names.some(m => normName(m) === normName(n))));
      if (exact) return { ...it, status: normName(exact.name) === nk ? "exists" : "review", match: exact.name, note: normName(exact.name) === nk ? "Same asset name already in profile" : "Shares a name/code with an existing asset but the asset name differs", detail: names.join(", ") };
      const best = p.assets.map(a => ({ a, s: Math.max(...assetNames(a).map(n => Math.max(...names.map(m => similarity(m, n))))) })).sort((x, y) => y.s - x.s)[0];
      if (best && best.s >= 0.75) return { ...it, status: "review", match: best.a.name, sim: best.s, note: "Similar name – could be the same drug or a different one", detail: names.join(", ") };
      return { ...it, status: "new", note: names.length > 1 ? "Names: " + names.join(", ") : "" };
    }
    if (st.type === "companies") {
      const exact = p.companies.find(c => companyNames(c).some(n => normName(n) === nk));
      if (exact) return { ...it, status: "exists", match: exact.name, note: "Company already in profile" };
      const best = p.companies.map(c => ({ c, s: Math.max(...companyNames(c).map(n => similarity(n, k))) })).sort((x, y) => y.s - x.s)[0];
      if (best && best.s >= 0.8) return { ...it, status: "review", match: best.c.name, sim: best.s, note: "Similar company name" };
      return { ...it, status: "new" };
    }
    if (st.type === "keywords") { const g = KW_GROUPS.some(x => x[0] === rec.group?.toLowerCase()) ? rec.group.toLowerCase() : st.kwGroup; it.rec.group = g; return p.kw.some(x => normName(x.term) === nk && x.group === g) ? { ...it, status: "exists", match: k, note: "Keyword already in this group", dec: "skip" } : { ...it, status: "new", note: KW_LABEL[g] }; }
    if (st.type === "indications") return p.indications.some(x => normName(x.name) === nk) ? { ...it, status: "exists", match: k, note: "Indication already in profile" } : { ...it, status: "new" };
    if (st.type === "trials") { const id = k.toUpperCase().replace(/\s/g, ""); if (!/^NCT\d{8}$/.test(id)) return { ...it, status: "missing", note: "Not a valid NCT number (NCT + 8 digits)" }; it.key = id; return (p.trialIds || []).includes(id) ? { ...it, status: "exists", match: id, dec: "skip", note: "Already tracked" } : { ...it, status: "new" }; }
    if (st.type === "websites") { let u = k; if (!/^https?:\/\//i.test(u)) u = "https://" + u; try { new URL(u); } catch { return { ...it, status: "missing", note: "Not a valid URL or domain" }; } it.key = u; return p.sources.some(s => s.url === u) ? { ...it, status: "exists", match: u, dec: "skip", note: "Source already in profile" } : { ...it, status: "new", note: /\.xml|rss|feed/i.test(u) ? "RSS feed" : new URL(u).pathname.length > 1 ? "Web page" : "Whole domain" }; }
    return { ...it, status: "new" };
  });
  st.val = { items };
}
async function doImport() {
  if (IMPORT_TYPES[S.imp.type].ext) {   // registry records are stored once for all profiles, never alerted
    const st = S.imp, r = await extImport(st, st.val.items.filter(x => x.status === "new" || x.status === "exists"));
    await rebuild(); st.done = `${r.added} trial(s) added, ${r.updated} updated. They are listed under Latest News › Trial updates and on each drug's page, compared with ClinicalTrials.gov.`;
    if ($("#imDone")) { $("#imDone").innerHTML = `<span class="pill v-ok">Imported</span> ${esc(st.done)}`; $("#imDo").disabled = true; } return;
  }
  const st = S.imp, p = structuredClone(S.profiles.find(x => x.id === st.profileId)), when = new Date().toISOString(), ref = `Imported from ${st.fileName} (${when.slice(0, 10)})`;
  const items = st.val.items.filter(x => x.status === "new" || (["review", "exists"].includes(x.status) && x.dec && x.dec !== "skip"));
  if (items.some(x => x.dec === "overwrite") && !confirm(`Overwrite existing field values for ${items.filter(x => x.dec === "overwrite").length} entr(ies) in “${p.name}”? This cannot be undone (export a backup first if unsure).`)) return;
  let added = 0, merged = 0;
  const fillEmpty = (target, src, overwrite) => { for (const [k, v] of Object.entries(src)) { if (v === "" || v == null || (Array.isArray(v) && !v.length)) continue; if (Array.isArray(target[k])) target[k] = [...new Set([...target[k], ...v])]; else if (overwrite || !target[k]) target[k] = v; } };
  for (const x of items) {
    const r = x.rec, isNew = x.status === "new" || x.dec === "new";
    if (st.type === "assets") {
      const a = { name: r.name, codes: strList(r.codes), generic: r.generic, brand: r.brand, aliases: strList(r.aliases), company: r.company, target: r.target, moa: r.moa, modality: r.modality, indication: r.indication || (p.indications[0] || {}).name || "", subIndication: r.subIndication, phase: r.phase, combos: strList(r.combos), reference: r.reference || ref, partners: [], ta: p.therapyAreas[0] || "", focus: false, original: x.original, importedAt: when };
      if (isNew) { if (x.status === "review") a.reviewFlag = `Imported as new although similar to “${x.match}” – analyst decision`; p.assets.push(a); added++; }
      else { const t = p.assets.find(y => y.name === x.match); const extra = [a.name, ...a.codes, a.generic, a.brand, ...a.aliases].filter(n => n && normName(n) !== normName(t.name)); t.aliases = [...new Set([...(t.aliases || []), ...extra.filter(n => !assetNames(t).some(m => normName(m) === normName(n)))])]; const { name, original, ...rest } = a; fillEmpty(t, { ...rest, aliases: [] }, x.dec === "overwrite"); t.importHistory = [...(t.importHistory || []), { at: when, file: st.fileName, original: x.original, decision: x.dec }]; merged++; }
    } else if (st.type === "companies") {
      const c = { name: r.name, role: COMPANY_ROLES.find(z => z.toLowerCase() === String(r.role).toLowerCase()) || "Competitor", aliases: strList(r.aliases), previousNames: [], subsidiaries: strList(r.subsidiaries), partners: strList(r.partners), acquiredBy: r.acquiredBy, acquisitions: [], newsroom: r.newsroom, ir: r.ir, pipeline: "", original: x.original };
      if (isNew) { p.companies.push(c); added++; } else { const t = p.companies.find(y => y.name === x.match); if (normName(c.name) !== normName(t.name)) t.aliases = [...new Set([...t.aliases, c.name])]; const { name, original, ...rest } = c; fillEmpty(t, rest, x.dec === "overwrite"); merged++; }
    } else if (st.type === "keywords") { p.kw.push(newKw(r.term, r.group)); added++; }
    else if (st.type === "indications") { if (isNew) { p.indications.push({ name: r.name, ta: r.ta || p.therapyAreas[0] || "Oncology", parent: r.parent, synonyms: [], exclude: [], subtypes: strList(r.subtypes).map(s => ({ name: s, terms: [s] })) }); strList(r.synonyms).forEach(s => p.kw.push(newKw(s, "synonym"))); added++; } }
    else if (st.type === "trials") { p.trialIds = [...new Set([...(p.trialIds || []), x.key])]; added++; }
    else if (st.type === "websites") { p.sources.push({ id: "S-imp-" + Math.random().toString(36).slice(2, 8), name: r.name || new URL(x.key).hostname, url: x.key, method: /\.xml|rss|feed/i.test(x.key) ? "rss" : "html", type: /second/i.test(r.type) ? "Secondary" : "Primary", cat: SOURCE_CATS.find(c => c[1].toLowerCase().includes(String(r.cat || "").toLowerCase()) && r.cat)?.[0] || "Company", company: "", enabled: true, frequencyHours: p.frequencyHours || 6, scope: new URL(x.key).pathname.length > 1 ? "page" : "domain" }); added++; }
  }
  migrateProfile(p); p.updated = when; p.importLog = [...(p.importLog || []), { at: when, file: st.fileName, type: st.type, added, merged }];
  await db.put("profiles", p); S.profiles[S.profiles.findIndex(x => x.id === p.id)] = p;
  if (S.impEditorBackup && S.impEditorBackup.id === p.id) S.impEditorBackup = structuredClone(p);
  await rebuild();
  const msg = `${added} added, ${merged} merged into “${p.name}”. ${st.type === "trials" ? "Trial records are fetched on the next “Run now”." : st.type === "websites" ? "Save the collector configuration so the collector picks them up." : ""}`;
  st.done = msg;
  if ($("#imDone")) { $("#imDone").innerHTML = `<span class="pill v-ok">Imported</span> ${esc(msg)}`; $("#imDo").disabled = true; }
}
