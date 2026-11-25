/* =====================================================================
   WATCHLIST FORM (Design Guide, Area 1) – names, not search syntax
   A profile is a watchlist: companies, drug names, indications, therapeutic
   areas, targets, topics, trials and exclude words, plus "Match when" and
   eight filters with defaults. No AND / OR / NOT anywhere.
   p.watch = { indications, tas, targets, topics, trials, exclude, match,
               sources{…}, events[], regions[], freshDays, dedupe, language }
   ===================================================================== */

const WATCH_SOURCES = [["regulator", "Regulators"], ["company", "Company press releases"], ["trade", "Trade press"], ["registry", "Trial registries"], ["congress", "Congress abstracts"], ["journal", "Journals"]];
const WATCH_REGIONS = ["FDA", "EMA", "PMDA", "NMPA", "MHRA", "Health Canada", "CDSCO"];
const sourceKind = r => r.sourceCat === "Regulator" ? "regulator" : r.sourceCat === "Registry" ? "registry" : r.sourceCat === "Literature" ? "journal"
  : /congress|abstract|asco|esmo|wclc|aacr/i.test(r.sourceName || "") ? "congress" : (r.sourceCat === "Company" || r.sourceCat === "Wire" || r.sourceCat === "IR") ? "company" : "trade";

function defaultWatch(p) {
  const ind = uniq([...(p.indications || []).flatMap(i => [i.name, ...(i.synonyms || [])]), ...(typeof kwTerms === "function" ? kwTerms(p, "primary", "synonym") : [])].filter(Boolean));
  return { indications: ind, tas: (p.therapyAreas || []).filter(t => !/^all /i.test(t)), targets: [], topics: [], trials: [...(p.trialIds || [])],
    exclude: uniq([...((p.keywords || {}).exclude || []), ...(typeof kwTerms === "function" ? kwTerms(p, "exclusion") : [])]),
    match: "any", sources: { regulator: true, company: true, trade: true, registry: true, congress: true, journal: false },
    events: [], regions: [], freshDays: 7, dedupe: true, language: "English" };
}
function migrateWatch(p) { if (p.kind !== "global" && !p.watch) p.watch = defaultWatch(p); return p; }

/* relevance of one article to a watchlist (called from extract() in js/pipeline.js) */
function watchRelevance(title, full, p, ctx) {
  const W = p.watch, matched = [];
  const ex = (W.exclude || []).find(t => hasTerm(full, t));
  if (ex) return { relevance: "Irrelevant", matched: [{ term: ex, group: "exclusion" }], excludedBy: ex };
  const G = { company: ctx.companies, asset: ctx.assets, indication: uniq([...(W.indications || []), ...(p.indications || []).map(i => i.name)]), ta: W.tas || [], target: W.targets || [], topic: W.topics || [], trial: W.trials || [] };
  const hits = {}, inTitle = [];
  let mentions = 0;
  for (const [g, terms] of Object.entries(G)) {
    hits[g] = (terms || []).filter(t => t && hasTerm(full, t));
    hits[g].forEach(t => { matched.push({ term: t, group: g }); mentions += countTerm(full, t); if (hasTerm(title, t)) inTitle.push(t); });
  }
  const ok = W.match === "strict" ? hits.company.length && (hits.asset.length || hits.indication.length)
    : Object.values(hits).some(h => h.length);
  if (!ok) return { relevance: hits.asset.length ? "Asset news – other indication" : "Irrelevant", matched };
  // a passing mention (once, in the body, of a broad term) is shown but never alerts
  const strong = inTitle.length || mentions >= 2 || hits.asset.length || hits.trial.length || (W.match === "strict");
  return { relevance: strong ? "Relevant" : "Mention only", matched };
}
/* filters that act after classification: event types, regulator / region (called from finalise) */
function watchKeeps(ev, p) {
  const W = p.watch; if (!W) return true;
  if ((W.events || []).length && !W.events.includes(ev.guideType)) return false;
  if ((W.regions || []).length && ["reg_decision", "reg_milestone"].includes(ev.guideType)) {
    const regs = (String(ev.headline + " " + (ev.text || "").slice(0, 1200)).match(/\b(FDA|EMA|European Commission|PMDA|NMPA|MHRA|Health Canada|CDSCO)\b/g) || []).map(r => r === "European Commission" ? "EMA" : r);
    if (regs.length && !regs.some(r => W.regions.includes(r))) return false;
  }
  return true;
}

/* ---------------- the form ---------------- */
const W_FIELDS = [
  ["companies", "Companies", "Company names and common short forms", "Add subsidiaries and former names after an acquisition"],
  ["drugs", "Drug names", "Every name the drug goes by: generic, brand, code", "Code names matter most early on; news often uses only the code"],
  ["indications", "Indications", "Disease names and abbreviations", "Avoid broad words like “cancer” on their own"],
  ["tas", "Therapeutic areas", "Oncology, immunology, neurology…", "Broad: use with “company and asset or indication” to avoid floods"],
  ["targets", "Target / mechanism", "Targets and modality words", "For class-level watching, e.g. a target plus “ADC”"],
  ["topics", "Specific topics", "Short phrases, e.g. “subcutaneous formulation”", "Phrases match as a whole, not word by word"],
  ["trials", "Trials", "Trial acronyms or NCT numbers", "Catches registry changes and readouts for a specific study"],
  ["exclude", "Exclude words", "Words that cause false hits", "Add one each time a wrong alert arrives"]
];
const wList = (p, k) => k === "companies" ? p.companies.map(c => c.name) : k === "drugs" ? p.assets.map(a => a.name) : (p.watch[k] || []);
function wSet(p, k, names) {
  names = uniq(names.map(x => String(x).trim()).filter(Boolean));
  if (k === "companies") { const keep = p.companies.filter(c => names.some(n => normName(n) === normName(c.name)));
    names.forEach(n => { if (!keep.some(c => normName(c.name) === normName(n))) keep.push({ name: n, role: "Competitor", aliases: [], previousNames: [], newsroom: "", subsidiaries: [], partners: [], acquiredBy: "", acquisitions: [], ir: "", pipeline: "" }); }); p.companies = keep; }
  else if (k === "drugs") { const keep = p.assets.filter(a => names.some(n => normName(n) === normName(a.name)));
    names.forEach(n => { if (!keep.some(a => normName(a.name) === normName(n))) keep.push({ name: n, generic: "", brand: "", codes: [], aliases: [], company: "", partners: [], target: "", moa: "", modality: "", ta: (p.therapyAreas || [])[0] || "", indication: (p.indications[0] || {}).name || "", subIndication: "", phase: "", combos: [], reference: "Manual entry", focus: true }); }); p.assets = keep; }
  else p.watch[k] = names;
}
function watchlistSection(p) {
  migrateWatch(p); const W = p.watch, n = W_FIELDS.reduce((s, [k]) => s + (k === "exclude" ? 0 : wList(p, k).length), 0);
  const chipRow = ([k, label, what, tip]) => `<div class="wrow"><div class="wlab"><b>${label}</b><span class="small muted">${what}</span></div>
    <div class="wchips" data-wk="${k}">${wList(p, k).map((t, i) => `<span class="wchip ${k === "exclude" ? "ex" : ""}">${esc(t)}<button data-wdel="${k}|${i}" title="Remove">${IC.x}</button></span>`).join("")}
      <input class="in sm" data-wadd="${k}" placeholder="type and press Enter (or paste several)"></div><div class="small muted wtip">${tip}</div></div>`;
  const evOpts = Object.entries(GUIDE_TYPES).map(([k, g]) => `<label class="small wchk"><input type="checkbox" data-wev="${k}" ${!(W.events || []).length || W.events.includes(k) ? "checked" : ""}> ${esc(g.label)}</label>`).join("");
  return `<div class="wform">
    <div class="small muted" style="margin-bottom:8px">Type names – no search syntax. A good watchlist has 5–20 names (now ${n}).${n > 20 ? " More than 20 usually means two topics belong in two watchlists." : ""}</div>
    ${W_FIELDS.map(chipRow).join("")}
    <div class="wrow"><div class="wlab"><b>Match when</b></div><div class="gradios"><button class="${W.match !== "strict" ? "on" : ""}" data-wmatch="any">Any keyword</button><button class="${W.match === "strict" ? "on" : ""}" data-wmatch="strict">Company and asset or indication</button></div><div class="small muted wtip">Use the stricter option for big companies with many products</div></div>
    <details class="wfilt"><summary><b>Filters</b> <span class="small muted">– defaults work; change only what you need</span></summary>
      <div class="wrow"><div class="wlab"><b>Source type</b></div><div>${WATCH_SOURCES.map(([k, l]) => `<label class="small wchk"><input type="checkbox" data-wsrc="${k}" ${W.sources[k] !== false ? "checked" : ""}> ${l}</label>`).join("")}</div><div class="small muted wtip">Default: all on except journals</div></div>
      <div class="wrow"><div class="wlab"><b>Event type</b></div><div class="wevs">${evOpts}</div><div class="small muted wtip">Default: all events</div></div>
      <div class="wrow"><div class="wlab"><b>Region / regulator</b></div><div>${WATCH_REGIONS.map(r => `<label class="small wchk"><input type="checkbox" data-wreg="${r}" ${!(W.regions || []).length || W.regions.includes(r) ? "checked" : ""}> ${r}</label>`).join("")}</div><div class="small muted wtip">Default: all</div></div>
      <div class="wrow"><div class="wlab"><b>Freshness</b></div><div><select class="in sm" id="wFresh">${[1, 3, 7, 14, 30].map(d => `<option value="${d}" ${+W.freshDays === d ? "selected" : ""}>${d} day${d > 1 ? "s" : ""}</option>`).join("")}</select></div><div class="small muted wtip">Re-published old news does not alert. Default 7 days</div></div>
      <div class="wrow"><div class="wlab"><b>Duplicate grouping</b></div><div><label class="small"><input type="checkbox" id="wDedupe" ${W.dedupe !== false ? "checked" : ""}> Group the same story from many outlets into one alert</label></div><div class="small muted wtip">Default: on</div></div>
      <div class="wrow"><div class="wlab"><b>Language</b></div><div class="small">English</div><div class="small muted wtip">The sources monitored today are in English</div></div>
    </details>
    <div class="flex" style="margin-top:12px"><button class="btn sm" id="wPrev">${IC.search || IC.refresh} Preview matches – last 30 days</button><span class="small muted" id="wPrevSum"></span></div><div id="wPrevOut"></div>
    <details class="sadv" style="margin-top:12px"><summary class="small">More detail for drugs and companies (codes, brand names, targets, websites) – optional</summary><div id="sAdv"></div></details></div>`;
}
function bindWatchlist(p, redraw) {
  const W = p.watch;
  $$("[data-wadd]").forEach(i => {
    const add = () => { const k = i.dataset.wadd, v = String(i.value).split(/[\n;,]+/).map(x => x.trim()).filter(Boolean); if (!v.length) return; wSet(p, k, [...wList(p, k), ...v]); redraw(); };
    i.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); add(); } };
    i.onpaste = () => setTimeout(() => { if (/[\n;,]/.test(i.value)) add(); }, 0);
  });
  $$("[data-wdel]").forEach(b => b.onclick = () => { const [k, i] = b.dataset.wdel.split("|"), l = wList(p, k).slice(); l.splice(+i, 1); wSet(p, k, l); redraw(); });
  $$("[data-wmatch]").forEach(b => b.onclick = () => { W.match = b.dataset.wmatch; redraw(); });
  $$("[data-wsrc]").forEach(c => c.onchange = () => { W.sources[c.dataset.wsrc] = c.checked; });
  $$("[data-wev]").forEach(c => c.onchange = () => { const all = $$("[data-wev]"), on = all.filter(x => x.checked).map(x => x.dataset.wev); W.events = on.length === all.length ? [] : on; });
  $$("[data-wreg]").forEach(c => c.onchange = () => { const all = $$("[data-wreg]"), on = all.filter(x => x.checked).map(x => x.dataset.wreg); W.regions = on.length === all.length ? [] : on; });
  $("#wFresh") && ($("#wFresh").onchange = e => { W.freshDays = +e.target.value; });
  $("#wDedupe") && ($("#wDedupe").onchange = e => { W.dedupe = e.target.checked; });
  $("#wPrev") && ($("#wPrev").onclick = () => {
    const since = Date.now() - 30 * 86400000, raws = (S.rawList || []).filter(r => new Date(r.published || r.fetched) >= since && W.sources[sourceKind(r)] !== false);
    const res = raws.map(r => ({ r, x: extract(r, p) })).filter(o => o.x.relevance === "Relevant");
    const men = raws.length ? raws.map(r => extract(r, p)).filter(x => x.relevance === "Mention only").length : 0;
    $("#wPrevSum").textContent = `${res.length} relevant and ${men} passing mention(s) in ${raws.length} articles from the last 30 days (unsaved settings included)`;
    $("#wPrevOut").innerHTML = `<div class="wprev">${res.slice(0, 10).map(o => `<div class="small"><b>${esc(o.x.title)}</b> <span class="muted">– ${esc(o.r.sourceName || "")} · matched ${esc(o.x.matched.filter(m => m.group !== "exclusion").slice(0, 3).map(m => m.term).join(", "))}</span></div>`).join("") || '<div class="small muted">No matches – add names, or try “Any keyword”.</div>'}</div>`;
  });
}
