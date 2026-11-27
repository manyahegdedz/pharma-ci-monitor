/* =====================================================================
   CLINICAL NEWS SUMMARY (Pharma Clinical News Summary prompt template)
   Card: priority badge (High orange / Medium blue / Low grey, no score) ·
   event category | event date · Company | Asset | Indication tags ·
   What happened? · Key findings / update (event-specific) · Next reported ·
   Significance [Analysis] · Source. Supporting evidence sits in a collapsed
   "View details". Only source-reported facts; nothing repeated; fields that
   don't apply are left out.
   Emails: A = digest grouped by priority, B = instant High alert,
           C = one-row-per-item roundup.
   ===================================================================== */
const BRIEF_COL = { High: ["#E8590C", "#FFF4EC"], Medium: ["#2563EB", "#EEF3FF"], Low: ["#6B7280", "#F3F4F6"] };
const BRIEF_FONT = "Inter,'Segoe UI',Calibri,Arial,sans-serif";
const DISEASE_NOUN = /\b(cancers?|adenocarcinomas?|carcinomas?|lymphomas?|leuka?emias?|myelomas?|melanomas?|sarcomas?|gliomas?|glioblastoma|malignancies|tumou?rs|NSCLC|SCLC|CLL|AML|HIV(?:-1)?|hepatitis [BCD]|nephropathy|vitiligo|psoriasis|arthritis|dermatitis|colitis|Crohn['’]s disease|myasthenia gravis|lupus erythematosus|lupus nephritis|lupus|sclerosis|urticaria|cholangitis|fibrosis|obesity|diabetes|Alzheimer['’]s disease|Parkinson['’]s disease|schizophrenia|psychosis|depression|asthma|COPD|hypertension|heart failure|ha?emophilia [AB]|sickle cell disease|thalassa?emia|RSV(?: disease| infection| LRTD)?|respiratory syncytial virus(?: disease| infection)?|influenza|COVID-19|lower respiratory tract disease|infections?|Sj[öo]gren['’]s (?:disease|syndrome)|SJ[ÖO]GREN['’]S (?:DISEASE|SYNDROME)|amyloidosis|myelofibrosis|ana?emia|endometriosis|migraine|epilepsy|hidradenitis suppurativa|atrial fibrillation|pneumonia|sepsis|MASH|NASH|gout|osteoporosis|glaucoma|macular degeneration|graft-versus-host disease|myelodysplastic syndromes?|thrombocytopenia|cachexia|dementia|narcolepsy|bipolar disorder|eosinophilic esophagitis|chronic kidney disease)\b/;
const DISEASE_QUAL = /^(advanced|metastatic|recurrent|relapsed|refractory|relapsed\/refractory|chronic|acute|small|non-small|cell|squamous|cutaneous|lung|breast|prostate|ovarian|gastric|gastroesophageal|gastro-oesophageal|gastroesophageal-junction|biliary-tract|colorectal|pancreatic|bladder|urothelial|renal|hepatocellular|lymphocytic|myeloid|lymphoblastic|large|b-cell|t-cell|diffuse|follicular|mantle|multiple|triple-negative|her2-positive|her2-low|hr-positive|early|early-stage|extensive-stage|limited-stage|neck|non-hodgkin|hodgkin|endometrial|cervical|thyroid|liver|biliary|plaque|atopic|ulcerative|rheumatoid|psoriatic|spontaneous|idiopathic|pulmonary|systemic|generalized|generalised|primary|esophageal|oesophageal|brain|skin|muscle-invasive|non-muscle-invasive|amyotrophic|lateral|solid|neuroendocrine|type|1|2|kidney|head|and)$/i;
const MONEY_TERMS_RX = /\b(upfront|up-front|milestones?|royalt(?:y|ies)|equity|option fee|purchase price|per share|acquisition price|total (?:deal|transaction) value|contingent value)\b/i;
const FORECAST_RX = /\b(market|sales|revenue)\b[^.]{0,80}\b(projected|forecast|expected to (reach|grow|increase)|is estimated|to reach)\b|\bby 20[3-9]\d\b|\bCAGR\b/i;
const BOILER_RX = /\b(focuses on|is a (global|leading|biopharmaceutical|clinical-stage)|headquartered|founded in|our mission|employees|for more information|forward-looking|visit (us|www)|follow us|accounts? for (approximately|about|nearly|around|up to|more than)|are diagnosed|affects? (approximately|about|more than|an estimated|millions)|leading cause of|we aspire|our (purpose|mission|vision|ambition)|more than \d+ years ago|for (over|more than) \d+ (years|decades)|helped (establish|pioneer)|at the forefront of|cutting edge of|is dedicated to|committed to (improving|delivering|bringing|discovering)|research-intensive|science-led|pioneer(ing)? in|biotechnology industry)\b/i;
const SEC_RX = /\bEX-99|Exhibit 99|\.htm\b|Rule 12g3-2|\bYes\s*_+\s*No\b|INDEX TO EXHIBITS|Form (20|40|6)-[FK]\b|\bRegistrant\b|SIGNATURES?\b|pursuant to the requirements|Securities Exchange Act|Commission File Number/i;
const NOISE_ASSET_RX = /^(USD|EUR|GBP|CHF|JPY|NYSE|NASDAQ|SIX|ISO|PMID|Registrant|Form|Exhibit|Rule|Commission)\b/i;
const B_INN_RX = /\b([A-Z]?[a-z]{3,}(?:mab|nib|vir|deg|cel|stat|platin|taxel|lisib|parib|ciclib|zomib|limus|gliflozin|glutide|ercept|vec|tug|sertib|strant|tecan|vedotin|gene|libep|cabtagene)(?:\s(?:tirumotecan|vedotin|deruxtecan|govitecan|mafodotin|emtansine|tesirine|ozogamicin|soravtansine|pegol))?(?:\s?\/\s?[A-Z]?[a-z]{3,}(?:mab|nib|vir|deg|cel|stat|vec|tug|platin))?)\b/gi;
const B_INN_STOP = /^(covid|positive|leucel|gene|registrant|demonstrant|remonstrant|statin|platin|nostatin)$/i;

/* ---------------- small helpers ---------------- */
const bOverlap = (a, b) => { const A = new Set(a.toLowerCase().match(/[a-z0-9.%]{4,}/g) || []), B = b.toLowerCase().match(/[a-z0-9.%]{4,}/g) || []; return B.length ? B.filter(w => A.has(w)).length / B.length : 0; };
const bNotDup = (list, s) => !list.filter(Boolean).some(x => bOverlap(x, s) > 0.55 || bOverlap(s, x) > 0.55);
const bClip = (s, n = 260) => s.length > n ? s.slice(0, n).replace(/\s+\S*$/, "").replace(/[,;:(]$/, "") + "…" : s;
const bDay = d => { if (!d) return ""; if (/T/.test(d)) return fmtIST(d, true); const x = new Date(d + "T12:00:00Z"); return isNaN(x) ? d : x.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }); };
const bSrcName = s => ((s || {}).name || "Source").replace(/ \(via .*$/, "").trim();
const bEsc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const B_LEAD_SPLIT = /(\S+)\s+(?=[A-Z][A-Za-z&.'’-]*(?:\s[A-Z][A-Za-z&.'’-]*){0,4}\s\((?:NYSE|Nasdaq|NASDAQ|SIX|OTCQX|LSE|TSX|ASX|Euronext|HKEX)\b)/g;
/* the press release's own lead ("Company … today announced …") straight from the text, for releases whose punctuation was lost */
function bLead(e) {
  const t = String(e.text || "").replace(/\s+/g, " ").replace(B_LEAD_SPLIT, (m, w) => /^(and|with|from|of|by|between|&|,)$/i.test(w) || /[.!?,;:]$/.test(w) || !/^[a-z0-9]|\)$/.test(w) ? m : w + ". ");
  const i = t.search(/\b(today announced|announced today)\b/i); if (i < 0) return "";
  const start = Math.max(t.lastIndexOf(". ", i) + 2, 0), rest = t.slice(i), end = rest.search(/[.!?](?=\s+[A-Z“"(])/);
  let lead = t.slice(start, end >= 0 && end < 600 ? i + end + 1 : i + 380).replace(/\s*\((?=[^()]*\b(?:NYSE|Nasdaq|NASDAQ|SIX|OTCQX|LSE|TSX|Euronext|ASX|HKEX)\b)[^()]*\)/g, "").trim();
  lead = lead.replace(/^[\s)\]–—,;:-]+/, "");
  return lead.length > 40 && !BOILER_RX.test(lead) ? lead : "";
}
/* clean source sentences: no dateline, wire tag, tickers, headings, executive quotes or market forecasts */
function briefSentences(e) {
  const raw = typeof sumSentences === "function" ? sumSentences({ text: (e.text || "")
    .replace(B_LEAD_SPLIT, (m, w) => /^(and|with|from|of|by|between|&|,)$/i.test(w) || /[.!?,;:]$/.test(w) || !/^[a-z0-9]|\)$/.test(w) ? m : w + ". ")   // teaser sub-headline glued to the "Company (NYSE: X) today announced" lead
    .replace(/\s+[•▪●◦]\s+/g, ". ").replace(/([.!?])[¹²³⁴⁵⁶⁷⁸⁹⁰]+\s+/g, "$1 ").replace(/\s+[-–—]\s+(?=[A-Z])/g, ". ") }, 700) : [];
  return studySents(raw).map(s => s
      .replace(/^.*?(?:--\s*\(BUSINESS WIRE\)\s*--|\/PRNewswire\/\s*[-–—]*|GLOBE NEWSWIRE\s*[-–—]*)\s*/i, "")
      .replace(/^[A-Z][A-Za-z .,'()&-]{2,60},\s*(?:\d{1,2}\s+\w+\s+20\d\d|\w+\.? \d{1,2},? 20\d\d)\s*[-–—]\s*/, "")
      .replace(/^.*(?:…|\.\.\.)\s*(?=[A-Z])/, "")
      .replace(/\s*\((?=[^()]*\b(?:NYSE|Nasdaq|NASDAQ|SIX|OTCQX|LSE|TSX|Euronext|ASX|TSE|HKEX)\b)[^()]*\)/g, "")
      .replace(/^(?:Terms of the agreement|Key findings|Results|About [A-Z][\w-]*(?: [A-Z][\w-]*)?)\s+(?=[A-Z])/, "")
      .replace(/\s+,/g, ",").replace(/\s{2,}/g, " ").replace(/([^.])\.\.$/, "$1.").replace(/^[\s)\]–—,;:-]+/, "").trim())
    .filter(s => s.length > 40 && !/^(Back|News Releases?|Press Release)\b/i.test(s) && !/[:,]\s*[“"]/.test(s) && !FORECAST_RX.test(s) && !BOILER_RX.test(s) && !SEC_RX.test(s) && !/^(We|Our|At [A-Z][\w&]*,? we)\b/.test(s)
      && !/(…|\.\.\.)$/.test(s)                                                                                   // truncated teaser lines
      && (s.match(/\b[A-Z][a-z]+/g) || []).length < 0.5 * s.split(" ").length);                                // Title Case sub-headlines
}
/* when no full sentence survives (headline-only items, one-line wire snippets): the cleaned snippet, unless it just repeats the headline */
function bSnippet(e) {
  const t = String(e.text || "").replace(/\s+/g, " ").replace(/^.*?(?:--\s*\(BUSINESS WIRE\)\s*--|\/PRNewswire\/\s*[-–—]*|GLOBE NEWSWIRE\s*[-–—]*)\s*/i, "")
    .replace(/\s*\((?=[^()]*\b(?:NYSE|Nasdaq|NASDAQ|SIX|OTCQX|LSE|TSX|Euronext|ASX)\b)[^()]*\)/g, "").trim();
  return t.length > 40 && bOverlap(e.headline, t) < 0.85 && bOverlap(t, e.headline) < 0.85 ? t : "";
}
/* a disease name inside a sentence: lower case, except acronyms and names */
const bInSentence = d => d.split(" ").map(w => /^[A-Z]{2,}|['’]s$|^(Hodgkin|Crohn|Alzheimer|Parkinson)/.test(w) ? w : w.toLowerCase()).join(" ");
/* disease phrase around a disease noun, extended backwards over qualifier words only */
function findDiseases(text, max = 2) {
  const out = [], words = String(text || "").replace(/\s+/g, " ");
  const rx = new RegExp(DISEASE_NOUN.source, "g"); let m;
  while ((m = rx.exec(words)) && out.length < max) {
    const before = words.slice(Math.max(0, m.index - 80), m.index).split(" ").filter(Boolean), q = [];
    for (let i = before.length - 1; i >= 0 && q.length < 5; i--) { const w = before[i].replace(/^\(/, ""); if (!DISEASE_QUAL.test(w)) break; q.unshift(w); if (w !== before[i]) break; }
    while (q.length && /^(and|type|1|2)$/i.test(q[0])) q.shift();
    if (q[0] && /^head$/i.test(q[0]) && q[1] !== "and") q.shift();
    let d = [...q, m[1]].join(" ");
    if (/^(cancers?|tumou?rs|malignancies)$/i.test(d)) continue;   // bare "cancer" says nothing
    if (d.length > 5 && d === d.toUpperCase() && /[A-Z]{4}/.test(d) && !/^[A-Z]{2,6}$/.test(d)) d = d.toLowerCase().replace(/(^|\s)(sj[öo]gren)/, (m, a, b) => a + b.charAt(0).toUpperCase() + b.slice(1));
    d = d.charAt(0).toUpperCase() + d.slice(1);
    if (!out.some(x => x.toLowerCase() === d.toLowerCase())) out.push(d);
  }
  return out;
}
function briefAssets(e) {
  const body = briefSentences(e).join(" "), low = `${e.headline} ${body}`.toLowerCase();
  const found = [...new Set([...`${e.headline} . ${body.slice(0, 4000)} . ${String(e.text || "").slice(0, 6000)}`.matchAll(B_INN_RX)].map(m => m[1].replace(/\s*\/\s*/g, "/").toLowerCase()))].filter(x => !B_INN_STOP.test(x) && x.length > 6);
  const BACKBONE = /^(cis|carbo|oxali)platin|^(pacli|doce|cabazi)taxel|^(etoposide|gemcitabine|pemetrexed|capecitabine|fluorouracil)/;
  const score = x => (e.headline.toLowerCase().includes(x.split(/[ /]/)[0]) ? 1000 : 0) + (low.split(x.slice(0, 4)).length - 1) + (x.includes(" ") || x.includes("/") ? 0.5 : 0) - (BACKBONE.test(x) ? 500 : 0);
  const inn = found.filter(x => !found.some(y => y !== x && y.startsWith(x))).sort((a, b) => score(b) - score(a));
  const codes = uniq([...(e.trackedAssets || []), ...(e.assets || [])]).filter(a => !NOISE_ASSET_RX.test(a) && !/^\w+ \d+$/.test(a) && !/^[A-Z][A-Za-z]{4,}-\d{1,3}$/.test(a));
  if (!inn.length) return codes.slice(0, 1);
  const name = inn[0].charAt(0).toUpperCase() + inn[0].slice(1);
  if (codes.length) { const m = (e.text || "").match(new RegExp(`${bEsc(inn[0].split("/")[0])}\\s*\\((${codes.map(bEsc).join("|")})\\)`, "i")); if (m) return [`${name} (${m[1]})`]; }
  return [name];
}
function briefCategory(e) {
  const t = e.guideType || "", h = e.headline;
  if (e.kind === "Registry") return /terminat|suspend|withdrawn|stopped/i.test(h) || /stopped/.test(t) ? "Trial status change" : (e.changes || []).some(c => /pcd|scd|start/i.test(c.key || "")) ? "Timeline change" : /new .*trial registered/i.test(h) ? "New trial registered" : "Trial update";
  return { reg_decision: /accelerat/i.test(h) ? "Regulatory approval (accelerated)" : /complete response|\bcrl\b|reject|refus/i.test(h) ? "Regulatory rejection" : /opinion|chmp/i.test(h) ? "Regulatory opinion" : "Regulatory approval",
    pivotal_readout: "Clinical readout", early_data: /present|congress|abstract|conference/i.test(h) ? "Conference data" : "Clinical readout", safety_action: "Safety action", trial_stopped: "Trial discontinued",
    major_deal: /acqui/i.test(h) ? "Acquisition" : "BD deal", small_deal: /acqui/i.test(h) ? "Acquisition" : "BD deal", timeline_shift: "Timeline change", reg_milestone: "Regulatory milestone", registry_change: "Trial update",
    guideline: "Guideline update", earnings: "Earnings call", publication: "Publication", company_news: "Company news", preclinical: "Preclinical", biosimilar: "Biosimilar approval" }[t] || e.eventLabel || "News";
}

/* ---------------- the summary data (one place; every view renders from it) ---------------- */
const B_CACHE = new WeakMap();   // one analysis per item object (re-analysed items are new objects)
function briefData(e) { if (B_CACHE.has(e)) return B_CACHE.get(e); const d = briefDataRaw(e); B_CACHE.set(e, d); return d; }
function briefDataRaw(e) {
  const cat = briefCategory(e), ss = briefSentences(e), tr = e.trial || null, deal = /deal|Acquisition/i.test(cat);
  // tags: the trial's own condition, then the disease named in the headline / text, then the profile label
  // read the disease from the cleaned sentences (not company boilerplate); the profile label only when the article names it
  let ind = tr && (tr.conditions || []).length ? [tr.conditions[0]] : findDiseases(e.headline, 2).filter(x => !/^Infections?$/i.test(x));
  if (!ind.length) ind = findDiseases(`${ss.find(s => /\b(today|announced)\b/i.test(s)) || bLead(e) || ""} . ${ss[0] || ""}`, deal ? 3 : 1).filter(x => !/^Infections?$/i.test(x));   // the announcement itself first
  if (!ind.length) ind = findDiseases(ss.slice(0, 12).join(" "), deal ? 3 : 1).filter(x => !/^Infections?$/i.test(x));
  if (!ind.length && e.indication && !/^Not specific/i.test(e.indication)) { const lab = e.indication.split(",")[0].trim(), ab = (lab.match(/\(([A-Z]{2,})\)/) || [])[1];
    if (new RegExp(`\b(${bEsc(lab.replace(/\s*\(.*\)$/, ""))}${ab ? "|" + ab : ""})\b`, "i").test(`${e.headline} ${ss.join(" ")}`)) ind = [lab]; }
  const companies = (e.companies || []).slice(0, 2), assets = briefAssets(e);
  if (deal && companies.length === 1) {   // the partner is often not a tracked company: take it from the text
    const m = (e.text || "").match(/\b(?:with|from|acquire|acquisition of)\s+([A-Z][\w&.-]*(?:\s[A-Z][\w&.-]*){0,3}?)(?:,?\s+(?:Inc|Ltd|AG|plc|Corp|SA|GmbH|Co)\b\.?|\s+\()/);
    if (m && m[1] !== companies[0] && !/^The\b/.test(m[1])) companies.push(m[1]);
  }
  const iso = /^\d{4}-\d\d-\d\d/.test(e.eventDate || "") ? e.eventDate : "", pub = e.published || (e.sources[0] || {}).published || "";
  const dateTxt = iso ? bDay(iso) : pub ? bDay(pub) + "*" : "";
  const dateNote = !iso && pub ? (e.kind === "Registry" ? "* Registry update date; the record gives no separate date for the change." : "* Publication date; the source gives no separate event date.") : "";

  const what = e.kind === "Registry" && tr
    ? `ClinicalTrials.gov now lists ${tr.sponsor ? tr.sponsor + "’s " : ""}${tr.phase && tr.phase !== "Not reported" ? tr.phase + " " : ""}study of ${assets[0] || "the asset"}${ind[0] ? " in " + bInSentence(ind[0]) : ""} as ${String(tr.status || "updated").toLowerCase()}.`
    : bClip((() => { const now = ss.filter(s => !/\b(previously|earlier this year|last (year|month|quarter)|in 20\d\d,)\b/i.test(s));
        return now.find(s => /\btoday\b/i.test(s)) || bLead(e) || now.find(s => /\bannounced\b/i.test(s)) || now.find(s => /\b(reported|entered|approved|granted|accepted|met|signed|agreed|acquire|recommend\w*|adopted)\b/i.test(s)) || now[0] || ss[0] || bSnippet(e); })(), 360);
  const used = [what], F = [];
  const pick = pred => ss.find(s => pred(s) && bNotDup([...used, ...F.map(x => x[1])], s));
  const push = (label, s, n = 360) => { if (s && bNotDup([...used, ...F.map(x => x[1])], s)) F.push([label, bClip(s, n)]); };

  if (e.kind === "Registry" && tr) {
    const ch = e.changes || [];
    if (ch.length) ch.filter(c => c.nature === "Material" || ch.length < 4).slice(0, 3).forEach(c => F.push([c.field, `${c.prev || "–"} → ${c.curr || "–"}`]));
    else F.push(["Status", `${tr.status} (previous status not captured; first time the monitor saw this record)`]);
    if (tr.whyStopped) F.push(["Reason given", `“${bClip(tr.whyStopped, 300)}”`]);
    const en = tr.enrollment ? `${tr.enrollment}${tr.enrollmentType ? " (" + tr.enrollmentType.toLowerCase() + ")" : ""}` : "", pc = tr.pcd ? `${bDay(tr.pcd)}${tr.pcdType ? " (" + tr.pcdType.toLowerCase() + ")" : ""}` : "";
    if (en || pc) F.push(["Enrolment", [en, pc ? "primary completion " + pc : ""].filter(Boolean).join(" · ")]);
  } else if (/readout|Conference/.test(cat)) {
    push("Trial", pick(s => /\b(randomi[sz]ed|double-blind|open-label|phase\s?(3|iii|2|ii))\b/i.test(s) && /\b(trial|study)\b/i.test(s) && !/primary (efficacy )?end ?point was/i.test(s)));
    ss.filter(s => /\b(non-inferior|superior|HR|hazard ratio|ORR|response rate|median|p\s?[<=]|copies\/mL|statistically significant|primary (efficacy )?end ?point)\b/i.test(s)).slice(0, 3).forEach(s => push("Efficacy", s));
    push("Safety", pick(s => /\b(safety profile|adverse|grade\s?≥?\s?3|discontinu\w+ due|no new safety|well tolerated)\b/i.test(s)));
  } else if (/Regulatory|Biosimilar/.test(cat)) {
    push("Trial", pick(s => /\b(based on|supported by)\b/i.test(s) && /\b(trial|study|phase)\b/i.test(s)));
    push("Efficacy", pick(s => /\b(HR|hazard ratio|ORR|response rate|median|reduc\w+ the risk|primary endpoint|%)\b/i.test(s) && /\d/.test(s) && !/\b(adverse|discontinu)/i.test(s)));
    push("Safety", pick(s => /\b(boxed warning|safety profile|adverse)\b/i.test(s)));
  } else if (deal) {
    push("Structure", pick(s => /\b(licens|co-develop|co-commerciali|collaborat|acqui|option|merger)\w*/i.test(s) && /\b(will|under|terms|agree)\w*/i.test(s)));
    push("Financial terms", pick(s => MONEY_TERMS_RX.test(s) && /\$|€|£|USD|CHF|EUR/.test(s)), 300);
    push("Scope", pick(s => /\b(development plan|indications?|territor|worldwide|rights|spanning)\b/i.test(s)));
  } else if (/Earnings/.test(cat)) {
    ss.filter(s => /\b(expect|guidance|anticipat|outlook|on track)\w*/i.test(s)).slice(0, 2).forEach(s => push("Management guidance", s));
  } else {
    ss.filter(s => /\d/.test(s)).slice(0, 2).forEach(s => push("Key update", s));
  }
  used.push(...F.map(x => x[1]));
  const nx = ss.find(s => /\b(plans? to|planned|will (present|file|submit|initiate|report|begin|start)|anticipat\w+|expected (in|by|to (begin|start|initiate|read out|complete))|is planned|on track to|(start|begin|initiat\w+) in (early |mid-|late |the )?(spring|summer|autumn|fall|winter|first|second|20\d\d))\b/i.test(s) && bNotDup(used, s));
  return { e, cat, ss, tags: { companies, assets, ind }, dateTxt, dateNote, pub, what, findings: F.slice(0, 6), next: nx ? bClip(nx, 220) : "",
    sig: briefSignificance(e, cat, assets, companies, ind, tr), src: e.sources[0] || {} };
}
function briefSignificance(e, cat, assets, companies, ind, tr) {   // [Analysis] – interpretation of reported facts, never a new fact
  const a = assets[0] || "the asset", where = ind[0] ? ` in ${ind[0]}` : "";
  if (/readout|Conference/i.test(cat)) return e.resultDirection === "Negative" ? `A negative result for ${a}${where}; watch for the company’s next step for the programme.` : `${/phase\s?3|pivotal|registrational/i.test(`${e.phase} ${e.headline}`) ? "A positive pivotal result" : "Supportive data"} for ${a}${where}; the full dataset will show how it compares with current options.`;
  if (/status|discontinued/i.test(cat)) { const why = `${(tr || {}).whyStopped || ""} ${e.stopReason || ""} ${(briefSentences(e).find(s => /\b(discontinu|terminat|stop)\w*/i.test(s) && /\b(because|following|due to|after|based on|reason|decision|review)\b/i.test(s)) || "")}`;
    return /no safety|not (related|due) to safety|business|strateg|portfolio|priorit/i.test(why) ? `A business-driven stop, not a safety one; watch whether ${a} continues in other trials or is being deprioritised.`
      : /benefit[s]?\b.{0,40}\brisk|futility|data monitoring|DMC|interim analysis|unlikely to meet|efficacy/i.test(why) ? `Stopped on the trial data (as stated by the source); check whether other trials of ${a}, or of drugs in the same class, are affected.`
      : /safety|toxicit|adverse/i.test(why) ? "Stopped for safety reasons; check for read-across to other drugs in the class."
      : `${companies[0] || "The sponsor"} has stopped this ${e.kind === "Registry" ? "study; the registry" : "programme; the source"} gives no clear reason yet.`; }
  if (/Timeline/i.test(cat)) return `Changes the expected timing for ${a}${where}; compare with competitor timelines.`;
  if (/deal|Acquisition/i.test(cat)) return `${companies[0] || "The buyer"} adds ${a} to its pipeline${companies[1] ? ` and ${companies[1]} gains a large partner` : ""}; development speed and priority may change under the new structure.`;
  if (/Regulatory|Biosimilar/i.test(cat)) return `Changes treatment options or market access for ${a}${where}; check the label scope against tracked competitors.`;
  if (/Earnings/i.test(cat)) return "Management guidance, not an achieved milestone; track it against the next quarterly update.";
  return "";
}

/* ---------------- renderers ---------------- */
const bTag = t => `<span style="display:inline-block;background:#F2F4F7;color:#344054;border-radius:999px;padding:2px 10px;font-size:12px;margin:0 6px 4px 0">${esc(t)}</span>`;
const bBadge = band => `<span style="display:inline-block;background:${(BRIEF_COL[band] || BRIEF_COL.Low)[0]};color:#fff;font-weight:700;font-size:11px;letter-spacing:.05em;border-radius:5px;padding:2px 8px">${String(band).toUpperCase()}</span>`;
const bTagList = d => [...(d.tags.companies.length > 1 ? [d.tags.companies.join(" × ")] : d.tags.companies), ...d.tags.assets, d.tags.ind.join(" · ")].filter(Boolean);
const bRow = (l, v, analysis) => `<div style="margin:8px 0 0"><div style="font-size:10.5px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:#667085">${l}</div><div style="font-size:13.5px;color:#1D2939;line-height:1.5">${analysis ? '<span style="color:#6941C6;font-weight:600">[Analysis]</span> ' : ""}${v}</div></div>`;
const bSourceLine = (d, col) => `<div style="margin-top:10px;font-size:12.5px;color:#475467"><b style="color:#1D2939">Source</b>&nbsp; ${esc(bSrcName(d.src))} &nbsp;·&nbsp; ${esc(d.pub ? bDay(d.pub) : "")} &nbsp;·&nbsp; <a href="${esc(d.src.url || "#")}" target="_blank" rel="noopener" style="color:${col};font-weight:600;text-decoration:none">Read source ›</a></div>`;
function briefDetails(d) {
  const e = d.e, used = [d.what, ...d.findings.map(f => f[1]), d.next], more = d.ss.filter(s => bNotDup(used, s));
  const codes = uniq([...(e.trackedAssets || []), ...(e.assets || [])]).filter(a => !NOISE_ASSET_RX.test(a) && !/^\w+ \d+$/.test(a) && !d.tags.assets.join(" ").includes(a));
  return [
    e.trialIds.length ? `<div><b>Trial identifiers:</b> ${e.trialIds.map(esc).join(", ")}</div>` : "",
    codes.length ? `<div><b>Codes also used:</b> ${esc(codes.join(", "))}</div>` : "",
    e.sources.length > 1 ? `<div><b>Also reported by:</b> ${e.sources.slice(1, 6).map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(bSrcName(s))}</a>`).join(", ")}</div>` : "",
    more.length ? `<div><b>More from the source:</b><ul style="margin:4px 0 0 18px;padding:0">${more.slice(0, 3).map(s => `<li>“${esc(bClip(s, 240))}”</li>`).join("")}</ul></div>` : "",
    d.dateNote ? `<div>${esc(d.dateNote)}</div>` : "",
    e.reason ? `<div><b>Why ${esc(e.band)}:</b> ${esc(e.reason.split(/(?<=\.)\s/)[0])}</div>` : ""
  ].filter(Boolean).join("");
}
/* ---------------- the user's Summary settings (Settings › Summary; Design Guide Area 2) ----------------
   format: card / bullets / paragraph / row · length: short ≤60 / standard 100–180 / detailed ≤300 words ·
   fields + their order (also set by an uploaded template) · extra data per event type · analysis line on / off /
   at the end of a digest · UK or US spelling and spelled-out abbreviations (own wording only, never source text) ·
   a different format for emails. The fact rules cannot be switched off. */
const B_LIMITS = { short: { words: 60, findings: 1 }, standard: { words: 180, findings: 4 }, detailed: { words: 300, findings: 6 } };
const B_FIELD_LABEL = { happened: "What happened?", findings: "Key findings / update", compare: "Trial record updates (ClinicalTrials.gov)", design: "Trial design", milestone: "Next reported", significance: "Significance", others: "Other sources" };
function briefSet() {
  return typeof cardSet === "function" ? cardSet() : { format: "card", length: "standard", fields: { happened: true, findings: true, significance: true, design: false, milestone: true, others: true },
    order: ["happened", "findings", "design", "milestone", "significance", "others"], extra: {}, analysis: "on", spelling: "US", abbrev: false, emailSame: true, emailFormat: "card" };
}
const bWords = s => String(s || "").split(/\s+/).filter(Boolean).length;
const bCut = (s, n) => { const w = String(s).split(/\s+/).filter(Boolean); return w.length <= n ? String(s) : w.slice(0, Math.max(n, 1)).join(" ").replace(/[,;:(]$/, "") + "…"; };
/* the main-summary rows, in the user's order, cut to the user's length; each row: [key, label, text or list] */
function briefRows(e, set = briefSet(), d = briefData(e)) {
  const lim = B_LIMITS[set.length] || B_LIMITS.standard, own = s => typeof styleOwn === "function" ? styleOwn(s, set) : s;
  let F = d.findings.slice();
  let design = "";
  if (set.fields.design) {   // trial design gets its own line; otherwise it stays inside the findings
    const i = F.findIndex(f => f[0] === "Trial"); if (i >= 0) design = F.splice(i, 1)[0][1];
    else if (d.e.trial) design = [d.e.trial.phase, d.e.trial.design, d.e.trial.enrollment ? `${d.e.trial.enrollment} participants${d.e.trial.enrollmentType ? " (" + d.e.trial.enrollmentType.toLowerCase() + ")" : ""}` : ""].filter(x => x && x !== "Not reported").join(" · ");
  }
  if (typeof extraData === "function") extraData(e, set).forEach(x => { const [l, ...r] = x.split(": "); const v = r.join(": "); if (v && bNotDup(F.map(f => f[1]), v)) F.push([`${l}`, v]); });
  F = F.slice(0, lim.findings + (Object.values(set.extra || {}).some(Boolean) ? 3 : 0));
  const others = e.sources.length > 1 ? e.sources.slice(1, 5).map(s => bSrcName(s)).join(", ") + (e.sources.length > 5 ? ` and ${e.sources.length - 5} more` : "") : "";
  const content = { happened: d.what ? (e.kind === "Registry" ? own(d.what) : d.what) : "", findings: F, design, milestone: d.next, significance: set.analysis !== "off" ? own(d.sig) : "", others };
  let left = lim.words - bWords(e.headline) - 6;   // badge, date and tags are not counted
  // keep room for the significance line so long findings cannot push it out (at most half the budget)
  let reserve = set.fields.significance && content.significance ? Math.min(bWords(content.significance), Math.floor(left / 2)) : 0;
  left -= reserve;
  const rows = [];
  for (const k of set.order) {
    if (k === "compare") {   // registry facts (js/trialcompare.js) with their own word allowance, so they never push out the news itself
      const lines = set.fields.compare && typeof trialCompareLines === "function" ? trialCompareLines(e) : [];
      let cap = set.length === "short" ? 50 : 90; const items = [];
      for (const ln of lines.slice(0, set.length === "short" ? 2 : 3)) { if (cap < 8) break; const i = ln.indexOf(": "), l = i > 0 ? ln.slice(0, i) : "", c = bCut(i > 0 ? ln.slice(i + 2) : ln, cap); items.push([l, c]); cap -= bWords(c); }
      if (items.length) rows.push([k, B_FIELD_LABEL[k], items]);
      continue;
    }
    if (k === "significance") { left += reserve; reserve = 0; }
    if (!set.fields[k] || left < 6) continue;
    const v = content[k]; if (!v || (Array.isArray(v) && !v.length)) continue;
    if (Array.isArray(v)) { const items = []; for (const [l, t] of v) { if (left < 6) break; const c = bCut(t, left); items.push([l, c]); left -= bWords(c) + 1; } if (items.length) rows.push([k, B_FIELD_LABEL[k], items]); }
    else { if (k !== "happened" && bWords(v) > left && left < 0.7 * bWords(v)) continue; const c = bCut(v, left); rows.push([k, B_FIELD_LABEL[k], c]); left -= bWords(c); }
  }
  return { d, rows, set };
}
const bRowText = r => Array.isArray(r[2]) ? r[2].map(([l, t]) => `${l}: ${t}`).join("; ") : r[2];
const bRowHtml = r => Array.isArray(r[2]) ? `<ul style="margin:2px 0 0 18px;padding:0">${r[2].map(([l, v]) => `<li style="margin:2px 0"><b>${esc(l)}:</b> ${esc(v)}</li>`).join("")}</ul>` : esc(r[2]);

/* the summary – feed, pop-up, and High items in emails (opt.email: no <details>, Outlook-safe; uses the email format if set) */
function renderBrief(e, opt = {}) {
  const set = opt.set || briefSet(), { d, rows } = briefRows(e, set), col = (BRIEF_COL[e.band] || BRIEF_COL.Low)[0], tags = bTagList(d);
  const fmt = opt.format || (opt.email && !set.emailSame ? set.emailFormat : set.format) || "card", det = opt.email ? "" : briefDetails(d);
  const isSig = r => r[0] === "significance";
  const head = `<div style="margin-bottom:6px">${bBadge(e.band)}&nbsp;&nbsp;<span style="font-size:13px;color:#475467"><b style="color:#1D2939">${esc(d.cat)}</b>${d.dateTxt ? ` &nbsp;|&nbsp; ${esc(d.dateTxt)}` : ""}</span></div>
    <div style="font-size:15.5px;font-weight:650;color:#101828;line-height:1.35;margin-bottom:6px">${esc(e.headline)}</div>
    ${tags.length ? `<div style="margin-bottom:2px">${tags.map(bTag).join("")}</div>` : ""}`;
  const detHtml = det ? `<details style="margin-top:10px;font-size:12.5px;color:#475467"><summary style="cursor:pointer;color:#344054;font-weight:600">View details</summary><div style="margin-top:6px;display:grid;gap:6px">${det}</div></details>` : "";
  const box = inner => `<div class="ci-brief" style="display:block;font-family:${BRIEF_FONT};background:#fff;border:1px solid #E4E7EC;border-left:4px solid ${col};border-radius:10px;padding:14px 18px;max-width:760px;text-align:left">${inner}</div>`;
  const an = '<span style="color:#6941C6;font-weight:600">[Analysis]</span> ';
  if (fmt === "row") {
    const td = (x, w) => `<td style="padding:6px 8px;border-bottom:1px solid #EEF0F3;vertical-align:top;font-size:12.5px;color:#1D2939${w ? ";white-space:nowrap" : ""}">${x}</td>`;
    return `<table class="ci-brief" style="display:table;width:100%;border-collapse:collapse;font-family:${BRIEF_FONT}"><tr>${[bBadge(e.band), esc(d.cat), esc(d.dateTxt || "–"), esc(bTagList(d).join(" | ") || "–"),
      `<b>${esc(e.headline)}</b>${rows.length ? `<div style="color:#475467;margin-top:2px">${rows.map(r => (isSig(r) ? an : "") + esc(bRowText(r))).join(" ")}</div>` : ""}`,
      `<a href="${esc(d.src.url || "#")}" target="_blank" rel="noopener" style="color:${col};font-weight:600;text-decoration:none">${esc(bSrcName(d.src))} ›</a>`].map((x, i) => td(x, i < 3)).join("")}</tr></table>`;
  }
  if (fmt === "bullets") return box(`${head}<ul style="margin:6px 0 0 18px;padding:0;font-size:13.5px;color:#1D2939;line-height:1.5">${rows.map(r => `<li style="margin:3px 0"><b>${esc(r[1].replace(/\?$/, ""))}:</b> ${isSig(r) ? an : ""}${esc(bRowText(r))}</li>`).join("")}</ul>${bSourceLine(d, col)}${detHtml}`);
  if (fmt === "paragraph") return box(`${head}<p style="margin:8px 0 0;font-size:13.5px;color:#1D2939;line-height:1.55">${rows.map(r => (isSig(r) ? an : "") + esc(bRowText(r).replace(/([^.…])$/, "$1."))).join(" ")}</p>${bSourceLine(d, col)}${detHtml}`);
  return box(`${head}${rows.map(r => bRow(r[1], bRowHtml(r), isSig(r))).join("")}${bSourceLine(d, col)}${detHtml}`);
}
/* Medium in emails: headline, one or two lines, source */
function briefCondensed(e) {
  const d = briefData(e), tags = bTagList(d), line = [d.what, d.findings[0] ? d.findings[0][1] : ""].filter(Boolean).join(" ");
  return `<div style="font-family:${BRIEF_FONT};padding:10px 0;border-bottom:1px solid #EEF0F3">
    <div>${bBadge(e.band)}&nbsp;&nbsp;<span style="font-size:12.5px;color:#475467"><b style="color:#1D2939">${esc(d.cat)}</b>${d.dateTxt ? ` &nbsp;|&nbsp; ${esc(d.dateTxt)}` : ""}</span></div>
    <div style="font-size:14px;font-weight:650;color:#101828;margin:4px 0 2px">${esc(e.headline)}</div>
    ${tags.length ? `<div style="font-size:12px;color:#475467">${esc(tags.join("  |  "))}</div>` : ""}
    ${line ? `<div style="font-size:13px;color:#344054;line-height:1.45;margin-top:3px">${esc(bClip(line, 300))}</div>` : ""}
    <div style="font-size:12px;color:#475467;margin-top:3px">${esc(bSrcName(d.src))} · ${esc(d.pub ? bDay(d.pub) : "")} &nbsp;<a href="${esc(d.src.url || "#")}" style="color:${BRIEF_COL.Medium[0]};font-weight:600;text-decoration:none">Read source ›</a></div></div>`;
}
/* Low in emails: one line – category, company, headline, source link */
function briefOneLine(e) {
  const d = briefData(e);
  return `<div style="font-family:${BRIEF_FONT};font-size:13px;color:#344054;padding:5px 0">▪&nbsp; <b>${esc(d.cat)}</b> — ${d.tags.companies.length ? esc(d.tags.companies.join(" × ")) + ": " : ""}${esc(e.headline)} &nbsp;<span style="color:#667085">${esc(bSrcName(d.src))} · ${esc(d.pub ? bDay(d.pub) : "")}</span> <a href="${esc(d.src.url || "#")}" style="color:${BRIEF_COL.Low[0]};text-decoration:none">›</a></div>`;
}

/* ---------------- emails ---------------- */
const bCount = list => ({ High: list.filter(e => e.band === "High").length, Medium: list.filter(e => e.band === "Medium").length, Low: list.filter(e => e.band === "Low").length });
const bRange = (from, to) => { const a = bDay(new Date(from).toISOString().slice(0, 10)), b = bDay(new Date(to).toISOString().slice(0, 10)); if (a === b) return b; const [ad, am, ay] = a.split(" "), [, bm, by] = b.split(" "); return `${ay !== by ? a : am !== bm ? `${ad} ${am}` : ad}–${b}`; };
const bCountSubject = c => `${c.High} High · ${c.Medium} Medium · ${c.Low} Low`;
const bTiles = c => `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:12px 0 4px;border-collapse:separate;border-spacing:0 0"><tr>${["High", "Medium", "Low"].map(b => `<td style="background:${BRIEF_COL[b][1]};border-radius:8px;padding:8px 18px;text-align:center"><div style="font-size:22px;font-weight:700;color:${BRIEF_COL[b][0]}">${c[b]}</div><div style="font-size:10.5px;font-weight:700;letter-spacing:.08em;color:${BRIEF_COL[b][0]}">${b.toUpperCase()}</div></td><td style="width:8px"></td>`).join("")}</tr></table>`;
const bShell = (kicker, title, sub, body, foot) => `<div style="font-family:${BRIEF_FONT};max-width:780px;margin:0 auto;background:#fff;border:1px solid #E4E7EC;border-radius:10px;overflow:hidden">
  <div style="padding:18px 24px 10px;border-bottom:1px solid #EEF0F3"><div style="font-size:11px;font-weight:700;letter-spacing:.12em;color:#667085">${kicker}</div>
    <div style="font-size:19px;font-weight:700;color:#101828;margin-top:2px">${esc(title)}</div>${sub ? `<div style="font-size:12.5px;color:#475467;margin-top:2px">${sub}</div>` : ""}</div>
  <div style="padding:6px 24px 16px">${body}</div>
  <div style="padding:12px 24px;background:#F9FAFB;border-top:1px solid #EEF0F3;font-size:11.5px;color:#667085;line-height:1.5">${foot}<br>Lines marked [Analysis] are interpretation, not source-reported fact.</div></div>`;
const bSection = (band, n) => `<div style="margin:18px 0 6px;padding-bottom:4px;border-bottom:2px solid ${BRIEF_COL[band][0]};font-size:12px;font-weight:700;letter-spacing:.08em;color:${BRIEF_COL[band][0]}">${band.toUpperCase()} PRIORITY &nbsp;·&nbsp; ${n} item${n === 1 ? "" : "s"}</div>`;
const bSort = list => { const o = { High: 0, Medium: 1, Low: 2 }; return list.slice().sort((a, b) => o[a.band] - o[b.band] || new Date(evDate(b)) - new Date(evDate(a))); };
const bProfileLine = p => `Monitored profile: ${esc(p.name)} &nbsp;·&nbsp; Sources: regulators, company press releases, trial registries, trade press`;

/* Template A – CI digest, grouped by priority */
function briefDigest(p, list, from, to, label = "CI Digest") {
  const items = bSort(list), c = bCount(items), range = bRange(from, to), tops = items.filter(e => e.band === "High").slice(0, 5);
  const body = bTiles(c)
    + (tops.length ? `<div style="margin:14px 0 4px;font-size:11px;font-weight:700;letter-spacing:.1em;color:#667085">TOP LINES</div>${tops.map(e => `<div style="font-size:13px;color:#1D2939;padding:3px 0">${bBadge("High")}&nbsp; ${esc(e.headline)}</div>`).join("")}` : "")
    + ["High", "Medium", "Low"].map(b => { const l = items.filter(e => e.band === b); if (!l.length) return "";
        return bSection(b, l.length) + l.map(e => b === "High" ? `<div style="margin:10px 0">${renderBrief(e, { email: true })}</div>` : b === "Medium" ? briefCondensed(e) : briefOneLine(e)).join(""); }).join("")
    + (() => {   // Summary setting "analysis line: separate, at the end of a digest"
        if (briefSet().analysis !== "end") return "";
        const an = items.filter(e => e.band !== "Low").map(e => [e, briefData(e).sig]).filter(x => x[1]); if (!an.length) return "";
        return `<div style="margin:18px 0 6px;padding-bottom:4px;border-bottom:2px solid #6941C6;font-size:12px;font-weight:700;letter-spacing:.08em;color:#6941C6">ANALYSIS</div>${an.map(([e, s]) => `<div style="font-size:13px;color:#1D2939;padding:4px 0"><b>${esc(bClip(e.headline, 90))}</b> — ${esc(typeof styleOwn === "function" ? styleOwn(s, briefSet()) : s)}</div>`).join("")}`; })();
  return { subject: `[${label}] ${range} | ${bCountSubject(c)}`,
    html: bShell(esc(label.toUpperCase()), p.name, `${esc(new Date(to).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }))} &nbsp;·&nbsp; Coverage: ${esc(range)}`, body, bProfileLine(p)) };
}
/* Template B – instant alert for one High item */
function briefAlert(e, p) {
  // Design Guide layout: HIGH · category · date + watchlist pill, headline, label/value rows, three one-click actions, why-you-get-this footer
  const { d, rows } = briefRows(e), tags = bTagList(d), col = BRIEF_COL.High[0];
  const tr = (l, v, an) => v ? `<tr><td style="padding:7px 18px 7px 0;vertical-align:top;white-space:nowrap;font-size:11.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#6B6F76">${l}</td><td style="padding:7px 0;font-size:14px;color:#1D2939;line-height:1.5">${an ? '<span style="color:#6941C6;font-weight:600">[Analysis]</span> ' : ""}${v}</td></tr>` : "";
  // the user's fields, order and length; the findings open out into their own rows (Trial / Efficacy / Safety …)
  const parts = rows.map(r => r[0] === "findings" ? [...new Set(r[2].map(f => f[0]))].map(l => tr(esc(l), esc(r[2].filter(f => f[0] === l).map(f => f[1]).join(" ")))).join("") : tr(esc(r[1].replace(/\?$/, "")), esc(r[2]), r[0] === "significance")).join("");
  const why = (e.reason || "").split(/(?<=\.)\s/).map(s => s.replace(/\s*is High in the team default map\.?|\.$/g, "").replace(/: High under your thresholds/, "")).filter(Boolean).slice(0, 3).join(" + ") || "High under the alert rules";
  const others = e.sources.slice(1, 4).map(s => esc(bSrcName(s))).join(", ");
  const base = String(location.href || "").split("#")[0], act = q => `${base}#/news/latest/${q}&ev=${encodeURIComponent(e.id)}&p=${encodeURIComponent(e.profileId || "")}`;
  // the keyword to mute: the drug name first, then a matched watchlist term that is a name (not a verb such as "approves")
  const terms = uniq((e.matched || []).filter(m => m.group !== "exclusion").map(m => m.term)).filter(t => t.length > 3 && !/^(approv|announc|report|receiv|present|grant|accept|complet|start)/i.test(t));
  const mute = (d.tags.assets[0] || "").replace(/\s*\(.*\)$/, "").split("/")[0] || terms[0] || "";
  const btn = (href, label, main) => `<a href="${esc(href)}" style="display:inline-block;margin:0 8px 6px 0;padding:9px 18px;border-radius:7px;font-size:13.5px;font-weight:600;text-decoration:none;${main ? `background:#E6EEFC;border:1.5px solid #2F6FDE;color:#111` : "background:#fff;border:1.5px solid #CFD2CB;color:#111"}">${label}</a>`;
  const html = `<div style="font-family:${BRIEF_FONT};max-width:760px;margin:0 auto;background:#fff;border:1.5px solid #D9DCD3;border-radius:12px;overflow:hidden">
    <div style="padding:16px 22px 0">
      <table role="presentation" style="width:100%;border-collapse:collapse"><tr><td style="font-size:13px;color:#555">${bBadge("High")}&nbsp;&nbsp;${esc(d.cat)}${d.dateTxt ? ` · ${esc(d.dateTxt)}` : ""}</td>
        <td style="text-align:right"><span style="display:inline-block;border:1.5px solid #8FB1EC;background:#E6EEFC;border-radius:999px;padding:3px 12px;font-size:12.5px;color:#111">Watchlist: ${esc(p.name)}</span></td></tr></table>
      <div style="font-size:18px;font-weight:700;color:#101828;line-height:1.35;margin:12px 0 4px">${esc(e.headline)}</div>
      ${tags.length ? `<div style="font-size:13px;color:#475467">${esc(tags.join("  |  "))}</div>` : ""}
      <div style="border-top:1px solid #E5E7E0;margin:12px 0 4px"></div>
      <table role="presentation" style="width:100%;border-collapse:collapse">${parts}
        ${tr("Why High", esc(why))}
        ${tr("Source", `${esc(bSrcName(d.src))}${d.pub ? ", " + esc(bDay(d.pub)) : ""}${others ? ` · also covered by ${others}` : ""}`)}</table>
      <div style="margin:14px 0 4px">${d.src.url ? btn(d.src.url, "Read source", true) : ""}${btn(act("act=move&to=Medium"), "Move to Medium")}${mute ? btn(act(`act=mute&kw=${encodeURIComponent(mute)}`), `Mute “${esc(mute)}”`) : ""}</div>
      ${d.dateNote ? `<div style="font-size:11.5px;color:#6B6F76;margin:4px 0 0">${esc(d.dateNote)}</div>` : ""}
    </div>
    <div style="margin:12px 22px 0;border-top:1px solid #E5E7E0;padding:12px 0 16px;font-size:12px;color:#6B6F76">You get this because you follow ${esc(p.name)}. <a href="${esc(base)}#/settings/rules" style="color:#6B6F76">Change priority settings</a> · Lines marked [Analysis] are interpretation, not source-reported fact.</div></div>`;
  return { subject: highSubject(e), html };
}
/* the Move / Mute buttons in a High alert email open the dashboard with an action; it asks before changing anything */
async function emailAction(ent) {
  const q = Object.fromEntries(new URLSearchParams(ent));
  history.replaceState(null, "", location.href.split("#")[0] + "#/news/latest");
  const e = S.events.find(x => x.id === q.ev && (!q.p || x.profileId === q.p)) || S.events.find(x => x.id === q.ev);
  if (!e) { alert("This alert is no longer in the dashboard."); return; }
  if (q.act === "move") {
    const to = toTier(q.to || "Medium"), r = prompt(`Move “${e.headline}” from ${e.band} to ${to}?\n\nReason (required):`, "Moved from the alert email");
    if (r && r.trim()) { await saveNote(e.id, x => { x.override = { band: to, reason: r.trim(), at: new Date().toISOString(), from: e.computedBand }; }); await offerRuleFromMove(e, to); }
  } else if (q.act === "mute") await muteKeyword(e);
}
/* Template C – quick-scan roundup, one row per item, with a short [Analysis] period summary */
function briefRoundup(p, list, from, to) {
  const items = bSort(list), c = bCount(items), range = bRange(from, to), D = new Map(items.map(e => [e, briefData(e)]));
  const byCat = {}, byCo = {}; D.forEach(d => { byCat[d.cat] = (byCat[d.cat] || 0) + 1; d.tags.companies.slice(0, 1).forEach(x => byCo[x] = (byCo[x] || 0) + 1); });
  const topCat = Object.entries(byCat).sort((a, b) => b[1] - a[1]).slice(0, 3), topCo = Object.entries(byCo).filter(x => x[1] > 1).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const brief = [
    c.High ? `${c.High} High item${c.High === 1 ? "" : "s"} this period, led by “${bClip(items[0].headline, 110)}”.` : "No High items this period.",
    topCat.length ? `Most activity: ${topCat.map(([k, n]) => `${k.toLowerCase()} (${n})`).join(", ")}.` : "",
    topCo.length ? `Most active companies: ${topCo.map(([k, n]) => `${k} (${n})`).join(", ")}.` : ""
  ].filter(Boolean);
  const th = t => `<th style="text-align:left;font-size:10.5px;letter-spacing:.07em;color:#667085;padding:6px 8px;border-bottom:1px solid #E4E7EC">${t}</th>`;
  const rows = ["High", "Medium", "Low"].map(b => { const l = items.filter(e => e.band === b); if (!l.length) return "";
    return `<tr><td colspan="5" style="padding:12px 8px 4px;font-size:11.5px;font-weight:700;letter-spacing:.08em;color:${BRIEF_COL[b][0]}">${b.toUpperCase()} &nbsp;·&nbsp; ${l.length} item${l.length === 1 ? "" : "s"}</td></tr>` + l.map(e => { const d = D.get(e);
      return `<tr style="vertical-align:top">${[esc(d.dateTxt.replace(/ \d{4}\*?$/, "")), esc([d.tags.companies[0], d.tags.assets[0]].filter(Boolean).join(" | ") || "–"), esc(d.cat), esc(e.headline), `<a href="${esc(d.src.url || "#")}" style="color:${BRIEF_COL[b][0]};text-decoration:none;font-weight:600">Link ›</a>`].map((x, i) => `<td style="padding:6px 8px;border-bottom:1px solid #F2F4F7;font-size:12.5px;color:#1D2939;${i === 0 ? "white-space:nowrap;" : ""}">${x}</td>`).join("")}</tr>`; }).join(""); }).join("");
  const body = bTiles(c) + `<div style="margin:14px 0 4px;font-size:11px;font-weight:700;letter-spacing:.1em;color:#667085">PERIOD IN BRIEF &nbsp;<span style="color:#6941C6">[Analysis]</span></div>${brief.map(s => `<div style="font-size:13px;color:#1D2939;padding:2px 0">▪&nbsp; ${esc(s)}</div>`).join("")}
    <table role="presentation" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;margin-top:12px"><tr>${["DATE", "COMPANY / ASSET", "EVENT", "HEADLINE", "SOURCE"].map(th).join("")}</tr>${rows}</table>`;
  return { subject: `[CI Roundup] ${range} | ${bCountSubject(c)}`, html: bShell("CI ROUNDUP", `${p.name}, at a glance`, esc(range), body, bProfileLine(p)) };
}

/* the summary shown everywhere (feed row, pop-up, Settings › Summary preview) is this card;
   the detailed field sheet stays available when a template is passed */
if (typeof renderSummaryDetailed === "function") renderSummary = (e, tpl) => tpl ? renderSummaryDetailed(e, tpl) : renderBrief(e);

/* preview of the three email layouts on real items (nothing is sent) */
function previewEmails() {
  const profs = S.profiles.filter(p => !p.archived && !p.draft && p.active);
  let pid = (profs.find(p => p.id === S.pid) || profs[0] || {}).id, which = "B";
  const build = () => {
    const p = S.profiles.find(x => x.id === pid); if (!p) return { subject: "", html: '<p class="muted">No active profile.</p>' };
    const to = new Date(), from = new Date(Date.now() - 7 * 86400000);
    const rel = S.events.filter(e => e.profileId === pid && e.relevance === "Relevant" && !e.dismissed && !e.feedOnly && !e.untracked);
    const recent = rel.filter(e => new Date(evDate(e)) >= from);
    const pick = recent.length ? recent : rel.slice().sort((a, b) => new Date(evDate(b)) - new Date(evDate(a))).slice(0, 12);
    const span = recent.length ? [from, to] : [new Date(Math.min(...pick.map(e => +new Date(evDate(e))))), to];
    if (which === "B") { const hs = bSort(pick).filter(e => e.band === "High"), h = hs.find(e => (e.companies || []).length && (e.text || "").length > 400) || hs[0]; return h ? briefAlert(h, p) : { subject: "", html: '<p class="muted">No High item to show.</p>' }; }
    return which === "C" ? briefRoundup(p, pick, ...span) : briefDigest(p, pick, ...span);
  };
  const draw = () => { const m = build(); $("#epSub").textContent = m.subject || "–"; $("#epBody").innerHTML = m.html; };
  modalShell("sum", `<div class="cim-title">Email preview</div>`,
    `<div class="flex" style="gap:8px;flex-wrap:wrap;margin-bottom:10px"><select id="epProf" class="sm">${profs.map(p => `<option value="${esc(p.id)}"${p.id === pid ? " selected" : ""}>${esc(p.name)}</option>`).join("")}</select>
      ${[["B", "High alert"]].map(([k, l]) => `<button class="btn sm${k === which ? " primary" : ""}" data-ep="${k}">${l}</button>`).join("")}</div>
     <div class="small muted" style="margin-bottom:8px">Subject: <b id="epSub"></b></div><div id="epBody" style="background:#F5F6F8;padding:12px;border-radius:8px"></div>`,
    `<span class="small muted">Preview only – built from the last 7 days (or the latest items). Nothing is sent.</span>`);
  $("#epProf").onchange = ev => { pid = ev.target.value; draw(); };
  $$("[data-ep]").forEach(b => b.onclick = () => { which = b.dataset.ep; $$("[data-ep]").forEach(x => x.classList.toggle("primary", x === b)); draw(); });
  draw();
}
