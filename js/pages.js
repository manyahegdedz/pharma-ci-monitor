/* =====================================================================
   NAVIGATION & WORKSPACE
   7 primary sections in the sidebar, contextual horizontal tabs per
   section, a "More" menu for less-used tools, hash routes so a browser
   refresh keeps the current page (#/section/tab[/entity]).
   ===================================================================== */

const ICON = {
  overview: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/></svg>',
  dash: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>',
  news: '<svg viewBox="0 0 24 24"><path d="M4 5h13v14H6a2 2 0 0 1-2-2z"/><path d="M17 9h3v8a2 2 0 0 1-2 2"/><path d="M7 9h7M7 13h7M7 17h4"/></svg>',
  clinical: '<svg viewBox="0 0 24 24"><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3"/><path d="M7 15h10"/></svg>',
  intel: '<svg viewBox="0 0 24 24"><path d="M3 21V8l6-4v17M9 21h12V10l-6-3"/><path d="M13 12h2M13 16h2M5 12h2M5 16h2"/></svg>',
  business: '<svg viewBox="0 0 24 24"><path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/></svg>',
  config: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/><path d="M12 12l6.4-6.4"/></svg>',   /* Monitoring Setup: radar */
  settings: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  reports: '<svg viewBox="0 0 24 24"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 17v-3M12 17v-6M16 17v-2"/></svg>',
  fih: '<svg viewBox="0 0 24 24"><circle cx="9" cy="7" r="3"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M17 4v6M14 7h6"/></svg>',
  cti: '<svg viewBox="0 0 24 24"><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3"/><path d="M7.5 14h9"/></svg>',
  pi360: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
  more: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>',
  collapse: '<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>',
  expand: '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>'
};
const cfgTab = t => () => { S.stab = t; rSettings(); };
/* One primary location per feature. Tabs with a 4th element `true` are hidden routes (reached by a button, not shown as tabs). */
const NAV = [
  { k: "dash", label: "Dashboard", tabs: [["main", "Dashboard", () => pDashboard()]] },
  { k: "news", label: "News & Alerts", tabs: [["latest", "Latest News", () => rNews()], ["alerts", "Alert History", () => pAlertHistory()], ["saved", "Saved articles", () => pSaved()], ["search", "Search results", () => pSearch(), true]] },
  { k: "reports", label: "Reports & Analytics", tabs: [["reports", "Reports", () => rReports()], ["trends", "Trends", () => pTrends()]] },
  { k: "pi360", label: "Intelligence 360°", tabs: [["main", "Intelligence 360°", () => pPi360("main")], ["priority", "Priority companies", () => piHubPage("priority")], ["bench", "Benchmarking", () => piHubPage("bench")], ["radar", "Threats & opportunities", () => piHubPage("radar")]] },
  { k: "fih", label: "FIH Tracker", tabs: [["dash", "Dashboard", () => pFih("dash")], ["fih", "FIH", () => pFih("fih")], ["notfih", "NOT FIH", () => pFih("notfih")], ["notsure", "Not sure", () => pFih("notsure")], ["excluded", "Excluded", () => pFih("excluded")], ["all", "All trials", () => pFih("all")], ["land", "Landscape", () => pFih("land")]] },
  { k: "cti", label: "Trials Intelligence", tabs: [["ask", "Ask", () => ctiPage("ask")], ["explorer", "Trial Explorer", () => ctiPage("explorer")], ["sites", "Site Intelligence", () => ctiPage("sites")], ["companies", "Company Intelligence", () => ctiPage("companies")], ["builder", "Dashboard Builder", () => ctiPage("builder")], ["saved", "Saved Analyses", () => ctiPage("saved")]] },
  { k: "config", label: "Monitoring Setup", tabs: [["profiles", "Profiles", cfgTab("profiles")], ["import", "Import", cfgTab("import"), true]] }
];
const MORE = { k: "settings", label: "Settings", tabs: [["general", "General", () => pAppSettings()], ["summary", "Summary", adminOnlyPage(() => pSummaryFormats())], ["rules", "Alert rules", adminOnlyPage(() => pRules())], ["check", "Scoring check", () => pScoreCheck()], ["people", "People", () => pPeople()]] };
const ALL_SECTIONS = [...NAV, MORE];
/* old page keys used by links inside pages (KPI tiles, "back" buttons) */
const LEGACY = { overview: ["dash", "main"], dash: ["dash", "main"], news: ["news", "latest"], trials: ["news", "latest"], readouts: ["news", "latest"], regulatory: ["news", "latest"], bd: ["news", "latest"], earnings: ["pi360", "main"], companies: ["pi360", "main"], assets: ["pi360", "main"], review: ["news", "latest"], reports: ["reports", "reports"], settings: ["config", "profiles"] };
const CFG_LEGACY = { collector: "sources", log: "sources", categories: "profiles", scoring: "profiles", companies: "profiles", keywords: "profiles", assets: "profiles", data: null };
function parseRoute() {
  const [sec, tab, ...rest] = (location.hash.replace(/^#\/?/, "") || "dash/main").split("/");
  const S0 = ALL_SECTIONS.find(s => s.k === sec) || NAV[0];
  const T0 = S0.tabs.find(t => t[0] === tab) || S0.tabs[0];
  return { sec: S0.k, tab: T0[0], ent: rest.length ? decodeURIComponent(rest.join("/")) : "" };
}
function go(sec, tab, ent) {
  const h = `#/${sec}/${tab || ""}${ent ? "/" + encodeURIComponent(ent) : ""}`;
  if (location.hash === h) render(); else location.hash = h;   // hashchange -> render
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", () => { closeDrawer(); render(); });

function renderShell(route) {
  // the indication selector applies to Monitor pages only (Dashboard, News & Alerts, Reports & Analytics): Explore sections use every watchlist and hide it
  const psel = document.getElementById("profileSel"); if (psel) psel.style.display = ["pi360", "fih", "cti"].includes(route.sec) ? "none" : "";
  const collapsed = S.app && S.app.collapsed;
  $("#layout").classList.toggle("collapsed", !!collapsed);
  const alertsN = (S.alerts || []).filter(a => Date.now() - new Date(a.at) < 86400000 && (S.pid === "all" || a.profileId === S.pid)).length;
  const navBtn = n => `<button class="nb ${route.sec === n.k ? "active" : ""}" data-go="${n.k}" title="${esc(n.label)}">${ICON[n.k]}<span class="lbl">${esc(n.label)}</span>${n.k === "news" && alertsN ? `<span class="cnt">${alertsN}</span>` : ""}</button>`;
  // sidebar as in Intelligence 360°: brand, then the sections in two groups, settings at the foot
  $("#nav").innerHTML = `<div class="nbrand"><span class="mark"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h4l3-7 4 14 3-7h4"/></svg></span><span class="lbl"><b>Pharma CI Monitor</b><small>Competitive intelligence</small></span></div>
    <div class="navlist"><div class="navgrp lbl">Monitor</div>${NAV.filter(n => ["dash", "news", "reports"].includes(n.k)).map(navBtn).join("")}
      <div class="navgrp lbl">Set up</div>${NAV.filter(n => !["dash", "news", "reports", "pi360", "cti", "fih"].includes(n.k)).map(navBtn).join("")}
      <div class="navgrp lbl">Explore</div>${NAV.filter(n => ["pi360", "cti", "fih"].includes(n.k)).map(navBtn).join("")}</div>
    <div class="navfoot"><button class="nb ${route.sec === "settings" ? "active" : ""}" data-go="settings/general" title="Settings">${ICON.settings}<span class="lbl">Settings</span></button>
    <button class="nb" id="collapseBtn" title="${collapsed ? "Expand sidebar" : "Collapse sidebar"}">${collapsed ? ICON.expand : ICON.collapse}<span class="lbl">Collapse</span></button></div>`;
  const sec = ALL_SECTIONS.find(s => s.k === route.sec), shown = sec.tabs.filter(t => !t[3]);
  // tabs only where a section has more than one page (the page title already names the section)
  $("#tabbar").innerHTML = shown.length > 1 ? sec.tabs.filter(t => !t[3] || t[0] === route.tab).map(t => `<button class="${(route.tab === t[0] || (sec.k === "pi360" && t[0] === "main" && !PI_HUB_TABS.includes(route.tab))) && (!route.ent || sec.k === "pi360") ? "active" : ""}" data-go="${sec.k}/${t[0]}">${esc(t[1])}</button>`).join("") : "";
  $("#collapseBtn").onclick = async () => { S.app.collapsed = !S.app.collapsed; await db.setMeta("appSettings", S.app); renderShell(route); };
}
document.addEventListener("click", e => {
  if (!e.target.closest("#morePop,#moreBtn")) $("#morePop").classList.remove("open");
  const gr = e.target.closest("[data-goreport]"); if (gr) { e.preventDefault(); S.rep = gr.dataset.goreport; go("reports", "reports"); return; }
  const g = e.target.closest("[data-go]"); if (!g) return;
  e.preventDefault(); e.stopPropagation(); $("#morePop").classList.remove("open");
  const [sec, tab] = g.dataset.go.split("/"); go(sec, tab || (ALL_SECTIONS.find(s => s.k === sec) || NAV[0]).tabs[0][0]);
}, true);
const wrapSettings = (title, lead, fn) => { $("#main").innerHTML = `<h2>${esc(title)}</h2><p class="lead">${esc(lead)}</p><div id="stbody"></div>`; fn(); };
const subPills = (key, items, cur) => `<div class="steps" style="margin-bottom:10px">${items.map(([k, l]) => `<button data-sub="${key}:${k}" class="${cur === k ? "active" : ""}">${esc(l)}</button>`).join("")}</div>`;

/* ---------------- News & Alerts ---------------- */
function pAlertHistory() {
  const { since, until } = periodRange();
  const list = (S.alerts || []).filter(a => S.pid === "all" || a.profileId === S.pid).filter(a => {
    if (since && new Date(a.at) < since) return false;
    if (until && new Date(a.at) > until) return false;
    const e = S.events.find(x => x.id === a.eventId);
    return e ? applyFilters([{ ...e, dismissed: false }], { keepAll: true, ignore: ["date"] }).length > 0 : (!S.f.band || a.band === S.f.band);
  });
  filterNote("the date range applies to when the alert was logged; the other filters apply to the alert's event.");
  $("#main").innerHTML = `<h2>Alert history</h2><p class="lead">Every alert, logged once. With Email alerts switched on (Settings), each indication's recipients get it from Outlook automatically; the Email column shows Queued, Sent or Failed. A draft (.eml) can still be downloaded.</p>
    <div class="flex" style="margin-bottom:8px"><span class="small muted">${list.length} alerts · scope: ${esc(S.pid === "all" ? "All indication profiles" : (S.profiles.find(p => p.id === S.pid) || {}).name || "")}</span><button class="btn sm right" id="ahCsv">Export CSV</button></div>
    <div class="tablewrap"><table><thead><tr><th>Logged</th><th>Priority</th><th>Event</th><th>Type</th><th>Profile</th><th>Delivery</th><th>Email</th><th>Draft</th></tr></thead><tbody>
    ${list.map(a => `<tr class="row" data-ev="${esc(a.eventId)}"><td class="small">${fmtIST(a.at)}</td><td>${pill(a.band)}</td><td>${esc(a.headline)}</td><td class="small">${esc(a.eventLabel)}</td><td class="small">${esc((S.profiles.find(p => p.id === a.profileId) || {}).name || a.profileId)}</td><td class="small">${esc(a.route)}</td><td>${mailStatusOf(a)}</td><td><button class="btn sm" data-aeml="${esc(a.eventId)}">.eml</button></td></tr>`).join("") || '<tr><td colspan="8" class="muted">No alerts yet.</td></tr>'}</tbody></table></div>`;
  $("#ahCsv").onclick = () => { const c = v => `"${String(v ?? "").replace(/"/g, '""')}"`; download("alert-history.csv", "﻿" + ["Logged,Priority,Event,Type,Profile,Delivery,Channel,Status", ...list.map(a => [a.at, a.band, a.headline, a.eventLabel, a.profileId, a.route, a.channel, a.status].map(c).join(","))].join("\r\n"), "text/csv"); };
}
function pSearch() {
  const q = (S.gq || "").trim(), ql = q.toLowerCase();
  const evs = q ? S.events.filter(e => !e.dismissed && [e.headline, e.companies.join(" "), e.assets.join(" "), e.trialIds.join(" "), e.text || "", e.targets.join(" ")].join(" ").toLowerCase().includes(ql)) : [];
  const ded = [...new Map(evs.map(e => [e.id, e])).values()].sort((a, b) => new Date(evDate(b)) - new Date(evDate(a)));
  const trials = q ? S.trials.filter(t => [t.nctId, t.current.title, t.current.acronym, t.current.sponsor, t.current.interventions.join(" ")].join(" ").toLowerCase().includes(ql)) : [];
  const assets = q ? uniq(S.profiles.flatMap(p => p.assets).filter(a => assetNames(a).some(n => n.toLowerCase().includes(ql))).map(a => a.name)) : [];
  const cos = q ? uniq(S.profiles.flatMap(p => p.companies).filter(c => companyNames(c).some(n => n.toLowerCase().includes(ql))).map(c => c.name)) : [];
  const st = q ? earningsCalls().flatMap(c => c.a.statements.filter(s => s.text.toLowerCase().includes(ql)).map(s => ({ ...s, call: c }))).slice(0, 30) : [];
  $("#main").innerHTML = `<h2>Search</h2><p class="lead">Searches all history, every profile: news headlines and text, companies, assets, clinical trial IDs and titles, and earnings statements.</p>
    <div class="fbar"><input class="in" id="sq" value="${esc(q)}" placeholder="e.g. tarlatamab, NCT05740566, DLL3, Amgen" style="flex:1;min-width:300px"><button class="btn primary" id="sgo">Search</button></div>
    ${!q ? '<div class="muted small">Type a term above or in the header search.</div>' : `
    <div class="small muted" style="margin-bottom:8px">${ded.length} news/events · ${trials.length} trials · ${assets.length} assets · ${cos.length} companies · ${st.length} earnings statements</div>
    ${assets.length || cos.length ? `<div class="card" style="margin-bottom:10px"><b class="small">Open intelligence view:</b> ${assets.map(a => ent("asset", a)).join(" · ")}${assets.length && cos.length ? " · " : ""}${cos.map(c => ent("company", c)).join(" · ")}</div>` : ""}
    <h3>News &amp; events</h3>${eventTable(ded.slice(0, 200))}
    <h3 style="margin-top:14px">Clinical trials (${trials.length})</h3><div class="tablewrap" style="max-height:300px"><table><tr><th>NCT</th><th>Title</th><th>Sponsor</th><th>Phase</th><th>Status</th></tr>${trials.slice(0, 100).map(t => `<tr class="row" data-trial="${t.nctId}"><td>${t.nctId}</td><td>${esc(t.current.title)}</td><td class="small">${esc(t.current.sponsor)}</td><td class="small">${esc(t.current.phase)}</td><td class="small">${esc(t.current.status)}</td></tr>`).join("") || '<tr><td colspan="5" class="muted small">None.</td></tr>'}</table></div>
    ${st.length ? `<h3 style="margin-top:14px">Earnings statements</h3>${st.map(s => `<div class="src small"><b>${esc(s.call.company)} ${s.call.q} ${s.call.fy}</b> · ${esc(s.type)} – “${esc(s.text)}”</div>`).join("")}` : ""}`}`;
  bindTable(ded, "search-results");
  const run = () => { S.gq = $("#sq").value; $("#gsearch").value = S.gq; pSearch(); };
  $("#sgo").onclick = run; $("#sq").onkeydown = e => { if (e.key === "Enter") run(); };
}

/* ---------------- Company & Asset Intelligence ---------------- */
const PHASES = ["Phase 1", "Phase 2", "Phase 3", "Approved"];
const PHASE_OPTS = ["Preclinical / Early assets", "Phase 1", "Phase 2", "Phase 3", "Approved"];
/* "Preclinical / Early assets": preclinical, IND-stage, Phase 0 / Early Phase 1, or early-development events without a stated phase */
const isEarly = (ph, et) => /preclinical|early phase 1|phase 0|\bIND\b|discovery/i.test(ph || "") || ((!ph || ph === "Not reported") && ["early_development", "pipeline_addition"].includes(et));
const phaseMatch = (want, ph, et) => !want || (want === "Preclinical / Early assets" ? isEarly(ph, et) : (ph || "").includes(want));
function assetStatus(a) {
  const names = assetNames(a);
  const trials = S.trials.filter(t => names.some(n => hasTerm([...t.current.interventions, ...t.current.interventionAliases, t.current.title].join(" | "), n)));
  const active = trials.filter(t => /recruiting|active|enrolling|not yet/i.test(t.current.status));
  const approved = S.labels.some(l => names.some(n => hasTerm(`${l.brand} ${l.generic}`, n)));
  const top = approved ? "Approved" : ["Phase 3", "Phase 2", "Phase 1"].find(ph => trials.some(t => t.current.phase.includes(ph))) || (a.phase || "Not reported");
  const evs = S.events.filter(e => e.trackedAssets.includes(a.name) && !e.dismissed).sort((x, y) => new Date(evDate(y)) - new Date(evDate(x)));
  return { trials, active, top, approved, last: evs[0], recent: evs.filter(e => Date.now() - new Date(evDate(e)) < 90 * 86400000).length, byPhase: ph => active.filter(t => t.current.phase.includes(ph)).length };
}
const scopeAssets = () => { const m = new Map(); activeProfiles().map(p => profileView(p, S.profiles)).flatMap(p => p.assets).forEach(a => m.set(a.name.toLowerCase(), a)); return [...m.values()]; };
/* shared filters for asset tables (pipeline, landscape): company, asset and highest stage */
const assetMatch = (name, company, top) => { const f = S.f; return (!f.asset || name === f.asset) && (!f.company || (company || "").toLowerCase().includes(f.company.toLowerCase())) && (!f.phase || top === f.phase); };
const ASSET_NOTE = "company, asset and phase (highest stage) apply. Date, priority and event type don't apply to the asset list.";
/* pipeline rows: tracked assets, optionally plus the most active untracked drugs found in the registry (was Reports › Competitive landscape) */
function pipelineRows(withUntracked) {
  const tracked = scopeAssets().map(a => ({ name: a.name, company: a.company, target: a.target, moa: a.moa, modality: a.modality, tracked: true, s: assetStatus(a) }));
  // Global Monitoring has no trial discoveries of its own: use those of the indication profiles
  const from = S.pid === "P-global" ? S.profiles.filter(p => p.kind !== "global" && inScope(p)) : activeProfiles();
  const disc = !withUntracked ? [] : from.flatMap(p => (S.discByProfile[p.id] || { assets: [] }).assets).filter(d => d.trials >= 2 && !tracked.some(t => t.name.toLowerCase() === d.name.toLowerCase())).slice(0, 40)
    .map(d => ({ name: d.name, company: d.sponsor, target: "", moa: "", modality: "", tracked: false, s: assetStatus({ name: d.name }) }));
  return [...tracked, ...disc].filter(r => assetMatch(r.name, r.company, r.s.top))
    .sort((a, b) => PHASES.indexOf(b.s.top) - PHASES.indexOf(a.s.top) || (a.target || "zz").localeCompare(b.target || "zz"));
}
function pPipeline() {
  const rows = pipelineRows(!!S.pipeUntracked), nT = rows.filter(r => r.tracked).length;
  filterNote(ASSET_NOTE);
  const cos = uniq(rows.map(r => r.company || "Unassigned"));
  const cell = r => `<div style="margin:2px 0"><span class="ent" data-ent="asset" data-name="${esc(r.name)}">${esc(r.name)}</span>${r.tracked ? "" : ' <span class="tag">not tracked</span>'} <span class="small muted">${esc(r.target || "")}${r.s.active.length ? ` · ${r.s.active.length} active trials` : ""}</span></div>`;
  $("#main").innerHTML = `<h2>Pipeline</h2><p class="lead">Assets at their most advanced stage (registry phase or US approval). Click an asset for its history. Targets come from your asset list and are never guessed.</p>
    <div class="flex noprint" style="margin-bottom:8px"><label class="small"><input type="checkbox" id="pipeUn" ${S.pipeUntracked ? "checked" : ""}> Include untracked drugs found in the registry (2+ trials)</label>
      <span class="small muted">${nT} tracked${S.pipeUntracked ? ` · ${rows.length - nT} untracked` : ""}</span><span class="right flex"><button class="btn sm" id="pipeX">Export to Excel</button><button class="btn sm" onclick="window.print()">Print / PDF</button></span></div>
    <div class="tablewrap"><table><thead><tr><th>Company</th>${PHASES.map(p => `<th>${p}</th>`).join("")}<th>Not reported</th></tr></thead><tbody>
    ${cos.map(c => `<tr><td><b>${c === "Unassigned" ? "Unassigned" : ent("company", c)}</b></td>${[...PHASES, "Not reported"].map(ph => `<td>${rows.filter(r => (r.company || "Unassigned") === c && (r.s.top === ph || (ph === "Not reported" && !PHASES.includes(r.s.top)))).map(cell).join("")}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="6" class="muted small">No tracked assets in this scope. Add them in Monitoring Setup › Profiles › Edit › Keywords (drug names, codes &amp; assets).</td></tr>`}</tbody></table></div>`;
  $("#pipeUn").onchange = e => { S.pipeUntracked = e.target.checked; pPipeline(); };
  $("#pipeX").onclick = async () => { const head = ["Asset", "Tracked", "Company", "Target", "MoA", "Modality", "Highest stage", "Active P1", "Active P2", "Active P3", "Registry trials", "Events 90d", "Latest development"];
    const data = rows.map(r => [r.name, r.tracked ? "Yes" : "No", r.company, r.target, r.moa, r.modality, r.s.top, r.s.byPhase("Phase 1"), r.s.byPhase("Phase 2"), r.s.byPhase("Phase 3"), r.s.trials.length, r.s.recent, r.s.last ? r.s.last.headline : ""]);
    try { await loadScript("https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ...data]), "Pipeline"); XLSX.writeFile(wb, "pipeline.xlsx"); }
    catch { const c = v => `"${String(v ?? "").replace(/"/g, '""')}"`; download("pipeline.csv", "﻿" + [head, ...data].map(r => r.map(c).join(",")).join("\r\n"), "text/csv"); } };
}

/* ---------------- Reports & Analytics ---------------- */
/* Intelligence 360° – the page in pi360/index.html, shown inside the dashboard. Just before it starts it calls
   pi360Live() (js/pi360live.js), which replaces its built-in demonstration dataset with the monitor's live data.
   It reads the data only; it does not change anything in the monitor. */
/* a company or drug name clicked elsewhere opens its page here (#/pi360/main/company:Name or asset:Name) */
function pi360Hash() {
  const ent = parseRoute().ent || "", m = ent.match(/^(company|asset):(.+)$/); if (!m) return "";
  const slug = s => String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "").slice(0, 40), n = m[2].toLowerCase();
  if (m[1] === "company") { const c = S.profiles.flatMap(p => p.companies || []).find(c => [c.name, ...(c.aliases || []), ...(c.previousNames || []), ...(c.subsidiaries || [])].some(x => String(x).toLowerCase() === n)); return c ? "#company-" + slug(c.name) : ""; }   // not on a watchlist: no page there, open the overview
  const a = S.profiles.flatMap(p => p.assets || []).find(a => [a.name, a.generic, a.brand, ...(a.codes || []), ...(a.aliases || [])].some(x => x && String(x).toLowerCase() === n));
  return a ? "#asset-" + slug(a.name) : "";   // a drug that is not on a watchlist has no page there: open the overview
}
/* Intelligence 360° sections as the dashboard's own tabs (same look as every other section, no frame or box).
   [dashboard tab key, label, section in pi360/index.html]; sections with no live source (patents, financials,
   early-stage samples) and the technical pages (data operations, architecture) are left out. */
const PI_TABS = [["main", "Overview", "dashboard"], ["companies", "Companies"], ["assets", "Drugs"], ["trials", "Trials"], ["tas", "Therapy areas"], ["modalities", "Modalities"],
  ["evidence", "Evidence"], ["regulatory", "Regulatory"], ["news", "News"], ["deals", "Deals"], ["graph", "Graph"], ["assistant", "Assistant"], ["reports", "Reports"]];
async function pPi360(key = "main") {
  if (!S.piPrio && typeof piPrioList === "function") { try { await piPrioList(); } catch (e) { } }   // Intelligence 360° covers the priority companies (BMS, BI + added)
  const sect = (PI_TABS.find(t => t[0] === key) || PI_TABS[0]), target = pi360Hash() || "#" + (sect[2] || sect[0]);
  const fr = $("#pi360frame");
  if (fr && fr.contentWindow) {   // already open: just switch its section, no reload
    try { if (fr.contentWindow.location.hash !== target) fr.contentWindow.location.hash = target.slice(1); } catch (e) { fr.contentWindow.postMessage({ pi360Go: target.slice(1) }, "*"); }   // opened from a folder: ask by message
    return sizePi360();
  }
  $("#main").innerHTML = `<iframe id="pi360frame" src="pi360/index.html?v=20261128L&embed=1${target}" title="Intelligence 360°" style="display:block;width:100%;border:0;background:transparent"></iframe>`;
  sizePi360();
}
/* the page fills the space under the tab bar; it scrolls inside, so the dashboard page itself does not */
function sizePi360() {
  const fr = $("#pi360frame"); if (!fr) return;
  const pad = parseFloat(getComputedStyle($("#main")).paddingBottom) || 0;
  fr.style.height = Math.max(480, window.innerHeight - fr.getBoundingClientRect().top - pad - 4) + "px";
}
window.addEventListener("resize", () => sizePi360());
/* called by the 360° page when its section changes (a link inside it): highlight the matching tab */
window.pi360Nav = navKey => {
  const t = PI_TABS.find(x => (x[2] || x[0]) === navKey); if (!t) return;
  const r = parseRoute(); if (r.sec !== "pi360" || r.tab === t[0]) return;
  history.replaceState(null, "", `#/pi360/${t[0]}`); renderShell(parseRoute());
};
function pTrends() {
  const months = [...Array(12)].map((_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 11 + i); return d.toISOString().slice(0, 7); });
  const evs = [...new Map(applyFilters(scopeEvents(), { ignore: ["date"] }).map(e => [e.id, e])).values()];
  filterNote("trends always cover the last 12 months, so the date filter doesn't apply. All other filters do; the trial row uses company, asset, phase and sub-indication.");
  const cats = ["Clinical", "Regulatory", "BD", "Commercial", "Scientific", "Corporate"];
  const cell = (n, max) => `<td style="text-align:center;background:${n ? `rgba(31,95,168,${0.1 + 0.6 * n / (max || 1)})` : "#fff"};color:${n / (max || 1) > 0.6 ? "#fff" : "inherit"}">${n || ""}</td>`;
  const grid = (rows, keyOf) => { const m = rows.map(([, f]) => months.map(mo => evs.filter(e => String(evDate(e)).slice(0, 7) === mo && f(e)).length)); const max = Math.max(1, ...m.flat()); return rows.map(([l], i) => `<tr><td>${esc(l)}</td>${m[i].map(n => cell(n, max)).join("")}<td><b>${m[i].reduce((a, b) => a + b, 0)}</b></td></tr>`).join(""); };
  const topCos = Object.entries(countBy(evs, e => e.companies.slice(0, 1))).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([c]) => c);
  const trialsNew = months.map(mo => S.trials.filter(t => (t.current.firstPosted || "").slice(0, 7) === mo && activeProfiles().some(p => t.profileIds.includes(p.id) || p.kind === "global") && trialMatch(t)).length);
  const hdr = `<tr><th></th>${months.map(m => `<th>${new Date(m + "-15").toLocaleString("en-GB", { month: "short", year: "2-digit" })}</th>`).join("")}<th>Total</th></tr>`;
  $("#main").innerHTML = `<h2>Trends</h2><p class="lead">Relevant developments per month (last 12 months). Months before monitoring started may be incomplete.</p>
    <h3>By development category</h3><div class="tablewrap"><table class="qtable">${hdr}${grid(cats.map(c => [c, e => e.category === c]))}</table></div>
    <h3 style="margin-top:12px">By company (most active)</h3><div class="tablewrap"><table class="qtable">${hdr}${grid(topCos.map(c => [c, e => e.companies.includes(c)]))}</table></div>
    <h3 style="margin-top:12px">New clinical trial registrations (ClinicalTrials.gov first posted)</h3><div class="tablewrap"><table class="qtable">${hdr}<tr><td>Trials</td>${trialsNew.map(n => cell(n, Math.max(1, ...trialsNew))).join("")}<td><b>${trialsNew.reduce((a, b) => a + b, 0)}</b></td></tr></table></div>`;
}
/* data exports (was the Export tab) – shown at the bottom of Reports */
function dataExports(box) {
  // trials belong to indication profiles; under Global Monitoring use all of them
  const evs = applyFilters(scopeEvents(), { keepAll: true }), ps = S.pid === "P-global" ? S.profiles.filter(p => p.kind !== "global" && inScope(p)) : activeProfiles(), trs = S.trials.filter(t => ps.some(p => t.profileIds.includes(p.id)) && trialMatch(t, ps));
  box.innerHTML = `<div class="rbox noprint"><div class="rbl">Raw data <span class="hinfo" data-tip="Everything in the current scope and filters, with summaries, matched keywords and sources. Backups are in Settings › Data.">${IC.info}</span></div>
    <div class="rrow"><span>All news &amp; events <b>${evs.length}</b></span><span class="flex"><button class="btn sm" data-ex="evx">Excel</button><button class="btn sm" data-ex="evc">CSV</button></span></div>
    <div class="rrow"><span>Clinical trials <b>${trs.length}</b></span><button class="btn sm" data-ex="tr">CSV</button></div></div>`;
  const all = evs.map(e => ({ ...e, matchedBy: (e.matched || []).map(m => m.term) }));
  $$("[data-ex]").forEach(b => b.onclick = async () => {
    const k = b.dataset.ex;
    if (k === "evx" || k === "evc") return exportEvents(all, "ci-events", k === "evx" ? "xlsx" : "csv");
    if (k === "tr") { const c = v => `"${String(v ?? "").replace(/"/g, '""')}"`; return download("trials.csv", "﻿" + ["NCT,Title,Sponsor,Phase,Status,Enrolment,PCD,PCD type,SCD,SCD type,First posted,Last updated", ...trs.map(t => { const r = t.current; return [t.nctId, r.title, r.sponsor, r.phase, r.status, r.enrollment, r.pcd, r.pcdType, r.scd, r.scdType, r.firstPosted, r.lastUpdated].map(c).join(","); })].join("\r\n"), "text/csv"); }
  });
}

/* ---------------- More › Application settings ---------------- */
function pAppSettings() {
  const a = S.app;
  $("#main").innerHTML = `<h2>General settings</h2><p class="lead">Preferences for this PC. Monitoring rules are in Monitoring Setup.</p>
    <div class="card"><div class="form">
    <label>Default date range</label><select class="in" id="asDate" style="width:200px">${[["1", "Last 24 h"], ["7", "Last 7 days"], ["30", "Last 30 days"], ["90", "Last 90 days"], ["365", "Last 12 months"], ["all", "All history"], ["custom", "Custom range…"]].map(([v, l]) => `<option value="${v}" ${a.defaultDate === v ? "selected" : ""}>${l}</option>`).join("")}</select>
    <label class="asCust" style="${a.defaultDate === "custom" ? "" : "display:none"}">Custom range</label><div class="asCust" style="display:${a.defaultDate === "custom" ? "flex" : "none"};gap:6px;align-items:center"><input class="in" type="date" id="asFrom" value="${esc(a.defaultFrom || "")}"> to <input class="in" type="date" id="asTo" value="${esc(a.defaultTo || "")}"><span class="small muted">leave one empty for an open end</span></div>
    <label>Monitoring scope on start</label><select class="in" id="asScope" style="width:260px"><option value="">Last used</option>${scopeOptions(a.defaultScope).replace(/ selected/g, "")}</select>
    ${db.cloud ? "" : `<label>Collect automatically on open</label><label class="small"><input type="checkbox" id="asAuto" ${a.autoRun !== false ? "checked" : ""}> run due profiles when the dashboard opens</label>`}
    ${db.cloud && isAdminUser() ? `<label>Server collection</label><div><label class="small"><input type="checkbox" id="asSrv" ${a.serverRun !== false ? "checked" : ""}> collect, score and queue alerts on the server every 3 hours – no PC needed</label><div class="small muted" id="asSrvLast">Checking the last server run…</div></div>` : ""}
    <label>Sidebar</label><label class="small"><input type="checkbox" id="asColl" ${a.collapsed ? "checked" : ""}> collapsed (icons only)</label>
    <label>Colour theme</label><div class="themes">${Object.entries(THEMES).map(([k, t]) => `<button class="theme ${themeKey() === k ? "on" : ""}" data-theme="${k}" title="${esc(t.name)}"><span class="sw"><i style="background:${t.hdr}"></i><i style="background:${t.accent}"></i><i style="background:${t.ramp[3]}"></i><i style="background:${t.soft}"></i></span>${esc(t.name)}</button>`).join("")}<div class="small muted" style="width:100%">Applies immediately; charts follow the theme.</div></div>
    <label>Contact email for SEC filings</label><div><input class="in" id="asSec" type="email" value="${esc(a.secContact || "")}" ${isAdminUser() ? "" : 'disabled title="Shared setting – only admins can change it"'} placeholder="e.g. ci-team@yourcompany.com" style="width:280px"><div class="small muted">The SEC asks automated readers to say who is asking. This email is sent to sec.gov with each request for the official filings of Pfizer, BMS, Jazz, Zai Lab, BioNTech and AstraZeneca. A team mailbox is best. Leave empty to skip SEC filings.</div></div>
    <label></label><div><button class="btn primary" id="asSave">Save</button> <span id="asMsg" class="small"></span></div></div></div>`;
  if (a.defaultScope) $("#asScope").value = a.defaultScope;
  $("#asDate").onchange = e => $$(".asCust").forEach(x => { x.style.display = e.target.value !== "custom" ? "none" : x.tagName === "DIV" ? "flex" : ""; });
  if ($("#asSrvLast")) db.getMeta("serverRun", null).then(r => { const el = $("#asSrvLast"); if (!el) return;
    el.innerHTML = !r ? "Not run yet – set up the schedule in supabase/README.md, step 7." : `Last server run ${fmtIST(r.at)}: ${r.feeds ? r.feeds.items : 0} new news items from ${r.feeds ? r.feeds.feeds : 0} feeds, ${(r.apis && r.apis.indications || []).length} indication(s) checked in the trial / literature / FDA databases, ${r.newAlerts || 0} new alert(s).${Date.now() - new Date(r.at) > 7 * 3600000 ? ' <span class="scwarn">Older than 7 hours – check the schedule (GitHub › Actions › Server collection).</span>' : ""}`; });
  $$("[data-theme]").forEach(b => b.onclick = async () => { S.app.theme = b.dataset.theme; applyTheme(S.app.theme); await db.setMeta("appSettings", S.app); render(); });
  $("#asSave").onclick = async () => { const sec = $("#asSec").value.trim(); if (sec && !EMAIL_RX.test(sec)) { $("#asMsg").innerHTML = '<span class="pill v-bad">Check the SEC contact email</span>'; return; }
    Object.assign(S.app, { defaultDate: $("#asDate").value, defaultFrom: $("#asFrom").value, defaultTo: $("#asTo").value, defaultScope: $("#asScope").value, autoRun: $("#asAuto") ? $("#asAuto").checked : S.app.autoRun, ...($("#asSrv") ? { serverRun: $("#asSrv").checked } : {}), collapsed: $("#asColl").checked, secContact: sec }); await db.setMeta("appSettings", S.app); renderShell(parseRoute());
    const w = await writeCollectorConfig(); $("#asMsg").innerHTML = `<span class="pill v-ok">Saved</span>${sec && !w ? ' <span class="small muted">Allow sending from this browser (Email alerts below) so the collector receives the SEC email.</span>' : ""}`; };
  const box = document.createElement("div"); $("#main").appendChild(box);
  const drawMail = () => { box.innerHTML = mailSettingsCard(); bindMailSettings(drawMail); };
  if (!db.cloud) loadOutbox().then(drawMail);   // with the shared database the server sends email; recipients are set in each indication
}
