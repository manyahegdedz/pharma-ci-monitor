/* =====================================================================
   PRIORITY TIERS – High, Medium, Low (Design Guide, Area 3)
   Three levels only, no scores shown. Every item gets one of 16 event
   types with a default tier; the tier is then decided in this order,
   the last rule that applies winning:
     1. team default map (GUIDE_TYPES below)
     2. the profile's own levels (p.tierMap – Monitoring Setup › Profiles)
     3. thresholds for measurable changes (registry date / enrolment shifts,
        deal size …; Area 4)
     4. custom IF/THEN rules (S.tierRules), incl. the ready-made switches
     5. a manual move of one alert (analyst override, kept in the note)
   Limits: never above High or below Low; "raise / lower" moves one level.
   ===================================================================== */

const TIERS = ["High", "Medium", "Low"];
const TIER_RANK = { High: 3, Medium: 2, Low: 1 };
const toTier = b => b === "Critical" ? "High" : TIERS.includes(b) ? b : b === "None" ? "Low" : "Medium";
const tierUp = t => TIERS[Math.max(0, TIERS.indexOf(t) - 1)];
const tierDown = t => TIERS[Math.min(2, TIERS.indexOf(t) + 1)];

const GUIDE_TYPES = {
  reg_decision:    { label: "Regulatory decision", tier: "High", examples: "Approval, accelerated approval, complete response letter, refusal, withdrawal" },
  pivotal_readout: { label: "Pivotal readout", tier: "High", examples: "Phase 3 or registrational topline results; primary endpoint met or missed" },
  safety_action:   { label: "Safety action", tier: "High", examples: "Clinical hold, boxed warning, safety-driven label change, deaths reported in a trial" },
  trial_stopped:   { label: "Trial stopped", tier: "High", examples: "Termination, discontinuation, futility stop of a Phase 2/3 trial" },
  major_deal:      { label: "Major deal", tier: "High", examples: "M&A, licensing or co-development involving a watched company or asset" },
  timeline_shift:  { label: "Pivotal timeline shift", tier: "High", examples: "Phase 3 primary completion date moved; filing or launch delayed or brought forward" },
  reg_milestone:   { label: "Regulatory milestone", tier: "Medium", examples: "Filing accepted, priority review, breakthrough or orphan designation, advisory committee date" },
  early_data:      { label: "Early-phase data", tier: "Medium", examples: "Phase 1/2 results, congress abstracts and presentations" },
  registry_change: { label: "Trial registry change", tier: "Medium", examples: "New trial registered, status change (recruiting, completed), arm or enrolment change" },
  guideline:       { label: "Guideline update", tier: "Medium", examples: "NCCN, ESMO or ASCO guideline changes naming a watched asset or indication" },
  earnings:        { label: "Earnings and guidance", tier: "Medium", examples: "Pipeline updates and milestone guidance from quarterly calls" },
  small_deal:      { label: "Smaller deal", tier: "Medium", examples: "Research collaboration, platform deal, regional licence" },
  publication:     { label: "Publication", tier: "Low", examples: "Journal articles, reviews, post-hoc analyses" },
  company_news:    { label: "Company news", tier: "Low", examples: "Executive appointments, financing, site openings, manufacturing" },
  preclinical:     { label: "Preclinical", tier: "Low", examples: "Preclinical data, new programmes without clinical data" },
  biosimilar:      { label: "Biosimilar or generic", tier: "Low", examples: "Approvals and launches of biosimilars or generics" }
};
const PIVOTAL_RX = /phase\s*3|phase\s*iii|phase 2\/3|registrational|pivotal/i;
const GUIDELINE_RX = /\b(NCCN|ESMO|ASCO|ESMO)\b[^.]{0,60}\bguidelines?\b|\bguidelines?\b[^.]{0,60}\b(NCCN|ESMO|ASCO)\b/i;
const BIOSIM_RX = /\bbiosimilars?\b|\bgeneric (version|launch|competition)|\binterchangeab/i;
const SAFETY_LABEL_RX = /boxed warning|safety|death|fatal|black box|risk evaluation/i;

/* the guide's event type for an item (from the detailed internal event type plus phase, deal party and wording) */
function guideTypeOf(ev, p) {
  const t = ev.eventType, ph = ev.phase || "", txt = `${ev.headline} ${(ev.text || "").slice(0, 1500)}`;
  const watched = (ev.trackedAssets || []).length || (p && p.companies || []).some(c => (ev.companies || []).includes(c.name));
  if (BIOSIM_RX.test(ev.headline)) return "biosimilar";
  if (GUIDELINE_RX.test(txt)) return "guideline";
  // the headline is the strongest signal: check it before the type guessed from the article text
  const h = ev.headline || "";
  if (/\b(first|second|third|fourth) quarter\b|\bQ[1-4]\s?20\d\d\b|\b(financial|quarterly|full[- ]year|half[- ]year|interim) (results|report)\b|\bearnings (call|release|results)\b/i.test(h)) return "earnings";
  if (/\bto (present|participate|host|webcast|speak)\b.{0,80}\b(conference|summit|forum|fireside|investor)\b/i.test(h) && !/\b(data|results|abstracts?|poster|oral presentation)\b/i.test(h)) return "company_news";
  if (/\b(approves?|approved|approval|authori[sz]ed|authori[sz]ation)\b/i.test(h) && /\b(FDA|EMA|European Commission|EC|MHRA|PMDA|NMPA|Health Canada|in (the )?(US|U\.S\.|EU|Europe|Japan|China))\b/.test(h)
      && !/\b(submission|submitted|accept\w*|seek\w*|filed|filing|plans?|under review|priority review|designation)\b/i.test(h)) return "reg_decision";
  if (/^(acquisition|licensing|partnership|divestment)$/.test(t) && !/\b(acqui\w*|licen[cs]\w*|collaborat\w*|partner\w*|agreement|deal|merger|merge|option|alliance|join forces|team up|buy\w*|purchase)\b/i.test(h)) return "company_news";   // deal words only in the body: background, not a deal
  switch (t) {
    case "regulatory_decision": case "crl": return "reg_decision";
    case "clinical_hold": case "safety_signal": return "safety_action";
    case "label_update": return SAFETY_LABEL_RX.test(txt) ? "safety_action" : "reg_milestone";
    case "topline_readout": case "results_posted": return PIVOTAL_RX.test(`${ph} ${ev.headline}`) ? "pivotal_readout" : "early_data";
    case "conference": return "early_data";
    case "trial_termination": return /2|3/.test(ph) || PIVOTAL_RX.test(ev.headline) ? "trial_stopped" : "registry_change";
    case "pipeline_discontinuation": return "trial_stopped";
    case "acquisition": case "licensing": case "partnership": case "divestment": return watched ? "major_deal" : "small_deal";
    case "regulatory_submission": case "regulatory_designation": case "commercial_launch": case "indication_expansion": return "reg_milestone";
    case "trial_change": case "trial_status_change": case "trial_initiation": case "first_patient_dosed": case "combination_study": case "phase_transition":
      return ev.kind === "Registry" && (ev.changes || []).some(c => /pcd|scd/i.test(c.key || "") && TIER_RANK[toTier(c.priority)] === 3) && PIVOTAL_RX.test(ph) ? "timeline_shift" : "registry_change";
    case "earnings_update": return "earnings";
    case "publication": return "publication";
    case "early_development": return /preclinical/i.test(ph) || /preclinical/i.test(ev.headline) ? "preclinical" : "early_data";
    case "pipeline_addition": return /phase\s*[1-3]/i.test(txt) ? "early_data" : "preclinical";
    default:   // general news: results wording still makes it a readout
      if (/\b(efficacy|primary endpoint|overall survival|progression-free|response rate|topline|met (its|the)|results? (from|of) (the )?phase)\b/i.test(ev.headline)) return PIVOTAL_RX.test(`${ph} ${ev.headline}`) ? "pivotal_readout" : "early_data";
      return "company_news";
  }
}

/* ready-made rule switches (Area 3) – the first ships on */
const TIER_SWITCHES = {
  assetInHeadline: { label: "Raise one level when a watched asset is in the headline", on: true },
  crlHigh: { label: "Always High when the headline says “complete response letter”", on: false },
  wireFeedOnly: { label: "Feed only for routine company news from trade press", on: false }
};
const switchOn = k => ((S.tierSwitches || {})[k] ?? TIER_SWITCHES[k].on);

/* tier for one item in one profile (watchlist); returns { band, reason, steps } */
function tierFor(ev, p) {
  const steps = [];
  const g = GUIDE_TYPES[ev.guideType] || GUIDE_TYPES.company_news;
  let tier = g.tier; steps.push(`${g.label} is ${tier} in the team default map.`);
  // this profile's own levels (Monitoring Setup › Profiles › Priority levels); the old personal map in Settings is no longer used
  const prof = ((p && p.tierMap) || {})[ev.guideType];
  if (prof && TIERS.includes(prof) && prof !== tier) { tier = prof; steps.push(`This profile sets ${g.label} to ${prof}.`); }
  // thresholds: a measured change (registry dates, enrolment, deal size, regulator …) sets the tier from its size
  const sz = sizeTierOf(ev);
  if (sz) { tier = sz.tier; steps.push(sz.why); }
  else if (ev.ruleBand && ev.kind === "Registry") { tier = toTier(ev.ruleBand); steps.push(ev.ruleReason || `Registry change sized as ${tier}.`); }
  // an edited official document with a material change
  if (ev.docUpdated && ev.updatePriority) { const u = toTier(ev.updatePriority); if (TIER_RANK[u] > TIER_RANK[tier]) { tier = u; steps.push(`The source document was edited: material change → ${u}.`); } }
  // ready-made switches
  if (switchOn("assetInHeadline") && (ev.trackedAssets || []).some(a => { const as = (p.assets || []).find(x => x.name === a); return as && assetNames(as).some(n => hasTerm(ev.headline, n)); })) {
    const up = tierUp(tier); if (up !== tier) { steps.push(`A watched asset is in the headline: raised one level to ${up}.`); tier = up; }
  }
  if (switchOn("crlHigh") && /complete response letter/i.test(ev.headline) && tier !== "High") { tier = "High"; steps.push("Headline says “complete response letter”: set to High."); }
  let feedOnly = false;
  if (switchOn("wireFeedOnly") && ev.guideType === "company_news" && ev.sources[0] && ev.sources[0].type === "Secondary") { feedOnly = true; steps.push("Routine company news from trade press: feed only."); }
  // custom IF/THEN rules (Phase 3 editor)
  for (const r of S.tierRules || []) {
    if (r.off || !ruleMatches(r, ev, p)) continue;
    const before = tier;
    if (r.action === "High" || r.action === "Medium" || r.action === "Low") tier = r.action;
    else if (r.action === "up") tier = tierUp(tier); else if (r.action === "down") tier = tierDown(tier);
    else if (r.action === "feed") feedOnly = true;
    steps.push(`Your rule “${ruleText(r)}” → ${r.action === "feed" ? "feed only" : tier}${before === tier && r.action !== "feed" ? " (no change)" : ""}.`);
  }
  // only mentioned in passing: never above Low
  if (ev.relevance === "Mention only" && tier !== "Low") { tier = "Low"; steps.push("Only mentioned in passing: Low."); }
  return { band: tier, feedOnly, reason: steps.join(" "), steps };
}

/* ---------------- custom IF/THEN rules (data model; the editor is in Settings › Alert rules) ---------------- */
const RULE_FIELDS = {
  watchlist: { label: "Watchlist is", get: (ev, p) => [p.name] },
  company: { label: "Company is", get: ev => ev.companies || [] },
  asset: { label: "Asset is", get: ev => [...(ev.trackedAssets || []), ...(ev.assets || [])] },
  indication: { label: "Indication is", get: ev => String(ev.indication || "").split(/,\s*/) },
  event: { label: "Event type is", get: ev => [GUIDE_TYPES[ev.guideType] ? GUIDE_TYPES[ev.guideType].label : ""] },
  phase: { label: "Trial phase is", get: ev => [ev.phase || ""] },
  source: { label: "Source type is", get: ev => (ev.sources || []).map(s => s.cat === "Company" ? "Company press release" : s.cat === "Regulator" ? "Regulator" : s.cat === "Registry" ? "Trial registry" : s.cat === "Literature" ? "Journal" : s.type === "Secondary" ? "Trade press" : s.cat || "") },
  regulator: { label: "Regulator or region is", get: ev => (String(ev.headline + " " + (ev.text || "").slice(0, 800)).match(/\b(FDA|EMA|European Commission|PMDA|NMPA|MHRA|Health Canada|CDSCO)\b/g) || []) },
  headline: { label: "Headline contains", get: ev => [ev.headline], contains: true }
};
const RULE_ACTIONS = { High: "Set to High", Medium: "Set to Medium", Low: "Set to Low", up: "Raise one level", down: "Lower one level", feed: "Feed only (no email)" };
function condMatches(c, ev, p) {
  const f = RULE_FIELDS[c.field]; if (!f || !c.value) return false;
  const vals = f.get(ev, p).map(v => String(v).toLowerCase()), want = String(c.value).toLowerCase();
  return f.contains ? vals.some(v => v.includes(want)) : vals.some(v => v === want || v.includes(want));
}
const ruleMatches = (r, ev, p) => (r.conds || []).length && r.conds.every(c => condMatches(c, ev, p));
const ruleText = r => `IF ${r.conds.map(c => `${(RULE_FIELDS[c.field] || {}).label || c.field} ${c.value}`).join(" AND ")} THEN ${(RULE_ACTIONS[r.action] || r.action).toLowerCase()}`;

/* ---------------- thresholds (Design Guide, Area 4) ----------------
   Two cut-offs per measure: above "high" → High, below "low" → Low, between → Medium.
   1 month = 30 days; "> 6 months" means more than 180 days. A threshold applies only when the
   previous and new values are both known. When an item crosses two measures, the higher tier wins. */
const THRESH_DEFAULT = {
  pcd: { label: "Primary completion date (PCD) shift", unit: "months", high: 6, low: 1, on: true },
  scd: { label: "Study completion date shift", unit: "months", high: 12, low: 3, on: true },
  enrol: { label: "Enrolment target change", unit: "%", high: 30, low: 10, on: true },
  sites: { label: "Sites or countries change", unit: "%", high: 50, low: 20, on: true },
  status: { label: "Trial status change", type: true, on: true, map: { "Terminated": "High", "Suspended": "High", "Withdrawn": "High", "Recruiting": "Medium", "Active, not recruiting": "Medium", "Completed": "Medium", "Other": "Low" } },
  deal: { label: "Deal size", type: true, on: true, map: { "Upfront ≥ $100M or total ≥ $1B": "High", "Upfront $20–100M or total $250M–$1B": "Medium", "Smaller": "Low" } },
  regulator: { label: "Approval – regulator", type: true, on: true, map: { "FDA": "High", "European Commission": "High", "PMDA": "Medium", "NMPA": "Medium", "MHRA": "Medium", "Health Canada": "Medium", "Other regulators": "Low" } },
  accel: { label: "Treat acceleration one level higher", flag: true, on: false }
};
const thr = () => { const u = S.thresholds || {}, out = {}; for (const [k, d] of Object.entries(THRESH_DEFAULT)) out[k] = { ...d, ...(u[k] || {}), map: d.map ? { ...d.map, ...((u[k] || {}).map || {}) } : undefined }; return out; };
const ymd = v => { const m = String(v || "").match(/(\d{4})-(\d{2})(?:-(\d{2}))?/); return m ? new Date(`${m[1]}-${m[2]}-${m[3] || "15"}T00:00:00Z`) : null; };
const num = v => { const m = String(v || "").replace(/,/g, "").match(/\d+(\.\d+)?/); return m ? +m[0] : null; };
const bandBy = (v, t) => v > t.high ? "High" : v < t.low ? "Low" : "Medium";
const usd = s => { const m = String(s).replace(/,/g, "").match(/\$\s?(\d+(?:\.\d+)?)\s?(billion|bn|million|m)\b/i); return m ? +m[1] * (/^b/i.test(m[2]) ? 1000 : 1) : null; };   // in $M
function sizeTierOf(ev) {
  const T = thr(), found = [];
  if (ev.kind === "Registry" && (ev.changes || []).length) for (const c of ev.changes) {
    if ((c.key === "pcd" || c.key === "scd") && T[c.key].on) { const a = ymd(c.prev), b = ymd(c.curr); if (!a || !b) continue;
      const days = (b - a) / 86400000, months = Math.abs(days) / 30; let t = bandBy(months, T[c.key]);
      if (days < 0 && T.accel.on) t = tierUp(t);
      found.push({ tier: t, why: `${T[c.key].label}: ${months.toFixed(1)} months ${days < 0 ? "earlier" : "later"} (${c.prev} → ${c.curr}) – ${t} under your thresholds.` }); }
    if ((c.key === "enrollment" && T.enrol.on) || ((c.key === "sites" || c.key === "countries") && T.sites.on)) { const k = c.key === "enrollment" ? "enrol" : "sites";
      const a = c.key === "countries" ? String(c.prev).split(/,\s*/).filter(Boolean).length : num(c.prev), b = c.key === "countries" ? String(c.curr).split(/,\s*/).filter(Boolean).length : num(c.curr);
      if (!a || b == null) continue; const pct = Math.abs(b - a) / a * 100, t = bandBy(pct, T[k]);
      found.push({ tier: t, why: `${T[k].label}: ${pct.toFixed(0)}% (${c.prev} → ${c.curr}) – ${t} under your thresholds.` }); }
    if (c.key === "status" && T.status.on) { const st = Object.keys(T.status.map).find(s => s !== "Other" && new RegExp(s, "i").test(String(c.curr))) || "Other";
      found.push({ tier: T.status.map[st], why: `Status changed to “${c.curr}” – ${T.status.map[st]} under your thresholds.` }); }
  }
  if (/deal/.test(ev.guideType || "") && T.deal.on) {
    const txt = `${ev.headline} . ${String(ev.text || "").slice(0, 5000)}`, up = (txt.match(/[^.;]{0,60}upfront[^.;]{0,60}/i) || [""])[0];
    const upfront = usd(up), total = Math.max(0, ...((ev.money || []).map(usd).filter(Boolean)));
    if (upfront || total) { const k = (upfront >= 100 || total >= 1000) ? "Upfront ≥ $100M or total ≥ $1B" : (upfront >= 20 || total >= 250) ? "Upfront $20–100M or total $250M–$1B" : "Smaller";
      found.push({ tier: T.deal.map[k], why: `Deal size (${upfront ? "upfront $" + upfront + "M" : ""}${upfront && total ? ", " : ""}${total ? "total up to $" + total + "M" : ""}): ${T.deal.map[k]} under your thresholds.` }); }
  }
  if (ev.guideType === "reg_decision" && T.regulator.on && /approv|authori/i.test(ev.headline)) {
    const rt = String(ev.headline + " " + (ev.text || "").slice(0, 3000));
    const r = (rt.match(/\b(FDA|European Commission|PMDA|NMPA|MHRA|Health Canada)\b/) || [])[1]
      || (/\bFood and Drug Administration\b|\b(approved|approval) in (the )?(US|U\.S\.|United States)\b/i.test(rt) ? "FDA"
      : /\bEMA|CHMP|\bEU\b|European Medicines Agency|(approved|approval) in (the )?(EU|Europe)\b/.test(rt) ? "European Commission"
      : /\b(approved|approval) in Japan\b|Ministry of Health, Labour and Welfare/i.test(rt) ? "PMDA" : /\b(approved|approval) in China\b|National Medical Products Administration/i.test(rt) ? "NMPA" : "Other regulators");
    found.push({ tier: T.regulator.map[r] || T.regulator.map["Other regulators"], why: `Approval by ${r}: ${T.regulator.map[r] || "Low"} under your thresholds.` });
  }
  if (!found.length) return null;
  return found.sort((a, b) => TIER_RANK[b.tier] - TIER_RANK[a.tier])[0];
}
