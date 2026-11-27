/* =====================================================================
   PHARMA CI MONITOR — dashboard (v2). Runs from local files.
   ===================================================================== */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uniq = a => [...new Set(a.filter(x => x && x !== "Not reported"))].sort((a, b) => String(a).localeCompare(String(b)));
/* plain-language labels for internal states (the stored values stay the same) */
const BAND_T = { High: "Emailed at once – e.g. a regulatory decision, pivotal readout, safety action, trial stopped, major deal or pivotal timeline shift",
  Medium: "Dashboard feed only (not emailed) – e.g. regulatory milestone, early-phase data, trial registry change, guideline update, earnings, smaller deal", Low: "Dashboard feed only (not emailed) – publications, company news, preclinical, biosimilars", None: "" };
const VER_L = { "Primary confirmed": "Confirmed", "Secondary only": "Press only", "Conflicting": "Sources disagree", "Unverified": "Unverified" };
const VER_T = { "Primary confirmed": "Confirmed by an official source: the company, a regulator or the trial registry",
  "Secondary only": "Reported only by trade press or news sites – not yet confirmed by an official source", "Conflicting": "Sources report different facts – check before use", "Unverified": "No source has confirmed this yet" };
const NOV_L = { "New": "New", "Update": "Updated", "Previously reported": "Seen before", "Baseline observation": "First check", "Old item (first seen late)": "Older item" };
const NOV_T = { "New": "First detected in the last 24 hours", "Update": "Seen before; new sources or details added in the last 24 hours", "Previously reported": "Already known from an earlier report",
  "Baseline observation": "Recorded on the first check of this source – nothing to compare with yet", "Old item (first seen late)": "Published a while ago; only picked up now" };
const REL_L = { "Mention only": "Passing mention", "Asset news – other indication": "Drug news – other indication", "Relevant": "Relevant", "Irrelevant": "Not relevant" };
const relLabel = r => REL_L[r] || r;
const pill = b => `<span class="pill p-${b}" title="${esc(BAND_T[b] || "")}">${b === "None" ? "No change" : b}</span>`;
const verPill = v => `<span class="pill ${v === "Primary confirmed" ? "v-ok" : v === "Conflicting" ? "v-bad" : "v-warn"}" title="${esc(VER_T[v] || "")}">${esc(VER_L[v] || v)}</span>`;
const novPill = n => `<span class="pill ${n === "New" ? "n-New" : n === "Update" ? "n-Update" : "n-prev"}" title="${esc(NOV_T[n] || "")}">${esc(NOV_L[n] || n)}</span>`;
const ent = (type, name) => name ? `<span class="ent" data-ent="${type}" data-name="${esc(name)}">${esc(name)}</span>` : "";
const VER_STATES = ["Primary confirmed", "Secondary only", "Conflicting", "Unverified"];
const NOVELTY = ["New", "Update", "Previously reported", "Baseline observation", "Old item (first seen late)"];

const S = { profiles: [], pid: "all", cfg: null, events: [], trials: [], snaps: {}, labels: [], notes: {}, disc: { companies: [], assets: [] }, collector: null, runs: [],
  section: "news", page: null, drawer: null, editor: null, edStep: 0,
  f: { date: "30", company: "", asset: "", subtype: "", phase: "", etype: "", band: "", stype: "", novelty: "", ver: "", rev: "", q: "", showAll: false, ta: "", sort: "date", kw: "", src: "", cat: "" } };

/* navigation structure: see NAV in js/pages.js */

/* account menu (database mode): who you are, your role, the indications you can open and how, sign out */
function accountMenu(ini) {
  const old = document.querySelector(".acctpop"); if (old) { old.remove(); return; }
  const u = window.CI_USER || {}, admin = u.role === "admin";
  const LV = { owner: "Owner", editor: "Editor", viewer: "Viewer" };
  const inds = (S.profiles || []).map(p => ({ p, a: admin ? "admin" : (window.cloudAccess ? window.cloudAccess(p.id, p) : "owner") })).filter(x => x.a)
    .sort((x, y) => (x.p.kind === "global" ? -1 : y.p.kind === "global" ? 1 : x.p.name.localeCompare(y.p.name)));
  const pop = document.createElement("div"); pop.className = "acctpop"; pop.setAttribute("role", "dialog"); pop.setAttribute("aria-label", "Your account");
  pop.innerHTML = `<div class="ahead"><span class="av">${esc(ini)}</span><div><b>${esc(u.name || u.email || "")}</b><div class="small muted">${esc(u.email || "")}</div></div>
      <span class="pill ${admin ? "acc-admin" : "acc-viewer"}" style="margin-left:auto">${admin ? "Admin" : "Analyst"}</span></div>
    <div class="small muted" style="margin-top:10px">${admin ? "Admins see and change every indication, share any of them and manage who may sign in." : "You see only the indications shared with you."}</div>
    <h4>Your indications (${inds.length})</h4>
    ${inds.length ? inds.map(({ p, a }) => `<div class="arow"><span>${esc(p.name)}</span><span class="pill acc-${a}">${a === "admin" ? "Admin" : LV[a]}</span></div>`).join("") : '<div class="small muted">None shared with you yet.</div>'}
    <h4>Types of access</h4>
    <div class="alegend"><b>Viewer</b> – sees the indication, its news and alerts<br><b>Editor</b> – can also change its settings and pause it<br><b>Owner</b> – can also share it and delete it<br><b>Admin</b> – everything, on every indication</div>
    <div class="afoot">${admin ? '<a class="btn ghost" href="#/settings/people" id="acPeople" style="margin-right:auto">Manage people</a>' : ""}<button class="btn" id="signOut">Sign out</button></div>`;
  document.body.appendChild(pop);
  const r = $("#acctBtn").getBoundingClientRect();
  pop.style.top = (r.bottom + 8) + "px"; pop.style.left = Math.max(16, Math.min(r.right - pop.offsetWidth, innerWidth - pop.offsetWidth - 16)) + "px";
  pop.querySelector("#signOut").onclick = () => window.cloudSignOut();
  const ap = pop.querySelector("#acPeople"); if (ap) ap.onclick = () => pop.remove();
  const close = e => { if (e.type === "keydown" ? e.key === "Escape" : !pop.contains(e.target)) { pop.remove(); document.removeEventListener("click", close); document.removeEventListener("keydown", close); } };
  setTimeout(() => { document.addEventListener("click", close); document.addEventListener("keydown", close); });
}

/* ================= boot ================= */
async function boot() {
  // database mode (config/supabase.js): sign in first; stop here until signed in and invited
  if (window.cloudAuthGate && !(await window.cloudAuthGate())) return;
  if (window.CI_USER) {   // who is signed in, and a way out
    const u = window.CI_USER, ini = (u.name || u.email || "?").split(/[\s._-]+/).map(x => x[0]).join("").slice(0, 2).toUpperCase();
    $("#tourBtn").insertAdjacentHTML("beforebegin", `<button type="button" class="who" id="acctBtn" title="Your account" aria-haspopup="dialog"><span class="av">${esc(ini)}</span><span class="nm"><b>${esc(u.name || u.email)}</b></span></button>`);
    $("#acctBtn").onclick = e => { e.stopPropagation(); accountMenu(ini); };
  }
  // shared database: the server collects on a schedule, so the manual collection buttons are not needed
  if (db.cloud) ["#runCollector", "#runNow"].forEach(s => { const b = $(s); if (b) b.style.display = "none"; });
  await db.open();
  // shared database: each person sees only the indications shared with them (enforced by the database);
  // only admins create the starter indications, and upgrades are saved only where the person may edit
  const canEdit = p => !db.cloud || ["owner", "editor"].includes(window.cloudAccess(p.id, p));
  const seeder = !db.cloud || (window.CI_USER && window.CI_USER.role === "admin");
  S.profiles = await db.all("profiles");
  if (!S.profiles.length) {
    if (!seeder) { $("#main").innerHTML = `<h2>No indications shared with you yet</h2><p class="lead">You are signed in as ${esc(window.CI_USER.email)}. Ask an admin or the owner of an indication to share it with you (Monitoring Setup › the indication's ⋯ menu › Share), then reload this page.</p>`; return; }
    const p = seedProfile(); await db.put("profiles", p); S.profiles = [p]; S.pid = p.id; await db.setMeta("migr-sclc-companies", true);
  }
  // upgrade profiles saved by earlier versions (adds new fields; nothing is removed)
  const addCos = !(await db.getMeta("migr-sclc-companies", false));
  for (const p of S.profiles) { const before = JSON.stringify(p); migrateProfile(p); if (addCos && p.id === "P-sclc") addSclcCompanies(p); if (canEdit(p) && JSON.stringify(p) !== before) await db.put("profiles", p); }
  if (addCos && seeder) await db.setMeta("migr-sclc-companies", true);
  if (!S.profiles.some(p => p.kind === "global") && seeder) { const g = seedGlobalProfile(); await db.put("profiles", g); S.profiles.unshift(g); }
  // one-time: a second indication profile (NSCLC) so the app is indication-wise out of the box
  if (seeder && !(await db.getMeta("seed-nsclc", false))) {
    if (!S.profiles.some(p => p.id === "P-nsclc" || /non-small/i.test(p.name))) { const n = migrateProfile(seedNsclcProfile()); await db.put("profiles", n); S.profiles.push(n); }
    await db.setMeta("seed-nsclc", true);
  }
  S.profiles.sort((a, b) => (a.kind === "global" ? -1 : b.kind === "global" ? 1 : a.name.localeCompare(b.name)));
  applyEventCustomisation(null);   // built-in categories and priority rules
  S.app = Object.assign({ defaultDate: "30", defaultScope: "", autoRun: true, collapsed: false }, await db.getMeta("appSettings", {}));
  // one-time move to the new default look (Intelligence 360° style); a theme picked afterwards in Settings is kept
  if (!S.app.cleanLook) { S.app.theme = "clean"; S.app.cleanLook = true; await db.setMeta("appSettings", S.app); }
  applyTheme(S.app.theme);
  S.pid = S.app.defaultScope || await db.getMeta("activeProfile", S.profiles[0].id);
  S.f.date = S.app.defaultDate || "30"; if (S.f.date === "custom") Object.assign(S.f, { from: S.app.defaultFrom || "", to: S.app.defaultTo || "" });   // a saved custom range opens as it was set
  S.cfg = structuredClone(DEFAULT_SCORING);
  S.views = await db.all("views");
  S.sumTpl = await db.getMeta("summaryTemplates", {});
  S.extTrials = await db.getMeta("extTrials", []);
  await loadAreas();   // the user's own summary, tier map, rules and thresholds (empty = team default)
  S.sumFormats = await db.getMeta("summaryFormats", { list: [], active: "default" });
  if (!(S.app.email || {}).since) { S.app.email = { ...(S.app.email || {}), since: new Date().toISOString() }; await db.setMeta("appSettings", S.app); }   // email only alerts raised from now on
  S.welcomed = await db.getMeta("welcomed", false);
  await syncSentLog(); startMailWatch();
  await importCollected();
  try { await autoImportRegistries(); } catch (e) { console.warn("registry files", e); }   // data/registry/*.csv|xlsx|xml
  await rebuild(); render();
  const last = await db.getMeta("lastBrowserRun", null);
  // each profile follows its own monitoring frequency
  const due = [];
  for (const p of S.profiles.filter(p => p.active)) { const lr = await db.getMeta("lastRun-" + p.id, last); if (!lr || Date.now() - new Date(lr) > (p.frequencyHours || 12) * 3600000) due.push(p); }
  if (due.length && S.app.autoRun !== false && !db.cloud) runNow(due);   // with the shared database the server collects; opening only shows
}

async function runNow(only) {
  if (!Array.isArray(only)) only = null;
  const pr = $("#progress"); pr.style.display = "block";
  // first ever collection: a full loading screen instead of an empty page
  const first = !(S.rawList || []).length && !(S.trials || []).length;
  const say = m => { pr.textContent = m; const lm = $("#loadMsg"); if (lm) lm.textContent = m; };
  if (first) $("#main").innerHTML = loadingCard("Starting…");
  try {
    say("Importing local collector output…"); await importCollected();
    try { await autoImportRegistries(); } catch { /* no folder permission yet */ }
    await runBrowserCollection(only || S.profiles.filter(p => p.active), say); // paused profiles are not collected
    pr.textContent = "Analysing…"; await rebuild(); render();
  } catch (e) { alert("Collection error: " + e.message); }
  pr.style.display = "none";
}

async function rebuild() {
  const [raws, trials, snaps, labels, notes, runs] = await Promise.all([db.all("raw"), db.all("trials"), db.all("snapshots"), db.all("labels"), db.all("notes"), db.all("runs")]);
  S.trials = trials; S.labels = labels; S.runs = runs.slice(-60).reverse();
  S.snaps = {}; snaps.forEach(s => (S.snaps[s.nctId] = S.snaps[s.nctId] || []).push(s));
  S.notes = Object.fromEntries(notes.map(n => [n.eventId, n]));
  S.collector = await db.getMeta("collector", null);
  S.serverRun = db.cloud ? await db.getMeta("serverRun", null) : null;
  const byNct = Object.fromEntries(trials.map(t => [t.nctId, t]));
  S.events = []; S.discByProfile = {};
  const indProfiles = S.profiles.filter(p => p.kind !== "global" && inScope(p));
  for (const p of [...indProfiles, ...S.profiles.filter(p => p.kind === "global")]) {
    let evs;
    if (p.kind === "global") {
      // Global = its own scan of every stored article + all registry/label events of the indication profiles (referenced, not copied as new records)
      const own = buildNewsEvents(raws, p, S.cfg, byNct, S.notes, S.profiles);
      const reg = [...new Map(S.events.filter(e => e.kind !== "News" && !e.untracked).map(e => [e.id, { ...e, profileId: p.id, viaProfile: e.profileName }])).values()];
      const regIds = new Set(reg.map(e => e.id));
      evs = [...own, ...reg, ...buildExtTrialEvents(p, S.cfg, S.notes).filter(e => !regIds.has(e.id))];
    } else evs = [...buildNewsEvents(raws, p, S.cfg, byNct, S.notes, S.profiles), ...buildTrialEvents(trials, S.snaps, p, S.cfg, S.notes), ...buildLabelEvents(labels, p, S.cfg, S.notes), ...buildExtTrialEvents(p, S.cfg, S.notes)];
    evs = evs.filter(e => !e.untracked);   // categories switched off in the profile's event settings
    evs.forEach(e => {
      e.profileName = e.viaProfile ? `${p.name} (from ${e.viaProfile})` : p.name;
      // High items alert immediately (bell + email); Medium and Low stay in the feed (no digest emails)
    });
    S.events.push(...evs);
    S.discByProfile[p.id] = discover(trials, evs, p);
  }
  S.raws = raws.length; S.rawList = raws;
  S.earnings = await db.all("earnings");
  // alert history: every event that qualifies for an alert is logged once (first time it qualified)
  const known = new Map((await db.all("alerts")).map(a => [a.eventId, a]));
  const isUpd = e => e.docUpdated && e.updatePriority && RANK[e.updatePriority] >= RANK.High && known.has(e.id) && known.get(e.id).updateKey !== e.updateKey;
  const fresh = S.events.filter(e => /Immediate alert|alert batched/.test(e.route) && (!known.has(e.id) || isUpd(e)))
    .map(e => ({ eventId: e.id, profileId: e.profileId, band: e.band, headline: (e.docUpdated && known.has(e.id) ? "Updated: " : "") + e.headline, eventLabel: e.eventLabel, route: e.route, at: new Date().toISOString(), channel: "Email draft (review mode)", status: "Draft – not sent", updateKey: e.updateKey || "" }));
  if (fresh.length) await db.putMany("alerts", fresh);
  S.alerts = (await db.all("alerts")).sort((a, b) => (a.at < b.at ? 1 : -1));
  try { await queueEmails(fresh); } catch (e) { console.warn("email queue", e); }
}

/* ================= scope & filters ================= */
/* Monitoring scope: "P-global" = Global Monitoring, "all" = all indication profiles, or one profile id */
const inScope = p => !p.archived && !p.draft;   // drafts and archived profiles are not monitored
const activeProfiles = () => S.pid === "all" ? S.profiles.filter(p => p.kind !== "global" && inScope(p)) : S.profiles.filter(p => p.id === S.pid);
function scopeEvents() {
  if (S.pid !== "all") return S.events.filter(e => e.profileId === S.pid);
  // all indication profiles: one row per event even if several profiles reference the same article
  const m = new Map();
  for (const e of S.events) { if (e.profileId === "P-global") continue; const x = m.get(e.id); if (x) { if (!x.profileName.includes(e.profileName)) x.profileName += ", " + e.profileName; } else m.set(e.id, { ...e }); }
  return [...m.values()];
}
const scopeOptions = sel => [`<option value="P-global" ${sel === "P-global" ? "selected" : ""}>Global Monitoring – everything relevant, all areas</option>`, `<option value="all" ${sel === "all" ? "selected" : ""}>All indication profiles – your profiles combined</option>`, ...S.profiles.filter(p => p.kind !== "global" && inScope(p)).map(p => `<option value="${p.id}" ${p.id === sel ? "selected" : ""}>${esc(p.name)}${p.active ? "" : " (paused)"}</option>`)].join("");
/* company, drug and trial pages: Global Monitoring keeps no watchlist or trials of its own, so it uses every
   active indication profile's (plus anything added to Global itself) */
const intelProfiles = () => S.pid === "P-global" ? S.profiles.filter(p => p.kind === "global" || (inScope(p) && p.kind !== "global")) : activeProfiles();
/* one row per name; when merging, the profile names are combined */
const byName = (list, mergeProfiles) => [...list.reduce((m, x) => { const k = String(x.name || "").toLowerCase(); if (!k) return m;
  if (m.has(k)) { if (mergeProfiles && x.profile && !m.get(k).profile.split(", ").includes(x.profile)) m.get(k).profile += ", " + x.profile; } else m.set(k, { ...x }); return m; }, new Map()).values()];
const scopeKeywords = () => uniq(activeProfiles().map(p => profileView(p, S.profiles)).flatMap(p => [...(p.kw || []).filter(k => k.enabled && k.group !== "exclusion").map(k => k.term), ...p.assets.map(a => a.name), ...p.companies.map(c => c.name), ...(p.keywords.boolean || []).map(b => b.name)]));
const evDate = e => e.published || e.firstSeen;
function applyFilters(list, opt = {}) {
  // opt.ignore: filter keys a page does not use (e.g. ["date"] where the page has its own period)
  const f = opt.ignore ? { ...S.f, ...Object.fromEntries(opt.ignore.map(k => [k, k === "date" ? "all" : k === "sort" ? "date" : ""])) } : S.f, q = f.q.trim().toLowerCase(), { since, until } = periodRange(f), custom = f.date === "custom";
  return list.filter(e => (f.showAll || opt.keepAll || e.relevance === "Relevant") && !e.dismissed && e.verification === "Primary confirmed" &&
    // a custom range is about when it happened (the event date); the rolling periods also keep anything first seen recently
    (custom ? ((!since || +new Date(evDate(e)) >= since) && (!until || +new Date(evDate(e)) <= until))
            : (!since || new Date(evDate(e)) >= since || new Date(e.firstSeen) >= since)) &&
    (!f.company || e.companies.includes(f.company)) && (!f.asset || e.assets.includes(f.asset) || e.trackedAssets.includes(f.asset)) &&
    (!f.subtype || e.subtypes.includes(f.subtype)) && phaseMatch(f.phase, e.phase, e.eventType) && (!f.etype || e.eventType === f.etype) &&
    (!f.band || e.band === (f.band === "Critical & High" ? "High" : f.band)) && (!f.stype || e.sources.some(s => s.type === f.stype) && (f.stype !== "Secondary" || e.verification === "Secondary only")) &&
    (!f.novelty || e.novelty === f.novelty) && (!f.ver || e.verification === f.ver) && (!f.rev || (f.rev === "Saved" ? noteOf(e).saved : f.rev === "Reviewed" ? isReviewed(e) : !isReviewed(e))) && (!f.ta || (e.ta || "").includes(f.ta)) &&
    (!f.cat || (f.cat === "Trials" ? e.kind === "Registry" : e.category === f.cat && e.kind !== "Registry")) && (!f.kw || (e.matched || []).some(m => m.term.toLowerCase() === f.kw.toLowerCase())) && (!f.src || e.sources.some(s => s.name.includes(f.src))) &&
    (!q || [e.headline, e.companies.join(" "), e.assets.join(" "), e.trialIds.join(" "), e.text || "", e.targets.join(" ")].join(" ").toLowerCase().includes(q)))
    .sort(f.sort === "priority" ? (a, b) => RANK[b.band] - RANK[a.band] || new Date(evDate(b)) - new Date(evDate(a))
      : f.sort === "relevance" ? (a, b) => (b.relScore || 0) - (a.relScore || 0) || RANK[b.band] - RANK[a.band]
      : (a, b) => new Date(evDate(b)) - new Date(evDate(a)));
}
/* shared filters applied to ClinicalTrials.gov records (trials have no priority, event type, keyword or source) */
function trialMatch(t, ps = activeProfiles()) {
  const f = S.f, r = t.current;
  if (f.phase && !phaseMatch(f.phase, r.phase)) return false;
  if (f.company) { const c = S.profiles.flatMap(p => p.companies).find(x => x.name === f.company), names = c ? companyNames(c) : [f.company];
    if (!names.some(n => [r.sponsor, ...r.collaborators].some(x => x.toLowerCase().includes(n.toLowerCase())))) return false; }
  if (f.asset) { const a = S.profiles.flatMap(p => p.assets).find(x => x.name === f.asset), names = a ? assetNames(a) : [f.asset];
    if (!names.some(n => hasTerm([...r.interventions, ...r.interventionAliases, r.title].join(" | "), n))) return false; }
  if (f.subtype && !ps.some(p => subtypesOf(r, p).includes(f.subtype))) return false;
  return true;
}
/* one line under the shared filter bar saying which filters a page uses ("" removes it) */
function filterNote(txt) {
  const g = $("#gfilter"); if (!g) return; const host = g.querySelector(".fbar") || g; let n = g.querySelector(".fnote");
  if (!txt) { if (n) n.remove(); return; }
  if (!n) { n = document.createElement("span"); n.className = "fnote"; const v = host.querySelector(".fviews"); v ? host.insertBefore(n, v) : host.appendChild(n); }
  n.innerHTML = IC.info; n.dataset.tip = "How filters apply on this page: " + txt;
}
const TRIAL_NOTE = "company (lead sponsor or collaborator), asset, phase and sub-indication apply to trials. Date, priority, event type, keyword and source don't apply to trial records.";
const opts = (arr, sel, all = "All") => [`<option value="">${all}</option>`, ...arr.map(a => `<option ${a === sel ? "selected" : ""} value="${esc(a)}">${esc(a)}</option>`)].join("");
/* one filter control: a small caption (what it is) above the chosen value (what is selected) */
/* the Period filter as a time range: { since, until } in ms (0 / null = open); f.date "custom" uses f.from / f.to (YYYY-MM-DD, whole days) */
const isoDay = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
function periodRange(f = S.f) {
  if (f.date === "all") return { since: 0, until: null };
  if (f.date === "custom") {
    const a = f.from ? new Date(f.from + "T00:00:00") : null, b = f.to ? new Date(f.to + "T23:59:59.999") : null;
    return { since: a && !isNaN(a) ? +a : 0, until: b && !isNaN(b) ? +b : null };
  }
  return { since: Date.now() - (+f.date || 30) * 86400000, until: null };
}
const dayLabel = s => s ? new Date(s + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
const customLabel = (f = S.f) => f.from && f.to ? `${dayLabel(f.from)} – ${dayLabel(f.to)}` : f.from ? `From ${dayLabel(f.from)}` : f.to ? `Until ${dayLabel(f.to)}` : "Custom range";
const fc = (key, cap, on, options) => `<label class="fc ${on ? "on" : ""}"><span class="fcap">${cap}</span><select data-f="${key}" aria-label="${cap}">${options}</select></label>`;
function filterBar() {
  // source, source type, sort order and "include mention-only" were removed from the bar: keep them neutral
  // (a saved view or older state could still carry them and would otherwise filter invisibly)
  Object.assign(S.f, { src: "", stype: "", sort: "date", showAll: false, ta: "", ver: "", rev: "", novelty: "" });   // filters no longer offered in the bar
  const ev = scopeEvents(), f = S.f;
  const views = (S.views || []).filter(v => v.profileId === S.pid);
  // every filter is always visible; filters that are set turn into blue pills and are listed as removable chips below
  const DATE_L = { "1": "Last 24 h", "7": "Last 7 days", "30": "Last 30 days", "90": "Last 90 days", "365": "Last 12 months", all: "All history" };
  const CHIP = [["date", f.date === "custom" ? customLabel(f) : f.date !== "30" ? DATE_L[f.date] : ""], ["band", f.band && f.band + " priority"], ["company", f.company], ["asset", f.asset],
    ["etype", f.etype && ((EVENT_TYPES[f.etype] || {}).label || f.etype)], ["kw", f.kw && `Keyword: ${f.kw}`], ["subtype", f.subtype], ["phase", f.phase]].filter(([, l]) => l);
  const summary = CHIP.length ? `<span class="fsum-l">Showing</span>${CHIP.map(([k, l]) => `<span class="fchip">${esc(l)}<button data-fx="${k}" title="Remove this filter">×</button></span>`).join("")}<button class="flink" id="clearF">Clear all</button>` : "";
  // the four everyday filters are always shown; the rest (and presets) sit behind "More filters",
  // which opens by itself when one of them is in use so a set filter is never hidden
  const moreSet = [f.etype, f.kw, f.subtype, f.phase].filter(Boolean).length, more = S.moreF || moreSet > 0;
  return `<div class="fbar noprint">
    <div class="fgrid">
    ${fc("date", "Period", f.date !== "30", [["1", "Last 24 h"], ["7", "Last 7 days"], ["30", "Last 30 days"], ["90", "Last 90 days"], ["365", "Last 12 months"], ["all", "All history"], ["custom", "Custom range…"]].map(([v, l]) => `<option value="${v}" ${f.date === v ? "selected" : ""}>${l}</option>`).join(""))}
    ${f.date === "custom" ? `<span class="fc on frange"><span class="fcap">From</span><input type="date" data-f="from" value="${esc(f.from || "")}" max="${esc(f.to || isoDay(Date.now()))}" aria-label="From date"><span class="fcap">to</span><input type="date" data-f="to" value="${esc(f.to || "")}" min="${esc(f.from || "")}" max="${esc(isoDay(Date.now()))}" aria-label="To date"></span>` : ""}
    ${fc("band", "Priority", f.band, opts(BANDS, f.band, "All"))}
    ${fc("company", "Company", f.company, opts(uniq(ev.flatMap(e => e.companies)), f.company, "All"))}
    ${fc("asset", "Drug", f.asset, opts(uniq(ev.flatMap(e => e.trackedAssets.concat(e.assets))), f.asset, "All"))}
    ${more ? `${fc("etype", "Event type", f.etype, opts(uniq(ev.map(e => e.eventType)), f.etype, "All").replace(/>([a-z_]+)</g, (m, k) => ">" + esc((EVENT_TYPES[k] || {}).label || k) + "<"))}
    ${fc("kw", "Keyword", f.kw, opts(scopeKeywords(), f.kw, "All"))}
    ${fc("subtype", "Subtype", f.subtype, opts(uniq(activeProfiles().flatMap(p => p.indications.flatMap(i => i.subtypes.map(s => s.name)))), f.subtype, "All"))}
    ${fc("phase", "Phase", f.phase, opts(PHASE_OPTS, f.phase, "All"))}
    <span class="fviews" title="Save the current filters as a preset and reuse them later"><label class="fc fcp"><span class="fcap">Preset</span><select id="viewSel" title="Filter presets">${opts(views.map(v => v.name), S.curView || "", views.length ? `None (${views.length} saved)` : "None")}</select></label>${S.curView ? `<button id="delView" class="vdel" title="Delete the preset “${esc(S.curView)}”">${IC.trash}</button>` : ""}<button id="saveView" title="Save the current filters as a preset">${IC.bookmark}</button></span>` : ""}
    </div>
    <button class="fmore ${more ? "on" : ""}" id="moreF" ${moreSet ? "disabled title=\"Clear the extra filters to hide them\"" : ""}>${more ? "Fewer filters" : "More filters"}${moreSet ? ` · ${moreSet}` : ""}</button>
  </div>
  ${summary ? `<div class="fsum noprint">${summary}</div>` : ""}`;
}
function bindFilterBar(rerender) {
  $("#scopeSel") && ($("#scopeSel").onchange = async e => { S.pid = e.target.value; S.f.kw = ""; S.f.src = ""; await db.setMeta("activeProfile", S.pid); render(); });
  $$("[data-f]").forEach(el => el.onchange = () => { S.f[el.dataset.f] = el.type === "checkbox" ? el.checked : el.value;
    // choosing Custom range starts from the last 30 days, so the list never goes empty while picking dates
    if (el.dataset.f === "date" && el.value === "custom" && !S.f.from && !S.f.to) { S.f.from = isoDay(Date.now() - 29 * 86400000); S.f.to = isoDay(Date.now()); }
    if (S.f.from && S.f.to && S.f.from > S.f.to) [S.f.from, S.f.to] = [S.f.to, S.f.from];   // dates picked the wrong way round
    S.curView = null; rerender(); });
  $$("[data-fx]").forEach(b => b.onclick = () => { const k = b.dataset.fx; S.f[k] = k === "date" ? "30" : ""; S.curView = null; rerender(); });
  $("#moreF") && ($("#moreF").onclick = () => { S.moreF = !S.moreF; rerender(); });
  $("#delView") && ($("#delView").onclick = async () => { const v = S.views.find(x => x.name === S.curView && x.profileId === S.pid); if (!v || !confirm(`Delete the filter preset “${v.name}”? The current filters stay as they are.`)) return; await db.del("views", v.id); S.views = S.views.filter(x => x.id !== v.id); S.curView = null; rerender(); });
  $("#clearF") && ($("#clearF").onclick = () => { S.curView = null; S.f = { date: "30", company: "", asset: "", subtype: "", phase: "", etype: "", band: "", stype: "", novelty: "", ver: "", rev: "", q: "", showAll: false, ta: "", sort: "date", kw: "", src: "", cat: "" }; $("#gsearch").value = ""; rerender(); });
  $("#saveView") && ($("#saveView").onclick = async () => { const name = prompt("Name for this filter preset:"); if (!name) return; const v = { id: "V-" + Date.now(), profileId: S.pid, name, filters: { ...S.f } }; await db.put("views", v); S.views.push(v); rerender(); });
  $("#viewSel") && ($("#viewSel").onchange = e => { const v = S.views.find(v => v.name === e.target.value && v.profileId === S.pid); if (v) { S.f = { ...v.filters }; S.curView = v.name; rerender(); } });
}

/* ================= shell (navigation lives in js/pages.js) ================= */
/* page descriptions move into an ⓘ beside the title (hover to read) – keeps pages light */
function compactLeads() {
  return;   // the page description now shows as a subtitle under the title (design layer, css/ui.css), as in Intelligence 360°
  $$("#main h2").forEach(h => { const p = h.nextElementSibling; if (!p || !p.classList.contains("lead") || h.querySelector(".hinfo")) return;
    const t = p.textContent.trim(); if (!t) return; h.insertAdjacentHTML("beforeend", ` <span class="hinfo" data-tip="${esc(t)}">${IC.info}</span>`); p.remove(); });
}
function render() {
  // a Move / Mute button in a High alert email: run it once the data is loaded
  const ent = (parseRoute().ent || "");
  if (/^act=/.test(ent) && (S.events || []).length && window.__emailAct !== ent && typeof emailAction === "function") { window.__emailAct = ent; setTimeout(() => emailAction(ent).then(() => render()), 60); }
  if (S.pid !== "all" && !S.profiles.some(p => p.id === S.pid && inScope(p))) S.pid = "P-global";
  $("#profileSel").innerHTML = scopeOptions(S.pid);
  $("#profileSel").value = S.pid;
  const lastB = S.runs[0], col = S.collector;
  const ch = collectorHealth();
  const sr = S.serverRun, srOld = sr && Date.now() - new Date(sr.at) > 7 * 3600000;
  if (db.cloud) $("#hstatus").innerHTML = `<a href="#/settings/general" class="hcol ${!sr || srOld ? "warn" : "ok"}" title="${sr ? `Collected and scored on the server every 3 hours. Last run: ${sr.feeds ? sr.feeds.items : 0} new news items, ${sr.newAlerts || 0} new alerts.` : "The server has not run yet – see supabase/README.md, step 7."}">Last update: ${sr ? fmtIST(sr.at) : "not yet"}${!sr || srOld ? " " + IC.warn : ""}</a>`;
  else $("#hstatus").innerHTML = `Last API update: ${lastB ? fmtIST(lastB.finished) : "not run yet"}<br><a href="#/settings/general" class="hcol ${ch.level}" title="${esc(ch.text)} – click for the setup guide">Last collector run: ${col ? fmtIST(col.generatedAt) : "never"}${ch.level === "ok" ? "" : " " + IC.warn}</a>`;
  const route = parseRoute();
  renderShell(route); updateBell();
  // one shared filter bar, frozen under the tabs on every data page (not on setup/settings pages)
  const showF = !["config", "settings", "pi360", "fih", "cti"].includes(route.sec) && !(route.sec === "news" && ["views", "search"].includes(route.tab));
  $("#gfilter").innerHTML = showF ? filterBar() : "";
  if (showF) bindFilterBar(render);
  // company / asset intelligence views: #/intel/companies/<name>, #/intel/assets/<name>
  S.page = route.sec === "intel" && route.ent && ["companies", "assets"].includes(route.tab) ? { type: route.tab === "companies" ? "company" : "asset", name: route.ent } : null;
  if (S.page) return S.page.type === "company" ? rCompany() : rAsset();
  const sec = ALL_SECTIONS.find(s => s.k === route.sec), tab = sec.tabs.find(t => t[0] === route.tab);
  tab[2]();
  compactLeads();
  if (S.drawer) openDrawer(S.drawer.type, S.drawer.id, true);
}
document.addEventListener("click", e => {
  const nav = e.target.closest("[data-sec]"); if (nav) { const r = LEGACY[nav.dataset.sec] || ["news", "latest"]; closeDrawer(); go(r[0], r[1]); return; }
  const en = e.target.closest("[data-ent]"); if (en) { e.stopPropagation(); closeDrawer(); go("pi360", "main", (en.dataset.ent === "company" ? "company:" : "asset:") + en.dataset.name); return; }   // company / drug names open in Intelligence 360°
  const row = e.target.closest("[data-ev]"); if (row && !e.target.closest("a,button,input,select,.ent")) { if (row.matches("table.evt tr.row")) toggleInline(row); else openDrawer("event", row.dataset.ev); return; }
  const tr = e.target.closest("[data-trial]"); if (tr && !e.target.closest("a,button")) { openDrawer("trial", tr.dataset.trial); return; }
  const sub = e.target.closest("[data-sub]"); if (sub) { const [k, v] = sub.dataset.sub.split(":"); S.sub = { ...(S.sub || {}), [k]: v }; render(); }
});
$("#profileSel").onchange = async e => { S.pid = e.target.value; S.f.kw = ""; S.f.src = ""; await db.setMeta("activeProfile", S.pid); if (parseRoute().ent) go(parseRoute().sec, parseRoute().tab); else render(); };
// universal search: news, companies, assets, trial IDs, earnings statements – results page under News & Alerts
let _gsT; $("#gsearch").oninput = e => { clearTimeout(_gsT); _gsT = setTimeout(() => { S.gq = e.target.value; const r = parseRoute(); if (r.sec === "news" && r.tab === "search") pSearch(); else go("news", "search"); }, 350); };
$("#gsearch").onkeydown = e => { if (e.key === "Enter") { clearTimeout(_gsT); S.gq = e.target.value; go("news", "search"); } };$("#runNow").onclick = runNow; $("#runCollector").onclick = requestCollectorRun;

/* ================= event table ================= */
function eventTable(list, opt = {}) {
  if (!list.length) return `<div class="card muted">No events match. ${S.f.date !== "all" ? "Try a longer date range or “All history”." : ""}</div>`;
  const wide = !!(S.app && S.app.wideTable);
  const cols = wide
    ? (opt.bd ? ["Priority", "Status", "Headline", "Company", "Drug", "Deal terms (as reported)", "Published", "Verification", "Source"] : ["Priority", "Status", "Headline", "Company", "Drug", "Sub-indication", "Phase", "Event type", "Event date", "Published", "Verification", "Source"])
    : (opt.bd ? ["Priority", "Headline", "Company", "Deal terms (as reported)", "Published", "Source"] : ["Priority", "Headline", "Company", "Event type", "Published", "Source"]);
  S.tableList = list;
  return `<div class="flex small muted" style="margin:0 0 6px">${list.length} events<span class="right noprint flex"><span id="selInfo"></span><a href="#" id="wideT">${wide ? "Show fewer columns" : "Show more columns"}</a></span></div>
  <div class="tablewrap"><table class="evt ${wide ? "wide" : ""}"><thead><tr><th class="sel-col noprint"><input type="checkbox" id="selAll" title="Select all shown"></th>${cols.map(c => `<th>${c}</th>`).join("")}</tr></thead><tbody>
  ${list.slice(0, opt.limit || 400).map(e => {
    const xp = crossProfiles(e), n = noteOf(e);
    const badges = [wide ? "" : novPill(e.novelty), !wide && e.verification !== "Primary confirmed" ? verPill(e.verification) : "",
      n.saved ? `<span class="tag tsaved">${IC.starFill} Saved</span>` : "", xp.length > 1 ? `<span class="tag" title="${esc(xp.join(", "))}" style="background:#efe7fb;color:#5b3a9c">${xp.length} indications</span>` : "",
      e.resultDirection && e.resultDirection !== "Not stated" ? `<span class="tag" style="color:${e.resultDirection === "Positive" ? "var(--ok)" : e.resultDirection === "Negative" ? "var(--high)" : "var(--med)"}">${e.resultDirection} result</span>` : "",
      e.relevance !== "Relevant" ? `<span class="tag">${esc(relLabel(e.relevance))}</span>` : "", e.override ? '<span class="tag" title="Priority changed by an analyst">Priority adjusted</span>' : "",
      ...e.tags.map(t => `<span class="tag">#${esc(t)}</span>`), e.comments.length ? `<span class="tag">${IC.comment} ${e.comments.length}</span>` : ""].join("");
    const assets = (e.trackedAssets.length ? e.trackedAssets : e.assets).slice(0, 3).map(a => ent("asset", a)).join(", ");
    // the source opens the original page in a new tab (the row itself still opens the details)
    const s0 = e.sources[0], sName = esc(s0.name.replace(/ \(via .*\)$/, "").slice(0, 32)), sUrl = /^https?:\/\//i.test(s0.url || "") ? s0.url : "";
    const src = `<td class="small">${sUrl ? `<a class="srclink" href="${esc(sUrl)}" target="_blank" rel="noopener" title="Open the source: ${esc(s0.title || s0.name)}">${sName}</a>` : sName}${e.sources.length > 1 ? ` <span class="muted">+${e.sources.length - 1}</span>` : ""}</td>`;
    const head = `<td class="hl"><b>${esc(e.headline)}</b>${badges ? `<div class="badges">${badges}</div>` : ""}${wide && (S.pid === "all" || S.pid !== e.profileId) ? `<div class="small muted">Profile: ${esc(e.profileName)}</div>` : ""}</td>`;
    const sel = `<td class="noprint"><input type="checkbox" data-selev="${esc(e.id)}" ${(S.selected || new Set()).has(e.id) ? "checked" : ""}></td>`;
    const cells = wide
      ? `${sel}<td>${pill(e.band)}</td><td>${novPill(e.novelty)}</td>${head}<td>${e.companies.slice(0, 2).map(c => ent("company", c)).join(", ")}</td><td>${assets}</td>${opt.bd ? `<td class="small">${esc(e.money.join(", ") || "Not reported")}</td>` : `<td class="small">${esc(e.subtypes.join(", "))}</td><td class="small">${esc(e.phase)}</td><td class="small">${esc(e.eventLabel)}</td><td class="small">${esc(e.eventDate)}</td>`}<td class="small">${fmtIST(e.published, true)}</td><td>${verPill(e.verification)}</td>${src}`
      : `${sel}<td>${pill(e.band)}</td>${head}<td class="small">${e.companies.slice(0, 2).map(c => ent("company", c)).join(", ") || '<span class="muted">—</span>'}</td>${opt.bd ? `<td class="small">${esc(e.money.join(", ") || "Not reported")}</td>` : `<td class="small">${esc(e.eventLabel)}</td>`}<td class="small" style="white-space:nowrap">${fmtIST(e.published, true) || "—"}</td>${src}`;
    return `<tr class="row ${S.drawer && S.drawer.id === e.id ? "sel" : ""}" data-ev="${esc(e.id)}">${cells}</tr>`;
  }).join("")}</tbody></table></div>
  <div class="flex noprint" style="margin-top:8px"><button class="btn sm" id="expXlsx">Export to Excel (.xlsx)</button><button class="btn sm" id="expCsv">Export CSV</button><button class="btn sm" onclick="window.print()">Print / PDF</button><span class="small muted" data-tip="Exports the selected rows, or all shown rows if none are selected. Exports always include every column.">${IC.info}</span></div>`;
}
function bindTable(list, name) {
  S.selected = S.selected || new Set();
  const pick = () => { const sel = list.filter(e => S.selected.has(e.id)); return sel.length ? sel : list; };
  const info = () => { const n = list.filter(e => S.selected.has(e.id)).length; if ($("#selInfo")) $("#selInfo").textContent = n ? `${n} selected` : ""; };
  $$("[data-selev]").forEach(c => c.onchange = () => { c.checked ? S.selected.add(c.dataset.selev) : S.selected.delete(c.dataset.selev); info(); });
  const all = $("#selAll"); if (all) all.onchange = () => { list.forEach(e => all.checked ? S.selected.add(e.id) : S.selected.delete(e.id)); $$("[data-selev]").forEach(c => (c.checked = all.checked)); info(); };
  const b = $("#expCsv"); if (b) b.onclick = () => exportEvents(pick(), name, "csv");
  const x = $("#expXlsx"); if (x) x.onclick = () => exportEvents(pick(), name, "xlsx");
  const w = $("#wideT"); if (w) w.onclick = async ev => { ev.preventDefault(); S.app.wideTable = !S.app.wideTable; await db.setMeta("appSettings", S.app); render(); };
  info();
}
const EXPORT_COLS = [["band", "Priority"], ["novelty", "New vs previously reported"], ["headline", "Headline"], ["companies", "Company"], ["assets", "Asset"], ["trialIds", "Trial ID"], ["ta", "Therapeutic area"], ["indication", "Indication"], ["subtypes", "Sub-indication"], ["stage", "Development stage"], ["category", "Event category"], ["eventLabel", "Event type"], ["resultDirection", "Result direction"], ["eventDate", "Event date"], ["published", "Publication date"], ["firstSeen", "First detected"], ["summaryText", "Summary (extract from source)"], ["keyDevelopment", "Key development"], ["whyItMatters", "Why it matters (rule-based interpretation)"], ["ciImplication", "CI implication (rule-based interpretation)"], ["reason", "Priority rationale"], ["verification", "Verification"], ["src0", "Official / lead source"], ["srcOther", "Other sources"]];
async function exportEvents(list, name, fmt = "csv") {
  const rows = list.map(e => ({ ...e, summaryText: (e.summary || []).join(" "), src0: e.sources[0].url, srcOther: e.sources.slice(1).map(s => s.url), assets: e.trackedAssets.length ? e.trackedAssets : e.assets }));
  const val = v => Array.isArray(v) ? v.join("; ") : v ?? "";
  if (fmt === "xlsx") {
    try {
      await loadScript("https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js");
      const ws = XLSX.utils.aoa_to_sheet([EXPORT_COLS.map(c => c[1]), ...rows.map(r => EXPORT_COLS.map(c => String(val(r[c[0]])).slice(0, 32000)))]);
      ws["!cols"] = EXPORT_COLS.map(c => ({ wch: /headline|summary|why|implication|rationale/i.test(c[1]) ? 60 : 18 }));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Intelligence"); XLSX.writeFile(wb, `${name}.xlsx`); return;
    } catch (e) { alert("Excel library could not load (needs internet). Exporting CSV instead, which also opens in Excel."); }
  }
  const cell = v => `"${String(val(v)).replace(/"/g, '""')}"`;
  download(`${name}.csv`, "﻿" + [EXPORT_COLS.map(c => c[1]).join(","), ...rows.map(r => EXPORT_COLS.map(c => cell(r[c[0]])).join(","))].join("\r\n"), "text/csv");
}
const _scripts = {};
function loadScript(src) { return _scripts[src] || (_scripts[src] = new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => { delete _scripts[src]; rej(new Error("load failed")); }; document.head.appendChild(s); })); }
function download(name, content, type) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([content], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }

function sectionPage(title, lead, pred, opt = {}) {
  const list = applyFilters(scopeEvents()).filter(pred);
  $("#main").innerHTML = `<h2>${title}</h2><p class="lead">${lead}</p>${opt.top || ""}${eventTable(list, opt)}`;
  bindTable(list, title.toLowerCase().replace(/\W+/g, "-"));
  if (opt.bind) opt.bind();
}

/* ================= sections ================= */
function bars(map, type) { const e = Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 10), max = Math.max(1, ...e.map(x => x[1])); return e.map(([k, v]) => `<div class="bar"><div class="n">${type ? ent(type, k) : esc(k)}</div><div class="t"><div class="f" style="width:${v / max * 100}%"></div></div><div class="c">${v}</div></div>`).join("") || '<div class="muted small">No data</div>'; }
const countBy = (arr, f) => arr.reduce((m, x) => { [].concat(f(x)).filter(Boolean).forEach(k => (m[k] = (m[k] || 0) + 1)); return m; }, {});

const catChips = () => `<div class="steps noprint" style="margin-bottom:8px">${[["", "All"], ["Clinical", "Clinical"], ["Regulatory", "Regulatory"], ["BD", "Deals"], ["Commercial", "Commercial"], ["Scientific", "Scientific"], ["Corporate", "Corporate"], ["Trials", "Trial updates"]].map(([k, l]) => `<button data-cat="${k}" class="${(S.f.cat || "") === k ? "active" : ""}" ${k === "Trials" ? 'title="Changes detected in ClinicalTrials.gov records: new trials, status changes, date or enrolment changes, results posted, terminations"' : ""}>${l}</button>`).join("")}</div>`;
const tierTabs = () => { const ev = applyFilters(scopeEvents(), { ignore: ["band"] });
  return `<div class="ttabs noprint">${[["", "All"], ...BANDS.map(b => [b, b])].map(([k, l]) => `<button data-tier="${k}" class="${(S.f.band || "") === k ? "active" : ""} ${k ? "t-" + k : ""}">${l} <span class="tcnt">${k ? ev.filter(e => e.band === k).length : ev.length}</span></button>`).join("")}</div>`; };
const rNews = () => sectionPage("Latest news", "All relevant news, regulatory updates and trial-registry changes. Duplicate reports are merged – the official source is listed first.", e => true, { bd: S.f.cat === "BD", top: tierTabs() + catChips(), bind: () => { $$("[data-cat]").forEach(b => b.onclick = () => { S.f.cat = b.dataset.cat; render(); }); $$("[data-tier]").forEach(b => b.onclick = () => { S.f.band = b.dataset.tier; S.curView = null; render(); }); } });

/* ---- companies & assets ---- */
function latestOf(ev, pred) { return ev.filter(pred).sort((a, b) => new Date(evDate(b)) - new Date(evDate(a)))[0]; }
const latestCell = e => e ? `<span class="ent" data-ev="${esc(e.id)}">${esc(e.headline.length > 90 ? e.headline.slice(0, 88) + "…" : e.headline)}</span><div class="small muted">${fmtIST(evDate(e), true)}</div>` : '<span class="muted">—</span>';
function rCompanies() {
  const ps = intelProfiles(), ev = applyFilters(scopeEvents(), { keepAll: true });
  const tracked = byName(ps.flatMap(p => p.companies.map(c => ({ ...c, profile: p.name }))), true);
  const disc = byName(ps.flatMap(p => ((S.discByProfile[p.id] || {}).companies || []).map(c => ({ ...c, profileId: p.id })))).filter(d => !tracked.some(t => t.name.toLowerCase() === d.name.toLowerCase()));
  const rows = tracked.map(c => { const names = companyNames(c).map(n => n.toLowerCase()), mine = ev.filter(x => x.companies.some(n => names.includes(n.toLowerCase())));
    return { c, n: mine.length, hi: mine.filter(x => RANK[x.band] >= 3).length, trials: S.trials.filter(t => names.some(n => t.current.sponsor.toLowerCase().includes(n.split(" ")[0]))).length, last: latestOf(mine, () => true) }; })
    .sort((a, b) => b.n - a.n || a.c.name.localeCompare(b.c.name));
  $("#main").innerHTML = `<h2>Companies</h2><p class="lead">Activity of the companies on your watchlist in the selected period. Click a company for its timeline, trials and sources. Newsroom URLs and other settings are in Monitoring Setup › Profiles.</p>
    <div class="tablewrap"><table class="evt"><thead><tr><th>Company</th><th>Developments</th><th>High</th><th>Trials</th><th>Latest development</th><th>Profile</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td><b>${ent("company", r.c.name)}</b></td><td>${r.n || '<span class="muted">0</span>'}</td><td>${r.hi ? `<span class="pill p-High">${r.hi}</span>` : '<span class="muted">0</span>'}</td><td>${r.trials || '<span class="muted">0</span>'}</td><td class="hl">${latestCell(r.last)}</td><td class="small muted">${esc(r.c.profile)}</td></tr>`).join("") || '<tr><td colspan="6" class="muted">No companies on the watchlist yet.</td></tr>'}</tbody></table></div>
    ${disc.length ? `<details class="card fold" style="margin-top:12px"><summary><b>Discovered sponsors</b> <span class="muted">· ${disc.length} companies running trials in this indication that you don't track yet</span></summary>
    <div class="tablewrap" style="max-height:340px;margin-top:10px"><table><tr><th>Company</th><th>Trials</th><th>Phases</th><th></th></tr>
    ${disc.slice(0, 80).map(c => `<tr><td>${ent("company", c.name)}</td><td>${c.trials}</td><td class="small">${esc(c.phases)}</td><td><button class="btn sm" data-addco="${esc(c.name)}" data-p="${c.profileId}">+ Add to watchlist</button></td></tr>`).join("")}</table></div></details>` : ""}`;
  $$("[data-addco]").forEach(b => b.onclick = async () => { const p = S.profiles.find(x => x.id === b.dataset.p); p.companies.push({ name: b.dataset.addco, aliases: [], newsroom: "" }); p.updated = new Date().toISOString(); await db.put("profiles", p); await rebuild(); render(); });
}
function rAssets() {
  const ps = intelProfiles(), ev = applyFilters(scopeEvents(), { keepAll: true });
  const tracked = byName(ps.flatMap(p => p.assets.map(a => ({ ...a, profile: p.name }))), true);
  const disc = byName(ps.flatMap(p => ((S.discByProfile[p.id] || {}).assets || []).map(a => ({ ...a, profileId: p.id })))).filter(d => !tracked.some(t => t.name.toLowerCase() === d.name.toLowerCase()));
  const rows = tracked.map(a => { const st = assetStatus(a), mine = ev.filter(x => x.trackedAssets.includes(a.name)); return { a, st, n: mine.length, hi: mine.filter(x => RANK[x.band] >= 3).length, last: latestOf(mine, () => true) }; })
    .sort((x, y) => PHASES.indexOf(y.st.top) - PHASES.indexOf(x.st.top) || y.n - x.n);
  $("#main").innerHTML = `<h2>Assets</h2><p class="lead">The drugs on your watchlist: highest development stage, activity in the selected period and the latest development. Click a drug for its timeline, trials and sources. Names, codes and targets are edited in Monitoring Setup › Profiles.</p>
    <div class="tablewrap"><table class="evt"><thead><tr><th>Drug</th><th>Company</th><th>Target</th><th>Highest stage</th><th>Developments</th><th>Active trials</th><th>Latest development</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td><b>${ent("asset", r.a.name)}</b>${r.a.focus ? ' <span class="tag">focus</span>' : ""}</td><td class="small">${ent("company", r.a.company) || '<span class="muted">—</span>'}</td><td class="small">${esc(r.a.target || "—")}</td>
      <td><span class="stage s${Math.max(0, PHASES.indexOf(r.st.top))}">${esc(r.st.top)}</span></td><td>${r.n || '<span class="muted">0</span>'}${r.hi ? ` <span class="pill p-High" title="High priority">${r.hi}</span>` : ""}</td><td>${r.st.active.length || '<span class="muted">0</span>'}</td><td class="hl">${latestCell(r.last)}</td></tr>`).join("") || '<tr><td colspan="7" class="muted">No drugs on the watchlist yet.</td></tr>'}</tbody></table></div>
    ${disc.length ? `<details class="card fold" style="margin-top:12px"><summary><b>Discovered drugs</b> <span class="muted">· ${disc.length} found in trials or news that you don't track yet</span></summary>
    <div class="tablewrap" style="max-height:360px;margin-top:10px"><table><tr><th>Drug / intervention</th><th>Sponsor</th><th>Trials</th><th>News</th><th>Phases</th><th></th></tr>
    ${disc.slice(0, 120).map(a => `<tr><td>${ent("asset", a.name)}</td><td class="small">${esc(a.sponsor)}</td><td>${a.trials}</td><td>${a.news}</td><td class="small">${esc(a.phases)}</td><td><button class="btn sm" data-addas="${esc(a.name)}" data-co="${esc(a.sponsor)}" data-p="${a.profileId}">+ Track</button></td></tr>`).join("")}</table></div></details>` : ""}`;
  $$("[data-addas]").forEach(b => b.onclick = async () => { const p = S.profiles.find(x => x.id === b.dataset.p); p.assets.push({ name: b.dataset.addas, aliases: [], company: b.dataset.co, target: "", modality: "", focus: false }); p.updated = new Date().toISOString(); await db.put("profiles", p); await rebuild(); render(); });
}
function entityView(kind, name) {
  const ps = intelProfiles();
  const a = kind === "asset" ? ps.flatMap(p => p.assets).find(x => x.name.toLowerCase() === name.toLowerCase()) : null;
  const c = kind === "company" ? ps.flatMap(p => p.companies).find(x => x.name.toLowerCase() === name.toLowerCase()) : null;
  const names = kind === "asset" ? [name, ...((a && a.aliases) || [])] : [name, ...((c && c.aliases) || [])];
  const ev = scopeEvents().filter(e => !e.dismissed && (kind === "asset" ? (e.trackedAssets.includes(name) || e.assets.some(x => x.toLowerCase() === name.toLowerCase())) : e.companies.some(x => names.some(n => x.toLowerCase().includes(n.toLowerCase())))))
    .sort((x, y) => new Date(evDate(y)) - new Date(evDate(x)));
  const trials = S.trials.filter(t => ps.some(p => t.profileIds.includes(p.id))).filter(t => kind === "asset" ? names.some(n => hasTerm([...t.current.interventions, ...t.current.interventionAliases, t.current.title].join(" | "), n)) : names.some(n => t.current.sponsor.toLowerCase().includes(n.toLowerCase()) || t.current.collaborators.some(x => x.toLowerCase().includes(n.toLowerCase()))));
  const companyAssets = kind === "company" ? ps.flatMap(p => p.assets).filter(x => x.company === name || (x.partners || []).includes(name)) : [];
  $("#main").innerHTML = `<div class="flex"><button class="btn sm" data-sec="${kind === "asset" ? "assets" : "companies"}">← back</button><h2 style="margin:0">${esc(name)}</h2><span class="tag">${kind}</span>${(a && !a.name) || (!a && !c) ? '<span class="tag">not on watchlist</span>' : ""}</div>
    ${kind === "asset" ? `<div class="card" style="margin-top:10px">${registryLinks([...((a && a.codes) || []), name])}</div>` : ""}
    <div class="grid two" style="margin-top:10px"><div class="card"><h3>Profile</h3><div class="kv">
      ${kind === "asset" ? `<div>Aliases / codes</div><div>${esc(((a && a.aliases) || []).join(", ") || "—")}</div><div>Company</div><div>${a ? ent("company", a.company) : "—"} ${a && a.partners ? "with " + a.partners.map(x => ent("company", x)).join(", ") : ""}</div><div>Target / MoA</div><div>${esc((a && a.target) || uniq(ev.flatMap(e => e.targets)).join(", ") || "Not reported")}</div><div>Modality</div><div>${esc((a && a.modality) || "Not reported")}</div>`
      : `<div>Aliases</div><div>${esc(((c && c.aliases) || []).join(", ") || "—")}</div><div>Newsroom</div><div>${c && c.newsroom ? `<a href="${esc(c.newsroom)}" target="_blank" rel="noopener">${esc(c.newsroom)}</a>` : "—"}</div><div>Tracked assets</div><div>${companyAssets.map(x => ent("asset", x.name)).join(", ") || "—"}</div>`}
      <div>Trials (monitored)</div><div>${trials.length} · ${["Phase 1", "Phase 2", "Phase 3"].map(ph => `${ph}: ${trials.filter(t => t.current.phase.includes(ph)).length}`).join(" · ")}</div>
      <div>Indications in trials</div><div class="small">${esc(uniq(trials.flatMap(t => t.current.conditions)).slice(0, 8).join("; ") || "—")}</div>
      <div>Events</div><div>${ev.length} (${ev.filter(e => RANK[e.band] >= 3).length} High)</div></div></div>
      <div class="card"><h3>Chronological history</h3><div class="timeline" style="max-height:330px;overflow:auto">${ev.slice(0, 60).map(e => `<div class="ti ${e.band}"><div class="small muted">${fmtIST(evDate(e), true)} · ${esc(e.eventLabel)} · ${verPill(e.verification)}</div><div class="ent" data-ev="${esc(e.id)}">${esc(e.headline)}</div></div>`).join("") || '<div class="muted">No events yet.</div>'}</div></div></div>
    <div class="card" style="margin-top:10px"><h3>Clinical trials (${trials.length})</h3><div class="tablewrap" style="max-height:320px"><table><tr><th>NCT</th><th>Title</th><th>Phase</th><th>Status</th><th>PCD</th><th>Enrolment</th><th>Changes seen</th></tr>
      ${trials.map(t => `<tr class="row" data-trial="${t.nctId}"><td>${t.nctId}</td><td>${esc(t.current.title)}</td><td class="small">${esc(t.current.phase)}</td><td class="small">${esc(t.current.status)}</td><td class="small">${esc(t.current.pcd)} ${esc(t.current.pcdType)}</td><td>${esc(t.current.enrollment)}</td><td>${Math.max(0, (S.snaps[t.nctId] || []).length - 1) || ""}</td></tr>`).join("")}</table></div></div>
    <div class="card" style="margin-top:10px"><h3>All related events and sources</h3>${eventTable(ev)}</div>`;
  bindTable(ev, name.replace(/\W+/g, "-"));
}
const rCompany = () => entityView("company", S.page.name);
const rAsset = () => entityView("asset", S.page.name);

/* ---- analyst review ---- */
function rReview() {
  const ev = applyFilters(scopeEvents(), { keepAll: true }).filter(e => e.verification !== "Primary confirmed");
  const col = S.collector ? Object.values(S.collector.sources || {}).filter(s => s.status !== "OK") : [];
  const apiFails = S.runs.filter(r => !r.ok).slice(0, 5);
  $("#main").innerHTML = `<h2>Needs verification</h2><p class="lead">Items not yet confirmed by an official source (company, regulator or registry). Open a row to confirm, re-prioritise or dismiss. They are never sent as confirmed alerts.</p>
    ${eventTable(ev)}
    <div class="grid two" style="margin-top:10px"><div class="card"><h3>Sources needing attention (${col.length + apiFails.length})</h3>
      ${col.map(s => `<div class="src"><span class="pill ${s.status === "Blocked" ? "v-bad" : "v-warn"}">${esc(s.status)}</span> <b>${esc(s.name)}</b><div class="small muted">${esc(s.error)}</div></div>`).join("")}
      ${apiFails.map(r => `<div class="src"><span class="pill v-bad">API failed</span> <b>${esc(r.source)}</b><div class="small muted">${esc(r.note)} · ${fmtIST(r.finished)}</div></div>`).join("") || (col.length ? "" : '<div class="muted small">All sources OK.</div>')}</div>
      <div class="card"><h3>How verification works</h3><ul class="small" style="margin:0;padding-left:18px">
        <li><b>Primary confirmed</b> – an official source (company newsroom, company release via wire, regulator, registry, PubMed) reports the event.</li>
        <li><b>Secondary only</b> – only trade press / Google News so far. It stays here until an official source appears (automatic) or you confirm it.</li>
        <li><b>Conflicting</b> – a secondary report contradicts the registry (e.g. “terminated” while ClinicalTrials.gov shows Recruiting).</li>
        <li><b>Unverified</b> – official source, but no tracked company/asset and weak indication match.</li>
        <li>A programme is never marked discontinued without an official statement.</li></ul></div></div>`;
  bindTable(ev, "review-queue");
}

/* ---- reports & alerts ---- */
/* report document: inline styles only, so it renders the same in Outlook, the preview and print */
function reportHtml(title, list, note) {
  const t = T(), BC = { High: "#b42318", Medium: "#a1550f", Low: "#667085" };
  const sec = b => list.filter(e => e.band === b);
  const row = e => `<tr><td style="padding:12px 0;border-bottom:1px solid #eef0f3;vertical-align:top">
    <div style="font-size:11px;color:#667085;margin-bottom:3px"><span style="font-weight:700;color:${BC[e.band]};letter-spacing:.04em">${e.band.toUpperCase()}</span> &nbsp;·&nbsp; ${esc(e.eventLabel)} &nbsp;·&nbsp; ${fmtIST(e.published, true) || "date not reported"}</div>
    <div style="font-size:14px;font-weight:600;color:#101828;line-height:1.4">${esc(e.headline)}</div>
    <div style="font-size:12px;color:#475467;margin-top:3px">${esc([e.companies.slice(0, 2).join(", "), (e.trackedAssets.length ? e.trackedAssets : e.assets).slice(0, 3).join(", "), e.phase !== "Not reported" ? e.phase : ""].filter(Boolean).join(" · ") || e.indication)}</div>
    ${e.changes && e.changes.length ? `<div style="font-size:12px;margin-top:6px;color:#344054">${e.changes.filter(c => c.nature === "Material").slice(0, 3).map(c => `${esc(c.field)}: ${esc(String(c.prev).slice(0, 80))} → <b>${esc(String(c.curr).slice(0, 80))}</b>`).join("<br>")}</div>` : ""}
    ${(e.summary || e.facts || [])[0] ? `<div style="font-size:12.5px;color:#344054;margin-top:6px;padding-left:10px;border-left:3px solid ${t.line}">“${esc(String((e.summary || e.facts)[0]).slice(0, 360))}”</div>` : ""}
    <div style="font-size:11.5px;color:#667085;margin-top:6px">Source: <a href="${esc(e.sources[0].url)}" style="color:${t.accent};text-decoration:none">${esc(e.sources[0].name)}</a>${e.sources.length > 1 ? ` + ${e.sources.length - 1} more` : ""} &nbsp;·&nbsp; ${esc(VER_L[e.verification] || e.verification)}</div></td></tr>`;
  const counts = BANDS.map(b => [b, sec(b).length]).filter(x => x[1]);
  return `<div style="font-family:Inter,'Segoe UI',Arial,sans-serif;color:#18243a;max-width:780px;background:#fff;border:1px solid #e5e8ed;border-radius:10px;overflow:hidden">
    <div style="background:${t.hdr};color:#fff;padding:18px 24px;border-bottom:4px solid ${t.accent}"><div style="font-size:10.5px;letter-spacing:.1em;text-transform:uppercase;opacity:.7">Competitive intelligence · draft for review</div>
      <div style="font-size:20px;font-weight:650;margin-top:4px;letter-spacing:-.01em">${esc(title)}</div><div style="font-size:12px;opacity:.8;margin-top:2px">${esc(note)}</div></div>
    ${counts.length ? `<div style="padding:12px 24px;background:#fafbfc;border-bottom:1px solid #eef0f3;font-size:12px;color:#475467">${list.length} development${list.length === 1 ? "" : "s"} &nbsp;—&nbsp; ${counts.map(([b, n]) => `<b style="color:${BC[b]}">${n}</b> ${b.toLowerCase()}`).join(" &nbsp;·&nbsp; ")}</div>` : ""}
    <div style="padding:4px 24px 16px">${BANDS.map(b => sec(b).length ? `<div style="font-size:11px;font-weight:700;letter-spacing:.08em;color:${BC[b]};margin:18px 0 0;text-transform:uppercase">${b} · ${sec(b).length}</div><table style="width:100%;border-collapse:collapse">${sec(b).map(row).join("")}</table>` : "").join("") || `<p style="color:#667085;font-size:13px;margin:22px 0">No confirmed developments in this period.</p>`}</div>
    <div style="background:#fafbfc;border-top:1px solid #eef0f3;padding:10px 24px;font-size:10.5px;color:#98a2b3">Generated ${fmtIST(new Date().toISOString())} · facts are quoted from the linked sources · priorities are rule-based · only developments confirmed by an official source are included.</div></div>`;
}
/* Reports: choose a report on the left, preview it on the right */
const REPORT_TYPES = [["daily", "Daily digest", "Everything published in the last 24 hours"], ["weekly", "Weekly summary", "Everything published in the last 7 days, by priority"],
  ["quarterly", "Quarterly report", "Last 3 months, plus the latest earnings call"], ["custom", "Custom report", "Exactly what the header filters show"]];
function reportPrint(title, html) {
  const w = window.open("", "_blank"); if (!w) { alert("Allow pop-ups for this page to open the PDF view."); return; }
  w.document.open(); w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>@page{size:A4;margin:12mm} body{margin:0} a{color:inherit}</style></head><body>${html}<script>window.onload=()=>setTimeout(()=>window.print(),300)<\/script></body></html>`); w.document.close();
}
function rReports() {
  const k = REPORT_TYPES.some(x => x[0] === S.rep) ? S.rep : "daily";
  filterNote(k === "custom" ? "" : "each report uses its own period (24 h, 7 days or 3 months) instead of the date filter; all other filters apply.");
  const ps = activeProfiles(), name = S.pid === "all" ? "All indication profiles" : ps[0].name;
  const base = scopeEvents().filter(e => !e.dismissed && e.relevance === "Relevant" && e.verification === "Primary confirmed");
  const baseF = applyFilters(base, { ignore: ["date"] });   // every report honours the shared filters; digests use their own period
  // a report covers what was published in its period (news, trials, regulatory – everything), not only what was collected in it
  const since = d => baseF.filter(e => Date.now() - new Date(evDate(e)) < d * 86400000);
  const CHIP_L = { band: "priority", company: "company", asset: "drug", etype: "event type", kw: "keyword", subtype: "subtype", phase: "phase", novelty: "status", cat: "category" };
  const fdesc = Object.entries(S.f).filter(([kk, v]) => v && CHIP_L[kk]).map(([kk, v]) => `${CHIP_L[kk]}: ${kk === "etype" ? (EVENT_TYPES[v] || {}).label || v : v}`).join(" · ");
  const kinds = { daily: ["Daily digest", since(1), `${name} · last 24 hours`], weekly: ["Weekly summary", since(7), `${name} · last 7 days`],
    quarterly: ["Quarterly report", baseF.filter(e => Date.now() - new Date(evDate(e)) < 92 * 86400000), `${name} · last 3 months`],
    custom: ["Custom report", applyFilters(base, {}), `${name} · ${periodLabel()}${fdesc ? " · " + fdesc : ""}`] };
  const [title, list, note] = kinds[k];
  let html = reportHtml(`${title} — ${name}`, list, note);
  if (k === "quarterly") {
    const lastCall = (S.earnings || []).slice().sort((a, b) => qIndex(b.fy, b.q) - qIndex(a.fy, a.q))[0];
    if (lastCall) html += `<div style="font-family:Inter,'Segoe UI',Arial,sans-serif;color:#18243a;max-width:780px;border:1px solid #e5e8ed;border-radius:10px;margin-top:12px;padding:16px 24px;background:#fff"><div style="font-size:16px;font-weight:650">Earnings calls – ${lastCall.q} ${lastCall.fy}</div><div style="font-size:11px;color:#667085">Quoted from company documents; quarter-on-quarter changes are rule-based interpretations.</div>${quarterlyEarningsReport(lastCall.fy, lastCall.q)}</div>`;
  }
  const recips = uniq(ps.flatMap(p => peopleOf(p).map(x => x.email)));
  const BC = { High: "p-High", Medium: "p-Medium", Low: "p-Low" };
  $("#main").innerHTML = `<h2>Reports</h2><p class="lead">Reports include only relevant developments confirmed by an official source. Download as an Outlook draft (nothing is sent), Excel, or PDF.</p>
    <div class="rgrid">
      <div class="rside">
        ${REPORT_TYPES.map(([kk, l, d]) => `<button class="rcard ${kk === k ? "on" : ""}" data-rep="${kk}"><div class="flex"><b>${l}</b><span class="rn">${kinds[kk][1].length}</span></div><div class="small muted">${d}</div></button>`).join("")}
        <div class="rbox"><div class="rbl">Delivery</div>${recips.length ? `<div class="small">${IC.mail} ${recips.slice(0, 3).map(esc).join(", ")}${recips.length > 3 ? ` +${recips.length - 3}` : ""}</div>` : `<div class="small muted">No recipients yet – add them in Monitoring Setup › Profiles › Edit › Alert preferences.</div>`}
          <div class="small muted" style="margin-top:4px">Drafts open in Outlook unsent, so you review before sending.</div></div>
        <div id="dataExports"></div>
      </div>
      <div class="rmain">
        <div class="rbar"><div><div class="rt">${esc(title)}</div><div class="small muted">${esc(note)}</div></div>
          <span class="right flex"><button class="btn" id="repEml" title="Outlook draft – opens unsent">${IC.mail} Email draft</button><button class="btn" id="repCsv">${IC.ext} Excel</button><button class="btn primary" id="repPdf">${IC.copy} PDF</button></span></div>
        ${list.length ? "" : `<div class="rempty">${IC.info}<div><b>Nothing confirmed in this period.</b><div class="small muted">Try the ${k === "daily" ? "weekly summary" : "quarterly report"}, or widen the filters.</div></div>${k !== "quarterly" ? `<button class="btn sm" data-rep="${k === "daily" ? "weekly" : "quarterly"}">Open ${k === "daily" ? "weekly summary" : "quarterly report"}</button>` : ""}</div>`}
        <div class="rpaper">${html}</div>
      </div>
    </div>`;
  $$("[data-rep]").forEach(b => b.onclick = () => { S.rep = b.dataset.rep; rReports(); });
  dataExports($("#dataExports"));
  $("#repCsv").onclick = () => exportEvents(list, k + "-report", "xlsx");
  $("#repPdf").onclick = () => reportPrint(`${title} – ${name}`, html);
  $("#repEml").onclick = () => download(`${k}-report.eml`, eml(recips.join("; "), `[CI ${title.toUpperCase()}] ${name} – ${new Date().toISOString().slice(0, 10)}`, html), "message/rfc822");
}
function alertEml(e) { const p = S.profiles.find(x => x.id === e.profileId) || {}; download(`alert-${e.id}.eml`, eml((p.alerts || {}).recipients || "", `[${e.band.toUpperCase()}] [${e.indication}] – ${e.companies[0] || ""} – ${e.eventLabel}${e.trackedAssets[0] ? ": " + e.trackedAssets[0] : ""}`, reportHtml(e.headline, [e], `${e.band} priority · ${e.novelty}`)), "message/rfc822"); }function eml(to, subject, html) { return `To: ${to}\r\nSubject: ${subject}\r\nX-Unsent: 1\r\nMIME-Version: 1.0\r\nContent-Type: text/html; charset=utf-8\r\n\r\n<!doctype html><html><body>${html}</body></html>`; }

/* ================= drawer ================= */
function closeDrawer() { S.drawer = null; $("#drawer").classList.remove("open"); }
function openDrawer(type, id, silent) {
  S.drawer = { type, id }; const d = $("#drawer");
  if (type === "trial") { d.innerHTML = trialDrawer(id); d.classList.add("open"); bindDrawer(); tcMount(d.querySelector(".tcmount"), tcEventForTrial(id)); return; }
  const e = scopedEvent(id); if (!e) { closeDrawer(); return; }   // the copy of the item in the profile being viewed (one article can match several profiles)
  const n = S.notes[e.id] || {};
  const dims = "";   // no numeric scores are shown (Design Guide)
  const related = scopeEvents().filter(x => x.id !== e.id && !x.dismissed && x.trackedAssets.some(a => e.trackedAssets.includes(a))).sort((a, b) => new Date(evDate(b)) - new Date(evDate(a))).slice(0, 8);
  const kf = (l, v) => `<div>${l}</div><div>${v}</div>`;
  d.innerHTML = `<div class="flex"><button class="btn sm" id="dClose">${IC.x} Close</button><span class="right flex">${pill(e.band)}${novPill(e.novelty)}${verPill(e.verification)}</span></div>
    <h3 style="margin-top:10px;font-size:15px">${esc(e.headline)}</h3>${drawerActions(e)}
    <div class="small muted">${esc(e.eventLabel)}${e.relevance !== "Relevant" ? ` · ${esc(relLabel(e.relevance))}` : ""}</div>
    ${e.conflictNote ? `<div class="banner" style="margin-top:8px">${esc(e.conflictNote)}</div>` : ""}
    ${e.changes && e.changes.length ? `<h4>${e.kind === "Registry" ? "What changed in the trial registry" : "What changed in the source document"}</h4><div class="small muted">Compared with the previous check (${fmtIST(e.previousSnapshot)})</div><table><tr><th>Field</th><th>Before</th><th>Now</th><th>Change</th><th>Priority</th></tr>${e.changes.map(c => `<tr><td>${esc(c.field)}</td><td class="small">${esc(String(c.prev).slice(0, 300))}</td><td class="small"><b>${esc(String(c.curr).slice(0, 300))}</b></td><td class="small">${esc(c.change)}<div class="muted">${esc(c.why)}</div></td><td>${pill(c.priority)}</td></tr>`).join("")}</table>` : ""}
    <div class="cibox">${tcSummary(e)}</div>
    ${tcBox(e)}
    <h4>Source sentences</h4>${(e.summary || []).length ? e.summary.map(f => `<div class="extract small">${esc(f)}</div>`).join("") : '<div class="small muted">Not available – the source text could not be read (headline only).</div>'}
    <h4>Key facts</h4><div class="kv">
      ${kf("Key development", `<span class="small">${esc(e.keyDevelopment || "Not reported")}</span>`)}
      ${/readout/.test(e.eventType) ? kf("Result", `${esc(e.resultDirection || "Not stated")} <span class="small muted">(as stated in the source)</span>`) : ""}
      ${/termination|discontinuation|hold/.test(e.eventType) ? kf("Reason given", `<span class="small">${esc(e.stopReason || "Not disclosed")}</span>`) : ""}
      ${kf("Company", e.companies.map(c => ent("company", c)).join(", ") || "Not reported")}
      ${kf("Drug(s)", (e.trackedAssets.length ? e.trackedAssets : e.assets).map(a => ent("asset", a)).join(", ") || "Not reported")}
      ${kf("Indication", `${esc(e.indication)}${e.subtypes.length ? ` – ${esc(e.subtypes.join(", "))}` : ""}`)}
      ${kf("Development stage", esc(e.stage))}
      ${kf("Trial", e.trialIds.map(t => S.trials.some(x => x.nctId === t) ? `<span class="ent" data-trial="${t}">${t}</span>` : `<a href="https://clinicaltrials.gov/study/${t}" target="_blank" rel="noopener">${t}</a>`).join(", ") || "Not reported")}
      ${e.money.length ? kf("Amounts (as reported)", esc(e.money.join(", "))) : ""}
      ${kf("Event date", `${esc(e.eventDate)}${e.eventDate === "Not reported" ? ' <span class="small muted" title="The publication date is never used as the event date">(not stated in the source)</span>' : ""}`)}
      ${kf("Published", fmtIST(e.published) || "Not reported")}</div>
    <h4>Sources – official first (${e.sources.length})</h4>${e.sources.map((s, i) => `<div class="src"><span class="pill ${s.type === "Primary" ? "v-ok" : "v-warn"}" title="${s.type === "Primary" ? "Company, regulator or registry" : "Trade press or news site"}">${i === 0 ? (s.type === "Primary" ? "Official source" : "Lead report (press)") : "Also reported by"}</span> <span class="small muted">${esc(s.name)} · ${fmtIST(s.published, true)}</span><br><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title || s.url)}</a></div>`).join("")}
    ${e.confirmedUrl ? `<div class="src"><span class="pill v-ok">Confirmed by analyst</span> <a href="${esc(e.confirmedUrl)}" target="_blank" rel="noopener">${esc(e.confirmedUrl)}</a></div>` : ""}
    <h4>Why is this relevant?</h4>${whyRelevant(e)}${crossProfiles(e).length > 1 ? `<div class="small" style="margin-top:4px">Also matched by: ${esc(crossProfiles(e).join(", "))} – one article record, linked to each profile.</div>` : ""}
    <details class="dmore" id="dMore" ${S.drawerMore ? "open" : ""}><summary>More details <span class="small muted">– priority reasoning, interpretation, history, feedback and analyst tools</span></summary>
    <h4>Why this level</h4><div class="small">${esc(e.reason)}${e.override ? `<br><b>Moved by an analyst</b> from ${e.computedBand} to ${e.band}: “${esc(e.override.reason)}”` : ""}</div>
    <h4>Why it matters – interpretation</h4><div class="interp small"><b>Rule-based interpretation – not a reported fact, verify before use.</b><br>${esc(e.whyItMatters)}<br><i>Suggested next check:</i> ${esc(e.ciImplication)}</div>
    ${compareEarlier(e)}
    <h4>Other extracted details</h4><div class="kv">
      ${kf("Target", esc(e.targets.join(", ") || "Not reported"))}${kf("Modality", esc(e.modality))}${kf("Therapeutic area", esc(e.ta || "Not available"))}
      ${e.discovered.length ? kf("Other drug codes found", `<span class="small">${esc(e.discovered.join(", "))}</span>`) : ""}
      ${kf("Category", esc(e.category))}${kf("Profile", esc(e.profileName))}${kf("First detected", fmtIST(e.firstSeen))}${kf("Alert handling", esc(e.route))}</div>
    ${related.length ? `<h4>Earlier history for this drug</h4>${related.map(r => `<div class="small"><span class="muted">${fmtIST(evDate(r), true)}</span> · <span class="ent" data-ev="${esc(r.id)}">${esc(r.headline)}</span></div>`).join("")}` : ""}
    <h4>Feedback (improves filtering)</h4>
    <div class="flex fb"><button class="btn sm ${n.feedback === "relevant" ? "primary" : ""}" data-fb="relevant">${IC.up} Relevant</button><button class="btn sm ${n.feedback === "irrelevant" ? "primary" : ""}" data-fb="irrelevant">${IC.down} Not relevant</button>
      <select class="in" id="fbType"><option value="">Wrong category? Correct it to…</option>${Object.entries(EVENT_TYPES).filter(([, v]) => !v.disabled).map(([k, v]) => `<option value="${k}" ${n.correctType === k ? "selected" : ""}>${esc(v.label)}</option>`).join("")}</select>${n.feedback || n.correctType ? '<button class="btn sm" data-fb="">Clear feedback</button>' : ""}</div>
    <h4>Analyst actions</h4>
    <div class="flex"><select class="in" id="ovBand"><option value="">Priority: keep as calculated (${e.computedBand})</option>${BANDS.map(b => `<option ${n.override && n.override.band === b ? "selected" : ""}>${b}</option>`).join("")}</select><input class="in" id="ovReason" placeholder="Reason (required to change priority)" value="${esc(n.override ? n.override.reason : "")}" style="flex:1"><button class="btn sm primary" id="ovSave">Save</button></div>
    ${e.verification !== "Primary confirmed" ? `<div class="flex" style="margin-top:6px"><input class="in" id="cfUrl" placeholder="Official source URL that confirms this" style="flex:1"><button class="btn sm" id="cfSave">Confirm</button></div>` : ""}
    <div class="flex" style="margin-top:6px"><input class="in" id="tagIn" placeholder="Add tag" style="width:140px"><button class="btn sm" id="tagAdd">+ Tag</button>${(n.tags || []).map(t => `<span class="chip">#${esc(t)} <b data-untag="${esc(t)}">×</b></span>`).join("")}</div>
    <div style="margin-top:6px"><textarea class="in" id="cmIn" placeholder="Comment"></textarea><div class="flex"><button class="btn sm" id="cmAdd">Add comment</button><button class="btn sm danger right" id="dismiss">${n.dismissed ? "Restore" : "Dismiss (not relevant)"}</button></div></div>
    ${(n.comments || []).map(c => `<div class="src small"><span class="muted">${fmtIST(c.at)}</span> – ${esc(c.text)}</div>`).join("")}
    </details>`;
  d.classList.add("open"); bindDrawer(e); tcMount(d.querySelector(".tcmount"), e);
  $("#dMore").ontoggle = () => { S.drawerMore = $("#dMore").open; };
  if (!silent) $$("tr.row").forEach(r => r.classList.toggle("sel", r.dataset.ev === id));
}
/* what is genuinely new: compare with earlier stored information for the same asset(s) */
function compareEarlier(e) {
  const when = new Date(evDate(e));
  const rows = [];
  for (const a of e.trackedAssets.slice(0, 3)) {
    const prof = S.profiles.flatMap(p => p.assets).find(x => x.name === a) || { name: a };
    const names = assetNames(prof);
    const trials = S.trials.filter(t => names.some(n => hasTerm([...t.current.interventions, ...t.current.interventionAliases, t.current.title].join(" | "), n)));
    const active = trials.filter(t => /recruiting|active|enrolling|not yet/i.test(t.current.status));
    const prior = scopeEvents().filter(x => x.id !== e.id && x.trackedAssets.includes(a) && new Date(evDate(x)) < when && !x.dismissed).sort((x, y) => new Date(evDate(y)) - new Date(evDate(x)));
    const sameCat = prior.find(x => x.category === e.category);
    let note = "";
    if (/discontinuation|termination/.test(e.eventType) && active.length) note = `<div class="small" style="color:var(--high)">Registry still lists ${active.length} active trial(s) for ${esc(a)} – check whether the stop covers all of them.</div>`;
    rows.push(`<div class="src"><b>${ent("asset", a)}</b> – previously known: ${trials.length ? `${trials.length} registry trial(s), ${active.length} active (${uniq(active.map(t => t.current.phase)).join(", ") || "—"})` : "no registry trials matched"}${sameCat ? `<br><span class="small">Last earlier ${esc(e.category.toLowerCase())} event (${fmtIST(evDate(sameCat), true)}): <span class="ent" data-ev="${esc(sameCat.id)}">${esc(sameCat.headline)}</span></span>` : `<br><span class="small muted">No earlier ${esc(e.category.toLowerCase())} event stored for this asset – this is the first one we have.</span>`}${note}</div>`);
  }
  const status = { "New": "First detected in the last 24 hours – not seen before.", "Update": "Same event seen earlier; new sources or details were added in the last 24 hours.", "Previously reported": "Already known – first detected " + fmtIST(e.firstSeen) + ".", "Old item (first seen late)": "An older announcement that was first collected later – not a new development.", "Baseline observation": "Observed in the first snapshot; when it happened is not known." }[e.novelty] || "";
  return `<h4>Compared with earlier information</h4><div class="small">${novPill(e.novelty)} ${esc(status)}</div>${rows.join("") || '<div class="small muted">No tracked asset linked, so no asset-level comparison.</div>'}`;
}
async function saveNote(id, fn) { const n = S.notes[id] || { eventId: id, tags: [], comments: [] }; fn(n); n.updated = new Date().toISOString(); await db.put("notes", n); S.notes[id] = n; await rebuild(); render(); }
function bindDrawer(e) {
  $("#dClose").onclick = () => { closeDrawer(); $$("tr.sel").forEach(r => r.classList.remove("sel")); };
  if (!e) return;
  $("#ovSave").onclick = async () => { const b = $("#ovBand").value, r = $("#ovReason").value.trim(); if (b && !r) return alert("Please give a reason for the move."); await saveNote(e.id, n => { n.override = b ? { band: b, reason: r, at: new Date().toISOString(), from: e.computedBand } : null; }); if (b) await offerRuleFromMove(e, b); };
  $("#cfSave") && ($("#cfSave").onclick = () => { const u = $("#cfUrl").value.trim(); if (!/^https?:\/\//.test(u)) return alert("Enter the official source URL."); saveNote(e.id, n => { n.confirmedUrl = u; n.comments.push({ text: "Confirmed with primary source " + u, at: new Date().toISOString() }); }); });
  $("#tagAdd").onclick = () => { const t = $("#tagIn").value.trim(); if (t) saveNote(e.id, n => { n.tags = [...new Set([...(n.tags || []), t])]; }); };
  $$("[data-untag]").forEach(x => x.onclick = () => saveNote(e.id, n => { n.tags = n.tags.filter(t => t !== x.dataset.untag); }));
  $("#cmAdd").onclick = () => { const t = $("#cmIn").value.trim(); if (t) saveNote(e.id, n => n.comments.push({ text: t, at: new Date().toISOString() })); };
  $$("[data-fb]").forEach(b => b.onclick = () => saveNote(e.id, n => { n.feedback = b.dataset.fb; if (!b.dataset.fb) n.correctType = ""; n.feedbackAt = new Date().toISOString(); n.feedbackSource = e.sources[0].name; }));
  $("#fbType").onchange = ev2 => saveNote(e.id, n => { n.correctType = ev2.target.value; n.feedback = ev2.target.value ? "misclassified" : n.feedback; n.originalType = e.eventType; n.feedbackSource = e.sources[0].name; });
  bindDrawerActions(e);
  $("#dismiss").onclick = () => { const reason = (S.notes[e.id] || {}).dismissed ? "" : prompt("Reason for dismissing:"); if (reason === null) return; saveNote(e.id, n => { n.dismissed = !n.dismissed; if (reason) n.comments.push({ text: "Dismissed: " + reason, at: new Date().toISOString() }); }); };
}
function trialDrawer(nct) {
  const t = S.trials.find(x => x.nctId === nct); if (!t) return `<button class="btn sm" id="dClose">${IC.x}</button> Trial not found`;
  const r = t.current;   // its saved versions and what changed are shown as cards (js/trialcompare.js)
  return `<div class="flex"><button class="btn sm" id="dClose">${IC.x} Close</button><a class="right" href="https://clinicaltrials.gov/study/${nct}" target="_blank" rel="noopener">Open on ClinicalTrials.gov ↗</a></div>
    <h3 style="margin-top:10px;font-size:15px">${esc(r.acronym ? r.acronym + ": " : "")}${esc(r.title)}</h3><div class="small muted">${nct} · ${esc(r.sponsor)}${r.collaborators.length ? " with " + esc(r.collaborators.join(", ")) : ""}</div>
    <div class="tcmount"></div>
    <h4>Current record</h4><div class="kv">
      <div>Status</div><div>${esc(r.status)}${r.whyStopped ? ` – “${esc(r.whyStopped)}”` : ""}</div><div>Phase</div><div>${esc(r.phase)}</div>
      <div>Conditions</div><div>${esc(r.conditions.join("; "))}</div><div>Interventions</div><div>${r.interventions.map(i => ent("asset", i)).join(", ")}</div>
      <div>Arms</div><div class="small">${esc(r.arms.join(" · ") || "Not reported")}</div>
      <div>Start</div><div>${esc(r.startDate)} <span class="muted">${esc(r.startType)}</span></div><div>Primary completion</div><div>${esc(r.pcd)} <span class="muted">${esc(r.pcdType)}</span></div><div>Study completion</div><div>${esc(r.scd)} <span class="muted">${esc(r.scdType)}</span></div>
      <div>Enrolment</div><div>${esc(r.enrollment)} <span class="muted">${esc(r.enrollmentType)}</span></div><div>Locations</div><div>${r.sites} sites · ${esc(r.countries.slice(0, 12).join(", "))}${r.countries.length > 12 ? "…" : ""}</div>
      <div>Primary endpoint</div><div class="small">${esc(r.primaryEndpoint.slice(0, 400))}</div><div>Results posted</div><div>${r.hasResults ? "Yes (" + esc(r.resultsFirstPosted) + ")" : "No"}</div>
      <div>First posted</div><div>${esc(r.firstPosted)}</div><div>Last updated (registry)</div><div>${esc(r.lastUpdated)}</div><div>Last checked</div><div>${fmtIST(t.lastChecked)}</div></div>
    <h4>Eligibility (registry text)</h4><pre>${esc(r.eligibility.slice(0, 3000))}</pre>`;
}

/* ================= settings ================= */
/* Monitoring Setup – 3 tabs, each topic edited in exactly one place:
   Profiles (list + 7-step wizard for everything per profile) · Collector & Run Log (all profiles) */
async function renderInto(el, fn) { const st = $("#stbody"); st.id = "stbody-main"; el.id = "stbody"; try { await fn(); } finally { el.id = el.dataset.box; st.id = "stbody"; } }
function rSettings() {
  if (S.stab in CFG_LEGACY) { const m = CFG_LEGACY[S.stab]; if (!m) return go("settings", "general"); S.stab = m; }
  const tab = S.stab || "profiles", r = parseRoute();
  if (r.sec !== "config" || r.tab !== tab) { history.replaceState(null, "", `#/config/${tab}`); renderShell(parseRoute()); }
  const titles = { profiles: ["Profiles", "One profile per indication. Each is a watchlist of names. Only High news is emailed, at once; Medium and Low stay in the dashboard feed."],
    sources: ["Collector & run log", "The local collector (company websites, RSS feeds) and the run log, for all profiles. Each profile's own sources are edited in Profiles › Edit › step 4."],
    alerts: ["Categories & scoring", "Development categories and priority scoring, shared by all profiles. Each profile's alert preferences are in Profiles › Edit › step 6."], import: ["Import", "Load a client Excel / CSV list into a profile."] }[tab] || ["Monitoring setup", ""];
  $("#main").innerHTML = `<h2>${titles[0]}</h2><p class="lead">${titles[1]}</p><div id="cfgTop"></div><div id="stbody"></div><div id="cfgExtra"></div>`;
  const pick = (secs) => {   // profile picker + the one editor section that belongs to this tab
    const pid = S.cfgPid && S.profiles.some(p => p.id === S.cfgPid) ? S.cfgPid : (S.profiles.find(p => p.id === S.pid) || S.profiles[0]).id; S.cfgPid = pid;
    $("#cfgTop").innerHTML = `<div class="fbar"><label class="small"><b>Profile</b></label><select class="in" id="cfgPick">${S.profiles.map(p => `<option value="${p.id}" ${p.id === pid ? "selected" : ""}>${esc(p.name)}${p.active ? "" : " (paused)"}</option>`).join("")}</select></div>`;
    $("#cfgPick").onchange = e => { S.cfgPid = e.target.value; S.editor = null; rSettings(); };
    if (!S.editor || S.editor.id !== pid || S.edOnlyKey !== tab) { S.editor = structuredClone(S.profiles.find(p => p.id === pid)); S.edOnlyKey = tab; }
    S.edOnly = secs; S.edOpen = Object.fromEntries(secs.map(s => [s, true])); profileEditor();
  };
  const extra = (id, title, fn) => { const box = document.createElement("div"); box.innerHTML = `<details class="card" style="margin-top:10px"><summary style="cursor:pointer;font-weight:600;color:var(--navy)">${title}</summary><div data-box="${id}" id="${id}" style="margin-top:10px"></div></details>`; $("#cfgExtra").appendChild(box);
    const d = box.querySelector("details"), el = box.querySelector(`#${id}`); d.ontoggle = () => { if (d.open && !el.dataset.done) { el.dataset.done = 1; renderInto(el, fn); } }; d.open = true; };
  void pick;
  if (tab === "profiles") { if (S.edOnlyKey && S.edOnlyKey !== "profiles") { S.editor = null; } S.edOnlyKey = S.editor ? "profiles" : null; S.edOnly = null; return sProfiles(); }
  if (tab === "import") { S.edOnly = null; return sImport(); }
  S.editor = null; S.edOnly = null;
  if (tab === "sources") { extra("colBox", "Local collector – setup and run commands", sCollector); extra("logBox", "Run log – API and collector runs, source errors", sLog); return; }
  if (tab === "alerts") { S.stab = "profiles"; return rSettings(); }
}
/* profile list, editor, keyword/asset/company tables and import wizard live in js/config.js */

function sSources() {
  const col = S.collector ? S.collector.sources || {} : {};
  const rows = S.profiles.flatMap(p => [...API_SOURCES.filter(a => p.apiSources[a.key]).map(a => { const r = S.runs.find(x => x.key === a.key && x.profileId === p.id); return { p: p.name, name: a.name, url: a.url, type: a.type, cat: a.cat, method: "Official API (browser)", status: r ? (r.ok ? "OK" : "Failed") : "Not run", last: r && r.finished, note: r ? r.note : "" }; }),
    ...p.sources.map(s => { const c = col[s.id]; return { p: p.name, name: s.name, url: s.auto ? "(auto Google News query)" : s.url, type: s.type, cat: s.cat, freq: s.frequencyHours, method: c ? c.method : (s.method === "rss" ? "RSS" : "Web page"), status: !s.enabled ? "Disabled" : !p.active ? "Paused" : c ? c.status : "Not collected yet", last: c && c.lastOk, note: c ? (c.error || `${c.newItems ?? 0} new item(s) last run${c.linksFound != null ? `, ${c.linksFound} article links found` : ""}`) : "Save collector config and run the collector" }; })]);
  // analyst feedback summarised per source (how often its items were marked irrelevant / misclassified)
  const fb = {}; for (const n of Object.values(S.notes)) if (n.feedback && n.feedbackSource) { const f = fb[n.feedbackSource] = fb[n.feedbackSource] || { rel: 0, irr: 0, mis: 0 }; f[n.feedback === "relevant" ? "rel" : n.feedback === "irrelevant" ? "irr" : "mis"]++; }
  rows.forEach(r => { const f = fb[r.name]; r.fb = f ? `relevant ${f.rel} · not relevant ${f.irr} · wrong category ${f.mis}` : ""; });
  const cls = s => s === "OK" ? "v-ok" : /Blocked|Failed/.test(s) ? "v-bad" : "v-warn";
  $("#stbody").innerHTML = `<div class="grid kpis">${[["Configured", rows.length], ["OK", rows.filter(r => r.status === "OK").length], ["Blocked", rows.filter(r => r.status === "Blocked").length], ["Failed / rate-limited", rows.filter(r => /Failed|Rate/.test(r.status)).length], ["Not yet collected", rows.filter(r => /Not/.test(r.status)).length]].map(([l, v]) => `<div class="card kpi"><div class="v">${v}</div><div class="l">${l}</div></div>`).join("")}</div>
    <div class="flex" style="margin-top:10px"><span class="small muted">Sources are edited per profile: Monitoring Configuration › Sources › “Edit a profile's sources”.</span></div>
    <div class="tablewrap" style="margin-top:6px"><table><tr><th>Status</th><th>Source</th><th>Profile</th><th>Category</th><th>Reliability</th><th>Collection method</th><th>Every</th><th>Last successful</th><th>Notes</th><th>Analyst feedback</th></tr>
    ${rows.map(r => `<tr><td><span class="pill ${cls(r.status)}">${esc(r.status)}</span></td><td><b>${esc(r.name)}</b><div class="small"><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.url)}</a></div></td><td class="small">${esc(r.p)}</td><td class="small">${esc(sourceGroup(r.cat))}<div class="muted">${esc(r.cat)}</div></td><td class="small">${esc(reliability(r))}</td><td class="small">${esc(r.method)}</td><td class="small">${r.freq ? r.freq + " h" : "on open"}</td><td class="small">${r.last ? fmtIST(r.last) : "—"}</td><td class="small">${esc(r.note)}</td><td class="small">${esc(r.fb || "")}</td></tr>`).join("")}</table></div>
    <p class="small muted">A source is only shown as monitored if its last run succeeded. Blocked means the site refused automated access (HTTP 403) or robots.txt disallows it – the collector does not bypass this. Use the company's RSS feed, a press-release wire (PR Newswire / Business Wire) or add items manually.</p>`;
}

/* US-listed companies whose own newsrooms refuse automated readers: their press releases are also filed with the SEC */
const SEC_CIK = { "pfizer": "78003", "bristol myers squibb": "14272", "jazz pharmaceuticals": "1232524", "zai lab": "1704292", "biontech": "1776985", "astrazeneca": "901832" };
const secCik = name => SEC_CIK[String(name || "").toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim()];
function collectorConfig() {
  const map = {};
  const manual = [];
  for (const p of S.profiles.filter(p => p.active)) {   // paused profiles are left out
    for (const s of p.sources) {
      if (!s.enabled) continue;
      const url = s.auto ? googleNewsUrl(p, s.auto) : s.url; if (!url) continue;
      const key = s.id; map[key] = map[key] || { id: s.id, name: s.name, url, method: s.method, type: s.type, cat: s.cat, company: s.company || "", enabled: true, frequencyHours: s.frequencyHours || 12, scope: s.scope || "page", profileIds: [] };
      map[key].profileIds.push(p.id);
    }
    for (const u of p.manualUrls || []) manual.push({ url: u.url || u, type: u.type || "Secondary", cat: u.cat || "News", profileId: p.id });
    for (const co of p.companies) { const cik = secCik(co.name); if (!cik) continue;   // official SEC filings (8-K / 6-K press-release exhibits)
      const key = "S-sec-" + cik; map[key] = map[key] || { id: key, name: `${co.name} – SEC filings (8-K / 6-K)`, url: `https://data.sec.gov/submissions/CIK${cik.padStart(10, "0")}.json`, method: "edgar", cik, type: "Primary", cat: "Company", company: co.name, enabled: true, frequencyHours: 12, scope: "page", profileIds: [] };
      if (!map[key].profileIds.includes(p.id)) map[key].profileIds.push(p.id); }
  }
  return { note: "Written by the CI Monitor dashboard. The collector reads 'sources', 'manualUrls' and 'secContact'.", generatedAt: new Date().toISOString(), sources: Object.values(map), manualUrls: manual };
}
/* save config/profiles.json for the website collector whenever profiles change (needs the folder permission given once for email) */
async function writeCollectorConfig() {
  try { const h = await folderHandle(false); if (!h) return false;
    const dir = await h.getDirectoryHandle("config", { create: true }), fh = await dir.getFileHandle("profiles.json", { create: true }), w = await fh.createWritable();
    await w.write(JSON.stringify(collectorConfig(), null, 2)); await w.close();
    // the SEC contact email stays in its own file (kept out of git), never in profiles.json
    const sec = (S.app && S.app.secContact) || ""; if (sec) { const sf = await dir.getFileHandle("sec-contact.txt", { create: true }), sw = await sf.createWritable(); await sw.write(sec); await sw.close(); }
    return true; } catch { return false; }
}
function sCollector() {
  const cfg = collectorConfig(), c = S.collector;
  $("#stbody").innerHTML = `${collectorStatusCard()}<div class="card" style="margin-top:10px"><h3>Collector configuration</h3>
      <p class="small">The collector reads <code>config/profiles.json</code> in this folder. Save it after changing profiles or sources.</p>
      <div class="flex"><button class="btn primary" id="saveCfg">Save to project folder…</button><button class="btn" id="dlCfg">Download profiles.json</button></div>
      <p class="small muted">“Save to project folder” asks you once to pick the <b>pharma-ci-demo</b> folder (Edge/Chrome). Otherwise download the file and put it in <code>pharma-ci-demo\\config\\</code>.</p><div id="cfgMsg" class="small"></div></div>
    <div class="card" style="margin-top:10px"><h3>Last collector runs</h3>${c ? `<div class="small muted">User-Agent: ${esc(c.userAgent)}</div><table><tr><th>Started</th><th>Finished</th><th>OK</th><th>Blocked</th><th>Failed</th><th>New items</th></tr>${(c.runs || []).slice(0, 10).map(r => `<tr><td>${fmtIST(r.started)}</td><td>${fmtIST(r.finished)}</td><td>${r.ok}</td><td>${r.blocked}</td><td>${r.failed}</td><td>${r.newItems}</td></tr>`).join("")}</table>` : '<div class="muted">No collector output found yet (data/collected.js).</div>'}</div>
    <div class="card" style="margin-top:10px"><h3>Configuration preview (${cfg.sources.length} sources)</h3><pre>${esc(JSON.stringify(cfg, null, 2))}</pre></div>`;
  bindCollectorCard();
  $("#dlCfg").onclick = () => download("profiles.json", JSON.stringify(cfg, null, 2), "application/json");
  $("#saveCfg").onclick = async () => {
    const msg = $("#cfgMsg");
    if (!window.showDirectoryPicker) { msg.textContent = "This browser cannot write to folders – use Download instead."; return; }
    try {
      let h = await db.getMeta("folderHandle", null);
      if (!h || (await h.requestPermission({ mode: "readwrite" })) !== "granted") { h = await showDirectoryPicker({ mode: "readwrite" }); await db.setMeta("folderHandle", h); }
      const dir = await h.getDirectoryHandle("config", { create: true });
      const fh = await dir.getFileHandle("profiles.json", { create: true }); const w = await fh.createWritable(); await w.write(JSON.stringify(cfg, null, 2)); await w.close();
      msg.innerHTML = `<span class="pill v-ok">Saved</span> ${esc(h.name)}\\config\\profiles.json – ${cfg.sources.length} sources.`;
    } catch (e) { msg.textContent = "Not saved: " + e.message; }
  };
}

function sData() {
  if (db.cloud) return sDataShared();   // shared database: js/admin.js
  $("#stbody").innerHTML = `<div class="grid two"><div class="card"><h3>Backup &amp; share</h3><p class="small">Everything (profiles, collected items, trial snapshots, label versions, comments, overrides, saved views) is stored in this browser. Export it to back up or to move to another PC.</p>
      <div class="flex"><button class="btn" id="exp">Export database (.json)</button><label class="btn">Import… <input type="file" id="imp" accept=".json" style="display:none"></label></div><div id="dmsg" class="small"></div></div>
    <div class="card"><h3>Stored</h3><div class="kv"><div>Profiles</div><div>${S.profiles.length}</div><div>Collected items</div><div>${S.raws}</div><div>Trials</div><div>${S.trials.length}</div><div>Trial snapshots</div><div>${Object.values(S.snaps).reduce((s, a) => s + a.length, 0)}</div><div>Label versions</div><div>${S.labels.length}</div><div>Events (computed)</div><div>${S.events.length}</div></div>
      <div class="flex" style="margin-top:8px"><button class="btn danger" id="wipe">Delete all collected data…</button></div></div></div>
    <div class="card" style="margin-top:10px"><h3>About</h3><p class="small">Version 2 · rule-based extraction (a Claude API step can replace it once approved) · data stays on this PC. The earlier rules demo with fictional data is in <a href="v1-demo/index.html">v1-demo</a> (clearly labelled demo data).</p></div>`;
  $("#exp").onclick = async () => download(`ci-monitor-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await db.exportAll()), "application/json");
  $("#imp").onchange = async e => { const f = e.target.files[0]; if (!f) return; if (!confirm("Importing replaces the data in this browser. Continue?")) return; const data = JSON.parse(await f.text()); delete data.meta; await db.importAll(data); location.reload(); };
  $("#wipe").onclick = async () => { if (!confirm("Delete all collected items, trial snapshots, label versions and run logs from this browser? Profiles, comments and overrides are kept. This cannot be undone.")) return; for (const s of ["raw", "trials", "snapshots", "labels", "runs"]) await db.clear(s); for (const p of S.profiles) { await db.del("meta", "ctgov-baseline-" + p.id); await db.del("meta", "openfda-baseline-" + p.id); } await db.del("meta", "lastBrowserRun"); location.reload(); };
}

boot().catch(e => { $("#main").innerHTML = `<div class="banner">Could not start: ${esc(e.message)}</div>`; console.error(e); });
