/* =====================================================================
   EARNINGS CALL INTELLIGENCE
   Documents (transcript / presentation / earnings release) are added by
   paste, file upload (.txt/.pdf) or from releases the collector already
   picked up. Statements are QUOTED from the documents (never written by
   the tool); every interpretation is labelled as rule-based.
   ===================================================================== */

const QTR = ["Q1", "Q2", "Q3", "Q4"];
const qIndex = (fy, q) => (+fy) * 4 + QTR.indexOf(q);

/* ---------- statement extraction ---------- */
const TOPIC_RULES = [
  ["Pipeline change", /\b(discontinu|deprioriti|terminat|no longer|stop(ped)? (the |our )?(program|development)|added to (the |our )?pipeline|new program|in-licens|nominat)\w*/i],
  ["Regulatory", /\b(FDA|EMA|CHMP|PMDA|NMPA|approv|filing|filed|submission|submitted|BLA|sBLA|NDA|MAA|PDUFA|label|regulatory|breakthrough|priority review)\w*/i],
  ["Clinical milestone", /\b(phase|trial|study|data|readout|read-out|topline|top-line|enrol|recruit|interim|primary endpoint|first patient|dosed|cohort|registrational|pivotal)\w*/i],
  ["Business development", /\b(licens|collaborat|partner|acquisi|acquir|deal|royalt|milestone payment)\w*/i],
  ["Commercial", /\b(revenue|sales|launch|growth|market share|prescri|patients treated|uptake|demand)\w*/i],
  ["Strategy / guidance", /\b(strategy|strategic|priorit|focus|invest|capital allocation|portfolio|guidance|outlook)\w*/i]
];
const MILESTONE_RULES = [["Readout / data", /\b(data|readout|read-out|topline|top-line|results)\b/i], ["Filing", /\b(file|filing|submission|submit|BLA|NDA|MAA)\b/i], ["Approval / decision", /\b(approval|PDUFA|decision|launch)\b/i], ["Trial start", /\b(initiat|start|first patient|begin)\w*/i], ["Enrolment complete", /\benrol\w* (is |was )?(complete|completed|fully)\b/i]];
const TIMING_RX = /\b(?:(H[12]|first half|second half|1H|2H)|(Q[1-4]|first quarter|second quarter|third quarter|fourth quarter)|(year[- ]end|end of (?:the )?year|by (?:the )?end of (?:the )?year|later this year|this year|next year|early|mid|late)[- ]?)\s*(?:of\s+)?(20\d{2})?\b|\b(20\d{2})\b/gi;

function timingKey(txt, fy) {
  const t = txt.toLowerCase(), yr = +((txt.match(/20\d{2}/) || [])[0] || (/next year/.test(t) ? +fy + 1 : fy));
  let m = 12;
  if (/h1|first half|1h/.test(t)) m = 6; else if (/h2|second half|2h/.test(t)) m = 12;
  else if (/q1|first quarter/.test(t)) m = 3; else if (/q2|second quarter/.test(t)) m = 6; else if (/q3|third quarter/.test(t)) m = 9; else if (/q4|fourth quarter|year[- ]end|end of/.test(t)) m = 12;
  else if (/early/.test(t)) m = 4; else if (/mid/.test(t)) m = 7; else if (/late/.test(t)) m = 11;
  return yr * 12 + m;
}

function splitStatements(text) {
  const lines = text.replace(/\r/g, "").split(/\n+/);
  const out = []; let speaker = "", qa = false;
  for (let raw of lines) {
    const line = raw.trim(); if (!line) continue;
    if (/question[- ]and[- ]answer|q\s*&\s*a session|^operator\b/i.test(line)) qa = true;
    const sp = line.match(/^([A-Z][A-Za-z.'\- ]{2,40})(?:\s*[-–—,]\s*[A-Za-z&,.\- ]{2,60})?\s*:\s*(.*)$/);
    let body = line;
    if (sp && sp[2]) { speaker = sp[1].trim(); body = sp[2]; }
    for (const s of body.split(/(?<=[.!?])\s+(?=[A-Z“"(])/)) if (s.length >= 25 && s.length <= 600) out.push({ text: s.trim(), speaker, qa });
  }
  return out;
}

function analyseDocText(text, company, fy, docRef) {
  const profiles = S.profiles;
  const assets = profiles.flatMap(p => p.assets);
  const otherCos = profiles.flatMap(p => p.companies).filter(c => c.name !== company);
  const indTerms = profiles.flatMap(p => indicationTerms(p));
  const own = profiles.flatMap(p => p.companies).find(c => c.name === company);
  const ownNames = own ? companyNames(own) : [company];
  return splitStatements(text).map(st => {
    const s = st.text;
    const aHits = [...new Set(assets.filter(a => assetNames(a).some(n => hasTerm(s, n))).map(a => a.name))];
    const codes = findCodes(s).filter(c => !aHits.some(a => a.toLowerCase() === c.toLowerCase())).slice(0, 3);
    const inds = [...new Set(profiles.flatMap(p => p.indications).filter(i => [i.name, ...i.synonyms].some(t => hasTerm(s, t))).map(i => i.name))];
    const comps = [...new Set(otherCos.filter(c => companyNames(c).some(n => hasTerm(s, n))).map(c => c.name))];
    const compAssets = aHits.filter(a => { const as = assets.find(x => x.name === a); return as && as.company && !ownNames.some(n => as.company.toLowerCase().includes(n.toLowerCase())); });
    const topic = (TOPIC_RULES.find(([, rx]) => rx.test(s)) || ["Other"])[0];
    const future = /\b(expect|anticipat|plan|will|on track|intend|aim|look forward|guid|should|going to|next year|later this year|by (the )?end of)\w*/i.test(s);
    const past = /\b(announced|achieved|received|completed|approved|reported|met|initiated|enrolled|launched|dosed|presented|submitted|granted|delivered|grew|increased|was|were)\b/i.test(s);
    const type = /\?\s*$/.test(s) || (st.qa && /\b(question|could you|can you|wondering|maybe)\b/i.test(s)) ? "Analyst question"
      : /\b(analysts?|consensus|street) (expect|estimate|forecast|model)\w*/i.test(s) ? "Analyst expectation"
      : future ? "Guidance" : past ? "Achieved" : "Commentary";
    const timings = [...s.matchAll(TIMING_RX)].map(m => m[0].trim()).filter(x => x && !/^20\d{2}$/.test(x) || /20\d{2}/.test(x)).slice(0, 2);
    const mType = (MILESTONE_RULES.find(([, rx]) => rx.test(s)) || [""])[0];
    const discontinued = /\b(discontinu|no longer (develop|pursu)|deprioriti|stop(ped)? (development|the program))\w*/i.test(s);
    const relevant = !!(aHits.length || inds.length || comps.length);   // profile-relevant = tracked asset, indication or competitor
    return { text: s, speaker: st.speaker, qa: st.qa, assets: aHits, codes, indications: inds, competitors: [...new Set([...comps, ...compAssets])], topic, type, timing: timings[0] || "", timingKey: timings[0] ? timingKey(timings[0], fy) : null, milestone: mType, discontinued, relevant, doc: docRef };
  });
}

function analyseCall(call) {
  const st = call.docs.flatMap((d, i) => analyseDocText(d.text || "", call.company, call.fy, { i, type: d.type, url: d.url, title: d.title || d.type }));
  // milestones: asset + milestone type, from statements that carry a timing or an achievement
  const ms = {};
  for (const x of st) {
    if (!x.milestone || x.type === "Analyst question") continue;
    for (const a of (x.assets.length ? x.assets : x.codes)) {
      const k = `${a}|${x.milestone}`;
      if (!ms[k] || (x.timingKey && !ms[k].timingKey) || x.type === "Achieved") ms[k] = { asset: a, milestone: x.milestone, timing: x.timing, timingKey: x.timingKey, type: x.type, quote: x.text, doc: x.doc };
    }
  }
  const disc = st.filter(x => x.discontinued && x.type !== "Analyst question");
  return { statements: st, milestones: Object.values(ms), discontinued: disc, assetsMentioned: [...new Set(st.flatMap(x => x.assets))] };
}

function compareCalls(cur, prev) {
  if (!prev) return [];
  const out = [], P = Object.fromEntries(prev.a.milestones.map(m => [`${m.asset}|${m.milestone}`, m]));
  for (const m of cur.a.milestones) {
    const p = P[`${m.asset}|${m.milestone}`];
    let change;
    if (!p) change = "New in this quarter";
    else if (m.type === "Achieved" && p.type !== "Achieved") change = "Achieved (was guidance)";
    else if (m.timingKey && p.timingKey) change = m.timingKey > p.timingKey ? "Later than previously guided" : m.timingKey < p.timingKey ? "Earlier than previously guided" : "Reaffirmed";
    else change = "Mentioned again (timing not comparable)";
    out.push({ asset: m.asset, milestone: m.milestone, prev: p ? `${p.type}: ${p.timing || "no timing"}` : "—", now: `${m.type}: ${m.timing || "no timing"}`, change, quote: m.quote, prevQuote: p && p.quote });
  }
  const curKeys = new Set(cur.a.milestones.map(m => `${m.asset}|${m.milestone}`));
  for (const p of prev.a.milestones) if (!curKeys.has(`${p.asset}|${p.milestone}`)) out.push({ asset: p.asset, milestone: p.milestone, prev: `${p.type}: ${p.timing || "no timing"}`, now: "Not mentioned", change: "Not mentioned this quarter – not evidence of discontinuation", quote: "", prevQuote: p.quote });
  for (const d of cur.a.discontinued) for (const a of d.assets) out.push({ asset: a, milestone: "Programme status", prev: "—", now: "Management statement", change: "Discontinuation / deprioritisation stated", quote: d.text });
  return out;
}

/* ---------- UI ---------- */
const efState = () => S.ef || (S.ef = { company: "", fy: "", q: "", ta: "", asset: "", comp: "", sel: null, type: "", relOnly: true });
function earningsCalls() {
  return (S.earnings || []).map(c => ({ ...c, a: analyseCall(c) })).sort((x, y) => qIndex(y.fy, y.q) - qIndex(x.fy, x.q) || x.company.localeCompare(y.company));
}
const prevCall = (calls, c) => calls.filter(x => x.company === c.company && qIndex(x.fy, x.q) < qIndex(c.fy, c.q)).sort((a, b) => qIndex(b.fy, b.q) - qIndex(a.fy, a.q))[0];
const quote = (s, extra = "") => `<div class="extract small">“${esc(s.text || s)}”${extra}</div>`;
const stTag = t => `<span class="pill ${t === "Guidance" ? "v-info" : t === "Achieved" ? "v-ok" : t === "Analyst question" || t === "Analyst expectation" ? "v-warn" : "n-prev"}">${esc(t)}</span>`;

function rEarnings() {
  const calls = earningsCalls(), f = efState();
  const companies = uniq(S.profiles.flatMap(p => p.companies.map(c => c.name)));
  const g = S.f;   // shared filter bar: company, asset, therapeutic area
  const list = calls.filter(c => (!g.company || c.company === g.company) && (!f.fy || c.fy === f.fy) && (!f.q || c.q === f.q) &&
    (!g.asset || c.a.assetsMentioned.includes(g.asset)) && (!f.comp || c.a.statements.some(s => s.competitors.includes(f.comp))) &&
    (!g.ta || S.profiles.some(p => p.companies.some(x => x.name === c.company) && p.indications.some(i => i.ta === g.ta))));
  filterNote("company and asset apply to earnings calls; all filters (including date) apply to detected releases.");
  const sel = calls.find(c => c.id === f.sel) || list[0];
  const detected = applyFilters(scopeEvents(), { keepAll: true }).filter(e => e.eventType === "earnings_update").slice(0, 15);
  $("#main").innerHTML = `<h2>Earnings call intelligence</h2><p class="lead">Quarterly earnings calls, releases and presentations per company. Statements are <b>quoted</b> from the documents and labelled Guidance / Achieved / Analyst question / Analyst expectation / Commentary. Comparisons with the previous quarter and competitive implications are <b>rule-based interpretations</b> and labelled as such.</p>
    <div class="fbar"><select class="in" data-ef="fy">${opts(uniq(calls.map(c => c.fy)), f.fy, "All years")}</select><select class="in" data-ef="q">${opts(QTR, f.q, "All quarters")}</select>
      
      <select class="in" data-ef="comp">${opts(companies, f.comp, "Any competitor reference")}</select><button class="btn sm primary right" id="eAddBtn">+ Add earnings document</button></div>
    ${S.eAdd ? earningsForm(companies) : ""}
    <div class="grid two"><div class="card"><h3>Earnings calls (${list.length})</h3>
      ${list.length ? `<table><tr><th>Company</th><th>Period</th><th>Documents</th><th>Statements</th><th>Profile-relevant</th><th></th></tr>${list.map(c => `<tr class="row ${sel && sel.id === c.id ? "sel" : ""}" data-call="${c.id}"><td>${ent("company", c.company)}</td><td>${c.q} ${c.fy}</td><td class="small">${c.docs.map(d => esc(d.type)).join(", ")}</td><td>${c.a.statements.length}</td><td>${c.a.statements.filter(s => s.relevant).length}</td><td><button class="btn sm danger" data-cdel="${c.id}">×</button></td></tr>`).join("")}</table>` : '<div class="muted small">No earnings calls added yet. Use “+ Add earnings document”, or pick a detected earnings release on the right.</div>'}</div>
      <div class="card"><h3>Earnings releases detected by the collector (${detected.length})</h3>
      ${detected.map(e => `<div class="src small"><span class="muted">${fmtIST(e.published, true)}</span> · ${e.companies.map(c => ent("company", c)).join(", ")} · <a href="${esc(e.sources[0].url)}" target="_blank" rel="noopener">${esc(e.headline)}</a> <button class="btn sm" data-useev="${esc(e.id)}">Use as earnings release</button></div>`).join("") || '<div class="muted small">None found yet in collected company news.</div>'}
      <p class="small muted">Transcripts are not available from a free official API. Add them from the company IR site (download the transcript/presentation, then upload or paste it).</p></div></div>
    ${sel ? callView(sel, calls) : ""}`;
  $$("[data-ef]").forEach(el => el.onchange = () => { f[el.dataset.ef] = el.value; rEarnings(); });
  $("#eAddBtn").onclick = () => { S.eAdd = !S.eAdd; rEarnings(); };
  $$("[data-call]").forEach(r => r.onclick = ev => { if (ev.target.closest("button,.ent")) return; f.sel = r.dataset.call; rEarnings(); });
  $$("[data-cdel]").forEach(b => b.onclick = async () => { if (!confirm("Delete this earnings call and its documents?")) return; await db.del("earnings", b.dataset.cdel); S.earnings = await db.all("earnings"); rEarnings(); });
  $$("[data-useev]").forEach(b => b.onclick = () => useDetected(b.dataset.useev));
  if (S.eAdd) bindEarningsForm();
  if (sel) bindCallView(sel, calls);
}

function earningsForm(companies) {
  const y = new Date().getFullYear();
  return `<div class="card" style="margin-bottom:10px"><h3>Add earnings document</h3><div class="form">
    <label>Company *</label><select class="in" id="eCo">${companies.map(c => `<option>${esc(c)}</option>`).join("")}</select>
    <label>Period *</label><div class="flex"><select class="in" id="eQ">${QTR.map(q => `<option>${q}</option>`).join("")}</select><select class="in" id="eFy">${[y + 1, y, y - 1, y - 2].map(v => `<option ${v === y ? "selected" : ""}>${v}</option>`).join("")}</select><span class="small muted">financial year</span></div>
    <label>Document type</label><select class="in" id="eType"><option>Transcript</option><option>Investor presentation</option><option>Earnings release</option></select>
    <label>Source URL</label><input class="in" id="eUrl" placeholder="https://investors.company.com/… (kept as the source link)">
    <label>Call / release date</label><input class="in" id="eDate" type="date">
    <label>Upload file</label><div><input type="file" id="eFile" accept=".txt,.pdf,.md,.html,.htm"><div class="small muted">.txt or .pdf (PDF text is extracted in the browser; needs internet the first time to load the PDF reader).</div></div>
    <label>…or paste text</label><textarea class="in" id="eText" style="min-height:140px" placeholder="Paste the transcript or release text. Speaker lines like “Jane Doe – CEO: …” are recognised."></textarea>
    <label></label><div class="flex"><button class="btn primary" id="eSave">Add &amp; analyse</button><span id="eMsg" class="small"></span></div></div></div>`;
}
async function pdfText(file) {
  await loadScript("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js");
  pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise; let out = "";
  for (let i = 1; i <= pdf.numPages; i++) { const c = await (await pdf.getPage(i)).getTextContent(); out += c.items.map(x => x.str + (x.hasEOL ? "\n" : " ")).join("") + "\n\n"; }
  return out;
}
async function addEarningsDoc(company, fy, q, doc) {
  const id = `EC-${company.replace(/\W+/g, "")}-${fy}-${q}`;
  const call = (await db.get("earnings", id)) || { id, company, fy: String(fy), q, docs: [], created: new Date().toISOString() };
  if (doc.url && call.docs.some(d => d.url === doc.url && d.type === doc.type)) call.docs = call.docs.filter(d => !(d.url === doc.url && d.type === doc.type));
  call.docs.push({ ...doc, addedAt: new Date().toISOString() }); call.updated = new Date().toISOString();
  await db.put("earnings", call); S.earnings = await db.all("earnings"); return call;
}
function bindEarningsForm() {
  $("#eSave").onclick = async () => {
    const msg = $("#eMsg"); let text = $("#eText").value.trim(); const file = $("#eFile").files[0];
    try { if (!text && file) { msg.textContent = "Reading file…"; text = /\.pdf$/i.test(file.name) ? await pdfText(file) : await file.text(); if (/\.html?$/i.test(file.name)) text = new DOMParser().parseFromString(text, "text/html").body.innerText; } }
    catch (e) { msg.innerHTML = `<span class="pill v-bad">Could not read the file</span> ${esc(e.message)}`; return; }
    if (text.length < 200) { msg.innerHTML = '<span class="pill v-bad">Add the document text (paste or upload)</span>'; return; }
    const call = await addEarningsDoc($("#eCo").value, $("#eFy").value, $("#eQ").value, { type: $("#eType").value, url: $("#eUrl").value.trim(), date: $("#eDate").value, text, title: file ? file.name : $("#eType").value, origin: file ? "File upload" : "Pasted text" });
    S.eAdd = false; efState().sel = call.id; rEarnings();
  };
}
async function useDetected(evId) {
  const e = S.events.find(x => x.id === evId); if (!e) return;
  const raw = S.rawList.find(r => r.id === e.sources[0].id) || {};
  const txt = (raw.text || "") + " " + e.headline;
  const m = txt.match(/\b(first|second|third|fourth)[- ]quarter(?:\s+(?:of\s+)?(?:fiscal\s+)?(20\d{2}))?/i) || txt.match(/\bQ([1-4])\s?(20\d{2})/i);
  const q = m ? (/^\d$/.test(m[1]) ? "Q" + m[1] : "Q" + (["first", "second", "third", "fourth"].indexOf(m[1].toLowerCase()) + 1)) : prompt("Which quarter? (Q1–Q4)", "Q3");
  const fy = (m && m[2]) || (e.published || "").slice(0, 4) || prompt("Financial year?", String(new Date().getFullYear()));
  if (!q || !fy) return;
  const call = await addEarningsDoc(e.companies[0] || prompt("Company?"), fy, q.toUpperCase(), { type: "Earnings release", url: e.sources[0].url, date: (e.published || "").slice(0, 10), text: raw.text || e.headline, title: e.headline, origin: "Collected from company newsroom" });
  efState().sel = call.id; rEarnings();
}

function callView(c, calls) {
  const prev = prevCall(calls, c), qoq = compareCalls(c, prev), A = c.a, f = efState();
  const st = A.statements.filter(s => (!f.relOnly || s.relevant) && (!f.type || s.type === f.type));
  const mgmt = A.statements.filter(s => !/Analyst/.test(s.type));
  const sec = (title, items, empty = "Not available in the documents.") => `<h4>${title}</h4>${items.length ? items.join("") : `<div class="small muted">${empty}</div>`}`;
  const byAsset = {}; mgmt.filter(s => s.assets.length).forEach(s => s.assets.forEach(a => (byAsset[a] = byAsset[a] || []).push(s)));
  const interp = [...qoq.filter(x => !/Reaffirmed|timing not comparable/.test(x.change)).map(x => `${x.asset} – ${x.milestone}: ${x.change.toLowerCase()} (${prev.q} ${prev.fy}: ${x.prev} → ${c.q} ${c.fy}: ${x.now}).`),
    ...uniq(A.statements.flatMap(s => s.competitors)).map(cp => `${cp} was referenced in this call – review the quoted context below.`)];
  return `<div class="card" style="margin-top:10px"><div class="flex"><h3 style="margin:0">${esc(c.company)} – ${c.q} ${c.fy}</h3><span class="right flex"><button class="btn sm" id="callPrint">Print / PDF</button><button class="btn sm" id="callXlsx">Export statements (Excel)</button></span></div>
    <div class="small muted">Documents: ${c.docs.map(d => d.url ? `<a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.title || d.type)}</a>` : esc(d.title || d.type)).join(" · ")} · ${A.statements.length} statements, ${A.statements.filter(s => s.relevant).length} relevant to your profiles${prev ? ` · compared with ${prev.q} ${prev.fy}` : " · no earlier quarter stored for comparison"}</div>
    <div class="grid two" style="margin-top:8px"><div>
      ${sec("1. Key developments (achieved – quoted)", mgmt.filter(s => s.type === "Achieved" && (s.relevant || s.topic !== "Other")).slice(0, 6).map(s => quote(s)))}
      ${sec("2. Asset-wise updates (quoted)", Object.entries(byAsset).map(([a, ss]) => `<div class="small" style="margin-top:6px"><b>${ent("asset", a)}</b></div>${ss.slice(0, 4).map(s => quote(s, " " + stTag(s.type))).join("")}`))}
      ${sec("3. Clinical milestones", A.milestones.map(m => `<div class="src small"><b>${esc(m.asset)}</b> · ${esc(m.milestone)} · ${stTag(m.type)} ${m.timing ? `· timing: <b>${esc(m.timing)}</b>` : "· timing not stated"}<div class="muted">“${esc(m.quote.slice(0, 260))}”</div></div>`))}
      ${sec("4. Regulatory updates (quoted)", mgmt.filter(s => s.topic === "Regulatory").slice(0, 6).map(s => quote(s, " " + stTag(s.type))))}
    </div><div>
      ${sec("5. Pipeline changes", [...A.discontinued.map(s => quote(s, ' <span class="pill v-bad">discontinuation / deprioritisation stated</span>')), ...mgmt.filter(s => s.topic === "Pipeline change" && !s.discontinued).slice(0, 5).map(s => quote(s, " " + stTag(s.type)))])}
      ${sec("6. Management commentary (quoted)", mgmt.filter(s => s.topic === "Strategy / guidance" || (s.type === "Guidance" && s.relevant)).slice(0, 6).map(s => quote(s, " " + stTag(s.type))))}
      <h4>7. Competitive implications</h4><div class="interp small"><b>Rule-based interpretation – not a management statement; verify before use.</b>${interp.length ? "<ul style='margin:4px 0 0;padding-left:18px'>" + interp.map(x => `<li>${esc(x)}</li>`).join("") + "</ul>" : "<div>No timeline changes or competitor references detected.</div>"}</div>
      ${sec("8. Source links", c.docs.map(d => `<div class="small">${esc(d.type)} · ${esc(d.origin || "")} ${d.date ? "· " + esc(d.date) : ""} · ${d.url ? `<a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.url)}</a>` : "no URL given"}</div>`))}
    </div></div>
    <h4>Quarter-on-quarter comparison ${prev ? `(${prev.q} ${prev.fy} → ${c.q} ${c.fy})` : ""}</h4>
    ${prev ? `<div class="tablewrap" style="max-height:300px"><table class="qtable"><tr><th>Asset</th><th>Milestone</th><th>${prev.q} ${prev.fy}</th><th>${c.q} ${c.fy}</th><th>Change (rule-based)</th></tr>${qoq.map(x => `<tr><td>${ent("asset", x.asset)}</td><td>${esc(x.milestone)}</td><td class="small">${esc(x.prev)}${x.prevQuote ? `<div class="muted">“${esc(x.prevQuote.slice(0, 160))}”</div>` : ""}</td><td class="small">${esc(x.now)}${x.quote ? `<div class="muted">“${esc(x.quote.slice(0, 160))}”</div>` : ""}</td><td class="small"><b>${esc(x.change)}</b></td></tr>`).join("") || '<tr><td colspan="5" class="muted small">No comparable milestones.</td></tr>'}</table></div>` : '<div class="small muted">Add the previous quarter for this company to see what changed.</div>'}
    ${companyMatrix(c.company, calls)}
    <h4>All statements</h4><div class="flex"><select class="in" id="stType">${opts(["Guidance", "Achieved", "Commentary", "Analyst question", "Analyst expectation"], f.type, "All statement types")}</select><label class="small"><input type="checkbox" id="stRel" ${f.relOnly ? "checked" : ""}> only statements relevant to my profiles</label></div>
    <div class="tablewrap" style="max-height:380px;margin-top:6px"><table class="qtable"><tr><th>Type</th><th>Topic</th><th>Statement (quoted)</th><th>Speaker</th><th>Assets</th><th>Competitor refs</th><th>Timing</th></tr>
    ${st.slice(0, 300).map(s => `<tr><td>${stTag(s.type)}</td><td class="small">${esc(s.topic)}</td><td class="small">“${esc(s.text)}”</td><td class="small">${esc(s.speaker || "—")}</td><td class="small">${s.assets.map(a => ent("asset", a)).join(", ") || esc(s.codes.join(", "))}</td><td class="small">${esc(s.competitors.join(", "))}</td><td class="small">${esc(s.timing)}</td></tr>`).join("") || '<tr><td colspan="7" class="muted small">No statements match.</td></tr>'}</table></div></div>`;
}
function companyMatrix(company, calls) {
  const cc = calls.filter(c => c.company === company).sort((a, b) => qIndex(a.fy, a.q) - qIndex(b.fy, b.q));
  if (cc.length < 2) return "";
  const keys = uniq(cc.flatMap(c => c.a.milestones.map(m => `${m.asset}|${m.milestone}`)));
  return `<h4>${esc(company)} – milestone timeline across quarters</h4><div class="tablewrap" style="max-height:300px"><table class="qtable"><tr><th>Asset · milestone</th>${cc.map(c => `<th>${c.q} ${c.fy}</th>`).join("")}</tr>
    ${keys.map(k => `<tr><td class="small"><b>${esc(k.split("|")[0])}</b> · ${esc(k.split("|")[1])}</td>${cc.map(c => { const m = c.a.milestones.find(x => `${x.asset}|${x.milestone}` === k); return `<td class="small">${m ? `${stTag(m.type)} ${esc(m.timing || "")}` : '<span class="muted">not mentioned</span>'}</td>`; }).join("")}</tr>`).join("")}</table></div>`;
}
function bindCallView(c, calls) {
  $("#stType").onchange = e => { S.ef.type = e.target.value; rEarnings(); };
  $("#stRel").onchange = e => { S.ef.relOnly = e.target.checked; rEarnings(); };
  $("#callPrint").onclick = () => window.print();
  $("#callXlsx").onclick = async () => {
    const rows = c.a.statements.map(s => [c.company, `${c.q} ${c.fy}`, s.type, s.topic, s.text, s.speaker, s.assets.join("; "), s.competitors.join("; "), s.timing, s.doc.type, s.doc.url || ""]);
    const head = ["Company", "Period", "Statement type", "Topic", "Statement (quoted)", "Speaker", "Assets", "Competitor references", "Timing", "Document", "Source URL"];
    try { await loadScript("https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ...rows]), "Statements"); XLSX.writeFile(wb, `${c.id}.xlsx`); }
    catch { const cell = v => `"${String(v ?? "").replace(/"/g, '""')}"`; download(`${c.id}.csv`, "﻿" + [head, ...rows].map(r => r.map(cell).join(",")).join("\r\n"), "text/csv"); }
  };
}

/* consolidated quarterly report across companies (used by Reports) */
function quarterlyEarningsReport(fy, q) {
  const calls = earningsCalls().filter(c => c.fy === String(fy) && c.q === q);
  if (!calls.length) return `<p class="small muted">No earnings calls stored for ${q} ${fy}.</p>`;
  return calls.map(c => { const prev = prevCall(earningsCalls(), c), qoq = compareCalls(c, prev).filter(x => !/Reaffirmed|not comparable/.test(x.change));
    return `<h3 style="font-size:14px;margin:14px 0 4px">${esc(c.company)} – ${q} ${fy}</h3>
      ${c.a.statements.filter(s => s.relevant && !/Analyst/.test(s.type)).slice(0, 6).map(s => `<div style="font-size:12px;margin:3px 0">[${s.type}] “${esc(s.text)}”</div>`).join("") || '<div style="font-size:12px;color:#5b6b80">No profile-relevant statements.</div>'}
      ${qoq.length ? `<div style="font-size:12px;margin-top:4px"><i>Changes vs previous quarter (rule-based):</i> ${qoq.map(x => `${esc(x.asset)} ${esc(x.milestone)}: ${esc(x.change)}`).join("; ")}</div>` : ""}
      <div style="font-size:11px;color:#5b6b80">Sources: ${c.docs.map(d => d.url ? `<a href="${esc(d.url)}">${esc(d.type)}</a>` : esc(d.type)).join(", ")}</div>`; }).join("");
}
