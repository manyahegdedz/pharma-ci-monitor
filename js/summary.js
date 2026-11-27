/* =====================================================================
   CLINICAL INTELLIGENCE SUMMARY ENGINE (rule-based – nothing is generated)
   1. classify the update into a summary category (readout, registry change,
      stop/hold, regulatory, trial start, deal, other)
   2. extract the clinical fields from the source text: every value is either
      quoted from a source (with a citation number) or marked "Not reported" /
      "Not disclosed" / "Not verified"
   3. render the category's template – templates are editable in
      Settings › Summary formats
   Three layers are always kept apart: source-reported facts, rule-based
   interpretation (labelled), and potential competitive implications.
   ===================================================================== */

const SUM_CATS = {
  readout:    { label: "Clinical readout / results", types: ["topline_readout", "results_posted", "conference", "publication"] },
  registry:   { label: "Trial registry change", types: ["trial_change", "trial_status_change"] },
  stop:       { label: "Termination, suspension, clinical hold, discontinuation", types: ["trial_termination", "clinical_hold", "pipeline_discontinuation", "safety_signal"] },
  regulatory: { label: "Regulatory decision, submission or designation", types: ["regulatory_decision", "crl", "regulatory_submission", "regulatory_designation", "label_update", "commercial_launch"] },
  trialstart: { label: "Trial start, first patient, new programme", types: ["trial_initiation", "first_patient_dosed", "combination_study", "phase_transition", "indication_expansion", "early_development", "pipeline_addition"] },
  deal:       { label: "Deals, partnerships, earnings", types: ["acquisition", "licensing", "partnership", "divestment", "earnings_update"] },
  general:    { label: "Other news", types: [] }
};
const sumCatOf = t => Object.keys(SUM_CATS).find(k => SUM_CATS[k].types.includes(t)) || "general";

const SUM_HEAD = `Clinical Intelligence Summary
{priority} priority
Company: {company}
Asset: {asset}
Indication: {indication}
Patient population: {population}
Clinical phase: {phase}
Trial ID: {trial_id}
Event: {event}
Event date: {event_date}`;
const SUM_TAIL = `## Interpretation (rule-based – not a reported fact)
{interpretation}
## Priority
{priority_reason}
Source: {sources}`;
const SUM_DEFAULTS = {
  readout: `${SUM_HEAD}
## What changed
{changes}
## 1. Development Update
{development_update}
## 2. Clinical Findings
Primary endpoint: {primary_endpoint}
Efficacy: {efficacy}
Safety: {safety}
Statistical significance: {statistics}
Comparator: {comparator}
Study design: {design}
Follow-up: {follow_up}
## 3. Development Status
{development_status}
## 4. Competitive Significance
{competitive}
## 5. Next Milestones
{next_milestones}
${SUM_TAIL}`,
  registry: `${SUM_HEAD}
## 1. What changed – previous vs current
{changes}
## 2. Trial details
Study design: {design}
Treatment arms: {arms}
Primary endpoint: {primary_endpoint}
Secondary endpoints: {secondary_endpoints}
## 3. Development Status
{development_status}
## 4. Competitive Significance
{competitive}
${SUM_TAIL}`,
  stop: `${SUM_HEAD}
## What changed
{changes}
## 1. Development Update
{development_update}
## 2. Reason
Officially disclosed reason: {stop_reason}
Safety: {safety}
## 3. Development Status
{development_status}
## 4. Competitive Significance
{competitive}
## 5. Next Milestones
{next_milestones}
${SUM_TAIL}`,
  regulatory: `${SUM_HEAD}
## What changed
{changes}
## 1. Regulatory Update
Action: {regulatory_action}
Agency: {agency}
{development_update}
## 2. Supporting Clinical Data
Primary endpoint: {primary_endpoint}
Efficacy: {efficacy}
Safety: {safety}
## 3. Development Status
{development_status}
## 4. Competitive Significance
{competitive}
## 5. Next Milestones
{next_milestones}
${SUM_TAIL}`,
  trialstart: `${SUM_HEAD}
## What changed
{changes}
## 1. Development Update
{development_update}
## 2. Study Design
Study design: {design}
Treatment arms: {arms}
Comparator: {comparator}
Primary endpoint: {primary_endpoint}
## 3. Development Status
{development_status}
## 4. Competitive Significance
{competitive}
## 5. Next Milestones
{next_milestones}
${SUM_TAIL}`,
  deal: `${SUM_HEAD}
## What changed
{changes}
## 1. Deal / Corporate Update
{development_update}
Financial terms: {deal_terms}
## 2. Development Status
{development_status}
## 3. Competitive Significance
{competitive}
## 4. Next Milestones
{next_milestones}
${SUM_TAIL}`,
  general: `${SUM_HEAD}
## What changed
{changes}
## 1. Development Update
{development_update}
## 2. Development Status
{development_status}
## 3. Competitive Significance
{competitive}
${SUM_TAIL}`
};
const SUM_FIELDS = {
  priority: "Priority band", company: "Company", asset: "Drug / asset", indication: "Indication (+ sub-indication)", population: "Patient population, quoted",
  phase: "Clinical phase", trial_id: "Trial identifier(s)", event: "Event type", event_date: "Event date (never the publication date)",
  changes: "Previous vs current values (registry or updated document)", development_update: "The key development, quoted",
  primary_endpoint: "Primary endpoint and whether it was met (as stated)", secondary_endpoints: "Secondary endpoints (registry)",
  efficacy: "Efficacy results – ORR, PFS, OS…, quoted", safety: "Safety results, quoted", statistics: "HR, CI and p-values as reported",
  comparator: "Comparator / control arm", design: "Study design and size", arms: "Treatment arms", follow_up: "Follow-up duration",
  development_status: "Current stage and registry status", stop_reason: "Reason – only when officially disclosed",
  regulatory_action: "Approval, rejection, submission or designation", agency: "Regulator", deal_terms: "Amounts and terms, quoted",
  competitive: "Potential competitive implications", next_milestones: "Next milestones, quoted", interpretation: "Rule-based interpretation",
  priority_reason: "Why this priority", sources: "Source links", published: "Publication date", verification: "Verification status"
};
/* the format in use: an added format applies to every item; "Default" picks the template for the type of news */
const sumTemplate = cat => { const L = S.sumFormats || {}, f = (L.list || []).find(x => x.id === L.active);
  return f ? f.text : ((S.sumTpl || {})[cat] || SUM_DEFAULTS[cat] || SUM_DEFAULTS.general); };

/* ---------------- extraction ---------------- */
const fact = (text, cite = 1) => ({ text: String(text).trim(), cite });
const NR = "Not reported", ND = "Not disclosed";
/* sentences for extraction: split at sentence ends and at reference numbers ("…per year. 1-3 Despite…"),
   drop quotes from executives, background and boilerplate so only study facts remain */
const BACKGROUND_RX = /\b(worldwide|each year|accounting for|is one of the most|remains? (one of|a|an)|prevalence|incidence|cases (are )?diagnosed|about (amgen|astrazeneca|roche|merck|pfizer|the company)|forward-looking|safe harbor|trademark|for more information|visit www|\bsaid\b|commented|according to)\b/i;
function sumSentences(e, maxLen = 450) {
  const txt = String(e.text || "").replace(/\s+/g, " ").replace(/(^|[.!?]\s+)[A-Z][A-Za-z .,'()-]{2,60},?\s+(?:[A-Z][a-z]{2,8}\.?\s+\d{1,2},?\s+)?20\d\d\s*\/\s*(?:PRNewswire|Business Wire|GLOBE NEWSWIRE|PRNewswire-[A-Za-z]+|ACCESSWIRE|EQS[^/]*)\s*\/\s*[-–—]+\s*/gi, "$1").replace(/([.!?])\s+\d{1,2}(?:\s*[-–,]\s*\d{1,2})*\s+(?=[A-Z“"])/g, "$1 ");
  const ABBR = /\b(U\.S|U\.K|E\.U|Inc|Ltd|Co|Corp|Dr|Prof|No|vs|e\.g|i\.e|approx|St|Mr|Ms|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.(?=\s)/g;
  const parts = txt.replace(ABBR, "$1\u2024").split(/(?<=[.!?][”"]?)\s+(?=[A-Z“"(])/).map(x => x.replace(/\u2024/g, "."));
  return [...new Set(parts.map(x => x.trim()))].filter(x => x.length > 30 && x.length < maxLen);
}
const studySents = ss => ss.filter(s => !BACKGROUND_RX.test(s) && !/^[“"]/.test(s));
const findS = (ss, rx, n = 2) => studySents(ss).filter(s => rx.test(s)).slice(0, n).map(s => fact(s));
const EFF_RX = /\b(ORR|objective response|overall response|overall survival|\bOS\b|progression[- ]free|\bPFS\b|duration of response|\bDoR\b|complete response|pathologic(al)? complete|\bpCR\b|event[- ]free|\bEFS\b|disease[- ]free|\bDFS\b|hazard ratio|\bHR\b(?![- ]?(?:positive|negative|\+|-))|median|disease control)\b/i;
const SAFE_RX = /\b(adverse (events?|reactions?)|\bT?R?AEs?\b|grade\s?(≥|>=|3|4)|serious adverse|safety profile|tolera(ble|bility|ted)|interstitial lung|\bILD\b|pneumonitis|cytokine release|\bCRS\b|neurotox|ICANS|neutropenia|treatment[- ]related deaths?|discontinu\w* (due to|because of) (adverse|toxicit))/i;
const NUM_RX = /\d/;
function extractClinical(e) {
  const ss = sumSentences(e), T = ss.join(" "), tr = e.trial || ((S.trials || []).find(t => e.trialIds.includes(t.nctId)) || {}).current;
  const pick = (rx, n) => findS(ss, rx, n);
  const out = {};
  // population
  const lead = studySents(ss).slice(0, 10).join(" ");
  const pop = lead.match(/\b(?:in|for|of) ((?:adult |previously[- ]treated |treatment[- ]naïve |treatment[- ]naive |newly diagnosed )?patients (?:with|who)[^.;:()]{5,140})/i);
  out.population = pop ? [fact(pop[1].replace(/\s+(?:who|and) (?:were|are)\s*$/i, ""))] : tr && tr.conditions && tr.conditions.length ? ["Registry conditions: " + tr.conditions.slice(0, 4).join(", ")] : NR;
  // primary endpoint and whether it was met
  const met = ss.find(s => /\b(met|achieved|meeting)\b.{0,60}\bprimary (end ?point|outcome)|primary (end ?point|outcome).{0,80}\b(was|were) (met|achieved)/i.test(s));
  const notMet = ss.find(s => /(did not|failed to|does not) (meet|achieve|reach).{0,60}primary|primary (end ?point|outcome).{0,80}\b(was|were) not (met|achieved)|missed (its|the) primary/i.test(s));
  if (met || notMet) out.primary_endpoint = [fact(`${notMet && !met ? "Not met" : met && !notMet ? "Met" : "Mixed"} (as stated by the source): “${notMet || met}”`)];
  else { const pe = pick(/primary (end ?point|outcome)/i, 1); out.primary_endpoint = pe.length ? pe : tr && tr.primaryEndpoint ? [fact("Registry: " + tr.primaryEndpoint.slice(0, 300))] : NR; }
  out.secondary_endpoints = tr && (tr.secondaryEndpoints || []).length ? tr.secondaryEndpoints.slice(0, 5).map(x => fact(x.slice(0, 200))) : NR;
  // efficacy: study results only – a number plus a result verb (not disease background)
  const eff = studySents(ss).filter(s => EFF_RX.test(s) && (NUM_RX.test(s) || /statistically significant|clinically meaningful/i.test(s)) && /\b(?:(?:demonstrat|show|achiev|improv|reduc|extend|prolong|observ|reach)\w*|was|were|met)\b/i.test(s) && !/\bup to \d+%? of (?:patients|people)|\b(?:develop|account for|are diagnosed)\b/i.test(s)).slice(0, 3).map(s => fact(s));
  out.efficacy = eff.length ? eff : NR;
  const saf = studySents(ss).filter(s => SAFE_RX.test(s) && !/\b(building on|previously|earlier trial|prior study)\b/i.test(s)).slice(0, 2).map(s => fact(s)); out.safety = saf.length ? saf : NR;
  // statistics: hazard ratios with CI, p-values, and whether the source calls it significant / clinically meaningful
  const hr = [...new Set((T.match(/\b(?:HR|hazard ratio)\b[^.;]{0,20}?\b[01]\.\d{1,3}\b(?:[^.;]{0,6}(?:95%\s*CI|CI)[:,]?\s*[01]\.\d{1,3}\s*(?:[-–,]|to)\s*[01]\.\d{1,3}\)?)?/gi) || []))].slice(0, 3);
  const pv = [...new Set((T.match(/\bp\s?[<=≤]\s?0?\.\d+/gi) || []))].slice(0, 3);
  const sig = ss.find(s => /statistically significant/i.test(s)), cm = ss.find(s => /clinically meaningful/i.test(s));
  const st = [...hr.map(x => fact(x)), ...pv.map(x => fact(x))];
  if (sig && !st.length) st.push("Described as statistically significant by the source [1]; no p-value, hazard ratio or confidence interval disclosed.");
  else if (sig) st.push("Described as statistically significant by the source [1].");
  out.statistics = st.length ? st : ND;
  out.clinicallyMeaningful = cm || "";
  const cmp = T.match(/\b(?:versus|vs\.?|compared (?:with|to))\s+([^.;,()]{3,90})/i);
  out.comparator = cmp ? [fact(cmp[1].replace(/\s+(who|which|that|whose|in patients|as measured)\b.*$/i, "").trim())] : tr && (tr.arms || []).length > 1 ? [fact("Registry arms: " + tr.arms.join(" | "))] : NR;
  const des = T.match(/\b((?:randomi[sz]ed|open-label|double-blind(?:ed)?|placebo-controlled|single-arm|multi-?cent(?:er|re)|global|pivotal|registrational)[^.;]{0,120}?\b(?:study|trial))\b/i);
  const n = T.match(/\b(\d{2,5})\s+(patients|participants|subjects)\b/i);
  const dl = [des ? fact(des[1]) : null, n ? fact(`${n[1]} ${n[2]} (as reported)`) : null, tr && tr.design ? fact("Registry: " + tr.design) : null, tr && tr.enrollment ? fact(`Registry enrolment: ${tr.enrollment} (${tr.enrollmentType || "type not stated"})`) : null].filter(Boolean);
  out.design = dl.length ? dl : NR;
  out.arms = tr && (tr.arms || []).length ? tr.arms.slice(0, 6).map(a => fact(a)) : NR;
  const fu = T.match(/median (?:duration of )?follow[- ]up(?: time)?(?: of| was|:)?\s*(\d+(?:\.\d+)?)\s*months/i);
  out.follow_up = fu ? [fact(fu[0])] : NR;
  const nm = findS(ss, /\b(plans? to|planned|expects?|expected|anticipat\w+|will (present|submit|file|initiate|report|share|begin|start)|regulatory submission|later this year|by (the )?(end of )?20\d\d|in (1H|2H|H1|H2|the first half|the second half)|upcoming|data (are|is) expected)\b/i, 2);
  out.next_milestones = nm.length ? nm : tr && tr.pcd ? [fact(`Registry primary completion: ${tr.pcd} (${tr.pcdType || "type not stated"})`)] : ND;
  out.tr = tr;
  return out;
}
function competitiveContext(e) {
  const prof = S.profiles.find(p => p.id === e.profileId) || {}, view = prof.kind === "global" ? null : prof;
  // Global Monitoring: only the indication profiles this item belongs to (not every profile)
  const ps = view ? [view] : S.profiles.filter(p => p.kind !== "global" && inScope(p) && p.indications.some(i => (e.indication || "").includes(i.name)));
  const all = S.profiles.flatMap(p => p.assets);
  const mine = new Set([...(e.trackedAssets || []), ...(e.assets || [])].map(x => x.toLowerCase()));
  // same-target comparison uses the targets configured for the tracked drugs, not words found in the text
  const myTargets = new Set((e.trackedAssets || []).map(n => (all.find(a => a.name === n) || {}).target).filter(Boolean).map(t => t.toLowerCase()));
  const others = byName(ps.flatMap(p => p.assets.filter(a => a.focus || a.target).map(a => ({ name: a.name, target: a.target || "", company: a.company || "" }))))
    .filter(a => !mine.has(a.name.toLowerCase()));
  const sameTarget = others.filter(a => a.target && myTargets.has(a.target.toLowerCase()));
  const out = [];
  if (sameTarget.length) out.push(`Same target (${[...myTargets].join(", ")}): ${sameTarget.slice(0, 5).map(a => `${a.name}${a.company ? " (" + a.company + ")" : ""}`).join(", ")}.`);
  const focus = others.slice(0, 6).map(a => a.name);
  if (focus.length) out.push(`Other tracked assets in ${ps.map(p => p.name).join(", ") || e.indication}: ${focus.join(", ")}.`);
  if (e.ciImplication && !/^Not available/.test(e.ciImplication)) out.push(`Suggested check: ${e.ciImplication}`);
  return out.length ? out : ["Not assessed – no tracked competitors linked to this indication."];
}
function interpretation(e, x) {
  const out = [], cat = sumCatOf(e.eventType);
  if (e.whyItMatters && !/^Not available/.test(e.whyItMatters)) out.push(e.whyItMatters);
  if (cat === "readout") {
    if (x.statistics !== ND) out.push("Statistical significance as reported by the source. It does not by itself establish a clinically meaningful benefit – compare the effect size and population with the standard of care.");
    out.push(x.clinicallyMeaningful ? "The source itself describes the result as clinically meaningful (a company statement, not an independent assessment)." : "The source does not describe the result as clinically meaningful; no such conclusion is drawn here.");
    if (x.comparator === NR) out.push("No comparator arm reported – superiority over other treatments cannot be inferred.");
    else out.push("Any superiority applies only to the reported comparator, not to other treatments.");
    if (/Phase 1|Phase 0|Early/i.test(e.phase)) out.push("Early-phase data: small, often single-arm – not comparative evidence.");
  }
  if (cat === "stop") out.push(e.stopReason ? "A reason is quoted from an official source." : "No reason has been officially disclosed; none is assumed.");
  if (e.verification !== "Primary confirmed") out.push("Not verified by an official source yet.");
  return out.length ? out : ["Not available – analyst assessment needed."];
}
function devStatus(e, x) {
  const tr = x.tr, out = [];
  out.push(`Stage reported: ${e.phase && e.phase !== "Not reported" ? e.phase : "Not reported"}`);
  if (tr) out.push(`ClinicalTrials.gov ${e.trialIds[0] || tr.nctId || ""}: ${tr.status || NR}${tr.pcd ? ` · primary completion ${tr.pcd} (${tr.pcdType || "type not stated"})` : ""}${tr.lastUpdated ? ` · record updated ${tr.lastUpdated}` : ""}`);
  return out;
}
function summaryData(e) {
  const x = extractClinical(e), cat = sumCatOf(e.eventType);
  const assets = (e.trackedAssets.length ? e.trackedAssets : e.assets).slice(0, 4);
  const agency = (String(e.headline + " " + (e.text || "").slice(0, 1500)).match(/\b(FDA|EMA|CHMP|European Commission|MHRA|PMDA|NMPA|Health Canada|TGA|Swissmedic)\b/) || [])[0];
  const deal = (e.money || []).length ? [...e.money.map(m => fact(m)), ...findS(sumSentences(e), /\b(upfront|milestone|royalt|equity|tiered)\b/i, 2)] : findS(sumSentences(e), /\b(upfront|milestone|royalt)\b/i, 2);
  return {
    cat, x,
    priority: e.band, company: e.companies.join(", ") || NR, asset: assets.join(", ") || NR,
    indication: `${e.indication || NR}${e.subtypes && e.subtypes.length ? " – " + e.subtypes.join(", ") : ""}`, population: x.population,
    phase: e.phase && e.phase !== "Not reported" ? e.phase : NR, trial_id: e.trialIds.join(", ") || NR,
    event: e.eventLabel || (EVENT_TYPES[e.eventType] || {}).label || e.eventType, event_date: /^\d{4}-\d\d-\d\d/.test(e.eventDate || "") ? fmtIST(e.eventDate, true) : e.kind === "News" && e.published ? `Not stated in the source (announcement published ${fmtIST(e.published, true)})` : (e.eventDate || NR),
    published: fmtIST(e.published, true) || NR, verification: VER_L[e.verification] || e.verification,
    changes: e.changes && e.changes.length ? { changes: e.changes, since: e.previousSnapshot } : "",
    development_update: (() => { const lead = studySents(sumSentences({ text: (e.facts || []).join(" ") + " " + (e.text || "").slice(0, 1500) }))[0];
      return lead ? [fact(lead)] : e.keyDevelopment && e.keyDevelopment !== e.headline ? [fact(e.keyDevelopment)] : [e.headline + " (headline only – the source text could not be read)"]; })(),
    primary_endpoint: x.primary_endpoint, secondary_endpoints: x.secondary_endpoints, efficacy: x.efficacy, safety: x.safety, statistics: x.statistics,
    comparator: x.comparator, design: x.design, arms: x.arms, follow_up: x.follow_up,
    development_status: devStatus(e, x),
    stop_reason: e.stopReason ? [fact(e.stopReason.replace(/^Registry: /, ""), /^Registry: /.test(e.stopReason) ? "R" : 1)] : "Not disclosed by the company or registry",
    regulatory_action: e.eventLabel || ND, agency: agency || NR, deal_terms: deal.length ? deal : ND,
    competitive: competitiveContext(e), next_milestones: x.next_milestones, interpretation: interpretation(e, x),
    priority_reason: e.reason || NR, sources: e.sources
  };
}

/* ---------------- rendering (inline styles: same output in the app, email and PDF) ---------------- */
const SUM_C = { High: "#b42318", Medium: "#a1550f", Low: "#667085" };
function sumValue(v, e, key) {
  const cite = f => f.cite === "R" ? ` <a href="https://clinicaltrials.gov/study/${esc(e.trialIds[0] || "")}" target="_blank" rel="noopener" style="color:#667085;text-decoration:none;font-size:10px;vertical-align:super">[registry]</a>`
    : f.cite ? ` <a href="${esc((e.sources[f.cite - 1] || e.sources[0] || {}).url || "#")}" target="_blank" rel="noopener" style="color:#667085;text-decoration:none;font-size:10px;vertical-align:super">[${f.cite}]</a>` : "";
  if (key === "sources") return v.map((s, i) => `<div style="font-size:12px;margin:2px 0">[${i + 1}] <a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title || s.name)}</a> <span style="color:#667085">– ${esc(s.name)} (${s.type === "Primary" ? "official" : "press"})${s.published ? ", " + esc(fmtIST(s.published, true)) : ""}</span></div>`).join("");
  if (key === "changes") return changeTable(v);
  if (key === "priority") return `<b style="color:${SUM_C[v] || "#344054"}">${esc(v)}</b>`;
  if (v == null || v === "") return "";
  if (typeof v === "string") return /^(Not reported|Not disclosed|Not verified|Not assessed)/.test(v) ? `<span style="color:#98a2b3;font-style:italic">${esc(v)}</span>` : esc(v);
  if (Array.isArray(v)) {
    const items = v.map(f => typeof f === "string" ? esc(f) : `${f.text.length > 60 && f.cite ? "“" + esc(f.text) + "”" : esc(f.text)}${cite(f)}`);
    return items.length === 1 ? items[0] : `<ul style="margin:2px 0 2px 18px;padding:0">${items.map(i => `<li style="margin:2px 0">${i}</li>`).join("")}</ul>`;
  }
  return esc(String(v));
}
function changeTable(v) {
  if (!v || !v.changes || !v.changes.length) return "";
  return `<div style="font-size:11px;color:#667085;margin-bottom:4px">Compared with the previous version${v.since ? " (" + esc(fmtIST(v.since)) + ")" : ""}</div>
    <table style="width:100%;border-collapse:collapse;font-size:12px"><tr style="text-align:left;color:#667085"><th style="padding:4px 6px;border-bottom:1px solid #e5e8ed">Field</th><th style="padding:4px 6px;border-bottom:1px solid #e5e8ed">Previous</th><th style="padding:4px 6px;border-bottom:1px solid #e5e8ed">Current</th><th style="padding:4px 6px;border-bottom:1px solid #e5e8ed">Significance</th></tr>
    ${v.changes.slice(0, 12).map(c => `<tr><td style="padding:5px 6px;border-bottom:1px solid #f0f2f5;vertical-align:top"><b>${esc(c.field)}</b></td><td style="padding:5px 6px;border-bottom:1px solid #f0f2f5;vertical-align:top;color:#667085">${esc(String(c.prev ?? "").slice(0, 260)) || "–"}</td><td style="padding:5px 6px;border-bottom:1px solid #f0f2f5;vertical-align:top"><b>${esc(String(c.curr ?? "").slice(0, 260)) || "–"}</b></td><td style="padding:5px 6px;border-bottom:1px solid #f0f2f5;vertical-align:top"><b style="color:${SUM_C[c.priority] || "#667085"}">${esc(c.priority || "")}</b> ${esc(c.why || c.change || "")}</td></tr>`).join("")}</table>`;
}
function renderSummary(e, tplText) {
  const d = summaryData(e), tpl = tplText || sumTemplate(d.cat);
  const lines = String(tpl).replace(/\r/g, "").split("\n");
  const fill = s => s.split(/(\{\w+\})/).map(part => { const m = part.match(/^\{(\w+)\}$/); return m && m[1] in d ? sumValue(d[m[1]], e, m[1]) : esc(part); }).join("");
  const blocks = []; let sec = null, title = "", first = true;
  for (const raw of lines) {
    const line = raw.trimEnd(); if (!line.trim()) continue;
    if (first) { first = false; title = fill(line); continue; }
    if (line.startsWith("## ")) { sec = { h: line.slice(3), rows: [] }; blocks.push(sec); continue; }
    if (line.trim() === "---") { blocks.push({ hr: true }); continue; }
    const kv = line.match(/^([^{}:]{2,40}):\s*(.*)$/);
    let row;
    if (kv && !/^https?$/i.test(kv[1])) { const val = fill(kv[2]); row = val === "" ? null : `<div style="display:grid;grid-template-columns:150px minmax(0,1fr);gap:8px;padding:3px 0;font-size:12.5px"><div style="color:#667085">${esc(kv[1])}</div><div>${val}</div></div>`; }
    else { const val = fill(line); row = val.replace(/<[^>]+>/g, "").trim() === "" && !/<table/.test(val) ? null : `<div style="font-size:12.5px;padding:3px 0">${val}</div>`; }
    if (!row) continue;
    if (sec) sec.rows.push(row); else blocks.push({ rows: [row], head: true });
  }
  const body = blocks.map(b => b.hr ? '<hr style="border:0;border-top:1px solid #eef0f3;margin:8px 0">' : b.h !== undefined ? (b.rows.length ? `<div style="margin-top:12px"><div style="font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#475467;border-bottom:1px solid #eef0f3;padding-bottom:3px;margin-bottom:4px">${esc(b.h)}</div>${b.rows.join("")}</div>` : "") : b.rows.join("")).join("");
  return `<div class="cisum" style="font-family:Inter,'Segoe UI',Arial,sans-serif;color:#18243a;line-height:1.45">
    <div style="font-size:14px;font-weight:650;margin-bottom:6px">${title}</div>${body}
    <div style="font-size:10.5px;color:#98a2b3;margin-top:10px">Facts are quoted from the numbered sources; “Not reported” means the source does not say. The interpretation is rule-based and labelled – nothing is generated or inferred beyond the sources.</div></div>`;
}

/* ---------------- what changed in an updated document ---------------- */
function docMetrics(title, text) {
  const T = (title + " . " + (text || "")).replace(/\s+/g, " ").slice(0, 3500), lead = T;   // the release body, before references / boilerplate
  const grab = rx => [...new Set((T.match(rx) || []).map(x => x.replace(/\s+/g, " ").trim()))].slice(0, 4).join("; ");
  const pos = /met (its|the|both)? ?(primary|co-primary)|statistically significant (improvement|reduction)|reduced (the )?risk|improved (overall|progression-free)|positive (topline|results|data)/i.test(lead);
  const neg = /did not meet|failed to (meet|show|demonstrate)|not statistically significant|negative (topline|results)|futility/i.test(lead);
  return {
    "Result (as stated)": pos && neg ? "Mixed" : pos ? "Positive" : neg ? "Negative" : "",
    "Primary endpoint": /did not meet|failed to meet|not met/i.test(lead) ? "Not met" : /met (its|the|both)? ?(primary|co-primary)|primary endpoint (was )?met/i.test(lead) ? "Met" : "",
    "Clinical phase": typeof detectPhase === "function" ? (detectPhase(title, text || "") === "Not reported" ? "" : detectPhase(title, text || "")) : "",
    "Hazard ratio": grab(/\b(?:HR|hazard ratio)\b[^.;]{0,20}?\b[01]\.\d{1,3}\b/gi),
    "p-value": grab(/\bp\s?[<=≤]\s?0?\.\d+/gi),
    "Median survival / response (months)": grab(/median (?:overall survival|progression[- ]free survival|OS|PFS|duration of response|DoR)[^.;]{0,40}?\d+(?:\.\d+)?\s*months/gi),
    "Response rate": grab(/\b(?:ORR|objective response rate|overall response rate|response rate)\b[^.;]{0,30}?\d+(?:\.\d+)?\s?%/gi),
    "Patients": grab(/\b\d{2,5}\s+(?:patients|participants)\b/gi),
    "Trial ID": grab(/\bNCT\d{8}\b/g),
    "Safety / hold": grab(/\b(clinical hold|partial hold|boxed warning|treatment-related deaths?|fatal|discontinued (?:the )?(?:trial|study|program(?:me)?))\b/gi),
    "Regulatory status": grab(/\b(approved|approval|complete response letter|accepted for (?:priority )?review|submitted|positive opinion|negative opinion|breakthrough therapy|fast track|orphan drug)\b/gi),
    "Dates mentioned": grab(/\b(?:January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, 20\d{2}\b/g)
  };
}
const DOC_RULES = {
  "Result (as stated)": ["High", "The reported outcome of the study changed."], "Primary endpoint": ["High", "Whether the primary endpoint was met changed."],
  "Safety / hold": ["High", "Safety, clinical-hold or discontinuation wording changed."], "Regulatory status": ["High", "Regulatory status wording changed."],
  "Clinical phase": ["High", "The development phase changed."], "Hazard ratio": ["High", "Reported efficacy numbers changed."], "p-value": ["High", "Reported statistics changed."],
  "Median survival / response (months)": ["High", "Reported efficacy numbers changed."], "Response rate": ["High", "Reported efficacy numbers changed."],
  "Trial ID": ["High", "Trial identifiers changed."], "Patients": ["Medium", "The number of patients changed."], "Dates mentioned": ["Medium", "Dates in the document changed."]
};
function docDiff(prevTitle, prevText, curTitle, curText) {
  const a = docMetrics(prevTitle || "", prevText || ""), b = docMetrics(curTitle || "", curText || ""), out = [];
  for (const k of Object.keys(b)) if ((a[k] || "") !== (b[k] || "")) { const [priority, why] = DOC_RULES[k] || ["Low", ""]; out.push({ field: k, prev: a[k] || "Not reported", curr: b[k] || "Not reported", priority, why, change: "Changed", nature: RANK[priority] >= 3 ? "Material" : "Minor" }); }
  if ((prevTitle || "").trim() !== (curTitle || "").trim()) out.push({ field: "Headline", prev: prevTitle, curr: curTitle, priority: "Low", why: "Headline reworded.", change: "Changed", nature: "Minor" });
  const ss = t => new Set((typeof sentences === "function" ? sentences(String(t || "").replace(/\s+/g, " ")) : []).map(s => s.trim()));
  const sa = ss(prevText), sb = ss(curText), added = [...sb].filter(s => !sa.has(s)), removed = [...sa].filter(s => !sb.has(s));
  if (added.length) out.push({ field: `Text added (${added.length} sentence${added.length === 1 ? "" : "s"})`, prev: "", curr: added.slice(0, 2).join(" … "), priority: "Low", why: "New wording.", change: "Added", nature: "Minor" });
  if (removed.length) out.push({ field: `Text removed (${removed.length} sentence${removed.length === 1 ? "" : "s"})`, prev: removed.slice(0, 2).join(" … "), curr: "", priority: "Low", why: "Wording removed.", change: "Removed", nature: "Minor" });
  return out.sort((x, y) => RANK[y.priority] - RANK[x.priority]);
}


/* =====================================================================
   NEWS CARD (Design Guide, Area 2) – the default summary for every alert
   Fields: priority badge · event and date · company · asset · indication ·
   what happened · key findings / update · significance [Analysis] · source.
   Fields that don't apply are left out. Facts come only from the source;
   numbers, units, dates and endpoint names are kept exactly; analysis is
   labelled; source name, date and link always show; no scores.
   ===================================================================== */
const CARD_FIELDS = { happened: "What happened", findings: "Key findings / update", compare: "Trial record updates", significance: "Significance", design: "Trial design", milestone: "Next milestone", others: "Other sources" };
const CARD_DEFAULT = { format: "card", length: "standard", fields: { happened: true, findings: true, compare: true, significance: true, design: false, milestone: true, others: false },   // other sources sit under View details (summary template)
  order: ["happened", "findings", "compare", "design", "milestone", "significance", "others"], extra: { readout: false, deal: false, trial: false },
  analysis: "on", spelling: "US", abbrev: false, emailSame: true, emailFormat: "card", instructions: "", templateName: "" };
const cardSet = () => { const u = S.sumSettings || {}; return { ...CARD_DEFAULT, ...u, fields: { ...CARD_DEFAULT.fields, ...(u.fields || {}) }, extra: { ...CARD_DEFAULT.extra, ...(u.extra || {}) }, order: tcOrder(u.order && u.order.length ? u.order : CARD_DEFAULT.order) }; };
/* summaries saved before the trial comparison existed get it straight after the findings */
const tcOrder = o => o.includes("compare") ? o : (i => [...o.slice(0, i + 1), "compare", ...o.slice(i + 1)])(o.indexOf("findings"));
const LEN_WORDS = { short: 60, standard: 180, detailed: 300 };
const UK = [["prioritiz", "prioritis"], ["summariz", "summaris"], ["analyz", "analys"], ["organiz", "organis"], ["recogniz", "recognis"], ["authoriz", "authoris"], ["randomiz", "randomis"], ["behavior", "behaviour"], ["center", "centre"]];
const ABBR = { ORR: "objective response rate", PFS: "progression-free survival", OS: "overall survival", HR: "hazard ratio", CRL: "complete response letter", PDUFA: "Prescription Drug User Fee Act", SCLC: "small cell lung cancer", NSCLC: "non-small cell lung cancer", ADC: "antibody–drug conjugate" };
function styleOwn(t, set) {   // applies to the tool's own wording only, never to quoted source text
  let s = String(t || "");
  if (set.spelling === "UK") UK.forEach(([a, b]) => { s = s.replace(new RegExp(a, "g"), b); });
  if (set.abbrev) { const seen = new Set(); s = s.replace(/\b(ORR|PFS|OS|HR|CRL|PDUFA|SCLC|NSCLC|ADC)\b/g, m => seen.has(m) ? m : (seen.add(m), `${ABBR[m]} (${m})`)); }
  return s;
}
const words = s => String(s || "").split(/\s+/).filter(Boolean).length;
function trimWords(list, budget) { const out = []; let used = 0; for (const x of list) { const w = words(x); if (used + w > budget && out.length) break; out.push(w > budget ? String(x).split(/\s+/).slice(0, budget).join(" ") + "…" : x); used += w; } return out; }
/* extra data per event type – only what the source states */
function extraData(e, set) {
  const T = `${e.headline} . ${String(e.text || "").replace(/\s+/g, " ").slice(0, 6000)}`, out = [];
  const g = e.guideType || "";
  const grab = (label, rx) => { const m = T.match(rx); if (m) out.push(`${label}: ${m[0].trim()}`); };
  if (set.extra.readout && /readout|early_data/.test(g)) {
    grab("n", /\b\d{2,5}\s+(?:patients|participants)\b/i); grab("ORR", /\b(?:ORR|objective response rate)\b[^.;]{0,30}?\d+(?:\.\d+)?\s?%/i);
    grab("PFS HR", /\b(?:PFS|progression[- ]free survival)\b[^.;]{0,60}?\b(?:HR|hazard ratio)\b[^.;]{0,10}?[01]\.\d{1,3}/i);
    grab("OS HR", /\b(?:OS|overall survival)\b[^.;]{0,60}?\b(?:HR|hazard ratio)\b[^.;]{0,10}?[01]\.\d{1,3}/i);
    grab("Line of therapy", /\b(?:first|second|third)[- ]line\b|\b[123]L\b/i);
  }
  if (set.extra.deal && /deal/.test(g)) {
    grab("Upfront", /\$\s?\d[\d,.]*\s?(?:million|billion|bn|m)\b[^.;]{0,20}upfront|upfront[^.;]{0,40}?\$\s?\d[\d,.]*\s?(?:million|billion|bn|m)\b/i);
    grab("Total value", /(?:up to|total(?: deal)? value of|worth)\s+\$\s?\d[\d,.]*\s?(?:million|billion|bn|m)\b/i);
    grab("Royalties", /\b(?:tiered )?royalt(?:y|ies)[^.;]{0,60}/i); grab("Territory", /\b(?:in|for) (?:Greater China|China|Japan|the U\.S\.|the US|Europe|ex-US|worldwide|global)\b[^.;]{0,30}/i);
  }
  if (set.extra.trial && e.kind === "Registry" && (e.changes || []).length) e.changes.filter(c => /pcd|scd|enroll|startDate/i.test(c.key || c.field)).slice(0, 3).forEach(c => out.push(`${c.field}: ${c.prev} → ${c.curr}`));
  return out;
}
function cardData(e, set) {
  const x = typeof extractClinical === "function" ? extractClinical(e) : {}, ss = typeof sumSentences === "function" ? studySents(sumSentences(e)) : [];
  const happened = ss.slice(0, 2).length ? ss.slice(0, e.text && e.text.length > 1500 ? 2 : 1) : [e.headline];
  const findings = [];
  if (e.kind === "Registry" && (e.changes || []).length) e.changes.filter(c => c.nature !== "Minor" || e.changes.length < 4).slice(0, 4).forEach(c => findings.push(`${c.field}: ${String(c.prev ?? "").slice(0, 80) || "–"} → ${String(c.curr ?? "").slice(0, 80) || "–"}`));
  else if (e.docUpdated && (e.changes || []).length) e.changes.filter(c => c.nature === "Material").slice(0, 3).forEach(c => findings.push(`${c.field}: ${c.prev} → ${c.curr}`));
  if (Array.isArray(x.primary_endpoint)) findings.push(...x.primary_endpoint.map(f => f.text || f));
  if (Array.isArray(x.efficacy)) findings.push(...x.efficacy.map(f => f.text || f));
  if (Array.isArray(x.statistics)) findings.push(...x.statistics.filter(f => typeof f !== "string").map(f => f.text));
  if ((e.money || []).length && /deal/.test(e.guideType || "")) findings.push(`Amounts reported: ${e.money.slice(0, 3).join(", ")}`);
  if (/trial_stopped|safety/.test(e.guideType || "") && e.stopReason) findings.push(`Reason given: ${e.stopReason.replace(/^Registry: /, "")}`);
  const uniqF = [...new Set(findings.map(f => String(f).trim()))].filter(f => !happened.some(h => h.includes(f.slice(0, 40))));
  const design = Array.isArray(x.design) ? x.design.map(f => f.text || f) : [];
  const milestone = Array.isArray(x.next_milestones) ? x.next_milestones.map(f => f.text || f) : [];
  const sig = e.whyItMatters && !/^Not available/.test(e.whyItMatters) ? [e.whyItMatters] : [];
  const compare = typeof trialCompareLines === "function" ? trialCompareLines(e) : [];
  return { happened, findings: uniqF, compare, design, milestone, significance: sig, extra: extraData(e, set) };
}
function renderCard(e, opt = {}) {
  const set = cardSet(), fmt = opt.format || (opt.email && !set.emailSame ? set.emailFormat : set.format), budget = LEN_WORDS[set.length] || 180;
  const d = cardData(e, set), BC = { High: "#b42318", Medium: "#a1550f", Low: "#667085" }, BG = { High: "#fdeceb", Medium: "#fef4e6", Low: "#f2f4f7" };
  const src = e.sources[0] || {}, date = /^\d{4}-\d\d-\d\d/.test(e.eventDate || "") ? fmtIST(e.eventDate, true) : "";
  const meta = [e.companies[0], (e.trackedAssets[0] || e.assets[0]), e.indication && !/^Not specific/.test(e.indication) ? e.indication.split(",")[0] : ""].filter(Boolean);
  // fit the word budget: what happened first, then findings, then the rest in the chosen order
  let left = budget - words(e.headline) - 12;
  const pick = (k, list, max) => { if (!set.fields[k] || !list.length) return []; const r = trimWords(list.slice(0, max), Math.max(15, left)); left -= r.reduce((s, x) => s + words(x), 0); return r; };
  // "What happened?": whole sentences only – the first always in full, a second only if it fits the budget
  const pickWhole = (k, list, max) => { if (!set.fields[k] || !list.length) return []; const r = []; for (const s of list.slice(0, max)) { if (r.length && words(s) > left) break; r.push(s); left -= words(s); } return r; };
  const body = {};
  for (const k of set.order) body[k] = k === "happened" ? pickWhole(k, (() => { const h = d.happened.filter(s => String(s).length <= 600 && !/…$/.test(s)); return (h.length ? h : [e.headline]).map(bFullStop); })(), 2) : k === "findings" ? pick(k, [...d.findings, ...d.extra], set.length === "short" ? 2 : 5)
    : k === "compare" ? (set.fields.compare && d.compare.length ? trimWords(d.compare.slice(0, set.length === "short" ? 2 : 3), set.length === "short" ? 50 : 90) : [])   // registry facts, own word allowance
    : k === "design" ? pick(k, d.design, 2) : k === "milestone" ? pick(k, d.milestone, 1) : k === "significance" ? (set.analysis !== "off" ? pick(k, d.significance.map(s => styleOwn(s, set)), 1) : []) : [];
  const others = set.fields.others && e.sources.length > 1 ? `${e.sources.length - 1} other source${e.sources.length > 2 ? "s" : ""}: ${e.sources.slice(1, 4).map(s => esc(s.name.replace(/ \(via .*$/, ""))).join(", ")}${e.sources.length > 4 ? "…" : ""}` : "";
  const q = t => `“${esc(String(t).replace(/^“|”$/g, ""))}”`;
  const label = k => k === "significance" ? "Significance [Analysis]" : k === "compare" ? `${CARD_FIELDS[k]} <span style="font-weight:400;color:#667085">[ClinicalTrials.gov]</span>` : CARD_FIELDS[k];
  const lines = set.order.filter(k => k !== "others" && (body[k] || []).length).map(k => [label(k), body[k].map(t => k === "significance" || k === "compare" ? esc(t) : q(t))]);
  const sourceLine = `<a href="${esc(src.url || "#")}" style="color:#0f766e">${esc((src.name || "Source").replace(/ \(via .*$/, ""))}</a>${src.published ? ", " + esc(fmtIST(src.published, true)) : ""}${others && set.order.includes("others") ? ` · <span style="color:#667085">${others}</span>` : ""}`;
  const head = `<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:12px;color:#667085;margin-bottom:4px"><span style="background:${BG[e.band]};color:${BC[e.band]};font-weight:700;border-radius:4px;padding:1px 7px">${e.band}</span><b style="color:#344054">${esc(e.eventLabel)}</b>${date ? `<span>· event ${esc(date)}</span>` : ""}</div>`;
  const title = `<div style="font-size:${opt.compact ? 14 : 15}px;font-weight:650;color:#101828;line-height:1.35">${esc(e.headline)}</div>`;
  const metaL = meta.length ? `<div style="font-size:12.5px;color:#475467;margin-top:2px">${esc(meta.join(" · "))}</div>` : "";
  let inner;
  if (fmt === "bullets") inner = `<ul style="margin:6px 0 0 18px;padding:0;font-size:13px;color:#344054;line-height:1.45">${lines.map(([l, v]) => `<li><b>${l}:</b> ${v.join(" ")}</li>`).join("")}<li><b>Source:</b> ${sourceLine}</li></ul>`;
  else if (fmt === "paragraph") inner = `<p style="margin:6px 0 0;font-size:13px;color:#344054;line-height:1.5">${lines.map(([, v]) => v.join(" ")).join(" ")} <span style="color:#667085">Source: ${sourceLine}</span></p>`;
  else if (fmt === "row") return `<table style="width:100%;border-collapse:collapse;font-size:12.5px"><tr>${[`<b style="color:${BC[e.band]}">${e.band}</b>`, esc(e.eventLabel), esc(date || "–"), esc(meta.join(" · ") || "–"), esc(e.headline), ...lines.map(([, v]) => v.join(" ")), sourceLine].map(c => `<td style="padding:6px 8px;border-bottom:1px solid #eef0f3;vertical-align:top">${c}</td>`).join("")}</tr></table>`;
  else inner = `<div style="margin-top:6px">${lines.map(([l, v]) => `<div style="font-size:13px;color:#344054;line-height:1.45;margin:4px 0"><b style="color:#101828">${l}</b><br>${v.join(" ")}</div>`).join("")}<div style="font-size:12px;color:#344054;margin-top:6px"><b>Source</b> ${sourceLine}</div></div>`;
  return `<div class="ncard" style="font-family:Inter,'Segoe UI',Arial,sans-serif">${head}${title}${metaL}${inner}</div>`;
}
/* the summary shown everywhere (drawer, pop-up, emails) is the news card; the detailed field sheet stays available */
const renderSummaryDetailed = renderSummary;
renderSummary = (e, tpl) => tpl ? renderSummaryDetailed(e, tpl) : renderCard(e);

/* ---------------- settings areas: save with versions, reset, compare (Design Guide) ---------------- */
const AREA_KEYS = { summary: "sumSettings", map: "tierMap", rules: "tierRules", switches: "tierSwitches", thresholds: "thresholds" };
async function saveArea(area, value) {
  const k = AREA_KEYS[area]; S[k] = value; await db.setMeta(`set-${area}`, value);
  const h = await db.getMeta(`hist-${area}`, []); h.unshift({ at: new Date().toISOString(), value: JSON.parse(JSON.stringify(value ?? null)) });
  await db.setMeta(`hist-${area}`, h.slice(0, 20));
}
async function loadAreas() { for (const [a, k] of Object.entries(AREA_KEYS)) S[k] = await db.getMeta(`set-${a}`, null); }
function historyBox(area, render) {
  return `<details class="vhist" data-hist="${area}"><summary class="small">Versions</summary><div class="small muted" data-histlist="${area}">Loading…</div></details>`;
}
async function bindHistory(area, apply) {
  const box = $(`[data-histlist="${area}"]`); if (!box) return;
  const h = await db.getMeta(`hist-${area}`, []);
  box.innerHTML = h.length ? h.map((v, i) => `<div class="flex" style="margin:3px 0">${fmtIST(v.at)} ${i === 0 ? '<span class="pill v-ok">current</span>' : `<button class="btn sm" data-restore="${area}|${i}">Restore</button>`}</div>`).join("") : "No saved versions yet – the team default is in use.";
  $$(`[data-restore^="${area}|"]`).forEach(b => b.onclick = async () => { const v = h[+b.dataset.restore.split("|")[1]].value; await saveArea(area, v); apply(); });
}

/* ---------------- Settings › Summary (Area 2) ---------------- */
function readTemplateFields(text) {
  const names = [...String(text).matchAll(/^\s{0,3}#{1,4}\s*(.+?)\s*$|\[([^\]\n]{2,40})\]/gm)].map(m => (m[1] || m[2]).trim());
  const map = [[/happen|update|summary|overview|news/i, "happened"], [/finding|result|data|efficacy|key/i, "findings"], [/signific|analysis|implication|so what|impact/i, "significance"], [/design|trial|study/i, "design"], [/milestone|next/i, "milestone"], [/other source|also report|coverage/i, "others"]];
  const out = []; names.forEach(n => { const hit = map.find(([rx]) => rx.test(n)); if (hit && !out.includes(hit[1])) out.push(hit[1]); });
  return { names, fields: out };
}
function pSummaryFormats() {
  const set = cardSet(), custom = !!S.sumSettings;
  const sample = (S.alerts || []).map(a => S.events.find(e => e.id === a.eventId && e.profileId === a.profileId)).filter(Boolean).slice(0, 1);
  const prev = sample.length ? sample : (S.events || []).filter(e => e.relevance === "Relevant" && e.band === "High").slice(0, 1);
  const diff = custom ? Object.entries(CARD_DEFAULT).filter(([k, v]) => JSON.stringify(set[k]) !== JSON.stringify(v)).map(([k]) => k) : [];
  const opt = (k, val, l) => `<button class="${set[k] === val ? "on" : ""}" data-sset="${k}|${val}">${l}</button>`;
  const lab = t => `<div class="glabel">${t}</div>`;
  const EXTRA = [["readout", "Readouts", "n · ORR · PFS HR · OS HR · line of therapy"], ["deal", "Deals", "upfront · total value · royalties · territory"], ["trial", "Trial changes", "previous → new date · enrolment"]];
  const latest = prev.length ? (typeof bDay === "function" ? bDay(evDate(prev[0])) : fmtIST(evDate(prev[0]), true)) : "";
  // Design Guide: "My summary settings" on the left, "Preview" on real news on the right
  $("#main").innerHTML = `<div class="flex"><h2 style="margin:0">Summary</h2><span class="right flex">${historyBox("summary")}<button class="btn sm" id="sCompare">Compare with default</button><button class="btn sm danger" id="sReset" ${custom ? "" : "disabled"}>Reset to default</button></span></div>
    <p class="small muted" style="margin:6px 0 12px">Every alert is summarised as a news card${custom ? " in your format" : " in the team default format"}. Facts come only from the source; numbers, units, dates and endpoint names are kept exactly; analysis is labelled; the source always shows; no scores.</p>
    ${diff.length ? `<div class="banner info" style="margin-bottom:10px">Changed from the default: ${diff.map(k => ({ format: "format", length: "length", fields: "fields", order: "field order", extra: "extra data", analysis: "analysis line", spelling: "spelling", abbrev: "abbreviations", emailSame: "email format", emailFormat: "email format", instructions: "my instructions", templateName: "uploaded template" }[k] || k)).join(", ")}</div>` : ""}
    <div class="sumgrid"><div class="gcard"><div class="ghead"><h3>My summary settings</h3></div>
      ${lab("Format")}<div class="gseg3">${opt("format", "card", "Card")}${opt("format", "bullets", "Bullets")}${opt("format", "paragraph", "Paragraph")}${opt("format", "row", "Table row")}</div>
      ${lab("Length")}<div class="gseg3">${opt("length", "short", "Short")}${opt("length", "standard", "Standard")}${opt("length", "detailed", "Detailed")}</div><div class="small muted">Short up to 60 words · Standard 100–180 · Detailed up to 300</div>
      ${lab("Fields")}<div class="gfields">${["happened", "findings", "significance", "design", "milestone", "others"].map(k => `<label><input type="checkbox" data-sfield="${k}" ${set.fields[k] ? "checked" : ""}> ${CARD_FIELDS[k]}</label>`).join("")}<label style="color:#6B6F76"><input type="checkbox" checked disabled> Source (always on)</label></div>
      ${set.templateName ? `<div class="small muted" style="margin-top:4px">Order from “${esc(set.templateName)}”: ${set.order.map(k => CARD_FIELDS[k]).join(" → ")}</div>` : ""}
      ${lab("Extra data to capture")}<div class="gchips">${EXTRA.map(([k, l, what]) => `<button class="gchip ${set.extra[k] ? "on" : ""}" data-sextra="${k}" title="${what}">${l}: ${what}</button>`).join("")}</div>
      ${lab("Analysis line")}<div class="gseg3">${opt("analysis", "on", "On")}${opt("analysis", "off", "Off")}</div>
      ${lab("Language and style")}<div class="gseg3">${opt("spelling", "US", "US spelling")}${opt("spelling", "UK", "UK spelling")}</div><label class="small wchk"><input type="checkbox" id="sAbbr" ${set.abbrev ? "checked" : ""}> Spell out abbreviations on first use</label>
      ${lab("Email format")}<label class="small wchk"><input type="checkbox" id="sSame" ${set.emailSame ? "checked" : ""}> Same format in High alert emails as in the dashboard</label>${set.emailSame ? "" : `<select class="in sm" id="sEmailFmt">${[["card", "Card"], ["bullets", "Bullets"], ["paragraph", "One paragraph"]].map(([v, l]) => `<option value="${v}" ${set.emailFormat === v ? "selected" : ""}>Emails: ${l}</option>`).join("")}</select>`}
      ${lab("My instructions")}<textarea class="in" id="sInstr" maxlength="2000" placeholder="e.g. Lead with the number that matters. Always name the comparator arm." style="width:100%;min-height:76px">${esc(set.instructions)}</textarea>
        <div class="small muted">Kept with your settings (up to 2,000 characters). Summaries are built by rules from the source text, so free-text instructions are not applied automatically – use the options above or upload a template. The fact rules always apply.</div>
      <div class="gbtns"><label class="btn" for="sTpl" style="cursor:pointer">Upload template</label><button class="btn gbtn-sel" id="sPrevBtn">Preview on latest</button></div>
      <input type="file" id="sTpl" accept=".md,.txt" style="display:none"><div class="small muted" style="margin-top:6px">${set.templateName ? `Using “${esc(set.templateName)}”. ` : ""}A template is a .md or .txt file; its headings or [bracketed placeholders] become the fields, in that order.</div><div id="sTplOut"></div>
      <div class="flex" style="margin-top:14px"><button class="btn primary" id="sSave">Save</button><span id="sMsg" class="small"></span></div>
    </div>
    <div class="gcard"><div class="gprevhead"><h3>Preview</h3><span class="small muted">${latest ? `news from ${esc(latest)}, ` : ""}your settings</span></div><div id="sPrev">${prev.map(e => `<div class="cibox">${renderBrief(e)}</div>`).join("") || '<div class="small muted">No alerts yet.</div>'}</div></div></div>`;
  const draft = JSON.parse(JSON.stringify(set)), redraw = () => { $("#sPrev").innerHTML = prev.map(e => { const keep = S.sumSettings; S.sumSettings = draft; const h = `<div class="cibox">${renderBrief(e)}</div>`; S.sumSettings = keep; return h; }).join(""); };
  $$("[data-sset]").forEach(b => b.onclick = () => { const [k, v] = b.dataset.sset.split("|"); draft[k] = v; $$(`[data-sset^="${k}|"]`).forEach(x => x.classList.toggle("on", x === b)); redraw(); });
  $$("[data-sfield]").forEach(c => c.onchange = () => { draft.fields[c.dataset.sfield] = c.checked; redraw(); });
  $$("[data-sextra]").forEach(c => c.onclick = () => { const k = c.dataset.sextra; draft.extra[k] = !draft.extra[k]; c.classList.toggle("on", draft.extra[k]); redraw(); });
  $("#sPrevBtn").onclick = () => { redraw(); $("#sPrev").scrollIntoView({ behavior: "smooth", block: "start" }); };
  $("#sAbbr").onchange = e => { draft.abbrev = e.target.checked; redraw(); };
  $("#sSame").onchange = e => { draft.emailSame = e.target.checked; };
  $("#sEmailFmt") && ($("#sEmailFmt").onchange = e => { draft.emailFormat = e.target.value; });
  $("#sInstr").oninput = e => { draft.instructions = e.target.value.slice(0, 2000); };
  $("#sTpl").onchange = async e => { const f = e.target.files[0]; if (!f) return; const r = readTemplateFields(await f.text());
    if (!r.fields.length) { $("#sTplOut").innerHTML = '<span class="pill v-bad">No usable fields found</span> <span class="small muted">The template needs at least one heading or [placeholder] such as [Key findings].</span>'; return; }
    draft.order = [...r.fields, ...CARD_DEFAULT.order.filter(k => !r.fields.includes(k))]; Object.keys(draft.fields).forEach(k => { draft.fields[k] = r.fields.includes(k); }); draft.templateName = f.name;
    $("#sTplOut").innerHTML = `<div class="small" style="margin-top:6px">Read ${r.names.length} heading(s); fields in order: <b>${r.fields.map(k => CARD_FIELDS[k]).join(" → ")}</b>. Untick fields above to drop them.</div>`; redraw(); };
  $("#sSave").onclick = async () => { if (!Object.values(draft.fields).some(Boolean)) { $("#sMsg").innerHTML = '<span class="pill v-bad">Keep at least one field</span>'; return; } await saveArea("summary", draft); $("#sMsg").innerHTML = '<span class="pill v-ok">Saved – applies from the next alert</span>'; setTimeout(pSummaryFormats, 900); };
  $("#sReset").onclick = async () => { if (!confirm("Reset the summary to the team default?")) return; await saveArea("summary", null); pSummaryFormats(); };
  $("#sCompare").onclick = () => modalShell("tags", `<div><div class="small muted">Compare with default</div><div class="cim-title">Summary settings</div></div>`,
    `<table class="qtable"><tr><th>Setting</th><th>Team default</th><th>Yours</th></tr>${Object.keys(CARD_DEFAULT).map(k => `<tr><td>${k}</td><td class="small">${esc(JSON.stringify(CARD_DEFAULT[k]))}</td><td class="small"><b>${esc(JSON.stringify(set[k]))}</b></td></tr>`).join("")}</table>`, "");
  bindHistory("summary", pSummaryFormats);
}
