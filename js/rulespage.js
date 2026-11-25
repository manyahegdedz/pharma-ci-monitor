/* =====================================================================
   SETTINGS › ALERT RULES (Design Guide, Areas 3 and 4)
   One screen: my priority map (16 event types), the three ready-made
   switches, my IF/THEN rules (two conditions at most, from dropdowns) and
   my thresholds. A preview shows how many High / Medium / Low alerts the
   last 30 days would have produced. Every save keeps a version; each area
   has Reset to default and Compare with default.
   ===================================================================== */
const MAX_RULES = 25;
function tierSelect(attr, val, def) { return `<select class="in sm" ${attr}>${TIERS.map(t => `<option ${t === val ? "selected" : ""}>${t}</option>`).join("")}</select>${val !== def ? ' <span class="pill v-warn" title="Different from the team default">changed</span>' : ""}`; }
/* preview: levels the last 30 days would get with the given settings (no data is changed) */
function previewCounts(draft) {
  const keep = { m: S.tierMap, r: S.tierRules, s: S.tierSwitches, t: S.thresholds }, since = Date.now() - 30 * 86400000;
  Object.assign(S, { tierMap: draft.map, tierRules: draft.rules, tierSwitches: draft.switches, thresholds: draft.thresholds });
  const out = { High: 0, Medium: 0, Low: 0, now: { High: 0, Medium: 0, Low: 0 } };
  try {
    for (const e of S.events) {
      if (e.relevance !== "Relevant" || e.untracked || new Date(evDate(e)) < since) continue;
      const p = S.profiles.find(x => x.id === e.profileId); if (!p) continue;
      out.now[e.band] = (out.now[e.band] || 0) + 1;
      out[tierFor(e, p.kind === "global" ? profileView(p, S.profiles) : p).band]++;
    }
  } finally { Object.assign(S, { tierMap: keep.m, tierRules: keep.r, tierSwitches: keep.s, thresholds: keep.t }); }
  return out;
}
const ruleHits = (r) => { const since = Date.now() - 30 * 86400000; return S.events.filter(e => e.relevance === "Relevant" && new Date(evDate(e)) >= since && ruleMatches(r, e, S.profiles.find(p => p.id === e.profileId) || {})).length; };
function ruleConflicts(rules) {
  const out = {}; rules.forEach((a, i) => rules.forEach((b, j) => { if (j <= i || a.off || b.off) return;
    const same = JSON.stringify(a.conds) === JSON.stringify(b.conds), opp = (x, y) => (x === "up" && y === "down") || (TIERS.includes(x) && TIERS.includes(y) && x !== y);
    if (same && (opp(a.action, b.action) || opp(b.action, a.action))) { out[i] = out[j] = true; } })); return out;
}
function pRules() {
  const d = { map: { ...(S.tierMap || {}) }, rules: JSON.parse(JSON.stringify(S.tierRules || [])), switches: { ...(S.tierSwitches || {}) }, thresholds: JSON.parse(JSON.stringify(S.thresholds || {})) };
  const T = () => { const keep = S.thresholds; S.thresholds = d.thresholds; const t = thr(); S.thresholds = keep; return t; };
  let showAll = Object.keys(d.map).some(k => Object.keys(GUIDE_TYPES).indexOf(k) >= 6);   // open the full list when a hidden type was changed
  const draw = () => {
    const t = T(), conf = ruleConflicts(d.rules), pc = previewCounts(d);
    const valueOpts = f => f === "event" ? Object.values(GUIDE_TYPES).map(g => g.label) : f === "watchlist" ? S.profiles.map(p => p.name) : f === "source" ? ["Company press release", "Regulator", "Trial registry", "Journal", "Trade press"] : f === "regulator" ? WATCH_REGIONS : null;
    const condUI = (r, ri, c, ci) => { const vals = valueOpts(c.field);
      return `<select class="in sm" data-rf="${ri}|${ci}">${Object.entries(RULE_FIELDS).map(([k, f]) => `<option value="${k}" ${c.field === k ? "selected" : ""}>${f.label}</option>`).join("")}</select>
        ${vals ? `<select class="in sm" data-rv="${ri}|${ci}">${vals.map(v => `<option ${c.value === v ? "selected" : ""}>${esc(v)}</option>`).join("")}</select>` : `<input class="in sm" data-rv="${ri}|${ci}" value="${esc(c.value || "")}" placeholder="value" style="width:170px">`}`; };
    // Design Guide screens: "My priority settings" (radio grid + toggles) and "My alert thresholds" (bar + cut-offs)
    const toggle = (attr, on, label, sub) => `<label class="gtoggle ${on ? "on" : ""}"><input type="checkbox" ${attr} ${on ? "checked" : ""}><span class="gsw"><i></i></span><span>${label}${sub ? `<span class="gsub">${sub}</span>` : ""}</span></label>`;
    const types = Object.entries(GUIDE_TYPES), shown = showAll ? types : types.slice(0, 6);
    const mapRows = shown.map(([k, g]) => { const v = d.map[k] || g.tier, changed = v !== g.tier;
      return `<tr class="${changed ? "gchanged" : ""}"><td><span class="gtype" title="${esc(g.examples)}">${esc(g.label)}</span>${changed ? `<span class="gnote">your change; team default is ${g.tier}</span>` : ""}</td>${TIERS.map(x => `<td class="gc"><label class="gdot gdot-${x} ${v === x ? "on" : ""}" title="${x}"><input type="radio" name="gm-${k}" data-map="${k}" value="${x}" ${v === x ? "checked" : ""}></label></td>`).join("")}</tr>`; }).join("");
    const MAXV = { pcd: 12, scd: 24, enrol: 60, sites: 100 }, SUB = { pcd: "months moved, earlier or later", scd: "months moved, earlier or later", enrol: "% change in planned patients", sites: "% change in sites or countries" };
    const bar = k => { const x = t[k], mx = Math.max(MAXV[k] || 12, x.high * 1.6), pos = v => Math.min(100, (v / mx) * 100);
      return `<div class="gbar"><div class="gseg gLow" style="width:${pos(x.low)}%">LOW</div><div class="gseg gMedium" style="width:${pos(x.high) - pos(x.low)}%">MEDIUM</div><div class="gseg gHigh" style="width:${100 - pos(x.high)}%">HIGH</div>
        <span class="gpin" style="left:${pos(x.low)}%"></span><span class="gpin" style="left:${pos(x.high)}%"></span></div>
        <div class="gticks"><span style="left:0">0</span><span style="left:${pos(x.low)}%">${x.low}</span><span style="left:${pos(x.high)}%">${x.high}</span><span style="right:0;left:auto">${Math.round(mx)}+ ${x.unit}</span></div>`; };
    const cut = k => `<span class="gcut">Low below <input class="in sm" type="number" min="0" data-th="${k}|low" value="${t[k].low}"> ${t[k].unit}</span><span class="gcut">High above <input class="in sm" type="number" min="0" data-th="${k}|high" value="${t[k].high}"> ${t[k].unit}</span>`;
    $("#main").innerHTML = `<div class="flex"><h2 style="margin:0">Alert rules</h2><span class="right flex">${historyBox("map")}<button class="btn sm" id="rCompare">Compare with default</button></span></div>
      <p class="small muted" style="margin:6px 0 12px">Three levels only. The last rule that applies wins: team map → your map → thresholds → your rules → a manual move. Rules never go above High or below Low, and “raise / lower” moves one level.</p>
      <div class="rpreview"><b>Last 30 days with these settings:</b> ${TIERS.map(x => `<span class="pill p-${x}">${x} ${pc[x]}</span> <span class="small muted">(now ${pc.now[x] || 0})</span>`).join(" &nbsp; ")}</div>
      <div class="rgrid2">
      <div class="gcard"><div class="ghead"><h3>My priority settings</h3><button class="btn sm" id="rReset">Reset to team defaults</button></div>
        <table class="gmap"><tr><th>Event type</th>${TIERS.map(x => `<th class="gc">${x}</th>`).join("")}</tr>${mapRows}</table>
        <a href="#" id="rAll" class="glink">${showAll ? "Show fewer" : `Show all ${types.length} event types`}</a>
        <div class="glabel">Adjust rules</div>
        ${Object.entries(TIER_SWITCHES).map(([k, s]) => toggle(`data-sw="${k}"`, d.switches[k] ?? s.on, esc(s.label))).join("")}
        ${d.rules.map((r, ri) => toggle(`data-ron="${ri}"`, !r.off, esc(ruleText(r)), `${ruleHits(r)} item(s) in the last 30 days${conf[ri] ? " · contradicts another rule" : ""}`)).join("")}</div>
      <div class="gcard"><div class="ghead"><h3>My rules</h3><span class="small muted">${d.rules.length} / ${MAX_RULES}</span></div>
          <div class="small muted" style="margin:0 0 8px">IF up to two conditions (AND) THEN one action, built from dropdowns. Applied in this order.</div>
          ${d.rules.map((r, ri) => `<div class="rrule ${r.off ? "off" : ""} ${conf[ri] ? "conf" : ""}"><div class="flex" style="flex-wrap:wrap;gap:6px"><b>IF</b>${r.conds.map((c, ci) => (ci ? "<b>AND</b>" : "") + condUI(r, ri, c, ci)).join("")}
            ${r.conds.length < 2 ? `<button class="btn sm" data-radd="${ri}">+ AND</button>` : `<button class="btn sm" data-rdel2="${ri}">− AND</button>`}
            <b>THEN</b><select class="in sm" data-ra="${ri}">${Object.entries(RULE_ACTIONS).map(([k, l]) => `<option value="${k}" ${r.action === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>
            <div class="flex small" style="margin-top:4px"><span class="muted">${ruleHits(r)} item(s) matched in the last 30 days</span>${conf[ri] ? '<span class="pill v-bad">contradicts another rule</span>' : ""}<span class="right flex"><button class="btn sm" data-rup="${ri}" ${ri ? "" : "disabled"}>↑</button><button class="btn sm danger" data-rrm="${ri}">${IC.x}</button></span></div></div>`).join("") || '<div class="small muted">No rules yet.</div>'}
          <button class="btn sm primary" id="rNew" ${d.rules.length >= MAX_RULES ? "disabled" : ""} style="margin-top:8px">+ New rule</button></div>
      </div>
      <div class="gcard" style="margin-top:14px"><div class="ghead"><h3>My alert thresholds</h3><button class="btn sm" id="tReset">Reset</button></div>
        <div class="small muted" style="margin:-4px 0 6px">The size of a reported change sets the level. Applies only when the previous and new values are both known.</div>
        <div class="gmeasure"><div class="gmtitle">${toggle(`data-ton="pcd"`, t.pcd.on, `<b>${esc(t.pcd.label)}</b>`, SUB.pcd)}</div>${bar("pcd")}
          <div class="gcuts">${cut("pcd")}<label class="small wchk"><input type="checkbox" data-ton="accel" ${t.accel.on ? "checked" : ""}> Treat acceleration one level higher</label></div>
          <div class="small muted">Preview, last 30 days with these settings: ${pc.High} High · ${pc.Medium} Medium · ${pc.Low} Low</div></div>
        ${["scd", "enrol", "sites"].map(k => `<div class="gmeasure grow"><div class="gmtitle">${toggle(`data-ton="${k}"`, t[k].on, `<b>${esc(t[k].label)}</b>`, SUB[k])}</div><div class="gcuts">${cut(k)}</div></div>`).join("")}
        ${["status", "deal", "regulator"].map(k => `<div class="gmeasure grow"><div class="gmtitle">${toggle(`data-ton="${k}"`, t[k].on, `<b>${esc(t[k].label)}</b>`, "type of change: a level per option")}</div><div class="tmap">${Object.entries(t[k].map).map(([o, v]) => `<span class="small">${esc(o)} ${tierSelect(`data-tm="${k}|${esc(o)}"`, v, THRESH_DEFAULT[k].map[o])}</span>`).join("")}</div></div>`).join("")}
        <div id="thErr" class="small" style="color:#b42318"></div></div>
      <div class="flex" style="margin-top:12px"><button class="btn primary" id="rSave">Save</button><span id="rMsg" class="small"></span><span class="small muted">New settings apply from the next collection run; past alerts are not re-sent.</span></div>`;
    $$("[data-map]").forEach(s => s.onchange = () => { const k = s.dataset.map; if (s.value === GUIDE_TYPES[k].tier) delete d.map[k]; else d.map[k] = s.value; draw(); });
    $("#rAll").onclick = ev => { ev.preventDefault(); showAll = !showAll; draw(); };
    $("#tReset").onclick = () => { d.thresholds = {}; draw(); };
    $$("[data-sw]").forEach(c => c.onchange = () => { d.switches[c.dataset.sw] = c.checked; draw(); });
    $("#rNew") && ($("#rNew").onclick = () => { d.rules.push({ conds: [{ field: "event", value: "Trial registry change" }], action: "High" }); draw(); });
    $$("[data-rf]").forEach(s => s.onchange = () => { const [ri, ci] = s.dataset.rf.split("|"); d.rules[ri].conds[ci] = { field: s.value, value: "" }; draw(); });
    $$("[data-rv]").forEach(s => s.onchange = () => { const [ri, ci] = s.dataset.rv.split("|"); d.rules[ri].conds[ci].value = s.value; draw(); });
    $$("[data-ra]").forEach(s => s.onchange = () => { d.rules[s.dataset.ra].action = s.value; draw(); });
    $$("[data-radd]").forEach(b => b.onclick = () => { d.rules[b.dataset.radd].conds.push({ field: "watchlist", value: (S.profiles[0] || {}).name || "" }); draw(); });
    $$("[data-rdel2]").forEach(b => b.onclick = () => { d.rules[b.dataset.rdel2].conds.pop(); draw(); });
    $$("[data-ron]").forEach(c => c.onchange = () => { d.rules[c.dataset.ron].off = !c.checked; draw(); });
    $$("[data-rup]").forEach(b => b.onclick = () => { const i = +b.dataset.rup; [d.rules[i - 1], d.rules[i]] = [d.rules[i], d.rules[i - 1]]; draw(); });
    $$("[data-rrm]").forEach(b => b.onclick = () => { d.rules.splice(+b.dataset.rrm, 1); draw(); });
    $$("[data-ton]").forEach(c => c.onchange = () => { const k = c.dataset.ton; d.thresholds[k] = { ...(d.thresholds[k] || {}), on: c.checked }; draw(); });
    $$("[data-th]").forEach(i => i.onchange = () => { const [k, f] = i.dataset.th.split("|"); d.thresholds[k] = { ...(d.thresholds[k] || {}), [f]: +i.value }; const x = T()[k];
      if (!(x.high > x.low)) { $("#thErr").textContent = `${x.label}: the High cut-off must be larger than the Low cut-off.`; return; } draw(); });
    $$("[data-tm]").forEach(s => s.onchange = () => { const [k, o] = s.dataset.tm.split("|"); d.thresholds[k] = { ...(d.thresholds[k] || {}), map: { ...((d.thresholds[k] || {}).map || {}), [o]: s.value } }; draw(); });
    $("#rSave").onclick = async () => {
      const t = T(); const bad = ["pcd", "scd", "enrol", "sites"].find(k => !(t[k].high > t[k].low)); if (bad) { $("#rMsg").innerHTML = `<span class="pill v-bad">${esc(t[bad].label)}: High must be larger than Low</span>`; return; }
      if (d.rules.some(r => r.conds.some(c => !String(c.value || "").trim()))) { $("#rMsg").innerHTML = '<span class="pill v-bad">Every rule condition needs a value</span>'; return; }
      await saveArea("map", Object.keys(d.map).length ? d.map : null); await saveArea("rules", d.rules.length ? d.rules : null);
      await saveArea("switches", Object.keys(d.switches).length ? d.switches : null); await saveArea("thresholds", Object.keys(d.thresholds).length ? d.thresholds : null);
      await rebuild(); $("#rMsg").innerHTML = '<span class="pill v-ok">Saved</span>'; setTimeout(pRules, 800);
    };
    $("#rReset").onclick = async () => { if (!confirm("Reset your priority map, rules, switches and thresholds to the team defaults?")) return; for (const a of ["map", "rules", "switches", "thresholds"]) await saveArea(a, null); await rebuild(); pRules(); };
    $("#rCompare").onclick = () => modalShell("tags", `<div><div class="small muted">Compare with default</div><div class="cim-title">Alert rules</div></div>`,
      `<table class="qtable"><tr><th>Event type</th><th>Team default</th><th>Yours</th></tr>${Object.entries(GUIDE_TYPES).map(([k, g]) => `<tr><td>${esc(g.label)}</td><td>${g.tier}</td><td><b>${(S.tierMap || {})[k] || g.tier}</b></td></tr>`).join("")}</table>
       <div class="small" style="margin-top:10px">Your rules: ${(S.tierRules || []).length ? (S.tierRules || []).map(r => esc(ruleText(r))).join("<br>") : "none"}.<br>Thresholds changed: ${Object.keys(S.thresholds || {}).join(", ") || "none"}.</div>`, "");
    bindHistory("map", pRules);
  };
  draw();
}
/* a manual move offers to become a rule ("Always do this for [event type] in [watchlist]?") */
async function offerRuleFromMove(ev, band) {
  const p = S.profiles.find(x => x.id === ev.profileId); if (!p) return;
  if (!confirm(`Always set “${ev.eventLabel}” in “${p.name}” to ${band}?\n\nOK saves this as a rule (Settings › Alert rules). Cancel moves only this alert.`)) return;
  const rules = [...(S.tierRules || [])]; if (rules.length >= MAX_RULES) { alert(`You already have ${MAX_RULES} rules – remove one in Settings › Alert rules first.`); return; }
  rules.push({ conds: [{ field: "watchlist", value: p.name }, { field: "event", value: ev.eventLabel }], action: band });
  await saveArea("rules", rules); await rebuild(); render();
}
/* mute a keyword from an alert: adds it to the watchlist's exclude words */
async function muteKeyword(ev) {
  const p = S.profiles.find(x => x.id === ev.profileId); if (!p || !p.watch) return;
  const terms = uniq((ev.matched || []).filter(m => m.group !== "exclusion").map(m => m.term));
  const t = prompt(`Mute which keyword for “${p.name}”? Items containing it will no longer match.\n\nMatched here: ${terms.join(", ") || "–"}`, terms[0] || ""); if (!t || !t.trim()) return;
  const old = structuredClone(p); p.watch.exclude = uniq([...(p.watch.exclude || []), t.trim()]); recordHistory(old, p); await db.put("profiles", p); writeCollectorConfig(); await rebuild(); render();
}
