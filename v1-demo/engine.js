/* =====================================================================
   CI ENGINE — event classification, priority scoring, mandatory
   overrides, dedup, verification, trial change detection, alert routing.
   Pure functions; no server needed. Ported to Python for production.
   ===================================================================== */

const DEFAULT_CONFIG = {
  weights: { sig: 30, stage: 20, comp: 20, mag: 15, strat: 10, conf: 5 },
  critical: 85, high: 70, medium: 40,
  oldItemDays: 7,            // published > N days before detection => old item
  dupWindowDays: 2,          // same company+asset+category within N days => same event
  dateHighMonths: 6,         // PCD/SCD/start shift >= 6 months => High
  dateMediumMonths: 3,       // >= 3 months => Medium (material timeline shift)
  dateLowMonths: 1,          // < 1 month => administrative
  enrollHighPct: 20, enrollMediumPct: 10
};

const DIM_LABELS = {
  sig: "Event significance & clinical/business impact", stage: "Development stage & proximity to market",
  comp: "Competitive relevance to tracked assets", mag: "Magnitude of change vs previous information",
  strat: "Strategic & commercial implications", conf: "Source reliability & verification"
};

const BANDS = ["Critical", "High", "Medium", "Low"];
const RANK = { Critical: 4, High: 3, Medium: 2, Low: 1, None: 0 };
const maxBand = (a, b) => (RANK[b] > RANK[a] ? b : a);

/* ---------- Event-type taxonomy ----------
   floor      = minimum priority for this event type (applied regardless of score)
   mandatory  = one of the framework's mandatory overrides
   lateStage  = floor raised to Critical (mandatory) when phase is 3 / filed / approved
   assetOnly  = floor applies only if the item is linked to a tracked asset            */
const EVENT_TYPES = {
  // 1. Clinical trial developments
  trial_termination:     { label: "Trial termination / withdrawal / suspension", cat: "Clinical", floor: "High", lateStage: "Phase 3 termination or suspension" },
  trial_status_change:   { label: "Trial status change", cat: "Clinical", floor: "High" },
  trial_initiation:      { label: "Trial initiation / recruitment start", cat: "Clinical", floor: "High" },
  first_patient_dosed:   { label: "First patient dosed / enrolled / first-in-human", cat: "Clinical", floor: "High" },
  design_change:         { label: "Trial design / population / endpoint / arm change", cat: "Clinical", floor: "High" },
  clinical_hold:         { label: "Clinical hold or major safety concern", cat: "Regulatory", floor: "Critical", mandatory: "Major clinical safety signal or clinical hold" },
  hold_resumption:       { label: "Resumption after clinical hold", cat: "Regulatory", floor: "High" },
  // 2. Clinical results & pipeline
  topline_readout:       { label: "Phase 2/3 topline or registrational readout", cat: "Clinical", floor: "High", lateStage: "Major positive or negative Phase 3 readout" },
  phase_transition:      { label: "Phase transition", cat: "Clinical", floor: "High" },
  indication_expansion:  { label: "New indication / therapeutic area entry", cat: "Clinical", floor: "High" },
  pipeline_discontinuation: { label: "Pipeline discontinuation / deprioritisation", cat: "Clinical", floor: "High", lateStage: "Unexpected discontinuation of a late-stage asset" },
  regulatory_designation:{ label: "Breakthrough / fast-track / orphan designation", cat: "Regulatory", floor: "High" },
  // 3. Business development & corporate
  acquisition:           { label: "M&A / asset or company acquisition", cat: "BD", floor: "High", mandatory: "Significant acquisition involving a tracked competitor or asset" },
  licensing:             { label: "Licensing / co-development agreement", cat: "BD", floor: "High", mandatory: "Significant licensing transaction involving a tracked competitor or asset" },
  partnership:           { label: "Strategic partnership / collaboration", cat: "BD", floor: "High" },
  divestment:            { label: "Divestment / portfolio restructuring", cat: "BD", floor: "High" },
  // 4. Regulatory & safety
  regulatory_decision:   { label: "FDA/EMA approval, rejection or major regulatory action", cat: "Regulatory", floor: "Critical", mandatory: "FDA/EMA approval, rejection or major regulatory action" },
  crl:                   { label: "Complete Response Letter", cat: "Regulatory", floor: "Critical", mandatory: "FDA/EMA rejection" },
  regulatory_submission: { label: "NDA/BLA/MAA submission or acceptance", cat: "Regulatory", floor: "High" },
  safety_signal:         { label: "Safety signal / label change / recall", cat: "Regulatory", floor: "High" },
  approval_withdrawal:   { label: "Withdrawal of marketing authorisation", cat: "Regulatory", floor: "Critical", mandatory: "Major regulatory action" },
  // 5. Additional intelligence (Medium when linked to a tracked asset)
  early_development:     { label: "Phase 1 / preclinical development", cat: "Clinical", floor: "Medium", assetOnly: true },
  conference:            { label: "Conference presentation", cat: "Scientific", floor: "Medium", assetOnly: true },
  publication:           { label: "Scientific publication", cat: "Scientific", floor: "Medium", assetOnly: true },
  patent:                { label: "Patent / platform technology", cat: "Scientific", floor: "Medium", assetOnly: true },
  manufacturing:         { label: "Manufacturing update", cat: "Corporate", floor: "Medium", assetOnly: true },
  corporate_routine:     { label: "Routine corporate announcement", cat: "Corporate", floor: "Medium", assetOnly: true },
  administrative:        { label: "Administrative update", cat: "Corporate", floor: null }
};
const isLateStage = ph => /phase 3|phase iii|filed|approved|registration/i.test(ph || "");

/* ---------- time helpers (UTC stored, IST shown) ---------- */
function fmtIST(iso) {
  if (!iso || !/T/.test(iso)) return iso || "—";
  return new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }) + " IST";
}
function daysBetween(a, b) { return Math.round((new Date(b) - new Date(a)) / 86400000); }
const toMonths = d => d / 30.44;

/* ---------- news scoring ---------- */
function bandFor(score, cfg) { return score >= cfg.critical ? "Critical" : score >= cfg.high ? "High" : score >= cfg.medium ? "Medium" : "Low"; }

function scoreNews(item, cfg) {
  const w = cfg.weights, total = Object.values(w).reduce((s, v) => s + v, 0) || 1;
  let score = 0;
  for (const k of Object.keys(w)) score += (item.scores[k] || 0) * w[k];
  score = Math.round(score / total);
  const scoreBand = bandFor(score, cfg);
  const top = Object.keys(w).map(k => ({ k, v: (item.scores[k] || 0) * w[k] })).sort((a, b) => b.v - a.v).slice(0, 2);
  const scoreReason = `Score ${score}/100 (${scoreBand}) – driven by ${top.map(t => `${DIM_LABELS[t.k].toLowerCase()} (${item.scores[t.k]})`).join(" and ")}.`;

  // event-type floor and mandatory overrides
  const et = EVENT_TYPES[item.eventType] || EVENT_TYPES.administrative;
  let floor = et.floor, mandatory = et.mandatory || null, rule = et.label;
  if (et.assetOnly && (!item.asset || item.asset === "—")) floor = null;
  if (et.lateStage && isLateStage(item.phase)) { floor = "Critical"; mandatory = et.lateStage; }
  const band = floor ? maxBand(scoreBand, floor) : scoreBand;
  let reason = scoreReason;
  if (mandatory) reason += ` Mandatory override: “${mandatory}” → ${floor} regardless of score.`;
  else if (floor && band !== scoreBand) reason += ` Raised to ${band}: event type “${rule}” is ${floor} priority in the framework.`;
  return { score, scoreBand, band, reason, eventLabel: rule, eventCat: et.cat, mandatory, floor };
}

/* ---------- dedup + verification + routing over the whole news set ---------- */
function processNews(news, cfg, overrides) {
  const out = news.map(n => ({ ...n, ...scoreNews(n, cfg) }));
  const clusters = [];
  for (const n of out) {
    const evt = /^\d{4}/.test(n.eventDate) ? n.eventDate : n.published.slice(0, 10);
    let c = clusters.find(c => c.key === `${n.company}|${n.asset}|${n.eventType}` && Math.abs(daysBetween(c.evt, evt)) <= cfg.dupWindowDays && n.asset !== "—");
    if (!c) { c = { key: `${n.company}|${n.asset}|${n.eventType}`, evt, items: [] }; clusters.push(c); }
    c.items.push(n);
  }
  clusters.forEach((c, i) => {
    c.items.sort((a, b) => (a.sourceType === "Primary" ? 0 : 1) - (b.sourceType === "Primary" ? 0 : 1) || new Date(a.published) - new Date(b.published));
    c.items.forEach((n, j) => {
      n.clusterId = "EVT-" + String(i + 1).padStart(3, "0");
      n.dupStatus = j === 0 ? "New" : "Duplicate";
      n.dupOf = j === 0 ? null : c.items[0].id;
      n.coverage = j === 0 ? c.items.slice(1).map(x => ({ id: x.id, url: x.url, headline: x.headline })) : [];
    });
  });
  for (const n of out) {
    // Verification: Primary confirmed / Secondary only / Conflicting / Unverified
    n.verification = n.verificationOverride || (n.sourceType === "Primary" ? (n.uncertain ? "Unverified" : "Primary confirmed") : "Secondary only");
    n.ageDays = daysBetween(n.published, n.detected);
    n.isOld = n.ageDays > cfg.oldItemDays;
    const ov = overrides[n.id];
    n.computedBand = n.band;
    if (ov && ov.band) { n.band = ov.band; n.override = ov; }
    if (n.dupStatus === "Duplicate") n.route = "Suppressed (duplicate of " + n.dupOf + ")";
    else if (n.isOld) n.route = "No alert (old item, first detected " + n.ageDays + " days after publication)";
    else if (n.verification !== "Primary confirmed") n.route = "Held for analyst review";
    else if (n.band === "Critical" || n.band === "High") n.route = "Immediate alert";
    else if (n.band === "Medium") n.route = "Daily digest";
    else n.route = "Weekly summary / dashboard";
    n.confidence = n.verification === "Primary confirmed" ? "High" : n.verification === "Conflicting" ? "Low" : "Low–Medium";
  }
  return out;
}

/* ---------- clinical trial change detection ---------- */
const TRIAL_FIELDS = [
  { key: "status", label: "Overall recruitment status", type: "enum" },
  { key: "phase", label: "Phase", type: "enum" },
  { key: "startDate", label: "Study start date", type: "date", typeKey: "startType" },
  { key: "pcd", label: "Primary completion date (PCD)", type: "date", typeKey: "pcdType" },
  { key: "pcdType", label: "PCD type (actual / estimated)", type: "enum" },
  { key: "scd", label: "Study completion date (SCD)", type: "date", typeKey: "scdType" },
  { key: "enrollment", label: "Enrolment / sample size", type: "number" },
  { key: "arms", label: "Study arms / cohorts", type: "list" },
  { key: "interventions", label: "Interventions", type: "list" },
  { key: "line", label: "Line of therapy", type: "enum" },
  { key: "eligibility", label: "Eligibility criteria", type: "text" },
  { key: "primaryEndpoint", label: "Primary endpoint", type: "text" },
  { key: "secondaryEndpoints", label: "Secondary endpoints", type: "list" },
  { key: "sites", label: "Number of locations", type: "number" },
  { key: "countries", label: "Participating countries", type: "list" },
  { key: "hasResults", label: "Results posted", type: "bool" },
  { key: "whyStopped", label: "Why stopped (registry text)", type: "text" },
  { key: "title", label: "Study title", type: "text" }
  // lastUpdated is deliberately NOT compared: a new 'last updated' date alone is an administrative update.
];

function norm(v, type) {
  if (v === undefined || v === null || v === "") return "";
  if (type === "text" || type === "enum") return String(v).replace(/\s+/g, " ").trim().toLowerCase();
  if (type === "list") return [...v].map(x => String(x).replace(/\s+/g, " ").trim().toLowerCase()).sort().join("|");
  if (type === "date") return String(v).length === 7 ? v + "-01" : String(v);
  return v;
}
function show(v) {
  if (v === undefined || v === null || v === "") return "Not reported";
  if (Array.isArray(v)) return v.join(", ") || "Not reported";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return String(v);
}
function fmtMonths(days) { const m = Math.abs(toMonths(days)); return m >= 1 ? `${m.toFixed(1)} months` : `${Math.abs(days)} days`; }

/* returns {change, priority, why, nature, implication} for one changed field */
function assessChange(f, a, b, cfg, rec) {
  const late = isLateStage(rec.phase);
  switch (f.key) {
    case "pcd": case "scd": case "startDate": {
      const d = daysBetween(a, b), m = Math.abs(toMonths(d));
      const dir = d > 0 ? "Delayed" : "Accelerated";
      const p = m >= cfg.dateHighMonths ? "High" : m >= cfg.dateMediumMonths ? "Medium" : "Low";
      const tA = rec._prevType, tB = rec._currType;
      const estimate = /estimat|anticipat/i.test(tB || "") ? "Estimated date revised (planned, not an actual event)" : /actual/i.test(tB || "") ? "Actual date reported by registry" : "Date type not reported";
      return { change: `${dir} by ${fmtMonths(d)} (${d > 0 ? "+" : ""}${d} days)`, priority: p,
        why: `${m.toFixed(1)}-month shift; rule: ≥${cfg.dateHighMonths} months High, ≥${cfg.dateMediumMonths} months Medium (material timeline shift), <${cfg.dateMediumMonths} months Low. ${estimate}.`,
        nature: p === "Low" && m < cfg.dateLowMonths ? "Administrative / minor" : "Material",
        implication: d > 0 ? "Readout / milestone may come later than previously indicated." : "Readout / milestone may come earlier than previously indicated." };
    }
    case "enrollment": {
      a = Number(a) || 0; b = Number(b) || 0;
      const pct = a ? ((b - a) / Math.abs(a)) * 100 : 100;
      const p = Math.abs(pct) >= cfg.enrollHighPct ? "High" : Math.abs(pct) >= cfg.enrollMediumPct ? "Medium" : "Low";
      return { change: `${b > a ? "Increased" : "Decreased"} by ${Math.abs(b - a)} (${pct > 0 ? "+" : ""}${pct.toFixed(0)}%)`, priority: p,
        why: `Sample size change of ${Math.abs(pct).toFixed(0)}%; ≥${cfg.enrollHighPct}% High, ≥${cfg.enrollMediumPct}% Medium.`, nature: p === "Low" ? "Administrative / minor" : "Material",
        implication: b > a ? "Larger sample may reflect powering or cohort changes – check protocol reason." : "Smaller sample may reflect early stop or design change – check reason." };
    }
    case "status": {
      const s = norm(b, "enum");
      const stop = /terminated|withdrawn|suspended/.test(s);
      if (stop && late) return { change: `Status → ${b}`, priority: "Critical", why: "Mandatory override: Phase 3 termination or suspension.", nature: "Material", implication: "Late-stage programme interrupted; check stated reason – do not infer beyond it." };
      return { change: `Status → ${b}`, priority: "High", why: stop ? "Trial stopped / suspended / withdrawn – High in the framework." : "Overall status change – High in the framework.", nature: "Material",
        implication: stop ? "Programme evidence in this setting delayed or lost; reason as stated by the registry only." : /completed/.test(s) ? "Study completed – results disclosure may follow." : /active, not recruiting/.test(s) ? "Enrolment closed – moves the trial toward readout." : /recruiting/.test(s) ? "Recruitment started / resumed." : "Status transition – review." };
    }
    case "pcdType": {
      const toActual = /actual/i.test(b || "");
      return { change: toActual ? "Primary completion reached (registry reports ACTUAL date)" : `${a} → ${b}`, priority: toActual ? "High" : "Medium", why: toActual ? "Milestone confirmed by the registry (actual, not estimated)." : "Date type changed.", nature: "Material", implication: toActual ? "Primary analysis data now collected; topline may follow." : "—" };
    }
    case "arms": case "interventions": {
      const A = new Set((a || []).map(x => x.toLowerCase())), B = new Set((b || []).map(x => x.toLowerCase()));
      const add = (b || []).filter(x => !A.has(x.toLowerCase())), rem = (a || []).filter(x => !B.has(x.toLowerCase()));
      return { change: [add.length ? "Added: " + add.join("; ") : "", rem.length ? "Removed: " + rem.join("; ") : ""].filter(Boolean).join(" · "), priority: "High", why: "Addition/removal of arms, cohorts or interventions – High in the framework.", nature: "Material", implication: "Change in what is being tested (combination, dose or population cohort)." };
    }
    case "line": return { change: "Line of therapy changed", priority: "High", why: "Population change – High in the framework.", nature: "Material", implication: "Shift in treatment line can change competitive positioning." };
    case "phase": return { change: "Phase changed", priority: "High", why: "Phase transition – High in the framework.", nature: "Material", implication: "Programme moved development stage." };
    case "primaryEndpoint": return { change: "Primary endpoint modified", priority: "High", why: "Endpoint change – High in the framework.", nature: "Material", implication: "Changes what the trial is designed to show." };
    case "secondaryEndpoints": return { change: "Secondary endpoints modified", priority: "High", why: "Endpoint change – High in the framework.", nature: "Material", implication: "May indicate a shift in evidence strategy." };
    case "eligibility": return { change: "Eligibility wording changed", priority: "High", why: "Population change – High in the framework; analyst to confirm whether eligibility widened or narrowed.", nature: "Material", implication: "Target population may have changed." };
    case "sites": {
      a = Number(a) || 0; b = Number(b) || 0; const pct = a ? ((b - a) / a) * 100 : 100;
      return { change: `${b > a ? "+" : ""}${b - a} locations (${pct.toFixed(0)}%)`, priority: Math.abs(pct) >= 20 ? "Medium" : "Low", why: "Location footprint change; ≥20% Medium.", nature: Math.abs(pct) >= 20 ? "Material" : "Administrative / minor", implication: b > a ? "Recruitment footprint expanding." : "Recruitment footprint shrinking." };
    }
    case "countries": {
      const A = new Set(a), B = new Set(b);
      const add = [...B].filter(x => !A.has(x)), rem = [...A].filter(x => !B.has(x));
      return { change: [add.length ? "Added: " + add.join(", ") : "", rem.length ? "Removed: " + rem.join(", ") : ""].filter(Boolean).join("; "), priority: "Medium", why: "Participating-country change – Medium.", nature: "Material", implication: "Geographic strategy or regional filing intent may be changing." };
    }
    case "hasResults": return { change: b ? "Results posted" : "Results removed", priority: "High", why: "Results disclosure – High.", nature: "Material", implication: "New efficacy/safety data available on the registry." };
    case "whyStopped": return { change: "Reason for stopping recorded", priority: "High", why: "Read the stated reason; do not infer beyond it.", nature: "Material", implication: "Use the registry wording only." };
    default: return { change: "Text changed", priority: "Low", why: "Descriptive change.", nature: "Administrative / minor", implication: "—" };
  }
}

function diffTrial(t, cfg) {
  if (!t.prev) {
    const ph = t.curr.phase || "";
    const p = /2|3/.test(ph) ? "High" : "Medium";
    return { id: t.id, isNew: true, changes: [], priority: p, reason: `New ${ph} trial registered (first seen in this run) – ${p === "High" ? "Phase 2/3 initiation is High" : "early-phase trial is Medium"} in the framework.`, curr: t.curr, prev: null, history: t.history };
  }
  const changes = [];
  for (const f of TRIAL_FIELDS) {
    const a = t.prev[f.key], b = t.curr[f.key];
    if (norm(a, f.type) === norm(b, f.type)) continue;
    const ctx = { phase: t.curr.phase, _prevType: f.typeKey ? t.prev[f.typeKey] : "", _currType: f.typeKey ? t.curr[f.typeKey] : "" };
    const r = assessChange(f, a, b, cfg, ctx);
    const tag = (v, ty) => ty ? `${show(v)} (${ty})` : show(v);
    changes.push({ field: f.label, key: f.key, prev: tag(a, ctx._prevType), curr: tag(b, ctx._currType), ...r });
  }
  const priority = changes.reduce((m, c) => maxBand(m, c.priority), "None");
  const top = changes.filter(c => c.priority === priority);
  const reason = changes.length === 0
    ? (t.prev.lastUpdated !== t.curr.lastUpdated ? "Administrative registry update: 'last updated' date changed, but no monitored field changed after normalisation – no alert." : "No change.")
    : `${priority} because: ${top.map(c => c.field + " – " + c.change).join("; ")}.`;
  return { id: t.id, isNew: false, changes, priority, reason, curr: t.curr, prev: t.prev, history: t.history };
}

/* ---------- unified event register (required output for every event) ---------- */
function buildEventRegister(news, diffs) {
  const rows = [];
  for (const n of news) rows.push({
    eventId: n.id, kind: "News", company: n.company, asset: n.asset, trialId: n.trialId || "Not reported", indication: n.indication, phase: n.phase,
    category: n.eventCat, eventType: n.eventLabel, previous: n.prev, newInfo: n.now, nature: n.eventLabel + (n.dupStatus === "Duplicate" ? " (duplicate coverage)" : ""),
    eventDate: n.eventDate, publicationDate: n.published.slice(0, 10), detected: n.detected, priority: n.band, rationale: n.reason + (n.override ? ` Analyst override: ${n.override.reason}` : ""),
    implications: "Interpretation: " + n.interp, verification: n.verification, source: n.url, status: n.route });
  for (const d of diffs) {
    const evDate = d.history && d.history.available ? d.history.date : "Not available – first observed";
    const base = { kind: "Registry", company: d.curr.sponsor, asset: d.curr.asset, trialId: d.id, indication: d.curr.indication, phase: d.curr.phase, category: "Clinical",
      eventDate: evDate, publicationDate: d.curr.lastUpdated, detected: DEMO_AS_OF, verification: "Primary confirmed", source: "https://clinicaltrials.gov/study/" + d.id };
    if (d.isNew) rows.push({ ...base, eventId: d.id + "/new", eventType: "Trial initiation / registration", previous: "No record", newInfo: `${d.curr.phase}, ${d.curr.status}, n=${d.curr.enrollment}`, nature: "New trial registered", priority: d.priority, rationale: d.reason, implications: "Interpretation: new competitor trial in a tracked indication.", status: d.priority === "High" ? "Immediate alert" : "Daily digest" });
    else if (!d.changes.length) rows.push({ ...base, eventId: d.id + "/admin", eventType: "Administrative update", previous: "Last updated " + d.prev.lastUpdated, newInfo: "Last updated " + d.curr.lastUpdated, nature: "Administrative registry update – no monitored field changed", priority: "None", rationale: d.reason, implications: "None.", status: "Logged only" });
    else d.changes.forEach((c, i) => rows.push({ ...base, eventId: `${d.id}/${i + 1}`, eventType: c.field, previous: c.prev, newInfo: c.curr, nature: `${c.change} [${c.nature}]`, priority: c.priority, rationale: c.why, implications: "Interpretation: " + c.implication, status: c.nature === "Material" ? "Included in trial alert" : "Logged only" }));
  }
  return rows;
}

/* ---------- ClinicalTrials.gov v2 -> normalised record ---------- */
function normaliseCtgov(js) {
  const p = js.protocolSection || {};
  const id = p.identificationModule || {}, st = p.statusModule || {}, ds = p.designModule || {};
  const sp = p.sponsorCollaboratorsModule || {}, cond = p.conditionsModule || {}, arms = p.armsInterventionsModule || {};
  const out = p.outcomesModule || {}, el = p.eligibilityModule || {}, loc = p.contactsLocationsModule || {};
  const locs = loc.locations || [];
  const pretty = s => s ? String(s).replace(/_/g, " ").toLowerCase().replace(/^\w/, c => c.toUpperCase()).replace("Active not recruiting", "Active, not recruiting").replace(/^Phase(\d)/, "Phase $1").replace("Early phase1", "Early Phase 1") : "";
  return {
    nctId: id.nctId, title: id.briefTitle || "", sponsor: (sp.leadSponsor || {}).name || "",
    asset: (arms.interventions || []).map(i => i.name).join(", "),
    interventions: (arms.interventions || []).map(i => i.name),
    arms: (arms.armGroups || []).map(a => a.label),
    indication: (cond.conditions || []).join(", "),
    phase: (ds.phases || []).map(pretty).join(", ") || "Not reported",
    status: pretty(st.overallStatus), whyStopped: st.whyStopped || "",
    startDate: (st.startDateStruct || {}).date || "", startType: pretty((st.startDateStruct || {}).type),
    pcd: (st.primaryCompletionDateStruct || {}).date || "", pcdType: pretty((st.primaryCompletionDateStruct || {}).type),
    scd: (st.completionDateStruct || {}).date || "", scdType: pretty((st.completionDateStruct || {}).type),
    enrollment: ((ds.enrollmentInfo || {}).count) ?? "",
    sites: locs.length,
    countries: [...new Set(locs.map(l => l.country).filter(Boolean))],
    line: "", // not a structured registry field – never inferred
    eligibility: el.eligibilityCriteria || "",
    primaryEndpoint: (out.primaryOutcomes || []).map(o => o.measure).join(" | "),
    secondaryEndpoints: (out.secondaryOutcomes || []).map(o => o.measure),
    hasResults: !!js.hasResults,
    lastUpdated: (st.lastUpdatePostDateStruct || {}).date || ""
  };
}

/* ---------- email builders (draft / review mode) ---------- */
const EMAIL_CSS = "font-family:Segoe UI,Arial,sans-serif;color:#1b2a41;font-size:14px;line-height:1.5";
const BAND_COLOR = { Critical: "#7f1d1d", High: "#c62828", Medium: "#e0a100", Low: "#8a94a3", None: "#8a94a3" };
function esc(s) { return String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
function emailShell(title, color, body) {
  return `<div style="${EMAIL_CSS};max-width:680px;border:1px solid #d9e0ea;border-radius:8px;overflow:hidden">
  <div style="background:#0f2a4a;color:#fff;padding:14px 20px"><div style="font-size:12px;opacity:.8">CI Monitor · Strategy &amp; Insights · DRAFT – review before sending</div>
  <div style="font-size:18px;font-weight:600;margin-top:4px">${esc(title)}</div></div>
  <div style="height:4px;background:${color}"></div><div style="padding:18px 20px">${body}</div>
  <div style="padding:10px 20px;background:#f4f6f9;font-size:11px;color:#5b6b80">Facts are taken from the linked sources. Text marked "Interpretation" is AI/analyst assessment, not a reported fact. Times in IST.</div></div>`;
}
const H = (t) => `<div style="font-weight:600;color:#0f2a4a;margin:14px 0 6px;font-size:13px;text-transform:uppercase;letter-spacing:.04em">${t}</div>`;

function buildHighEmail(n) {
  const tag = n.band === "Critical" ? "CRITICAL" : "HIGH PRIORITY";
  const subject = `[${tag}] [${n.indication}] – ${n.company} – ${n.eventLabel}: ${n.asset}`;
  const body = `
  <div style="font-size:16px;font-weight:600">${esc(n.headline)}</div>
  ${H("What happened")}<ul style="margin:0;padding-left:18px">${n.facts.map(f => `<li>${esc(f)}</li>`).join("")}</ul>
  ${H("What changed")}<table style="border-collapse:collapse;width:100%;font-size:13px"><tr><td style="padding:6px;border:1px solid #d9e0ea;background:#f4f6f9;width:30%">Previous</td><td style="padding:6px;border:1px solid #d9e0ea">${esc(n.prev)}</td></tr><tr><td style="padding:6px;border:1px solid #d9e0ea;background:#f4f6f9">Current</td><td style="padding:6px;border:1px solid #d9e0ea"><b>${esc(n.now)}</b></td></tr></table>
  ${H("Why it matters <span style='font-weight:400;text-transform:none;color:#8a5a00'>(Interpretation)</span>")}<ul style="margin:0;padding-left:18px"><li>${esc(n.interp)}</li></ul>
  ${H("Key information")}<div style="font-size:13px">${esc(n.company)} | ${esc(n.asset)} | ${esc(n.trialId || "Trial ID not reported")} | ${esc(n.indication)} | ${esc(n.phase)} | Event date: ${esc(n.eventDate)} | Published: ${fmtIST(n.published)}</div>
  ${H("Priority")}<div style="font-size:13px"><b style="color:${BAND_COLOR[n.band]}">${n.band.toUpperCase()}</b> · ${esc(n.reason)}</div>
  ${H("Verification")}<div style="font-size:13px">${esc(n.verification)}</div>
  ${H("Sources")}<div style="font-size:13px">Primary: <a href="${esc(n.url)}">${esc(n.url)}</a>${n.coverage.map(c => `<br>Additional coverage: <a href="${esc(c.url)}">${esc(c.url)}</a>`).join("")}</div>
  ${H("Analyst recommendation")}<div style="font-size:13px">${esc(n.action)}</div>`;
  return { subject, html: emailShell(`${n.band === "Critical" ? "Critical" : "High-priority"} alert · ${n.company} · ${n.asset}`, BAND_COLOR[n.band], body) };
}

function buildDigest(items) {
  const subject = `[DAILY DIGEST] CI Monitor – ${items.length} medium-priority developments`;
  const rows = items.map(n => `<tr><td style="padding:8px;border-bottom:1px solid #e3e8ef;vertical-align:top"><b>${esc(n.headline)}</b><br><span style="color:#5b6b80;font-size:12px">${esc(n.company)} · ${esc(n.indication)} · ${esc(n.eventLabel)}</span><br><span style="font-size:13px"><i>Interpretation:</i> ${esc(n.interp)}</span><br><a style="font-size:12px" href="${esc(n.url)}">Source</a></td></tr>`).join("");
  return { subject, html: emailShell("Daily digest – medium priority", "#e0a100", `<table style="border-collapse:collapse;width:100%">${rows}</table>`) };
}

function buildTrialEmail(d) {
  const c = d.curr;
  const subject = `[CLINICAL TRIAL UPDATE]${d.priority === "Critical" ? " [CRITICAL]" : ""} [${c.indication}] – ${c.asset} – ${d.id}`;
  const rows = d.isNew
    ? `<tr><td colspan="3" style="padding:6px;border:1px solid #d9e0ea">New trial – no previous record. Phase: ${esc(c.phase)}; status: ${esc(c.status)}; enrolment: ${esc(c.enrollment)}; PCD: ${esc(c.pcd)} (${esc(c.pcdType)}).</td></tr>`
    : d.changes.filter(x => x.nature === "Material").map(x => `<tr><td style="padding:6px;border:1px solid #d9e0ea;background:#f4f6f9">${esc(x.field)}</td><td style="padding:6px;border:1px solid #d9e0ea">${esc(x.prev)}</td><td style="padding:6px;border:1px solid #d9e0ea"><b>${esc(x.curr)}</b><br><span style="font-size:12px;color:#5b6b80">${esc(x.change)}</span></td></tr>`).join("");
  const admin = d.changes.filter(x => x.nature !== "Material").length;
  const when = d.history && d.history.available ? `Changed per registry version history: ${esc(d.history.note)}.` : `First observed in monitoring run of ${fmtIST(DEMO_AS_OF)}. Exact change date not available from the registry – not assumed.`;
  const body = `<div style="font-size:15px;font-weight:600">${esc(c.title)}</div><div style="font-size:12px;color:#5b6b80">${esc(c.sponsor)} · ${esc(c.phase)}</div>
  ${H("What changed")}<table style="border-collapse:collapse;width:100%;font-size:13px"><tr><th style="text-align:left;padding:6px;border:1px solid #d9e0ea">Parameter</th><th style="text-align:left;padding:6px;border:1px solid #d9e0ea">Previous</th><th style="text-align:left;padding:6px;border:1px solid #d9e0ea">Current</th></tr>${rows}</table>
  ${admin ? `<div style="font-size:12px;color:#5b6b80;margin-top:4px">${admin} administrative/minor change(s) logged but not shown.</div>` : ""}
  ${H("When")}<div style="font-size:13px">${when}</div>
  ${H("Priority")}<div style="font-size:13px"><b style="color:${BAND_COLOR[d.priority]}">${d.priority.toUpperCase()}</b> · ${esc(d.reason)}</div>
  ${H("Registry link")}<div style="font-size:13px"><a href="https://clinicaltrials.gov/study/${esc(d.id)}">https://clinicaltrials.gov/study/${esc(d.id)}</a> <span style="color:#8a94a3">(demo ID – not a real record)</span></div>`;
  return { subject, html: emailShell(`${d.id}: ${d.isNew ? "New trial" : d.changes.length + " field change(s)"}`, BAND_COLOR[d.priority], body) };
}
