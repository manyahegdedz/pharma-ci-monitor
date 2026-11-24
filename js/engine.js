/* =====================================================================
   CI ENGINE (v2) — event taxonomy, priority scoring with floors and
   mandatory overrides, ClinicalTrials.gov normalisation and field-level
   trial change detection. Pure functions, no network, no storage.
   ===================================================================== */

const DEFAULT_SCORING = {
  weights: { sig: 30, stage: 20, comp: 20, mag: 15, strat: 10, conf: 5 },
  critical: 85, high: 70, medium: 40,
  dateHighMonths: 6, dateMediumMonths: 3, dateLowMonths: 1,
  enrollHighPct: 20, enrollMediumPct: 10,
  oldItemDays: 7, dupWindowDays: 3, newWindowHours: 24
};

const DIM_LABELS = {
  sig: "Event significance & clinical/business impact", stage: "Development stage & proximity to market",
  comp: "Competitive relevance to tracked assets", mag: "Magnitude of change vs previous information",
  strat: "Strategic & commercial implications", conf: "Source reliability & verification"
};

const BANDS = ["High", "Medium", "Low"];   // three levels only (Design Guide)
const RANK = { Critical: 4, High: 3, Medium: 2, Low: 1, None: 0 };
const maxBand = (a, b) => (RANK[b] > RANK[a] ? b : a);
const isLateStage = ph => /phase 3|phase iii|phase 2\/3|filed|approved|registration|marketed/i.test(ph || "");
const isMidLate = ph => /phase (2|3|ii|iii)/i.test(ph || "");

/* floor: minimum priority; mandatory: framework override; lateStage: Critical when Phase 3+;
   midLateOnly: floor only applies to Phase 2/3; assetOnly: floor only if a tracked/known asset is linked */
const EVENT_TYPES = {
  trial_termination:      { label: "Trial termination / withdrawal / suspension", cat: "Clinical", floor: "High", lateStage: "Phase 3 termination or suspension" },
  trial_status_change:    { label: "Trial status change", cat: "Clinical", floor: "High" },
  trial_initiation:       { label: "Trial initiation / new registration", cat: "Clinical", floor: "High", midLateOnly: true },
  first_patient_dosed:    { label: "First patient dosed / enrolled / first-in-human", cat: "Clinical", floor: "High" },
  trial_change:           { label: "Trial registry change", cat: "Clinical", floor: null },
  results_posted:         { label: "Results posted on registry", cat: "Clinical", floor: "High" },
  clinical_hold:          { label: "Clinical hold or major safety concern", cat: "Regulatory", floor: "Critical", mandatory: "Major clinical safety signal or clinical hold" },
  topline_readout:        { label: "Clinical readout / topline results", cat: "Clinical", floor: "High", midLateOnly: true, lateStage: "Major positive or negative Phase 3 readout" },
  phase_transition:       { label: "Phase transition", cat: "Clinical", floor: "High" },
  indication_expansion:   { label: "New indication / therapeutic area entry", cat: "Clinical", floor: "High" },
  pipeline_discontinuation: { label: "Pipeline discontinuation / deprioritisation", cat: "Clinical", floor: "High", lateStage: "Unexpected discontinuation of a late-stage asset" },
  regulatory_designation: { label: "Breakthrough / fast-track / orphan / PRIME designation", cat: "Regulatory", floor: "High" },
  regulatory_decision:    { label: "Regulatory approval / rejection / opinion", cat: "Regulatory", floor: "Critical", mandatory: "Major regulatory decision (approval, rejection or opinion)" },
  crl:                    { label: "Complete Response Letter", cat: "Regulatory", floor: "Critical", mandatory: "Regulatory rejection (CRL)" },
  regulatory_submission:  { label: "Regulatory submission / acceptance", cat: "Regulatory", floor: "High" },
  safety_signal:          { label: "Safety signal / label change / recall", cat: "Regulatory", floor: "High" },
  label_update:           { label: "Prescribing information updated", cat: "Regulatory", floor: "Medium" },
  acquisition:            { label: "M&A / acquisition", cat: "BD", floor: "High", trackedCritical: "Significant acquisition involving a tracked asset or company" },
  licensing:              { label: "Licensing / co-development agreement", cat: "BD", floor: "High" },
  partnership:            { label: "Partnership / collaboration", cat: "BD", floor: "High" },
  divestment:             { label: "Divestment / portfolio restructuring", cat: "BD", floor: "High" },
  earnings_update:        { label: "Earnings call / financial update", cat: "Corporate", floor: "Medium" },
  pipeline_addition:      { label: "Pipeline addition / expansion", cat: "Clinical", floor: "Medium" },
  combination_study:      { label: "New combination study", cat: "Clinical", floor: "Medium" },
  commercial_launch:      { label: "Commercial launch", cat: "Commercial", floor: "High" },
  patent:                 { label: "Patent development", cat: "Scientific", floor: "Medium", assetOnly: true },
  early_development:      { label: "Phase 1 / preclinical development", cat: "Clinical", floor: "Medium", assetOnly: true },
  conference:             { label: "Conference presentation", cat: "Scientific", floor: "Medium" },
  publication:            { label: "Scientific publication", cat: "Scientific", floor: "Medium" },
  corporate_routine:      { label: "Routine corporate announcement", cat: "Corporate", floor: null },
  news_mention:           { label: "General news / commentary", cat: "Corporate", floor: null }
};
const BUILTIN_EVENT_TYPES = JSON.parse(JSON.stringify(EVENT_TYPES));
/* User customisation (Settings › Categories & priority): rename, change minimum priority, disable, or add new categories with keywords.
   custom = { overrides: {key: {label, floor, disabled}}, added: [{key, label, cat, floor, keywords:[]}] } */
function applyEventCustomisation(custom) {
  for (const k of Object.keys(EVENT_TYPES)) if (!BUILTIN_EVENT_TYPES[k]) delete EVENT_TYPES[k];
  for (const [k, v] of Object.entries(BUILTIN_EVENT_TYPES)) EVENT_TYPES[k] = { ...v };
  if (!custom) return;
  for (const [k, o] of Object.entries(custom.overrides || {})) if (EVENT_TYPES[k]) Object.assign(EVENT_TYPES[k], o.label ? { label: o.label } : {}, "floor" in o ? { floor: o.floor || null } : {}, { disabled: !!o.disabled });
  for (const a of custom.added || []) EVENT_TYPES[a.key] = { label: a.label, cat: a.cat || "Corporate", floor: a.floor || null, custom: true, keywords: a.keywords || [], disabled: !!a.disabled };
}
const CATEGORY_OF = k => (EVENT_TYPES[k] || EVENT_TYPES.news_mention).cat;

/* ---------- time ---------- */
const CI_NOW = () => new Date();
function fmtIST(iso, dateOnly) {
  if (!iso) return "—";
  if (!/T/.test(iso)) return iso;
  const d = new Date(iso); if (isNaN(d)) return iso;
  return d.toLocaleString("en-GB", Object.assign({ timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" }, dateOnly ? {} : { hour: "2-digit", minute: "2-digit", hour12: false })) + (dateOnly ? "" : " IST");
}
function daysBetween(a, b) { return Math.round((new Date(b) - new Date(a)) / 86400000); }
const toMonths = d => d / 30.44;

/* ---------- scoring ---------- */
function bandFor(score, cfg) { return score >= cfg.critical ? "Critical" : score >= cfg.high ? "High" : score >= cfg.medium ? "Medium" : "Low"; }

function scoreEvent(ev, cfg) {
  const w = cfg.weights, total = Object.values(w).reduce((s, v) => s + v, 0) || 1;
  let score = 0;
  for (const k of Object.keys(w)) score += (ev.scores[k] || 0) * w[k];
  score = Math.round(score / total);
  const scoreBand = bandFor(score, cfg);
  const top = Object.keys(w).map(k => ({ k, v: (ev.scores[k] || 0) * w[k] })).sort((a, b) => b.v - a.v).slice(0, 2);
  let reason = `Score ${score}/100 (${scoreBand}) – driven by ${top.map(t => `${DIM_LABELS[t.k].toLowerCase()} (${ev.scores[t.k]})`).join(" and ")}.`;
  const et = EVENT_TYPES[ev.eventType] || EVENT_TYPES.news_mention;
  let floor = et.floor, mandatory = null;
  if (et.assetOnly && !ev.assets.length) floor = null;
  if (et.midLateOnly && !isMidLate(ev.phase)) floor = "Medium";
  if (et.mandatory) mandatory = et.mandatory;
  if (et.lateStage && isLateStage(ev.phase)) { floor = "Critical"; mandatory = et.lateStage; }
  if (et.trackedCritical && ev.trackedAssets.length) { floor = "Critical"; mandatory = et.trackedCritical; }
  let band = floor ? maxBand(scoreBand, floor) : scoreBand;
  if (mandatory) reason += ` Mandatory override: “${mandatory}” → ${floor}.`;
  else if (floor && band !== scoreBand) reason += ` Raised to ${band}: “${et.label}” is ${floor} priority in the framework${et.midLateOnly ? (isMidLate(ev.phase) ? " for Phase 2/3" : " (Medium for early-phase)") : ""}.`;
  if (ev.relevance === "Mention only" && RANK[band] > RANK.Low) { band = "Low"; reason += " Capped at Low: the indication is only mentioned, not the subject of the item."; mandatory = null; }
  return { score, scoreBand, band, reason, mandatory, floor, eventLabel: et.label };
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
  { key: "eligibility", label: "Eligibility criteria", type: "text" },
  { key: "primaryEndpoint", label: "Primary endpoint", type: "text" },
  { key: "secondaryEndpoints", label: "Secondary endpoints", type: "list" },
  { key: "sites", label: "Number of locations", type: "number" },
  { key: "countries", label: "Participating countries", type: "list" },
  { key: "hasResults", label: "Results posted", type: "bool" },
  { key: "whyStopped", label: "Why stopped (registry text)", type: "text" },
  { key: "title", label: "Study title", type: "text" }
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

function assessChange(f, a, b, cfg, ctx) {
  const late = isLateStage(ctx.phase);
  switch (f.key) {
    case "pcd": case "scd": case "startDate": {
      const d = daysBetween(norm(a, "date"), norm(b, "date")), m = Math.abs(toMonths(d));
      const p = m >= cfg.dateHighMonths ? "High" : m >= cfg.dateMediumMonths ? "Medium" : "Low";
      const kind = /actual/i.test(ctx.currType || "") ? "Actual date reported by the registry" : /estimat|anticipat/i.test(ctx.currType || "") ? "Estimated date revised – a changed plan, not an event that happened" : "Date type not reported";
      return { change: `${d > 0 ? "Delayed" : "Accelerated"} by ${fmtMonths(d)} (${d > 0 ? "+" : ""}${d} days)`, priority: p,
        why: `${m.toFixed(1)}-month shift. Rule: ≥${cfg.dateHighMonths} months High, ≥${cfg.dateMediumMonths} months Medium, otherwise Low. ${kind}.`,
        nature: m < cfg.dateLowMonths ? "Administrative / minor" : "Material",
        implication: d > 0 ? "Data readout or milestone may come later than previously indicated." : "Data readout or milestone may come earlier than previously indicated." };
    }
    case "enrollment": {
      a = Number(a) || 0; b = Number(b) || 0; const pct = a ? ((b - a) / Math.abs(a)) * 100 : 100;
      const p = Math.abs(pct) >= cfg.enrollHighPct ? "High" : Math.abs(pct) >= cfg.enrollMediumPct ? "Medium" : "Low";
      return { change: `${b > a ? "Increased" : "Decreased"} by ${Math.abs(b - a)} (${pct > 0 ? "+" : ""}${pct.toFixed(0)}%)`, priority: p, why: `Sample size change of ${Math.abs(pct).toFixed(0)}%; ≥${cfg.enrollHighPct}% High, ≥${cfg.enrollMediumPct}% Medium.`, nature: p === "Low" ? "Administrative / minor" : "Material", implication: "Check whether the change reflects powering, a new cohort or an early stop." };
    }
    case "status": {
      const stop = /terminated|withdrawn|suspended/i.test(b || "");
      if (stop && late) return { change: `Status: ${a} → ${b}`, priority: "Critical", why: "Mandatory override: Phase 3 termination or suspension.", nature: "Material", implication: "Late-stage programme interrupted – use the registry's stated reason only." };
      return { change: `Status: ${a} → ${b}`, priority: "High", why: "Recruitment status change – High in the framework.", nature: "Material", implication: stop ? "Evidence in this setting delayed or lost; reason as stated by the registry only." : "Trial moved to a new stage of conduct." };
    }
    case "pcdType": {
      const toActual = /actual/i.test(b || "");
      return { change: toActual ? "Primary completion reached (registry now reports ACTUAL date)" : `${a} → ${b}`, priority: toActual ? "High" : "Medium", why: toActual ? "Milestone confirmed by the registry." : "Date type changed.", nature: "Material", implication: toActual ? "Primary analysis data collected; topline may follow." : "—" };
    }
    case "arms": case "interventions": {
      const A = new Set((a || []).map(x => x.toLowerCase())), B = new Set((b || []).map(x => x.toLowerCase()));
      const add = (b || []).filter(x => !A.has(x.toLowerCase())), rem = (a || []).filter(x => !B.has(x.toLowerCase()));
      return { change: [add.length ? "Added: " + add.join("; ") : "", rem.length ? "Removed: " + rem.join("; ") : ""].filter(Boolean).join(" · "), priority: "High", why: "Addition/removal of arms, cohorts or interventions – High.", nature: "Material", implication: "Change in what is being tested." };
    }
    case "phase": return { change: `Phase: ${a} → ${b}`, priority: "High", why: "Phase change – High.", nature: "Material", implication: "Development stage changed." };
    case "primaryEndpoint": return { change: "Primary endpoint modified", priority: "High", why: "Endpoint change – High.", nature: "Material", implication: "Changes what the trial is designed to show." };
    case "secondaryEndpoints": return { change: "Secondary endpoints modified", priority: "High", why: "Endpoint change – High.", nature: "Material", implication: "Evidence strategy may have shifted." };
    case "eligibility": return { change: "Eligibility criteria wording changed", priority: "High", why: "Population change – High; analyst to confirm whether eligibility widened or narrowed.", nature: "Material", implication: "Target population may have changed." };
    case "sites": { a = Number(a) || 0; b = Number(b) || 0; const pct = a ? ((b - a) / a) * 100 : 100;
      return { change: `${b > a ? "+" : ""}${b - a} locations`, priority: Math.abs(pct) >= 20 ? "Medium" : "Low", why: "Location count change; ≥20% Medium.", nature: Math.abs(pct) >= 20 ? "Material" : "Administrative / minor", implication: b > a ? "Recruitment footprint expanding." : "Recruitment footprint shrinking." }; }
    case "countries": { const A = new Set(a || []), B = new Set(b || []);
      const add = [...B].filter(x => !A.has(x)), rem = [...A].filter(x => !B.has(x));
      return { change: [add.length ? "Added: " + add.join(", ") : "", rem.length ? "Removed: " + rem.join(", ") : ""].filter(Boolean).join("; "), priority: "Medium", why: "Country change – Medium.", nature: "Material", implication: "Geographic strategy may be changing." }; }
    case "hasResults": return { change: b ? "Results posted" : "Results removed", priority: "High", why: "Results disclosure – High.", nature: "Material", implication: "New efficacy/safety data on the registry." };
    case "whyStopped": return { change: "Reason for stopping recorded", priority: "High", why: "Read the stated reason; do not infer beyond it.", nature: "Material", implication: "Use registry wording only." };
    default: return { change: "Text changed", priority: "Low", why: "Descriptive change.", nature: "Administrative / minor", implication: "—" };
  }
}

function diffTrialRecords(prev, curr, cfg) {
  const changes = [];
  for (const f of TRIAL_FIELDS) {
    const a = prev[f.key], b = curr[f.key];
    if (norm(a, f.type) === norm(b, f.type)) continue;
    const ctx = { phase: curr.phase, prevType: f.typeKey ? prev[f.typeKey] : "", currType: f.typeKey ? curr[f.typeKey] : "" };
    const r = assessChange(f, a, b, cfg, ctx);
    const tag = (v, ty) => ty && v ? `${show(v)} (${ty})` : show(v);
    changes.push({ field: f.label, key: f.key, prev: tag(a, ctx.prevType), curr: tag(b, ctx.currType), ...r });
  }
  const priority = changes.reduce((m, c) => maxBand(m, c.priority), "None");
  const material = changes.filter(c => c.nature === "Material");
  return { changes, priority: material.length ? priority : (changes.length ? "Low" : "None"), material };
}

/* ---------- ClinicalTrials.gov v2 -> normalised record ---------- */
const pretty = s => s ? String(s).replace(/_/g, " ").toLowerCase().replace(/^\w/, c => c.toUpperCase()).replace("Active not recruiting", "Active, not recruiting").replace(/^Phase(\d)/, "Phase $1").replace("Early phase1", "Early Phase 1") : "";
function normaliseCtgov(js) {
  const p = js.protocolSection || {};
  const id = p.identificationModule || {}, st = p.statusModule || {}, ds = p.designModule || {};
  const sp = p.sponsorCollaboratorsModule || {}, cond = p.conditionsModule || {}, arms = p.armsInterventionsModule || {};
  const out = p.outcomesModule || {}, el = p.eligibilityModule || {}, loc = p.contactsLocationsModule || {};
  const locs = loc.locations || [];
  return {
    nctId: id.nctId, title: id.briefTitle || "", acronym: id.acronym || "",
    orgStudyId: (id.orgStudyIdInfo || {}).id || "", secondaryIds: (id.secondaryIdInfos || []).map(x => x.id).filter(Boolean),
    sponsor: (sp.leadSponsor || {}).name || "", sponsorClass: (sp.leadSponsor || {}).class || "",
    collaborators: (sp.collaborators || []).map(c => c.name),
    interventions: (arms.interventions || []).filter(i => /DRUG|BIOLOGICAL|COMBINATION|GENETIC|RADIATION/i.test(i.type || "DRUG")).map(i => i.name),
    interventionAliases: (arms.interventions || []).flatMap(i => i.otherNames || []),
    arms: (arms.armGroups || []).map(a => a.label),
    design: [pretty((ds.designInfo || {}).allocation), pretty((ds.designInfo || {}).interventionModel), pretty(((ds.designInfo || {}).maskingInfo || {}).masking), pretty((ds.designInfo || {}).primaryPurpose)].filter(Boolean).join(", "),
    conditions: cond.conditions || [], keywords: cond.keywords || [],
    phase: (ds.phases || []).map(pretty).join(" / ") || "Not reported",
    status: pretty(st.overallStatus), whyStopped: st.whyStopped || "",
    startDate: (st.startDateStruct || {}).date || "", startType: pretty((st.startDateStruct || {}).type),
    pcd: (st.primaryCompletionDateStruct || {}).date || "", pcdType: pretty((st.primaryCompletionDateStruct || {}).type),
    scd: (st.completionDateStruct || {}).date || "", scdType: pretty((st.completionDateStruct || {}).type),
    firstPosted: (st.studyFirstPostDateStruct || {}).date || "",
    resultsFirstPosted: (st.resultsFirstPostDateStruct || {}).date || "",
    lastUpdated: (st.lastUpdatePostDateStruct || {}).date || "",
    enrollment: ((ds.enrollmentInfo || {}).count) ?? "", enrollmentType: pretty((ds.enrollmentInfo || {}).type),
    sites: locs.length, countries: [...new Set(locs.map(l => l.country).filter(Boolean))],
    eligibility: el.eligibilityCriteria || "",
    primaryEndpoint: (out.primaryOutcomes || []).map(o => o.measure).join(" | "),
    secondaryEndpoints: (out.secondaryOutcomes || []).map(o => o.measure),
    hasResults: !!js.hasResults
  };
}
