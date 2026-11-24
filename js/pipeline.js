/* =====================================================================
   INTELLIGENCE PIPELINE (rule-based; a Claude step can replace extract())
   raw items -> relevance -> extraction -> event type -> clusters
   (official source first) -> verification -> novelty -> priority
   trial snapshots / label versions -> registry events
   ===================================================================== */

const escRx = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December";

/* ---------- term matching (word boundaries; "non-small cell" never counts as "small cell") ---------- */
const _rxCache = new Map();
function termRx(t) {
  // hyphen, en dash, em dash and spaces are treated alike ("Non–Small Cell" = "non-small cell")
  if (!_rxCache.has(t)) _rxCache.set(t, new RegExp(`(?<![A-Za-z0-9])${t.trim().split(/[\s\-–—]+/).map(escRx).join("[\\s\\-–—]+")}(?![A-Za-z0-9])`, "gi"));
  return _rxCache.get(t);
}
function countTerm(text, t) {
  if (!t || !text) return 0; let n = 0; const rx = termRx(t); rx.lastIndex = 0; let m;
  while ((m = rx.exec(text))) { const before = text.slice(Math.max(0, m.index - 5), m.index).toLowerCase(); if (!/non[\s\-–—]+$/.test(before)) n++; }
  return n;
}
const hasTerm = (text, t) => countTerm(text, t) > 0;
function textHasIndication(text, p) { return indicationTerms(p).some(t => hasTerm(text, t)); }

const assetNames = a => [a.name, a.generic, a.brand, ...(a.codes || []), ...(a.aliases || [])].filter(x => x && String(x).trim().length > 1);
const companyNames = c => [c.name, ...(c.aliases || []), ...(c.previousNames || []), ...(c.subsidiaries || [])].filter(Boolean);
/* Global Monitoring sees the union of all indication profiles' indications, companies, assets and keywords
   (but only its own exclusion keywords – an SCLC exclusion like "NSCLC" must not hide NSCLC news globally). */
function profileView(p, all) {
  if (p.kind !== "global") return p;
  const others = all.filter(x => x.kind !== "global");
  const uniqBy = (arr, k) => [...new Map(arr.map(x => [k(x), x])).values()];
  return { ...p, indications: others.flatMap(x => x.indications),
    companies: uniqBy([...p.companies, ...others.flatMap(x => x.companies)], c => c.name.toLowerCase()),
    assets: uniqBy([...p.assets, ...others.flatMap(x => x.assets)], a => a.name.toLowerCase()),
    kw: [...(p.kw || []), ...others.flatMap(x => (x.kw || []).filter(k => k.group !== "exclusion"))],
    keywords: { ...p.keywords, boolean: [...(p.keywords.boolean || []), ...others.flatMap(x => x.keywords.boolean || []),
      ...[p, ...others].filter(x => x.search).map(x => ({ name: x.name + " search", query: x.search, enabled: true }))] } };
}

/* ---------- Boolean keyword queries: AND / OR / NOT / ( ) / "phrases" ---------- */
function parseBoolean(query) {
  // matching is case-insensitive; "quotes" = exact phrase; title:term / title:( … ) = headline only
  const toks = (query.match(/title:"[^"]*"|"[^"]*"|\(|\)|[^\s()]+/gi) || []).map(t => t.replace(/^(title:)?"(.*)"$/i, "$1$2"));
  if (!toks.length) throw new Error("Empty query");
  let i = 0;
  const peek = () => toks[i], eat = () => toks[i++], isOp = t => /^(AND|OR)$/i.test(t || "");
  function expr(sc) { let l = term(sc); while (peek() && peek().toUpperCase() === "OR") { eat(); const r = term(sc); const a = l; l = x => a(x) || r(x); } return l; }
  function term(sc) { let l = factor(sc); while (peek() && peek() !== ")" && peek().toUpperCase() !== "OR") { if (peek().toUpperCase() === "AND") eat(); const r = factor(sc); const a = l; l = x => a(x) && r(x); } return l; }
  function factor(sc) {
    const t = eat(); if (t === undefined) throw new Error("Query ends unexpectedly – a term is missing after the last operator");
    if (isOp(t)) throw new Error(`'${t.toUpperCase()}' needs a term on both sides`);
    if (t.toUpperCase() === "NOT") { const f = factor(sc); return x => !f(x); }
    if (t === "(") { if (peek() === ")") throw new Error("Empty brackets ( )"); const e = expr(sc); if (eat() !== ")") throw new Error("Missing closing bracket )"); return e; }
    if (t === ")") throw new Error("Unexpected ')'");
    if (/^title:$/i.test(t)) { if (eat() !== "(") throw new Error("Write title:term or title:( … )"); const e = expr("t"); if (eat() !== ")") throw new Error("Missing closing bracket )"); return e; }
    const m = t.match(/^title:(.+)$/i); if (m) return x => hasTerm(x.t, m[1]);
    return x => hasTerm(sc === "t" ? x.t : x.f, t);
  }
  const fn = expr("f"); if (i < toks.length) throw new Error(`Unexpected '${toks[i]}'`);
  return x => fn(typeof x === "string" ? { t: x, f: x } : x);
}
function validateBoolean(q) { try { parseBoolean(q); return ""; } catch (e) { return e.message; } }
const _searchCache = new Map();
function searchFn(q) { if (!_searchCache.has(q)) { let f = null; try { f = parseBoolean(q); } catch { f = null; } _searchCache.set(q, f); } return _searchCache.get(q); }

/* ---------- extraction ---------- */
const NON_ASSET_CODES = /^(NCT|ISO|FY|Q[1-4]|COVID|SARS|HIV|IL|CD|PD|HER|ECOG|RECIST|ASCO|ESMO|WCLC|AACR|SITC|EHA|ASH|AMA|EU|US|UK|ICH|GMP|IND|NDA|BLA|MAA|FDA|EMA|NMPA|PMDA|MHRA|IRA|EPS|GAAP|CEO|CFO|NYSE|NASDAQ|DLL|PDL|VEGF|EGFR|KRAS|TROP|SEZ|B7|H3)$/i;
const INN_RX = /\b([a-z]{4,}(?:mab|tinib|ciclib|parib|lisib|rasib|tecan|vedotin|deruxtecan|govitecan|tamab|tamig|platin|tuzumab|leucel|toclax|metinib|degib|ectedin|stat))\b/gi;
const INN_STOP = new Set(["thermostat", "rheostat", "hemostat", "establish"]);
const STANDARD_CARE = /^(placebo|carboplatin|cisplatin|etoposide|irinotecan|topotecan|paclitaxel|docetaxel|radiation|radiotherapy|chemotherapy|best supportive care|standard of care|investigator's choice)/i;

function findCodes(text) {
  const out = new Set();
  for (const m of text.matchAll(/\b([A-Z]{2,5})[- ]?(\d{3,6}[A-Z]?)\b/g)) {
    const [whole, l, d] = m; if (NON_ASSET_CODES.test(l)) continue;
    if (/^(19|20)\d{2}$/.test(d) && d.length === 4) continue;
    out.add(whole.replace(/\s+/, " "));
  }
  for (const m of text.matchAll(INN_RX)) { const w = m[1].toLowerCase(); if (!INN_STOP.has(w)) out.add(w); }
  return [...out];
}

function detectPhase(title, text) {
  const rx = /\bphase\s*(1\/2|2\/3|1b\/2|i\/ii|ii\/iii|1a|1b|2a|2b|iii|ii|ib|i|1|2|3)\b/i;
  const m = title.match(rx) || text.slice(0, 1500).match(rx);
  if (!m) return /\b(preclinical|pre-clinical|IND-enabling|IND (clearance|application|submission)|in vivo|animal model)\b/i.test(title + " " + text.slice(0, 1500)) ? "Preclinical" : "Not reported";
  const map = { "i": "1", "ib": "1b", "ii": "2", "iii": "3", "i/ii": "1/2", "ii/iii": "2/3" };
  const v = m[1].toLowerCase(); return "Phase " + (map[v] || v);
}

const EVENT_RULES = [
  ["clinical_hold", /clinical hold|partial hold/i],
  ["crl", /complete response letter|\bCRL\b/i],
  ["regulatory_decision", /\b(approv(es|ed|al)|authori[sz](es|ed|ation)|positive opinion|negative opinion|recommends? (eu )?approval|chmp (recommend|adopt))/i, /\b(FDA|EMA|CHMP|European Commission|MHRA|PMDA|NMPA|Health Canada|regulator|marketing authori)/i],
  ["regulatory_submission", /\b(submitted|submission|accepted for (priority )?review|filing accepted|BLA|sBLA|NDA|sNDA|MAA)\b/i],
  ["regulatory_designation", /breakthrough therapy|fast track|orphan drug|PRIME (scheme|designation)|priority review designation|accelerated assessment/i],
  ["safety_signal", /boxed warning|safety signal|\brecall\b|safety communication|black box/i],
  ["trial_termination", /\b(terminat|suspend|halt|stop)\w*\b.{0,60}\b(trial|study|enrol)|\b(trial|study)\b.{0,60}\b(terminat|suspend|halt|stopp)\w*/i],
  ["pipeline_discontinuation", /\b(discontinu|deprioriti|no longer (develop|pursue)|halt(s|ed)? development|end(s|ed)? development)\w*/i],
  ["topline_readout", /topline|top-line|met (its|the|both) (primary|co-primary)|did not meet|statistically significant|primary endpoint|overall survival|progression-free survival|objective response rate|\bresults\b.{0,40}\bphase\b|\bphase\b.{0,40}\b(results|data)\b/i],
  ["first_patient_dosed", /first (patient|participant|subject)s? (dosed|enrolled|randomi[sz]ed|treated)|first-in-human/i],
  ["trial_initiation", /\b(initiat|start|launch|commenc|begin)\w*\b.{0,40}\b(phase|trial|study)/i],
  ["combination_study", /\b(initiat|start|launch|commenc|first patient|new)\w*\b.{0,60}\bcombination\b|\bcombination\b.{0,40}\b(study|trial)\b.{0,40}\b(initiat|start|launch|commenc|dosed)/i],
  ["commercial_launch", /\b(launch(es|ed)?|now (commercially )?available|first commercial (sale|shipment))\b(?!.{0,20}\b(trial|study|phase)\b)/i],
  ["acquisition", /\b(acquir|acquisition|merger|takeover|buyout|to buy)\w*/i],
  ["licensing", /\b(licen[cs]|exclusive rights|option to (license|acquire)|in-licens|out-licens)\w*/i],
  ["partnership", /\b(collaborat|partnership|co-develop|alliance)\w*/i],
  ["divestment", /\b(divest|spin[- ]?off|sells? (its )?rights)\w*/i],
  ["earnings_update", /\b(first|second|third|fourth|full)[- ](quarter|year)\b.{0,30}\b(results|financial)|\bQ[1-4]\s?20\d{2}\b.{0,30}\b(results|earnings)|earnings (call|release)/i],
  ["conference", /\b(present|presentation|abstract|poster|oral|late-breaking)\w*\b.{0,80}\b(ASCO|ESMO|WCLC|AACR|SITC|congress|annual meeting|conference|symposium)/i],
  ["pipeline_addition", /added to (its |the )?pipeline|expands? (its )?pipeline|new (development )?(programme|program|candidate)|nominat\w+ (a )?(development |clinical )?candidate/i],
  ["patent", /\bpatent(s|ed)?\b/i],
  ["early_development", /\bpreclinical\b|\bphase (1|i)\b(?!\/)|\bIND (clearance|application)|first-in-class candidate/i],
  ["corporate_routine", /\b(appoint|dividend|board of directors|chief (executive|financial|medical) officer|to retire|named)\w*/i]
];
function classify(title, text, cat) {
  const lead = title + " . " + text.slice(0, 700);
  // user-defined categories (Monitoring configuration › Categories) are checked first
  const custom = Object.entries(EVENT_TYPES).filter(([, e]) => e.custom && !e.disabled && (e.keywords || []).length);
  for (const [k, e] of custom) if (e.keywords.some(t => hasTerm(title, t))) return k;
  for (const [k, e] of custom) if (e.keywords.some(t => hasTerm(lead, t))) return k;
  if (cat === "Literature") return "publication";
  const rules = EVENT_RULES.filter(([k]) => !(EVENT_TYPES[k] || {}).disabled);
  for (const [k, rx, rx2] of rules) { if (rx.test(title) && (!rx2 || rx2.test(lead))) return k; }
  for (const [k, rx, rx2] of rules) { if (rx.test(lead) && (!rx2 || rx2.test(lead))) return k; }
  return "news_mention";
}

function cleanTitle(t, companies) {
  let s = (t || "").replace(/\s+/g, " ").trim();
  s = s.replace(/\s*[|–-]\s*(Press Releases?|News|Media|Newsroom)?[^|–-]{0,40}(\.com|Amgen|Roche|Merck|Daiichi Sankyo|AstraZeneca|Pharma\w*|Inc\.?)\s*$/i, "");
  return s.replace(/\s*-\s*Press Releases - Media - .*$/i, "").trim();
}
const sentences = t => (t || "").replace(/\s+/g, " ").split(/(?<=[.!?])\s+(?=[A-Z(“"])/).filter(s => s.length > 40 && s.length < 600);

function extract(raw, p) {
  const title = cleanTitle(raw.title, p.companies), body = raw.text || "", full = title + " . " + body;
  const matched = [];   // which configured keyword / asset / company triggered the match
  const hitsOf = (terms, group) => terms.filter(t => hasTerm(full, t)).map(t => (matched.push({ term: t, group }), t));
  const indTerms = indicationTerms(p);
  const indCount = indTerms.reduce((s, t) => s + countTerm(full, t), 0);
  const indInTitle = indTerms.some(t => hasTerm(title, t));
  hitsOf(indTerms, "primary");
  const trackedAssets = p.assets.filter(a => assetNames(a).some(x => hasTerm(full, x)));
  trackedAssets.forEach(a => matched.push({ term: a.name, group: "asset (tracked)" }));
  const assetKw = hitsOf(kwTerms(p, "asset"), "asset");
  const focusAsset = trackedAssets.some(a => a.focus);
  // a subsidiary or former name counts as the company
  const coTracked = p.companies.filter(c => companyNames(c).some(x => hasTerm(full, x))).map(c => c.name);
  coTracked.forEach(c => matched.push({ term: c, group: "company (tracked)" }));
  const companyKw = hitsOf(kwTerms(p, "company"), "company");
  const companies = [...new Set([...(raw.company ? [raw.company] : []), ...coTracked])];
  const boolHits = (p.keywords.boolean || []).filter(b => b.enabled !== false && b.query).filter(b => { try { return parseBoolean(b.query)({ t: title, f: full }); } catch { return false; } }).map(b => b.name);
  boolHits.forEach(b => matched.push({ term: b, group: "combination" }));
  const groupHits = (p.keywords.groups || []).filter(g => (g.terms || []).some(t => hasTerm(full, t))).map(g => g.name);
  const extraHits = [...(p.keywords.extra || []).filter(t => hasTerm(full, t)), ...hitsOf(kwTerms(p, "secondary"), "secondary")];
  const clinHits = [...hitsOf(kwTerms(p, "clinical"), "clinical"), ...hitsOf(kwTerms(p, "regulatory"), "regulatory"), ...hitsOf(kwTerms(p, "bd"), "business development")];
  let rel = (indInTitle ? 4 : 0) + Math.min(indCount, 3) + (trackedAssets.length || assetKw.length ? 2 : 0) + (focusAsset ? 2 : 0) + (companies.length || companyKw.length ? 1 : 0) + (boolHits.length ? 2 : 0) + (groupHits.length || extraHits.length ? 1 : 0) + (indCount && clinHits.length ? 1 : 0);
  let relevance = "Irrelevant";
  if (indCount || focusAsset || boolHits.length) relevance = rel >= 4 ? "Relevant" : "Mention only";
  else if (trackedAssets.length || assetKw.length) relevance = "Asset news – other indication";
  else if (extraHits.length || clinHits.length || companyKw.length) relevance = "Mention only"; // broad keywords alone are never enough
  // exclusion keywords: drop the item unless a primary keyword is in the headline or a tracked asset is named
  const excludedBy = [...(p.keywords.exclude || []), ...kwTerms(p, "exclusion")].find(t => hasTerm(full, t));
  if (excludedBy && !indInTitle && !trackedAssets.length && !(p.kind !== "global" && p.watch)) relevance = "Irrelevant";
  // the watchlist form (names, match mode, exclude words) decides relevance for an indication profile – no search syntax
  let wExcluded = "";
  if (p.kind !== "global" && p.watch && typeof watchRelevance === "function") {
    const w = watchRelevance(title, full, p, { companies: p.companies.flatMap(c => companyNames(c)), assets: p.assets.flatMap(a => assetNames(a)) });
    relevance = w.relevance; matched.length = 0; w.matched.forEach(m => matched.push(m)); wExcluded = w.excludedBy || "";
  }
  const subtypes = p.indications.flatMap(i => (i.subtypes || []).filter(s => s.terms.some(t => hasTerm(full, t))).map(s => s.name));
  const known = new Set(p.assets.flatMap(a => assetNames(a).map(x => x.toLowerCase())));
  const discovered = findCodes(full).filter(c => !known.has(c.toLowerCase())).slice(0, 6);
  const targets = [...new Set([...trackedAssets.map(a => a.target).filter(Boolean), ...KNOWN_TARGETS.filter(t => hasTerm(full, t))])].slice(0, 5);
  const modality = (trackedAssets[0] && trackedAssets[0].modality) || ((MODALITY_RULES.find(([rx]) => rx.test(full)) || [])[1]) || "Not reported";
  const trialIds = [...new Set([...(full.match(/\bNCT\d{8}\b/g) || []), ...(full.match(/\b20\d{2}-\d{6}-\d{2}(-\d{2})?\b/g) || [])])];
  const evDate = (body.slice(0, 600).match(new RegExp(`\\b(${MONTHS})\\s+\\d{1,2},\\s+20\\d{2}\\b`, "i")) || [])[0];
  const eventType = classify(title, body, raw.sourceCat);
  // Global Monitoring: all indications count, and significant pharma events from official sources or about known companies are relevant
  if (p.kind === "global" && relevance !== "Relevant" && !(excludedBy && !indInTitle && !trackedAssets.length)) {
    const significant = !["news_mention", "corporate_routine", "publication"].includes(eventType);
    if (relevance === "Asset news – other indication" || (significant && (companies.length || companyKw.length || (raw.sourceType === "Primary" && raw.sourceCat !== "Literature") || clinHits.length >= 2))) { relevance = "Relevant"; matched.push({ term: EVENT_TYPES[eventType] ? EVENT_TYPES[eventType].label : eventType, group: "global event rule" }); }
  }
  const sents = sentences(body);
  const keySents = sents.filter(s => /primary endpoint|statistically significant|hazard ratio|median|objective response|approv|positive opinion|upfront|milestone|terminat|discontinu|enrol|topline/i.test(s)).slice(0, 3);
  const money = [...new Set((body.match(/(?:US)?\$\s?\d[\d,.]*\s?(?:million|billion|bn|m)\b/gi) || []).slice(0, 4))];
  // result direction for readouts (only what the text says)
  const lead = full.slice(0, 2500);
  const pos = /met (its|the|both)? ?(primary|co-primary)|statistically significant (improvement|reduction)|reduced (the )?risk|improved (overall|progression-free)|positive (topline|results|data)|extended (median )?(overall )?survival/i.test(lead);
  const neg = /did not meet|failed to (meet|show|demonstrate)|not statistically significant|no (statistically )?significant|negative (topline|results)|futility/i.test(lead);
  const resultDirection = /readout/.test(eventType) ? (pos && neg ? "Mixed" : pos ? "Positive" : neg ? "Negative" : "Not stated") : "";
  // reason for termination / discontinuation (only if the text gives one)
  const reasonSent = /termination|discontinuation|hold/.test(eventType) ? sents.find(s => /(discontinu|terminat|halt|stop|hold|deprioriti)/i.test(s) && /(due to|because|based on|following|as a result|decision|strategic|portfolio|safety|futility|efficacy|business)/i.test(s)) : "";
  if (excludedBy && relevance === "Irrelevant") matched.push({ term: excludedBy, group: "exclusion" });
  const matchedIndications = [...new Set(p.indications.filter(i => [i.name, ...(i.synonyms || [])].some(t => hasTerm(full, t))).map(i => i.name))];
  return { title, relevance, relScore: rel, indCount, subtypes, companies, groupHits, matched, matchedIndications, extraHits, excludedBy, resultDirection, stopReason: reasonSent || "", trackedAssets: trackedAssets.map(a => a.name), assets: [...trackedAssets.map(a => a.name), ...discovered], discovered,
    targets, modality, trialIds, phase: detectPhase(title, body), eventType, eventDate: evDate ? new Date(evDate + " 12:00 UTC").toISOString().slice(0, 10) : "Not reported",
    facts: sents.slice(0, 2), keyFindings: keySents, money, boolHits };
}

/* ---------- rule-based scoring dimensions ---------- */
function dims(ev, p) {
  const et = EVENT_TYPES[ev.eventType] || EVENT_TYPES.news_mention;
  const base = { Critical: 90, High: 72, Medium: 48 }[et.floor] || 25;
  const stage = /3|approved|filed/i.test(ev.phase) ? 90 : /2/.test(ev.phase) ? 65 : /1/.test(ev.phase) ? 40 : 45;
  const focus = p.assets.some(a => a.focus && ev.trackedAssets.includes(a.name));
  const comp = focus ? 95 : ev.trackedAssets.length ? 80 : ev.companies.length ? 60 : ev.assets.length ? 50 : 30;
  const mag = /readout|decision|crl|termination|hold|acquisition|licensing/.test(ev.eventType) ? 80 : /trial|first|results|submission|designation/.test(ev.eventType) ? 65 : 40;
  const strat = { BD: 85, Regulatory: 80, Clinical: 65, Scientific: 45, Corporate: 35 }[et.cat] || 40;
  const conf = ev.verification === "Primary confirmed" ? 100 : ev.verification === "Conflicting" ? 20 : 50;
  return { sig: base, stage, comp, mag, strat, conf };
}

/* ---------- build news events: cluster, official source first ---------- */
const SOURCE_RANK = { Company: 1, Regulator: 2, Registry: 3, Wire: 4, Literature: 5, News: 9 };
const tokens = s => new Set((s || "").toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/\s+/).filter(w => w.length > 3 && !/^(with|from|that|this|their|will|have|announces?|reports?|today|data|study|trial|phase|results?|patients?|cancer|lung|small|cell)$/.test(w)));
const jacc = (a, b) => { let i = 0; a.forEach(x => b.has(x) && i++); return i / (a.size + b.size - i || 1); };

function buildNewsEvents(raws, p0, cfg, trialsByNct, notes, allProfiles) {
  const now = Date.now();
  const items = [];
  const global = p0.kind === "global", p = global ? profileView(p0, allProfiles || [p0]) : p0;
  const indProfiles = (allProfiles || []).filter(x => x.kind !== "global");
  for (const r of raws) {
    // each article is stored once; profiles only reference it. Global Monitoring looks at every stored article.
    // one stored article, linked to every profile whose rules match it: an article collected for another profile
    // (or for Global) is included here only when this profile's keywords make it relevant or a mention
    if (!global && p.watch && p.watch.sources && p.watch.sources[sourceKind(r)] === false) continue;   // watchlist filter: source type
    const own = global || (r.profileIds || []).includes(p.id);
    const x = extract(r, p);
    if (!own && !["Relevant", "Mention only"].includes(x.relevance)) continue;
    if (global) { const full = r.title + " " + (r.text || ""); x.matchedIndications = indProfiles.filter(ip => indicationTerms(ip).some(t => hasTerm(full, t))).flatMap(ip => ip.indications.map(i => i.name)); }
    if (x.relevance === "Irrelevant") continue;
    items.push({ raw: r, x, pub: r.published || r.fetched, tok: tokens(x.title) });
  }
  // cluster
  const clusters = [];
  for (const it of items.sort((a, b) => new Date(a.pub) - new Date(b.pub))) {
    const c = (!global && p.watch && p.watch.dedupe === false) ? null : clusters.find(c => {
      if (Math.abs(new Date(c.pub) - new Date(it.pub)) > cfg.dupWindowDays * 86400000) return false;
      const j = jacc(c.tok, it.tok);
      if (j >= 0.5) return true;                                              // same story, near-identical headline
      const pubs = [c.x.eventType, it.x.eventType];
      if (pubs.includes("publication")) return false;                         // distinct papers are distinct works
      const compatible = c.x.eventType === it.x.eventType || pubs.includes("news_mention");
      const shared = it.x.trackedAssets.filter(a => c.x.trackedAssets.includes(a)).length;
      if (compatible && (shared >= 2 || (shared === 1 && j >= 0.15))) return true;   // same asset(s), names may differ (brand vs INN)
      return c.x.eventType === it.x.eventType && it.x.trialIds.some(t => c.x.trialIds.includes(t));
    });
    if (c) { c.members.push(it); it.tok.forEach(t => c.tok.add(t)); if (c.x.eventType === "news_mention" && it.x.eventType !== "news_mention") c.x = it.x; }
    else clusters.push({ pub: it.pub, tok: new Set(it.tok), x: it.x, members: [it] });
  }
  return clusters.map(c => {
    c.members.sort((a, b) => (SOURCE_RANK[a.raw.sourceCat] || 8) - (SOURCE_RANK[b.raw.sourceCat] || 8) || new Date(a.pub) - new Date(b.pub));
    const lead = c.members[0], r = lead.raw;
    // event type: the most specific one found across the cluster (official source preferred)
    const x = { ...lead.x, eventType: (c.members.find(m => m.raw.sourceType === "Primary" && m.x.eventType !== "news_mention") || c.members.find(m => m.x.eventType !== "news_mention") || lead).x.eventType };
    const primary = c.members.filter(m => m.raw.sourceType === "Primary");
    // merge entities across members
    const all = k => [...new Set(c.members.flatMap(m => m.x[k]))];
    const ev = { id: "E-" + r.id, kind: "News", profileId: p.id, headline: x.title, eventType: x.eventType, category: CATEGORY_OF(x.eventType),
      companies: all("companies"), trackedAssets: all("trackedAssets"), assets: all("assets"), discovered: all("discovered"), targets: all("targets"),
      modality: x.modality, trialIds: all("trialIds"), subtypes: all("subtypes"), phase: c.members.map(m => m.x.phase).find(ph => ph !== "Not reported") || "Not reported",
      indication: global ? (all("matchedIndications").join(", ") || "Not specific to a monitored indication") : p.indications.map(i => i.name).join(", "),
      matched: [...new Map(c.members.flatMap(m => m.x.matched).map(m => [m.group + "|" + m.term.toLowerCase(), m])).values()],
      relevance: c.members.some(m => m.x.relevance === "Relevant") ? "Relevant" : x.relevance,
      facts: x.facts, keyFindings: all("keyFindings").slice(0, 4), money: all("money"), boolHits: all("boolHits"),
      eventDate: x.eventDate, published: r.published || "", firstSeen: c.members.map(m => m.raw.fetched).sort()[0], lastSeen: c.members.map(m => m.raw.fetched).sort().pop(),
      sources: c.members.map(m => ({ id: m.raw.id, name: m.raw.via ? `${m.raw.via} (via ${m.raw.sourceName})` : m.raw.sourceName, type: m.raw.sourceType, cat: m.raw.sourceCat, url: m.raw.url, title: cleanTitle(m.raw.title), published: m.raw.published, fetched: m.raw.fetched })),
      text: r.text, relScore: Math.max(...c.members.map(m => m.x.relScore)),
      resultDirection: (c.members.map(m => m.x.resultDirection).find(d => d && d !== "Not stated") || x.resultDirection || ""),
      stopReason: c.members.map(m => m.x.stopReason).find(Boolean) || "", manual: r.sourceId === "manual" };
    // extractive summary: 2–4 sentences taken from the official/lead source, never generated
    ev.summary = [...new Set([...x.facts, ...x.keyFindings])].slice(0, 4);
    ev.keyDevelopment = x.keyFindings[0] || x.facts[0] || ev.headline;
    // verification
    ev.verification = primary.length ? "Primary confirmed" : "Secondary only";
    if (/termination|discontinuation|hold/.test(ev.eventType) && !primary.length) {
      const live = ev.trialIds.map(id => trialsByNct[id]).filter(Boolean).filter(t => /recruiting|active|enrolling|not yet/i.test(t.current.status));
      if (live.length) { ev.verification = "Conflicting"; ev.conflictNote = `Secondary report of ${EVENT_TYPES[ev.eventType].label.toLowerCase()}, but the registry shows ${live.map(t => `${t.nctId} as “${t.current.status}”`).join(", ")} (last updated ${live[0].current.lastUpdated}).`; }
    }
    if (ev.relevance !== "Relevant" && ev.verification === "Primary confirmed" && !ev.trackedAssets.length && !ev.companies.length) ev.verification = "Unverified";
    // the source document was edited after we first collected it: compare the previous and current versions
    const upd = c.members.map(m => m.raw).filter(m => m.updatedAt && (m.prevText != null || m.prevTitle)).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))[0];
    if (upd && typeof docDiff === "function") {
      ev.changes = docDiff(upd.prevTitle || upd.title, upd.prevText || "", upd.title, upd.text || "");
      ev.previousSnapshot = upd.prevFetched || ev.firstSeen; ev.updateKey = upd.updatedAt; ev.docUpdated = true; ev.versions = upd.versions || 2;
      if (upd.updatedAt > ev.lastSeen) ev.lastSeen = upd.updatedAt;
    }
    finalise(ev, p, cfg, notes, now);
    return ev;
  });
}

function finalise(ev, p, cfg, notes, now) {
  const fb = notes[ev.id] || {};
  // analyst feedback: corrected classification / relevance is applied before scoring
  if (fb.correctType && EVENT_TYPES[fb.correctType]) { ev.eventType = fb.correctType; ev.category = CATEGORY_OF(fb.correctType); ev.classCorrected = true; }
  if (fb.feedback === "relevant") ev.relevance = "Relevant";
  ev.feedback = fb.feedback || "";
  ev.summary = ev.summary || [...(ev.facts || []), ...(ev.keyFindings || [])].slice(0, 4);
  ev.matched = ev.matched || [...ev.trackedAssets.map(a => ({ term: a, group: "asset (tracked)" })), { term: ev.kind === "Registry" ? "registry indication search" : "label indication text", group: "primary" }];
  ev.keyDevelopment = ev.keyDevelopment || ev.headline;
  if (!ev.stopReason && ev.trial && ev.trial.whyStopped) ev.stopReason = "Registry: " + ev.trial.whyStopped;
  ev.stopReason = ev.stopReason || ""; ev.resultDirection = ev.resultDirection || ""; ev.relScore = ev.relScore ?? 10;
  ev.ta = [...new Set(p.indications.map(i => i.ta).filter(Boolean))].join(", ") || (p.therapyAreas || []).join(", ");
  ev.stage = ev.phase && ev.phase !== "Not reported" ? ev.phase : "Not disclosed";
  // per-profile category switch-off (kept from earlier settings)
  const pe = (p.events || {})[ev.eventType];
  if (pe && pe.track === false) ev.untracked = true;
  // an updated source document: which material changes were found (the tier engine raises the level)
  if (ev.docUpdated && (ev.changes || []).length) {
    const mat = ev.changes.filter(c => RANK[c.priority] >= RANK.High), top = mat.reduce((x, c) => maxBand(x, c.priority), "Low");
    if (mat.length && ev.relevance === "Relevant") ev.updatePriority = top;
  }
  // High / Medium / Low from the Design Guide's event-type map, thresholds and rules (js/tiers.js) – no scores
  ev.guideType = guideTypeOf(ev, p);
  ev.eventLabel = GUIDE_TYPES[ev.guideType].label;
  ev.detailLabel = (EVENT_TYPES[ev.eventType] || {}).label || ev.eventType;
  const tr = tierFor(ev, p);
  ev.band = tr.band; ev.reason = tr.reason; ev.feedOnly = tr.feedOnly; ev.score = null; ev.scoreBand = tr.band;
  if (p.watch && typeof watchKeeps === "function" && (!watchKeeps(ev, p) || (ev.kind === "Registry" && p.watch.sources && p.watch.sources.registry === false))) ev.untracked = true;
  // novelty: genuinely new vs previously reported
  // A registry field change is dated by when we first observed it (the snapshot), not by the registry's "last updated" stamp.
  const ageAtDetection = ev.published && !(ev.changes && ev.changes.length) ? (new Date(ev.firstSeen) - new Date(ev.published)) / 86400000 : 0;
  const since = now - cfg.newWindowHours * 3600000;
  // freshness window (7 days): re-published old news never alerts
  ev.novelty = ev.baselineObservation ? "Baseline observation"
    : ageAtDetection > ((p.watch && p.watch.freshDays) || S.freshDays || 7) ? "Old item (first seen late)"
    : new Date(ev.firstSeen) >= since ? "New"
    : new Date(ev.lastSeen) >= since ? "Update"
    : "Previously reported";
  if (ev.docUpdated && ev.updateKey && new Date(ev.updateKey) >= since) ev.novelty = "Update";
  const n = notes[ev.id];
  ev.computedBand = ev.band;
  if (n && n.override) { ev.band = toTier(n.override.band); ev.override = { ...n.override, band: toTier(n.override.band) }; }
  ev.tags = (n && n.tags) || []; ev.comments = (n && n.comments) || [];
  ev.dismissed = !!(n && (n.dismissed || n.feedback === "irrelevant")); if (n && n.confirmedUrl) { ev.verification = "Primary confirmed"; ev.confirmedUrl = n.confirmedUrl; }
  Object.assign(ev, interpret(ev, p));
  const fresh = ev.novelty === "New" || ev.novelty === "Update";
  ev.route = ev.verification !== "Primary confirmed" ? "Analyst review (not sent until verified)"
    : !fresh ? "Feed only – no alert (" + ev.novelty.toLowerCase() + ")"
    : ev.feedOnly ? "Feed only (your rule)"
    : ev.band === "High" ? "Immediate alert" : ev.band === "Medium" ? "Daily digest" : "Weekly digest";
}

/* ---------- rule-based interpretation (always labelled; never presented as reported fact) ---------- */
function interpret(ev, p) {
  const ind = ev.indication || p.indications.map(i => i.name).join(", ") || "the monitored area", assets = ev.trackedAssets.length ? ev.trackedAssets.join(", ") : (ev.assets[0] || "");
  const who = ev.companies[0] || "the company", ph = ev.phase !== "Not reported" ? ev.phase + " " : "";
  const T = {
    regulatory_decision: [`A regulatory decision on ${assets || "a product"} changes treatment options or market access in ${ind}.`, "Check label scope (line of therapy, population) against tracked competitors."],
    crl: [`A regulatory rejection delays ${assets || "the product"} in ${ind}.`, "Watch for resubmission timing and the stated deficiencies."],
    clinical_hold: [`A clinical hold pauses development of ${assets || "the asset"}.`, "Confirm scope (full/partial, which trials) from the company or regulator."],
    topline_readout: [`A ${ev.resultDirection && ev.resultDirection !== "Not stated" ? ev.resultDirection.toLowerCase() + " " : ""}${ph}readout for ${assets || "the asset"} in ${ind}.`, "Compare effect size and population with competitor data; watch for filing plans."],
    pipeline_discontinuation: [`${who} reports ${assets || "a programme"} is no longer progressing${ev.stopReason ? "" : " (reason not disclosed)"}.`, "Update the competitive landscape only if the official source confirms it."],
    trial_termination: [`A ${ph}trial was stopped${ev.stopReason ? "" : " (reason not disclosed)"}.`, "Check whether the programme continues in other trials."],
    trial_initiation: [`A new ${ph}competitor trial in ${ind}.`, "Note design, comparator and timelines versus tracked trials."],
    first_patient_dosed: [`Development of ${assets || "the asset"} has started dosing patients.`, "Track recruitment pace and first-data timing."],
    licensing: [`Rights to ${assets || "an asset"} change hands.`, "Check territory, deal value and the new developer's plans."],
    acquisition: [`Ownership of ${assets || "assets"} may change through M&A.`, "Assess impact on development priority and resources."],
    partnership: [`${who} adds a development or commercial partner.`, "Check scope and whether it accelerates timelines."],
    results_posted: ["Results are now public on the registry.", "Review outcome data against published or company-reported results."],
    commercial_launch: [`${assets || "A product"} becomes commercially available.`, "Track uptake and positioning against tracked assets."],
    earnings_update: [`${who} gave a financial / pipeline update.`, "Review the earnings module for asset-level guidance."]
  }[ev.eventType];
  const tracked = ev.trackedAssets.length ? ` Involves tracked asset(s): ${ev.trackedAssets.join(", ")}.` : "";
  return { whyItMatters: T ? T[0] + tracked : (tracked ? tracked.trim() : "Not available – no rule for this event type; analyst assessment needed."),
    ciImplication: T ? T[1] : "Not available – analyst assessment needed." };
}

/* ---------- registry events from trial snapshots ---------- */
function buildTrialEvents(trials, snapsByNct, p, cfg, notes) {
  const now = Date.now(), out = [], recentDays = 60;
  for (const t of trials) {
    if (!t.profileIds.includes(p.id)) continue;
    const snaps = (snapsByNct[t.nctId] || []).sort((a, b) => (a.takenAt < b.takenAt ? -1 : 1));
    const base = (snap, extra) => ({ kind: "Registry", profileId: p.id, companies: [snap.record.sponsor], trackedAssets: matchTracked(snap.record, p), assets: snap.record.interventions.filter(i => !STANDARD_CARE.test(i)), discovered: [],
      targets: [], modality: "Not reported", trialIds: [t.nctId], subtypes: subtypesOf(snap.record, p), phase: snap.record.phase, indication: p.indications.map(i => i.name).join(", "), relevance: "Relevant",
      verification: "Primary confirmed", sources: [{ name: "ClinicalTrials.gov", type: "Primary", cat: "Registry", url: `https://clinicaltrials.gov/study/${t.nctId}`, title: snap.record.title, published: snap.record.lastUpdated, fetched: snap.takenAt }],
      published: snap.record.lastUpdated, firstSeen: snap.takenAt, lastSeen: snap.takenAt, facts: [], keyFindings: [], money: [], boolHits: [], trial: snap.record, ...extra });
    // a) field-level changes between consecutive snapshots
    for (let i = 1; i < snaps.length; i++) {
      const d = diffTrialRecords(snaps[i - 1].record, snaps[i].record, cfg);
      if (!d.changes.length) continue;
      const st = d.changes.find(c => c.key === "status");
      const type = st && /terminated|suspended|withdrawn/i.test(snaps[i].record.status) ? "trial_termination" : st ? "trial_status_change" : d.changes.some(c => c.key === "hasResults") ? "results_posted" : "trial_change";
      const ev = base(snaps[i], { id: `T-${t.nctId}-${snaps[i].id}`, eventType: type, category: "Clinical",
        headline: `${t.nctId} (${snaps[i].record.acronym || snaps[i].record.sponsor}): ${d.material.length ? d.material.map(c => c.field + " – " + c.change).join("; ") : "administrative update"}`,
        changes: d.changes, previousSnapshot: snaps[i - 1].takenAt, eventDate: "Not available – change first observed " + fmtIST(snaps[i].takenAt, true),
        ruleBand: d.priority === "None" ? "Low" : d.priority, ruleReason: d.material.length ? `Registry rule: ${d.changes.filter(c => c.priority === d.priority).map(c => c.why).join(" ")}` : "Administrative registry update only – no material field changed." });
      ev.scores = { sig: 0, stage: 0, comp: 0, mag: 0, strat: 0, conf: 100 };
      finalise(ev, p, cfg, notes, now); out.push(ev);
    }
    // b) observations from the very first snapshot (no previous version to compare)
    const first = snaps[0]; if (!first) continue;
    const r = first.record, fresh = d => d && (new Date(first.takenAt) - new Date(d)) / 86400000 <= recentDays;
    if (fresh(r.firstPosted)) {
      const ph = r.phase, b = /3/.test(ph) || /2/.test(ph) ? "High" : "Medium";
      const ev = base(first, { id: `T-${t.nctId}-new`, eventType: "trial_initiation", category: "Clinical", headline: `New ${ph} trial registered: ${r.title} (${t.nctId}, ${r.sponsor})`, eventDate: r.firstPosted, published: r.firstPosted,
        changes: [], ruleBand: b, ruleReason: `New trial first posted ${r.firstPosted}. ${b === "High" ? "Phase 2/3 initiation is High" : "Early-phase trial is Medium"} in the framework.` });
      ev.scores = { sig: 0, stage: 0, comp: 0, mag: 0, strat: 0, conf: 100 }; finalise(ev, p, cfg, notes, now); out.push(ev);
    }
    if (fresh(r.resultsFirstPosted)) {
      const ev = base(first, { id: `T-${t.nctId}-results`, eventType: "results_posted", category: "Clinical", headline: `Results posted on registry: ${r.title} (${t.nctId})`, eventDate: r.resultsFirstPosted, published: r.resultsFirstPosted,
        changes: [], ruleBand: "High", ruleReason: "Registry results first posted – High." });
      ev.scores = { sig: 0, stage: 0, comp: 0, mag: 0, strat: 0, conf: 100 }; finalise(ev, p, cfg, notes, now); out.push(ev);
    }
    // A recent registry edit is not a recent termination: require a recent ACTUAL completion date
    // (set when a trial stops) for terminated/withdrawn; suspended trials are current by definition.
    const stopRecent = /suspended/i.test(r.status) ? fresh(r.lastUpdated) : (/actual/i.test(r.scdType || r.pcdType) && fresh(r.scd || r.pcd) && (new Date(first.takenAt) - new Date(r.scd || r.pcd)) / 86400000 <= 180);
    if (/terminated|suspended|withdrawn/i.test(r.status) && stopRecent) {
      const b = "High";
      const ev = base(first, { id: `T-${t.nctId}-stopped`, eventType: "trial_termination", category: "Clinical", baselineObservation: true,
        headline: `${r.status}: ${r.title} (${t.nctId}, ${r.phase})`, eventDate: "Not established – status observed at first check", changes: [],
        ruleBand: b, ruleReason: `Registry shows “${r.status}”${r.whyStopped ? ` – reason: “${r.whyStopped}”` : " – no reason given"}; record last updated ${r.lastUpdated}. The date of the status change is not known from a single snapshot.` });
      ev.scores = { sig: 0, stage: 0, comp: 0, mag: 0, strat: 0, conf: 100 }; finalise(ev, p, cfg, notes, now); out.push(ev);
    }
  }
  return out;
}
function matchTracked(rec, p) { const txt = [...rec.interventions, ...rec.interventionAliases, rec.title].join(" | "); return p.assets.filter(a => assetNames(a).some(x => hasTerm(txt, x))).map(a => a.name); }
function subtypesOf(rec, p) { const txt = [rec.title, ...rec.conditions, ...rec.keywords, rec.eligibility.slice(0, 3000)].join(" | "); return p.indications.flatMap(i => (i.subtypes || []).filter(s => s.terms.some(t => hasTerm(txt, t))).map(s => s.name)); }

/* ---------- openFDA label versions ---------- */
function buildLabelEvents(labels, p, cfg, notes) {
  const now = Date.now(), out = [], bySet = {};
  labels.filter(l => (l.profileIds || []).includes(p.id)).forEach(l => (bySet[l.setId] = bySet[l.setId] || []).push(l));
  for (const [setId, vs] of Object.entries(bySet)) {
    vs.sort((a, b) => (a.takenAt < b.takenAt ? -1 : 1));
    const eff = v => v.effective ? `${v.effective.slice(0, 4)}-${v.effective.slice(4, 6)}-${v.effective.slice(6, 8)}` : "";
    const mk = (v, prev) => {
      const tracked = p.assets.filter(a => assetNames(a).some(x => hasTerm(`${v.brand} ${v.generic}`, x))).map(a => a.name);
      const ev = { id: `L-${setId}-${v.version}`, kind: "Regulatory", profileId: p.id, eventType: "label_update", category: "Regulatory",
        headline: `US prescribing information ${prev ? "updated" : "revised"}: ${v.brand || v.generic} (${v.generic}) – ${v.manufacturer}${prev ? ` – version ${prev.version} → ${v.version}` : ""}`,
        companies: [v.manufacturer].filter(Boolean), trackedAssets: tracked, assets: [v.generic].filter(Boolean), discovered: [], targets: [], modality: "Not reported", trialIds: [], subtypes: [],
        phase: "Approved", indication: p.indications.map(i => i.name).join(", "), relevance: "Relevant", verification: "Primary confirmed",
        sources: [{ name: "openFDA drug label", type: "Primary", cat: "Regulator", url: `https://dailymed.nlm.nih.gov/dailymed/search.cfm?labeltype=all&query=${encodeURIComponent(setId)}`, title: `${v.brand} label`, published: eff(v), fetched: v.takenAt }],
        eventDate: eff(v) || "Not reported", published: eff(v), firstSeen: v.takenAt, lastSeen: v.takenAt, facts: [v.indication.slice(0, 400) + (v.indication.length > 400 ? "…" : "")], keyFindings: v.boxed ? ["Boxed warning: " + v.boxed.slice(0, 300)] : [], money: [], boolHits: [] };
      ev.scores = { sig: 48, stage: 90, comp: tracked.length ? 80 : 50, mag: 40, strat: 60, conf: 100 };
      finalise(ev, p, cfg, notes, now); return ev;
    };
    for (let i = 1; i < vs.length; i++) out.push(mk(vs[i], vs[i - 1]));
    const f = vs[0]; if (eff(f) && (new Date(f.takenAt) - new Date(eff(f))) / 86400000 <= 90) out.push(mk(f, null));
  }
  return out;
}

/* ---------- discovery: companies & assets seen in data but not on the watchlist ---------- */
function discover(trials, events, p) {
  const trackedCo = new Set(p.companies.flatMap(companyNames).map(s => s.toLowerCase()));
  const trackedAs = new Set(p.assets.flatMap(assetNames).map(s => s.toLowerCase()));
  const co = {}, as = {};
  for (const t of trials.filter(t => t.profileIds.includes(p.id))) {
    const r = t.current;
    if (r.sponsorClass === "INDUSTRY" && !/\b(M\.?D\.?|Ph\.?D|MD|PhD|University|Hospital|Institute|Chair)\b/.test(r.sponsor) && ![...trackedCo].some(c => r.sponsor.toLowerCase().includes(c))) { const k = r.sponsor; co[k] = co[k] || { name: k, trials: 0, phases: new Set() }; co[k].trials++; co[k].phases.add(r.phase); }
    for (const i of r.interventions) {
      if (STANDARD_CARE.test(i) || trackedAs.has(i.toLowerCase()) || [...trackedAs].some(a => i.toLowerCase().includes(a))) continue;
      if (r.sponsorClass !== "INDUSTRY" && !/\d{3}|mab|tinib|tecan|tamig/i.test(i)) continue;
      as[i] = as[i] || { name: i, sponsor: r.sponsor, trials: 0, phases: new Set(), news: 0 }; as[i].trials++; as[i].phases.add(r.phase);
    }
  }
  for (const e of events) for (const d of e.discovered || []) { as[d] = as[d] || { name: d, sponsor: (e.companies || [])[0] || "", trials: 0, phases: new Set(), news: 0 }; as[d].news++; }
  const fin = o => Object.values(o).map(x => ({ ...x, phases: [...x.phases].filter(Boolean).join(", ") })).sort((a, b) => (b.trials + b.news) - (a.trials + a.news));
  return { companies: fin(co), assets: fin(as).filter(a => a.trials + a.news >= 1) };
}
