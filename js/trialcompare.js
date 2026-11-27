/* =====================================================================
   TRIAL RECORD UPDATES – the same NCT trial compared with its own earlier
   registry versions (ClinicalTrials.gov only)
   Source: the monitor's snapshot history. At every check the full record is
   read from the official ClinicalTrials.gov API and a new snapshot is saved
   when anything changed (js/collect.js); snapshots are never overwritten.
   (ClinicalTrials.gov's own version-history pages refuse automated access,
   so they are only linked for the user to open, never read.)
     - News & Alerts › Show summary and the side panels (tcMount): visual
       cards – what changed since the first saved version (before → now, per
       field, with the registry's own dates), each update version by version,
       or the current record when nothing has changed yet. A trial the monitor
       does not store is read live by its NCT ID, with a "Track this trial"
       button so its future updates are saved.
     - emails (trialCompareLines): 1–3 text lines from the saved versions.
   Change wording and levels come from diffTrialRecords (js/engine.js).
   ===================================================================== */
const TC_TYPES = /pivotal_readout|early_data|registry_change|trial_stopped|timeline_shift|safety_action|reg_decision|reg_milestone/;
const TC_FIELDS = ["protocolSection.identificationModule", "protocolSection.statusModule", "protocolSection.sponsorCollaboratorsModule", "protocolSection.conditionsModule", "protocolSection.designModule", "protocolSection.armsInterventionsModule", "protocolSection.outcomesModule", "protocolSection.eligibilityModule", "protocolSection.contactsLocationsModule", "hasResults"].join(",");
const tcMonth = d => { const m = String(d || "").match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/); if (!m) return "not given"; return new Date(Date.UTC(+m[1], m[2] ? +m[2] - 1 : 0, m[3] ? +m[3] : 1)).toLocaleString("en-GB", { day: m[3] ? "numeric" : undefined, month: m[2] ? "short" : undefined, year: "numeric", timeZone: "UTC" }); };
const tcAcr = r => (r.acronym || "").replace(/^\(|\)$/g, "");
const tcName = r => tcAcr(r) ? `${tcAcr(r)} (${r.nctId})` : r.nctId;
const tcShort = (s, n) => { s = String(s ?? "").split(" | ")[0].trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : s; };
const tcIsClinical = e => !!e && (e.kind === "Registry" || e.category === "Clinical" || TC_TYPES.test(e.guideType || "") || e.trialPanel);
const tcSnaps = nct => (S.snaps[nct] || []).slice().sort((a, b) => (a.takenAt < b.takenAt ? -1 : 1));
/* the trial IDs an item is about: the one named in the headline (by acronym or ID) first */
function tcIds(e) {
  if (e._tcIds) return e._tcIds;
  const ids = [...new Set(e.trialIds || [])], h = `${e.headline || ""}`;
  // no NCT number: a monitored trial of this profile named by its acronym (e.g. "DeLLphi-305") in the headline or opening text
  if (!ids.length && e.profileId) { const txt = `${h} ${(e.text || "").slice(0, 600)}`;
    for (const t of S.trials) { const a = tcAcr(t.current); if (a.length >= 5 && /[\d-]/.test(a) && (t.profileIds || []).includes(e.profileId) && hasTerm(txt, a)) ids.push(t.nctId); if (ids.length >= 3) break; } }
  const named = id => { const t = S.trials.find(x => x.nctId === id); return h.includes(id) || (t && tcAcr(t.current).length > 3 && hasTerm(h, tcAcr(t.current))); };
  return (e._tcIds = [...ids.filter(named), ...ids.filter(id => !named(id))].slice(0, 3));
}

/* ---------- emails: text lines from the saved versions (no network) ---------- */
function trialCompareLines(e) {
  if (!tcIsClinical(e)) return [];
  const out = [];
  for (const id of tcIds(e)) {
    const t = S.trials.find(x => x.nctId === id), sn = tcSnaps(id); if (!t || sn.length < 2) continue;
    const ch = diffTrialRecords(sn[0].record, t.current, S.cfg).changes.filter(c => c.nature === "Material");
    if (!ch.length || (e.kind === "Registry" && sn.length === 2)) continue;   // a registry item already lists its single update
    out.push(`${tcName(t.current)} since first saved (${fmtIST(sn[0].takenAt, true)}): ${ch.slice(0, 3).map(c => `${c.field} ${tcShort(c.prev, 40) || "–"} → ${tcShort(c.curr, 40) || "–"}`).join("; ")}.`);
    if (out.length >= 2) break;
  }
  return out;
}

/* ---------- reading a trial the monitor does not store (official API, by NCT ID) ---------- */
const TC_LIVE = {};
async function tcLive(ids) {
  const need = ids.filter(id => TC_LIVE[id] === undefined);
  if (need.length) { const u = new URL("https://clinicaltrials.gov/api/v2/studies"); u.searchParams.set("filter.ids", need.join(",")); u.searchParams.set("pageSize", "10"); u.searchParams.set("fields", TC_FIELDS);
    const js = await getJSON(u.toString()); need.forEach(id => { TC_LIVE[id] = null; }); for (const s of js.studies || []) { const r = normaliseCtgov(s); TC_LIVE[r.nctId] = r; } }
  return ids.map(id => TC_LIVE[id]).filter(Boolean);
}

/* ---------- the model: per trial, its saved versions and what changed ---------- */
async function tcModel(e) {
  const ids = tcIds(e); if (!ids.length) return { none: "This item names no clinical trial (NCT number), so there is no trial record to compare." };
  const missing = ids.filter(id => !S.trials.some(t => t.nctId === id));
  let live = [], note = "";
  if (missing.length) try { live = await tcLive(missing); } catch (err) { note = `ClinicalTrials.gov could not be reached (${err.message}).`; }
  const p = S.profiles.find(x => x.id === e.profileId) || null;
  const trials = ids.map(id => {
    const t = S.trials.find(x => x.nctId === id);
    if (!t) { const r = live.find(x => x.nctId === id); return { id, rec: r || null, stored: false, versions: [] }; }
    const sn = tcSnaps(id), versions = sn.map((s, i) => ({ at: s.takenAt, rec: s.record, changes: i ? diffTrialRecords(sn[i - 1].record, s.record, S.cfg).changes : [] }));
    // the latest record can be newer than the last snapshot only if nothing material changed; compare with it too
    const overall = sn.length ? diffTrialRecords(sn[0].record, t.current, S.cfg).changes : [];
    return { id, rec: t.current, stored: true, versions, overall, lastChecked: t.lastChecked, tracked: !!(p && (p.trialIds || []).includes(id)) };
  });
  return { e, p, trials, note };
}

/* ---------- visual cards ---------- */
const TC_LVL = { High: "hi", Medium: "md", Low: "lo" };
const tcLevel = c => `<span class="tclvl ${TC_LVL[c.priority] || "lo"}">${esc(c.priority || "Low")}</span>`;
const tcHist = id => `<a href="https://clinicaltrials.gov/study/${esc(id)}?tab=history" target="_blank" rel="noopener">Every registered version on ClinicalTrials.gov ↗</a>`;
const tcStatusCls = s => /recruiting|not yet|enrolling/i.test(s) && !/not recruiting/i.test(s) ? "go" : /completed/i.test(s) ? "done" : /terminated|suspended|withdrawn/i.test(s) ? "stop" : "";
function tcFacts(r) {   // the current record as small fact cards
  const f = (l, v, cls) => `<div class="tcfact"><div class="tcfl">${l}</div><div class="tcfv ${cls || ""}">${v}</div></div>`;
  return `<div class="tcfacts">
    ${f("Status", esc(r.status || "Not given") + (r.whyStopped ? `<div class="tcsub">“${esc(tcShort(r.whyStopped, 90))}”</div>` : ""), tcStatusCls(r.status))}
    ${f("Phase", esc(r.phase))}
    ${f("Patients", `${esc(r.enrollment === "" ? "–" : r.enrollment)} <span class="tcsub">${esc(/estimated/i.test(r.enrollmentType) ? "planned" : r.enrollmentType ? "actual" : "")}</span>`)}
    ${f("Primary completion", `${esc(tcMonth(r.pcd))} <span class="tcsub">${esc(/actual/i.test(r.pcdType) ? "actual" : r.pcdType ? "expected" : "")}</span>`)}
    ${f("Study completion", `${esc(tcMonth(r.scd))} <span class="tcsub">${esc(/actual/i.test(r.scdType) ? "actual" : r.scdType ? "expected" : "")}</span>`)}
    ${f("Results", r.hasResults ? `<a href="https://clinicaltrials.gov/study/${esc(r.nctId)}?tab=results" target="_blank" rel="noopener">Posted ${esc(tcMonth(r.resultsFirstPosted))} ↗</a>` : "None posted")}
    ${f("Sites", `${esc(r.sites)} <span class="tcsub">${esc(r.countries.length)} countr${r.countries.length === 1 ? "y" : "ies"}</span>`)}
    ${f("Registry dates", `First posted ${esc(tcMonth(r.firstPosted))}<div class="tcsub">Last update posted ${esc(tcMonth(r.lastUpdated))}</div>`)}
  </div><div class="tcfact wide"><div class="tcfl">Primary endpoint</div><div class="tcfv tcsm">${esc(tcShort(r.primaryEndpoint, 220) || "Not given")}</div></div>`;
}
function tcChangeCard(c, fromAt, toLabel) {
  return `<div class="tccard ${TC_LVL[c.priority] || "lo"}"><div class="tcch"><b>${esc(c.field)}</b>${tcLevel(c)}${c.nature === "Material" ? "" : '<span class="tcsub">administrative</span>'}</div>
    <div class="tcba"><div class="tcb"><div class="tcfl">Before · ${esc(fromAt)}</div><div>${esc(tcShort(c.prev, 160) || "–")}</div></div><div class="tcarrow">→</div><div class="tca"><div class="tcfl">Now · ${esc(toLabel)}</div><div><b>${esc(tcShort(c.curr, 160) || "–")}</b></div></div></div>
    ${c.change && !/^(Status|Phase):/.test(c.change) ? `<div class="tcwhat">${esc(c.change)}</div>` : ""}${c.implication && c.implication !== "—" ? `<div class="tcsub"><span class="tcan">[Analysis]</span> ${esc(c.implication)}</div>` : ""}</div>`;
}
function tcTrialHtml(t, e) {
  if (!t.rec) return `<div class="tcv"><div class="tchead"><b>Trial record · ${esc(t.id)}</b><span>Not found on ClinicalTrials.gov.</span></div></div>`;
  const r = t.rec, head = `<div class="tchead"><b>Trial record updates · ${esc(tcName(r))}</b><span>${esc(tcShort(r.title, 140))}</span></div>`;
  const track = !t.stored || !t.tracked ? (e.profileId && (S.profiles.find(x => x.id === e.profileId) || {}).kind !== "global" && !t.stored ? `<button class="btn sm primary" data-tctrack="${esc(t.id)}">Track this trial</button>` : "") : "";
  if (!t.stored) return `<div class="tcv">${head}
    <div class="tcnote">This trial is not monitored yet, so no earlier versions of its record have been saved here. The current record below was read from ClinicalTrials.gov just now.${track ? " Track it to save every future update and compare it here." : ""}</div>
    ${tcFacts(r)}<div class="tclinks">${track}${tcHist(t.id)}</div></div>`;
  const first = t.versions[0], firstAt = first ? fmtIST(first.at, true) : "", ups = t.versions.filter(v => v.changes.length);
  const material = (t.overall || []).filter(c => c.nature === "Material"), minor = (t.overall || []).filter(c => c.nature !== "Material");
  const tiles = `<div class="tctiles"><div><span>Monitored since</span><b>${esc(firstAt || "–")}</b></div><div><span>Versions saved</span><b>${t.versions.length}</b></div><div><span>Changes found</span><b>${material.length}${minor.length ? `<small> + ${minor.length} minor</small>` : ""}</b></div><div><span>Last registry update</span><b>${esc(tcMonth(r.lastUpdated))}</b></div></div>`;
  if (!(t.overall || []).length) return `<div class="tcv">${head}${tiles}
    <div class="tcnote ok">No change to this trial's registry record since monitoring began on ${esc(firstAt)} (last checked ${esc(fmtIST(t.lastChecked, true))}). When the sponsor updates it, each change appears here as a before → now card.</div>
    <div class="tcsec">Current record</div>${tcFacts(r)}<div class="tclinks">${tcHist(t.id)}</div></div>`;
  const cards = [...material, ...minor].slice(0, 12).map(c => tcChangeCard(c, firstAt, fmtIST(t.lastChecked, true))).join("");
  const timeline = ups.length ? `<div class="tcsec">Update by update</div><div class="tctime">${ups.slice().reverse().map(v => `<div class="tcstep"><div class="tcdot"></div><div><div class="tcwhen">${esc(fmtIST(v.at, true))} <span class="tcsub">registry update posted ${esc(tcMonth(v.rec.lastUpdated))}</span></div>
    <div class="tcchips">${v.changes.map(c => `<span class="tcchip2 ${TC_LVL[c.priority] || "lo"}" title="${esc(`${c.prev} → ${c.curr}`)}">${esc(c.field)}: ${esc(tcShort(c.change || `${c.prev} → ${c.curr}`, 60))}</span>`).join("")}</div></div></div>`).join("")}
    <div class="tcstep"><div class="tcdot first"></div><div><div class="tcwhen">${esc(firstAt)} <span class="tcsub">first version saved (baseline)</span></div></div></div></div>` : "";
  return `<div class="tcv">${head}${tiles}<div class="tcsec">What changed since ${esc(firstAt)}</div><div class="tccards">${cards}</div>${timeline}
    <details class="tcmore"><summary>Current record</summary>${tcFacts(r)}</details><div class="tclinks">${tcHist(t.id)}</div></div>`;
}
function tcVisual(m) {
  if (m.none) return `<div class="tcv"><div class="tchead"><b>Trial record updates</b></div><div class="tcmuted">${esc(m.none)}</div></div>`;
  return m.trials.map(t => tcTrialHtml(t, m.e)).join("") + `<div class="tcfoot">Source: ClinicalTrials.gov – the official records saved by this monitor at each check, compared field by field. [Analysis] marks rule-based interpretation.${m.note ? " " + esc(m.note) : ""}</div>`;
}
async function tcMount(el, e) {
  if (!el || !e) return;
  const token = Math.random().toString(36).slice(2); el.dataset.tctoken = token;
  el.innerHTML = `<div class="tcv"><div class="tchead"><b>Trial record updates</b><span>Reading the trial record…</span></div></div>`;
  let m; try { m = await tcModel(e); } catch (err) { m = { none: `The trial record could not be read (${err.message}).` }; }
  if (el.dataset.tctoken !== token) return;
  el.innerHTML = tcVisual(m);
  el.querySelectorAll("[data-tctrack]").forEach(b => b.onclick = async () => {
    const p = S.profiles.find(x => x.id === e.profileId); if (!p) return;
    const old = structuredClone(p); p.trialIds = [...new Set([...(p.trialIds || []), b.dataset.tctrack])];
    try { recordHistory(old, p); await db.put("profiles", p); writeCollectorConfig(); b.outerHTML = `<span class="pill v-ok">Tracked in ${esc(p.name)} – its record is saved from the next collection run</span>`; }
    catch (err) { b.outerHTML = `<span class="pill v-bad">Could not save: ${esc(err.message)}</span>`; }
  });
}
const tcBox = e => tcIsClinical(e) && tcIds(e).length ? `<div class="tcmount"></div>` : "";
/* the summary without the text lines (the cards replace them on screen; emails keep the lines) */
const tcSummary = e => typeof renderBrief === "function" ? renderBrief(e, { set: (s => ({ ...s, fields: { ...s.fields, compare: false } }))(briefSet()) }) : renderSummary(e);
/* trial side panel: the same cards for that trial */
function tcEventForTrial(nct) {
  const t = S.trials.find(x => x.nctId === nct); if (!t) return null;
  const p = S.profiles.find(x => (t.profileIds || []).includes(x.id) && x.kind !== "global") || S.profiles.find(x => (t.profileIds || []).includes(x.id));
  return { id: "trial-" + nct, profileId: p && p.id, trialIds: [nct], headline: t.current.title, kind: "Registry", trialPanel: true };
}
