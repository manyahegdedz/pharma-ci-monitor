/* =====================================================================
   INDICATION MONITORING ADDITIONS (20 Nov 2026)
   - profile lifecycle: Draft → Active ⇄ Paused → Archived (restore possible)
   - guided 7-step profile wizard (stepper, Back / Next)
   - visual Boolean query builder (+ advanced expression mode, title-only scope)
   - test search before activation, keyword quality, keyword suggestions
   - review & activate step, configuration change history
   - article actions: save, mark reviewed, share; "Why is this relevant?"
   - cross-indication tags, in-app notifications (🔔)
   Everything runs in the browser on data already collected; nothing here
   sends data anywhere.
   ===================================================================== */

/* one consistent line-icon set used instead of emoji (stroke = currentColor) */
const _ic = (d, extra = "") => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" ${extra}>${d}</svg>`;
const IC = {
  bell: _ic('<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>'),
  play: _ic('<path d="M8 5.5v13l10-6.5z"/>'),
  refresh: _ic('<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/>'),
  star: _ic('<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.8z"/>'),
  starFill: _ic('<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.8z" fill="currentColor"/>'),
  bookmark: _ic('<path d="M7 4h10v16l-5-3.5L7 20z"/>'),
  trash: _ic('<path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13"/>'),
  comment: _ic('<path d="M5 5h14v10H10l-5 4z"/>'),
  bulb: _ic('<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>'),
  check: _ic('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  x: _ic('<path d="M6 6l12 12M18 6L6 18"/>'),
  warn: _ic('<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.5v.01"/>'),
  mail: _ic('<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="M4 7l8 6 8-6"/>'),
  copy: _ic('<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/>'),
  ext: _ic('<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'),
  info: _ic('<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.01"/>'),
  up: _ic('<path d="M7 10.5V20H4.5v-9.5zM7 11l4-7c1.4 0 2.3 1 2 2.4L12.5 10H18a2 2 0 0 1 2 2.3l-1.2 6A2 2 0 0 1 16.8 20H7"/>'),
  more: _ic('<circle cx="5.5" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="18.5" cy="12" r="1.2" fill="currentColor"/>'),
  globe: _ic('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 3.6 5.3 3.6 8.5s-1.1 5.9-3.6 8.5c-2.5-2.6-3.6-5.3-3.6-8.5s1.1-5.9 3.6-8.5z"/>'),
  down: _ic('<path d="M7 13.5V4H4.5v9.5zM7 13l4 7c1.4 0 2.3-1 2-2.4L12.5 14H18a2 2 0 0 0 2-2.3l-1.2-6A2 2 0 0 0 16.8 4H7"/>')
};
const okIcon = ok => ok === true ? `<span class="okc ok">${IC.check}</span>` : ok === false ? `<span class="okc bad">${IC.x}</span>` : `<span class="okc warn">${IC.warn}</span>`;

/* ---------------- profile lifecycle ---------------- */
const profStatus = p => p.active && !p.archived && !p.draft ? "Active" : "Paused";   // only two statuses are shown
const STATUS_CLS = { Active: "v-ok", Paused: "v-warn", Draft: "v-info", Archived: "n-prev" };
const statusPill = p => `<span class="pill ${STATUS_CLS[profStatus(p)]}">${profStatus(p)}</span>`;
const liveProfiles = () => S.profiles.filter(p => !p.archived);

/* ---------------- Boolean query builder ---------------- */
const QB_MODES = [["any", "Includes any of"], ["all", "Includes all of"], ["none", "Excludes"]];
const qbTerm = t => /[\s()"]/.test(t) || /^(and|or|not)$/i.test(t) ? `"${String(t).replace(/"/g, "")}"` : t;
const newCombination = () => ({ name: "", query: "", enabled: true, mode: "builder",
  builder: { join: "and", groups: [{ mode: "any", scope: "full", terms: [] }, { mode: "any", scope: "full", terms: [] }, { mode: "none", scope: "full", terms: [] }] } });
function builderQuery(b) {
  const gs = ((b.builder || {}).groups || []).filter(g => (g.terms || []).length);
  const part = (g, op) => { const inner = g.terms.map(qbTerm).join(op); return g.scope === "title" ? `title:(${inner})` : `(${inner})`; };
  const inc = gs.filter(g => g.mode !== "none").map(g => part(g, g.mode === "all" ? " AND " : " OR "));
  const exc = gs.filter(g => g.mode === "none").map(g => part(g, " OR "));
  let q = inc.length > 1 && b.builder.join === "or" ? `(${inc.join(" OR ")})` : inc.join(" AND ");
  exc.forEach(x => (q += (q ? " " : "") + "NOT " + x));
  return q;
}
function builderIssues(b) {
  const gs = (b.builder || {}).groups || [], out = [];
  if (!gs.some(g => g.mode !== "none" && (g.terms || []).length)) out.push("add at least one “includes” condition with terms");
  gs.forEach((g, i) => { if (!(g.terms || []).length) out.push(`condition ${i + 1} is empty (ignored)`); });
  return out;
}
function readableQuery(b) {
  if (b.mode !== "builder") return "";
  const gs = (b.builder.groups || []).filter(g => (g.terms || []).length);
  const where = g => g.scope === "title" ? "the headline" : "the headline or text";
  const list = g => g.terms.map(t => `“${t}”`).join(g.mode === "all" ? " and " : " or ");
  const inc = gs.filter(g => g.mode !== "none").map(g => `${where(g)} mentions ${g.mode === "all" ? "all of " : ""}${list(g)}`);
  const exc = gs.filter(g => g.mode === "none").map(g => `${where(g)} mentions ${list(g)}`);
  if (!inc.length) return "";
  return `An article matches when ${inc.join(b.builder.join === "or" ? ", OR " : ", AND ")}${exc.length ? ` – unless ${exc.join(", or ")}` : ""}.`;
}
function syncBuilders(p) { (p.keywords.boolean || []).forEach(b => { if (b.mode === "builder") b.query = builderQuery(b); }); }
function comboStatus(b) {
  if (!b.query) return { ok: false, msg: b.mode === "builder" ? builderIssues(b)[0] || "empty" : "empty" };
  const err = validateBoolean(b.query); if (err) return { ok: false, msg: err };
  const warn = b.mode === "builder" ? builderIssues(b).filter(x => !/ignored/.test(x)) : [];
  return warn.length ? { ok: false, msg: warn[0] } : { ok: true, msg: "valid" };
}

function searchConditionsSection(p) {
  syncBuilders(p);
  const combos = p.keywords.boolean.map((b, i) => {
    const st = comboStatus(b), base = `keywords.boolean.${i}`;
    const head = `<div class="flex"><input type="checkbox" data-bindchk="${base}.enabled" ${b.enabled !== false ? "checked" : ""} title="Use this condition">
      ${inp(`${base}.name`, "Name, e.g. SCLC readouts", "220px")}
      <span class="seg"><button class="${b.mode === "builder" ? "on" : ""}" data-qbmode="${i}|builder">Visual builder</button><button class="${b.mode !== "builder" ? "on" : ""}" data-qbmode="${i}|advanced">Advanced expression</button></span>
      <span class="pill ${st.ok ? "v-ok" : "v-bad"}">${esc(st.msg)}</span><button class="btn sm danger right" data-rm="keywords.boolean|${i}">Remove</button></div>`;
    const body = b.mode === "builder" ? `
      ${b.builder.groups.filter(g => g.mode !== "none").length > 1 ? `<div class="small" style="margin:8px 0 4px">Article must match <select class="in" data-qbjoin="${i}"><option value="and" ${b.builder.join !== "or" ? "selected" : ""}>all</option><option value="or" ${b.builder.join === "or" ? "selected" : ""}>any</option></select> of the “includes” conditions.</div>` : ""}
      ${b.builder.groups.map((g, j) => `<div class="qbrow ${g.mode === "none" ? "neg" : ""}">
        <select class="in" data-qbg="${i}|${j}|mode">${QB_MODES.map(([k, l]) => `<option value="${k}" ${g.mode === k ? "selected" : ""}>${l}</option>`).join("")}</select>
        <select class="in" data-qbg="${i}|${j}|scope"><option value="full" ${g.scope !== "title" ? "selected" : ""}>headline or text</option><option value="title" ${g.scope === "title" ? "selected" : ""}>headline only</option></select>
        <div style="flex:1;min-width:220px">${chips(`${base}.builder.groups.${j}.terms`, "type a term or exact phrase + Enter")}</div>
        <button class="btn sm danger" data-qbdel="${i}|${j}" title="Remove condition">×</button></div>`).join("")}
      <div class="flex" style="margin-top:4px"><button class="btn sm" data-qbadd="${i}|any">+ Include condition</button><button class="btn sm" data-qbadd="${i}|none">+ Exclude condition</button></div>`
      : `<textarea class="in" data-bind="${base}.query" style="margin-top:8px;min-height:48px;font-family:Consolas,monospace" placeholder='("small cell lung cancer" OR SCLC OR ES-SCLC) AND (readout OR topline OR approval) NOT (NSCLC OR "non-small cell lung cancer")'>${esc(b.query)}</textarea>
        <div class="small muted">AND, OR, NOT and ( ) can be nested to any depth. "Quotes" = exact phrase. <code>title:term</code> or <code>title:( … )</code> = headline only. Matching ignores upper/lower case.</div>`;
    const prev = `<div class="qbprev">${readableQuery(b) ? `<div>${esc(readableQuery(b))}</div>` : ""}<code>${esc(b.query || "—")}</code></div>`;
    return `<div class="card qb">${head}${body}${prev}</div>`;
  }).join("");
  return `<p class="small muted" style="margin-top:0">Optional. A condition lets an article qualify through a combination of terms – for example an indication term <b>and</b> an event term, <b>but not</b> a confusable indication.
    Keywords from step 2 keep working on their own; leave this empty if they are enough.</p>${combos || '<div class="small muted">No search conditions yet.</div>'}
    <div class="flex" style="margin-top:8px"><button class="btn sm primary" id="qbNew">+ New search condition</button>${p.keywords.boolean.length ? "" : `<button class="btn sm" id="qbExample">Start from an example</button>`}</div>`;
}
function bindSearchConditions(p, redraw) {
  const B = i => p.keywords.boolean[+i];
  $$("[data-qbmode]").forEach(b => b.onclick = () => { const [i, m] = b.dataset.qbmode.split("|"), c = B(i);
    if (m === "builder" && c.mode !== "builder") { if (c.query && !confirm("Switching to the visual builder replaces this expression with the builder's conditions. Continue?")) return; c.builder = c.builder || newCombination().builder; }
    c.mode = m; redraw(); });
  $$("[data-qbjoin]").forEach(s => s.onchange = () => { B(s.dataset.qbjoin).builder.join = s.value; redraw(); });
  $$("[data-qbg]").forEach(s => s.onchange = () => { const [i, j, k] = s.dataset.qbg.split("|"); B(i).builder.groups[+j][k] = s.value; redraw(); });
  $$("[data-qbdel]").forEach(b => b.onclick = () => { const [i, j] = b.dataset.qbdel.split("|"); B(i).builder.groups.splice(+j, 1); redraw(); });
  $$("[data-qbadd]").forEach(b => b.onclick = () => { const [i, m] = b.dataset.qbadd.split("|"); B(i).builder.groups.push({ mode: m, scope: "full", terms: [] }); redraw(); });
  $("#qbNew") && ($("#qbNew").onclick = () => { p.keywords.boolean.push(newCombination()); redraw(); });
  $("#qbExample") && ($("#qbExample").onclick = () => {
    const ind = [...p.indications.map(i => i.name), ...kwTerms(p, "primary", "synonym")].filter(Boolean).slice(0, 4);
    const c = newCombination(); c.name = "Indication + key events";
    c.builder.groups = [{ mode: "any", scope: "full", terms: ind.length ? ind : ["small cell lung cancer", "SCLC"] }, { mode: "any", scope: "full", terms: ["readout", "topline", "approval", "Phase 3"] }, { mode: "none", scope: "full", terms: kwTerms(p, "exclusion").slice(0, 4) }];
    p.keywords.boolean.push(c); redraw(); });
}

/* ---------------- test search ---------------- */
function hlText(text, terms) {
  const t = String(text || ""), ts = [...new Set(terms.filter(x => x && x.length > 1))].sort((a, b) => b.length - a.length);
  if (!ts.length) return esc(t);
  const rx = new RegExp(`(${ts.map(x => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return t.split(rx).map((s, i) => i % 2 ? `<mark>${esc(s)}</mark>` : esc(s)).join("");
}
const tsTokSet = s => new Set(String(s || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(w => w.length > 3));
const tsJacc = (a, b) => { let n = 0; a.forEach(w => b.has(w) && n++); return n / Math.max(1, a.size + b.size - n); };
function runTestSearch(p) {
  syncBuilders(p);
  const pv = profileView(p, S.profiles), raws = S.rawList || [];
  const res = raws.map(r => ({ r, x: extract(r, pv) }));
  const hit = res.filter(o => (o.x.matched || []).some(m => m.group !== "exclusion"));
  const rel = res.filter(o => o.x.relevance === "Relevant"), men = res.filter(o => o.x.relevance === "Mention only");
  const irr = hit.filter(o => !["Relevant", "Mention only"].includes(o.x.relevance));
  // potential duplicates: relevant items whose headlines share most of their words
  const groups = []; rel.forEach(o => { const ts = tsTokSet(o.x.title || o.r.title); const g = groups.find(g => tsJacc(g.ts, ts) >= 0.6); if (g) g.items.push(o); else groups.push({ ts, items: [o] }); });
  const dupGroups = groups.filter(g => g.items.length > 1);
  const bySrc = {}; rel.forEach(o => { const s = o.r.sourceName || "Unknown"; bySrc[s] = (bySrc[s] || 0) + 1; });
  // keyword quality: how many stored articles each term touches, and how many of those end up relevant
  const fullOf = o => `${o.x.title || o.r.title || ""} . ${o.r.text || ""}`;
  const kwq = (p.kw || []).filter(k => k.enabled && k.term).map(k => { const m = res.filter(o => hasTerm(fullOf(o), k.term)); return { term: k.term, group: k.group, n: m.length, rel: m.filter(o => o.x.relevance === "Relevant").length }; });
  (p.keywords.boolean || []).filter(b => b.enabled !== false && b.query && !validateBoolean(b.query)).forEach(b => {
    const fn = parseBoolean(b.query), m = res.filter(o => fn({ t: o.x.title || o.r.title || "", f: fullOf(o) }));
    kwq.push({ term: b.name || "(unnamed condition)", group: "condition", n: m.length, rel: m.filter(o => o.x.relevance === "Relevant").length }); });
  const oldest = raws.map(r => r.published || r.fetched).filter(Boolean).sort()[0];
  S.edTest = { pid: p.id, at: new Date().toISOString(), total: raws.length, hit: hit.length, rel, men, irr, exc: res.filter(o => o.x.excludedBy && o.x.relevance === "Irrelevant"), dupGroups, bySrc, kwq, oldest, view: S.edTest && S.edTest.pid === p.id ? S.edTest.view : "rel" };
}
function coverageNotes(p) {
  const col = (S.collector || {}).sources || {}, notes = [];
  const enabled = p.sources.filter(s => s.enabled);
  const bad = enabled.filter(s => col[s.id] && col[s.id].status !== "OK"), never = enabled.filter(s => !col[s.id]);
  if (bad.length) notes.push(`${bad.length} source(s) could not be read on the last collector run: ${bad.slice(0, 6).map(s => `${s.name} (${col[s.id].status})`).join(", ")}${bad.length > 6 ? " …" : ""}. Their articles are missing.`);
  if (never.length) notes.push(`${never.length} source(s) have not been collected yet (new or changed): ${never.slice(0, 5).map(s => s.name).join(", ")}${never.length > 5 ? " …" : ""}. Save the profile, save the collector configuration and run the collector.`);
  const offApi = API_SOURCES.filter(a => !p.apiSources[a.key]); if (offApi.length) notes.push(`Switched off: ${offApi.map(a => a.name).join(", ")}.`);
  notes.push("The test searches articles already stored on this PC (collected for all profiles). New keywords reach Google News, PubMed and ClinicalTrials.gov only after the profile is saved and collection runs.");
  notes.push("Earnings call transcripts have no free source; they are added manually under Company & Asset Intelligence › Earnings Calls.");
  return notes;
}
function testSection(p) {
  const T = S.edTest && S.edTest.pid === p.id ? S.edTest : null;
  if (!T) return `<p class="small muted" style="margin-top:0">Runs your current, unsaved keywords and conditions against the articles already collected, so you can check relevance before activating. Nothing is saved or activated by testing.</p>
    <button class="btn primary" id="tsRun">${IC.play} Run test search</button>`;
  const rv = S.tsReview || {}, view = T.view;
  const list = view === "rel" ? T.rel : view === "men" ? T.men : T.irr;
  const kpi = (v, l, k) => `<div class="card kpi ${k && view === k ? "sel" : ""}" ${k ? `data-tsview="${k}" style="cursor:pointer"` : ""}><div class="v">${v}</div><div class="l">${l}</div></div>`;
  const reviewed = Object.values(rv).filter(x => x.pid === p.id), good = reviewed.filter(x => x.v === "rel").length;
  const noisy = T.kwq.filter(q => ["primary", "synonym", "asset", "condition"].includes(q.group) && q.n >= 5 && q.rel / q.n < 0.3);
  const unused = T.kwq.filter(q => q.n === 0 && q.group !== "exclusion");
  const rows = list.slice(0, 40).map(o => { const terms = (o.x.matched || []).map(m => m.term); const r = rv[o.r.id];
    return `<div class="tsrow"><div class="tsh">${hlText(o.x.title || o.r.title, terms)}</div>
      <div class="small muted">${esc(o.r.sourceName || "")} · ${o.r.published ? fmtIST(o.r.published, true) : "date not reported"} · ${esc(relLabel(o.x.relevance))}${o.x.excludedBy ? ` · <span style="color:var(--high)">excluded by “${esc(o.x.excludedBy)}”</span>` : ""}
      ${o.r.url ? ` · <a href="${esc(o.r.url)}" target="_blank" rel="noopener">open ↗</a>` : ""}</div>
      <div class="small">Matched: ${(o.x.matched || []).slice(0, 6).map(m => `<span class="tag">${esc(m.term)}</span>`).join("") || "—"}
      <span class="right"><button class="btn sm ${r && r.v === "rel" ? "primary" : ""}" data-tsrv="${esc(o.r.id)}|rel">${IC.check} Relevant</button><button class="btn sm ${r && r.v === "irr" ? "primary" : ""}" data-tsrv="${esc(o.r.id)}|irr">${IC.x} Not relevant</button></span></div></div>`; }).join("");
  return `<div class="flex" style="margin-bottom:8px"><span class="small muted">Tested ${fmtIST(T.at)} on ${T.total} stored articles${T.oldest ? ` (since ${fmtIST(T.oldest, true)})` : ""} – unsaved settings included.</span><button class="btn sm right" id="tsRun">${IC.refresh} Run again</button></div>
    <div class="grid kpis">${kpi(T.hit, "Matched a keyword")}${kpi(T.rel.length, "Relevant", "rel")}${kpi(T.men.length, "Passing mention", "men")}${kpi(T.irr.length, "Irrelevant / excluded", "irr")}${kpi(T.dupGroups.reduce((s, g) => s + g.items.length - 1, 0), "Potential duplicates")}${kpi(Object.keys(T.bySrc).length, "Sources represented")}</div>
    <div class="grid two" style="margin-top:10px">
      <div><h4 class="tsh4">Results – ${view === "rel" ? "relevant" : view === "men" ? "passing mention" : "irrelevant / excluded"} (${list.length}${list.length > 40 ? ", first 40" : ""})</h4>
        ${reviewed.length ? `<div class="small" style="margin-bottom:6px">Your review: ${good} of ${reviewed.length} marked relevant (${Math.round(100 * good / reviewed.length)}% precision).</div>` : '<div class="small muted" style="margin-bottom:6px">Mark a few results to check precision. Matching terms are highlighted.</div>'}
        <div class="tslist">${rows || '<div class="small muted">None.</div>'}</div></div>
      <div><h4 class="tsh4">Keyword quality</h4>
        ${noisy.length ? noisy.map(q => `<div class="banner" style="margin-bottom:6px"><b>${esc(q.term)}</b> (${esc(KW_LABEL[q.group] || q.group)}) touches ${q.n} articles but only ${q.rel} end up relevant. Consider requiring an indication term with it (step 3), adding an exclusion, or moving it to Secondary.</div>`).join("") : '<div class="small">No noisy keywords found.</div>'}
        <div class="tablewrap" style="max-height:240px;margin-top:6px"><table class="qtable"><tr><th>Term / condition</th><th>Group</th><th>Articles</th><th>Relevant</th></tr>
        ${T.kwq.sort((a, b) => b.n - a.n).map(q => `<tr><td>${esc(q.term)}</td><td class="small">${esc(KW_LABEL[q.group] || q.group)}</td><td>${q.n}</td><td>${q.rel}</td></tr>`).join("")}</table></div>
        ${unused.length ? `<div class="small muted" style="margin-top:4px">No matches yet: ${unused.slice(0, 12).map(q => esc(q.term)).join(", ")} – check the spelling, or the term may simply be rare.</div>` : ""}
        <h4 class="tsh4">Sources represented (relevant)</h4><div class="small">${Object.entries(T.bySrc).sort((a, b) => b[1] - a[1]).map(([s, n]) => `${esc(s)} <b>${n}</b>`).join(" · ") || "—"}</div>
        <h4 class="tsh4">Search coverage limitations</h4>${coverageNotes(p).map(n => `<div class="small" style="margin-bottom:4px">• ${esc(n)}</div>`).join("")}
      </div></div>`;
}
function bindTest(p, redraw) {
  $("#tsRun") && ($("#tsRun").onclick = () => { runTestSearch(p); redraw(); });
  $$("[data-tsview]").forEach(k => k.onclick = () => { S.edTest.view = k.dataset.tsview; redraw(); });
  $$("[data-tsrv]").forEach(b => b.onclick = () => { const [id, v] = b.dataset.tsrv.split("|"); S.tsReview = S.tsReview || {}; S.tsReview[id] = S.tsReview[id] && S.tsReview[id].v === v ? undefined : { v, pid: p.id }; if (!S.tsReview[id]) delete S.tsReview[id]; redraw(); });
}

/* ---------------- keyword suggestions (never applied without a click) ---------------- */
const TERMINOLOGY = [
  [/(?<!non[\s-]?)small[\s-]?cell lung|^sclc$/i, { synonym: ["SCLC", "small-cell lung cancer", "small cell lung carcinoma", "ES-SCLC", "LS-SCLC", "extensive-stage small cell lung cancer", "limited-stage small cell lung cancer"], exclusion: ["NSCLC", "non-small cell lung cancer", "non-small-cell lung cancer"] }],
  [/non[\s-]?small|nsclc/i, { synonym: ["NSCLC", "non-small cell lung cancer", "non-small-cell lung carcinoma", "lung adenocarcinoma", "squamous NSCLC", "EGFR-mutant NSCLC", "ALK-positive NSCLC"], exclusion: ["small cell lung cancer", "SCLC", "mesothelioma"] }],
  [/renal|kidney|\brcc\b/i, { synonym: ["RCC", "renal cell carcinoma", "kidney cancer", "clear cell renal cell carcinoma", "ccRCC", "advanced renal cell carcinoma", "metastatic renal cell carcinoma"], exclusion: ["urothelial", "bladder cancer"] }],
  [/pancrea|pdac/i, { synonym: ["PDAC", "pancreatic ductal adenocarcinoma", "pancreatic cancer", "pancreatic adenocarcinoma", "metastatic pancreatic cancer", "mPDAC"], exclusion: ["pancreatic neuroendocrine", "pNET", "pancreatitis"] }],
  [/myeloma|\bmm\b/i, { synonym: ["multiple myeloma", "myeloma", "RRMM", "relapsed/refractory multiple myeloma", "NDMM", "newly diagnosed multiple myeloma", "plasma cell myeloma"], exclusion: ["myelodysplastic", "myelofibrosis"] }],
  [/breast/i, { synonym: ["breast cancer", "metastatic breast cancer", "early breast cancer", "HR+/HER2- breast cancer", "HER2-positive breast cancer", "HER2-low breast cancer", "triple-negative breast cancer", "TNBC"], exclusion: [] }]
];
const EVENT_TERMS = {
  clinical: ["Phase 3", "Phase III", "Phase 2", "topline", "primary endpoint", "overall survival", "progression-free survival", "first patient dosed", "enrollment", "pivotal"],
  regulatory: ["FDA approval", "approves", "BLA", "NDA", "MAA", "CHMP", "priority review", "breakthrough therapy", "complete response letter", "PDUFA"],
  bd: ["license agreement", "licensing", "collaboration", "acquisition", "acquire", "merger", "co-development", "upfront payment", "milestone payments"]
};
function keywordSuggestions(p) {
  const have = new Set([...(p.kw || []).map(k => k.term.toLowerCase()), ...p.indications.flatMap(i => [i.name, ...(i.synonyms || [])]).filter(Boolean).map(x => x.toLowerCase()),
    ...p.assets.flatMap(a => assetNames(a)).map(x => x.toLowerCase()), ...p.companies.flatMap(c => companyNames(c)).map(x => x.toLowerCase())]);
  const out = [], add = (term, group, why) => { if (term && !have.has(term.toLowerCase()) && !out.some(o => o.term.toLowerCase() === term.toLowerCase())) out.push({ term, group, why }); };
  const names = p.indications.map(i => i.name).filter(Boolean).join(" ");
  TERMINOLOGY.filter(([rx]) => rx.test(names)).forEach(([, t]) => { t.synonym.forEach(x => add(x, "synonym", "standard terminology for this indication")); t.exclusion.forEach(x => add(x, "exclusion", "often confused with this indication")); });
  Object.entries(EVENT_TERMS).forEach(([g, terms]) => { if (!kwTerms(p, g).length) terms.forEach(x => add(x, g, `common ${KW_LABEL[g].toLowerCase()} – the group is empty`)); });
  // drug codes / INNs and companies seen in this profile's relevant articles but not configured yet
  const T = S.edTest && S.edTest.pid === p.id ? S.edTest.rel : (S.events || []).filter(e => e.profileId === p.id && e.relevance === "Relevant").map(e => ({ x: { title: e.headline }, r: { text: e.text || "", company: e.companies[0] } }));
  const cnt = {}, cos = {};
  T.forEach(o => { const txt = `${o.x.title || ""} ${o.r.text || ""}`;
    new Set([...(txt.match(/\b[A-Z]{2,5}-?\d{3,6}[A-Z]?\b/g) || []), ...(txt.match(/\b[a-z]{3,}(?:mab|tinib|ciclib|parib|lisib|rafenib|tecan|vedotin|deruxtecan|leucel|tamab|limab)\b/gi) || [])]).forEach(w => (cnt[w] = (cnt[w] || 0) + 1));
    if (o.r.company) cos[o.r.company] = (cos[o.r.company] || 0) + 1; });
  Object.entries(cnt).filter(([w, n]) => n >= 2 && !/^(NCT|PMID|ISSN|COVID|ASCO|ESMO|WCLC)/i.test(w)).sort((a, b) => b[1] - a[1]).slice(0, 12).forEach(([w, n]) => add(w, "asset", `drug name or code in ${n} relevant articles`));
  Object.entries(cos).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 8).forEach(([c, n]) => add(c, "company", `company behind ${n} relevant articles`));
  return out;
}
function suggestionsBox(p) {
  if (!S.kwSuggestOpen) return `<button class="btn sm" id="kwSuggest">${IC.bulb} Suggest keywords</button>`;
  const sug = keywordSuggestions(p);
  return `<div class="card" style="background:#fffdf5;border-color:#f0d58a"><div class="flex"><b class="small">${IC.bulb} Suggestions</b><span class="small muted">Nothing is added until you click “Add”. Added keywords are saved only when you save the profile.</span><button class="btn sm right" id="kwSuggestClose">Close</button></div>
    ${sug.length ? `<table class="qtable" style="margin-top:6px"><tr><th>Term</th><th>Add to group</th><th>Why suggested</th><th></th></tr>${sug.map((s, i) => `<tr><td>${esc(s.term)}</td><td class="small">${esc(KW_LABEL[s.group] || s.group)}</td><td class="small muted">${esc(s.why)}</td><td><button class="btn sm" data-sugadd="${i}">Add</button></td></tr>`).join("")}</table>
      <button class="btn sm" id="kwSugAll" style="margin-top:6px">Add all ${sug.length}</button>` : '<div class="small muted">No new suggestions – run the test search (step 5) to find drug codes and companies in matching articles.</div>'}</div>`;
}
function bindSuggestions(p, redraw) {
  $("#kwSuggest") && ($("#kwSuggest").onclick = () => { S.kwSuggestOpen = true; redraw(); });
  $("#kwSuggestClose") && ($("#kwSuggestClose").onclick = () => { S.kwSuggestOpen = false; redraw(); });
  const sug = S.kwSuggestOpen ? keywordSuggestions(p) : [];
  $$("[data-sugadd]").forEach(b => b.onclick = () => { const s = sug[+b.dataset.sugadd]; p.kw.push(newKw(s.term, s.group)); redraw(); });
  $("#kwSugAll") && ($("#kwSugAll").onclick = () => { sug.forEach(s => p.kw.push(newKw(s.term, s.group))); redraw(); });
}

/* ---------------- review & activate, change history ---------------- */
function reviewSection(p) {
  const g = p.kind === "global", T = S.edTest && S.edTest.pid === p.id ? S.edTest : null;
  const col = (S.collector || {}).sources || {}, en = p.sources.filter(s => s.enabled), blocked = en.filter(s => col[s.id] && col[s.id].status !== "OK");
  const defines = kwTerms(p, "primary", "synonym").length + p.indications.filter(i => i.name).length + p.keywords.boolean.filter(b => b.enabled !== false && b.query).length + p.assets.filter(a => a.focus).length;
  const bad = p.keywords.boolean.filter(b => b.query && validateBoolean(b.query));
  const byG = KW_GROUPS.map(([k, l]) => [l, (p.kw || []).filter(x => x.enabled && x.group === k).length]).filter(x => x[1]);
  const row = (ok, title, detail, step) => `<tr><td>${okIcon(ok)}</td><td><b>${title}</b><div class="small muted">${detail}</div></td><td>${step != null ? `<button class="btn sm" data-gostep="${step}">Edit</button>` : ""}</td></tr>`;
  const st = profStatus(p);
  const actions = p.archived ? `<button class="btn primary" id="rvRestore">Restore profile (as paused)</button>`
    : p.active ? `<button class="btn" id="rvPause">Save &amp; pause monitoring</button><button class="btn primary" id="rvSave">Save changes</button>`
    : `<button class="btn" id="rvDraft">${p.draft || p.isNew ? "Save as draft" : "Save (keep paused)"}</button><button class="btn primary" id="rvActivate">${IC.check} Save &amp; activate monitoring</button>`;
  return `<table class="qtable"><tr><th></th><th>Check</th><th></th></tr>
    ${row(!!p.name.trim() && (g || p.indications.some(i => i.name.trim())), "Basic information", `${esc(p.name || "no name")} · ${esc(p.indications.map(i => i.name).filter(Boolean).join(", ") || "no indication")}`, 0)}
    ${row((p.search || generateSearch(p)) && !validateBoolean(p.search || generateSearch(p)) ? true : g ? null : false, "Search", `<code>${esc((p.search || generateSearch(p) || "not set").slice(0, 160))}</code> · ${p.assets.length} drug(s) · ${p.companies.length} compan${p.companies.length === 1 ? "y" : "ies"}`, 1)}
    ${row(en.length ? (blocked.length ? null : true) : g ? null : false, "Sources", `${en.length} website/RSS source(s) on · APIs: ${API_SOURCES.filter(a => p.apiSources[a.key]).map(a => a.name).join(", ") || "none"}`, 2)}
    ${row(peopleOf(p).length ? true : null, "Email alerts", peopleOf(p).length ? `${peopleOf(p).length} recipient(s) – High emailed at once, Medium daily, Low weekly` : "no recipients yet", 3)}
    </table>
    <div class="flex" style="margin-top:12px"><span>Current status: ${statusPill(p)}</span><span class="small muted">${st === "Draft" || p.isNew ? "Drafts are saved but not collected, alerted or shown in the scope list until activated." : ""}</span><span class="right flex">${actions}</span></div>
    ${(p.history || []).length ? `<h4 class="tsh4">Configuration history</h4><div class="tablewrap" style="max-height:220px"><table class="qtable"><tr><th>When</th><th>What changed</th></tr>${p.history.slice().reverse().slice(0, 25).map(h => `<tr><td class="small" style="white-space:nowrap">${fmtIST(h.at)}</td><td class="small">${h.changes.map(esc).join("<br>")}</td></tr>`).join("")}</table></div>` : ""}`;
}
function bindReview(p) {
  const save = mode => { S.saveMode = mode; saveProfile(); };
  $("#rvActivate") && ($("#rvActivate").onclick = () => { if (confirm(`Activate monitoring for “${p.name || "this profile"}”?\n\nIt will be collected on the next run, shown in the scope list and produce alerts.`)) save("activate"); });
  $("#rvDraft") && ($("#rvDraft").onclick = () => save("draft"));
  $("#rvPause") && ($("#rvPause").onclick = () => save("pause"));
  $("#rvSave") && ($("#rvSave").onclick = () => save(""));
  $("#rvRestore") && ($("#rvRestore").onclick = () => save("restore"));
  $$("[data-gostep]").forEach(b => b.onclick = () => { S.edStep = +b.dataset.gostep; profileEditor(); window.scrollTo(0, 0); });
}
function applySaveMode(p) {
  const m = S.saveMode; S.saveMode = null;
  if (m === "activate") { p.active = true; p.draft = false; p.archived = false; }
  else if (m === "draft") { p.active = false; p.draft = true; }
  else if (m === "pause") { p.active = false; }
  else if (m === "restore") { p.archived = false; p.active = false; }
  else if (p.isNew && p.kind !== "global") { p.active = false; p.draft = true; }   // a new profile never starts monitoring before the user confirms
}
function recordHistory(old, p) {
  const ch = [], at = new Date().toISOString();
  if (!old) ch.push("Profile created");
  else {
    const diffList = (label, a, b) => { const A = new Set(a), B = new Set(b), add = [...B].filter(x => !A.has(x)), rem = [...A].filter(x => !B.has(x));
      if (add.length) ch.push(`${label} added: ${add.slice(0, 12).join(", ")}${add.length > 12 ? ` (+${add.length - 12})` : ""}`);
      if (rem.length) ch.push(`${label} removed: ${rem.slice(0, 12).join(", ")}${rem.length > 12 ? ` (+${rem.length - 12})` : ""}`); };
    diffList("Keywords", (old.kw || []).filter(k => k.enabled).map(k => `${k.term} [${KW_LABEL[k.group] || k.group}]`), (p.kw || []).filter(k => k.enabled).map(k => `${k.term} [${KW_LABEL[k.group] || k.group}]`));
    diffList("Search conditions", (old.keywords.boolean || []).filter(b => b.enabled !== false).map(b => `${b.name || "unnamed"}: ${b.query}`), (p.keywords.boolean || []).filter(b => b.enabled !== false).map(b => `${b.name || "unnamed"}: ${b.query}`));
    diffList("Assets", old.assets.map(a => a.name), p.assets.map(a => a.name));
    diffList("Companies", old.companies.map(c => c.name), p.companies.map(c => c.name));
    diffList("Sources", old.sources.filter(s => s.enabled).map(s => s.name || s.url), p.sources.filter(s => s.enabled).map(s => s.name || s.url));
    diffList("Indications", old.indications.map(i => i.name), p.indications.map(i => i.name));
    if (profStatus(old) !== profStatus(p)) ch.push(`Status: ${profStatus(old)} → ${profStatus(p)}`);
    if (JSON.stringify(old.alerts) !== JSON.stringify(p.alerts)) ch.push("Alert preferences changed");
    if (JSON.stringify(old.events) !== JSON.stringify(p.events)) ch.push("Event categories / priorities changed");
    if (old.name !== p.name || old.description !== p.description) ch.push("Name / description changed");
  }
  if (ch.length) p.history = [...(p.history || []), { at, changes: ch }].slice(-60);
}

/* ---------------- simple search step: one line, like  A OR B AND C NOT D ---------------- */
const qq = s => /[\s()]/.test(s) ? `"${s}"` : s;
/* a starting line built from the profile's current indication terms, focus drugs and exclusions */
function generateSearch(p) {
  const ind = uniq([...p.indications.map(i => i.name), ...p.indications.flatMap(i => i.synonyms || []), ...kwTerms(p, "primary", "synonym")].filter(Boolean)).slice(0, 8);
  const drugs = uniq(p.assets.filter(a => a.focus).flatMap(a => assetNames(a).slice(0, 2))).slice(0, 10);
  const exc = uniq([...(p.keywords.exclude || []), ...kwTerms(p, "exclusion")]).slice(0, 6);
  const inc = [ind.length ? `(${ind.map(qq).join(" OR ")})` : "", drugs.length ? `(${drugs.map(qq).join(" OR ")})` : ""].filter(Boolean).join(" OR ");
  return inc ? (exc.length ? `(${inc}) NOT (${exc.map(qq).join(" OR ")})` : inc) : "";
}
function searchSection(p) {
  const g = p.kind === "global", val = p.search != null && p.search !== "" ? p.search : generateSearch(p), err = val ? validateBoolean(val) : "";
  const drugs = p.assets.map(a => a.name).join(", "), cos = p.companies.map(c => c.name).join(", ");
  return `<div class="ssimple">
    <label class="slbl">Search ${g ? "(optional – Global already covers every profile)" : ""}</label>
    <textarea class="in sline" id="sLine" spellcheck="false" placeholder='"small cell lung cancer" OR SCLC NOT "non-small cell"'>${esc(val)}</textarea>
    <div class="flex small" style="margin-top:4px"><span class="pill ${!val ? "v-info" : err ? "v-bad" : "v-ok"}" id="sState">${!val ? "empty" : err ? esc(err) : "valid"}</span>
      <span class="muted">Use <b>AND</b>, <b>OR</b>, <b>NOT</b>, ( ) and "quotes" for exact phrases. An article that matches this line is relevant.</span><span class="right muted" id="sCount"></span></div>
    <label class="slbl" style="margin-top:14px">Drugs to track</label>
    <input class="in" id="sDrugs" style="width:100%" value="${esc(drugs)}" placeholder="tarlatamab, lurbinectedin, ZL-1310">
    <label class="slbl" style="margin-top:10px">Companies to track</label>
    <input class="in" id="sCos" style="width:100%" value="${esc(cos)}" placeholder="Amgen, Jazz Pharmaceuticals, AstraZeneca">
    <div class="small muted" style="margin-top:4px">Separate names with commas.</div>
    <details class="sadv" style="margin-top:12px"><summary class="small">More detail for drugs and companies (codes, brand names, targets, websites) – optional</summary><div id="sAdv"></div></details></div>`;
}
function bindSearch(p, redraw) {
  const ln = $("#sLine"); if (!ln) return;
  const count = () => { const v = ln.value.trim(), err = v ? validateBoolean(v) : "", st = $("#sState");
    st.className = "pill " + (!v ? "v-info" : err ? "v-bad" : "v-ok"); st.textContent = !v ? "empty" : err || "valid";
    if (!v || err) { $("#sCount").textContent = ""; return; }
    const fn = parseBoolean(v), raws = S.rawList || [];
    const n = raws.filter(r => { const t = r.title || ""; return fn({ t, f: t + " . " + (r.text || "") }); }).length;
    $("#sCount").textContent = `matches ${n} of ${raws.length} stored articles`; };
  ln.oninput = () => { p.search = ln.value.trim(); p.searchEdited = true; clearTimeout(S._sT); S._sT = setTimeout(count, 300); };
  count();
  const listTo = (txt, arr, make) => { const names = strList(txt), keep = arr.filter(x => names.some(n => normName(n) === normName(x.name)));
    names.forEach(n => { if (!keep.some(x => normName(x.name) === normName(n))) keep.push(make(n)); }); return keep; };
  $("#sDrugs").onchange = e => { p.assets = listTo(e.target.value, p.assets, n => ({ name: n, generic: "", brand: "", codes: [], aliases: [], company: "", partners: [], target: "", moa: "", modality: "", ta: p.therapyAreas[0] || "", indication: (p.indications[0] || {}).name || "", subIndication: "", phase: "", combos: [], reference: "Manual entry", focus: true }));; redraw(); };
  $("#sCos").onchange = e => { p.companies = listTo(e.target.value, p.companies, n => ({ name: n, role: "Competitor", aliases: [], previousNames: [], newsroom: "", subsidiaries: [], partners: [], acquiredBy: "", acquisitions: [], ir: "", pipeline: "" })); };
}

/* ---------------- guided wizard (stepper) ---------------- */
const WIZ = [["Basic information", ["s1"]], ["Search", ["sk"]], ["Sources", ["s5"]], ["Email alerts", ["s6"]], ["Review & activate", ["sr"]]];
function stepDone(p, i) {
  return [() => !!p.name.trim() && (p.kind === "global" || p.indications.some(x => x.name.trim())), () => !!(p.search || generateSearch(p)) && !validateBoolean(p.search || generateSearch(p) || "x"),
    () => p.sources.some(s => s.enabled) || Object.values(p.apiSources || {}).some(Boolean), () => peopleOf(p).length > 0, () => false][i]();
}
function stepper(p) {
  const cur = S.edStep || 0;
  return `<div class="stepper">${WIZ.map(([l], i) => `<button class="${i === cur ? "cur" : stepDone(p, i) ? "done" : ""}" data-step="${i}"><span class="n">${stepDone(p, i) && i !== cur ? "✓" : i + 1}</span>${l}</button>`).join("")}</div>`;
}
function wizardNav() {
  const cur = S.edStep || 0;
  return `<div class="flex" style="margin-top:12px;border-top:1px solid var(--line);padding-top:10px">${cur > 0 ? `<button class="btn" data-step="${cur - 1}">← ${WIZ[cur - 1][0]}</button>` : ""}
    <span class="right">${cur < WIZ.length - 1 ? `<button class="btn primary" data-step="${cur + 1}">Next: ${WIZ[cur + 1][0]} →</button>` : ""}</span></div>`;
}

/* ---------------- article actions, review status, sharing ---------------- */
const noteOf = e => S.notes[e.id] || {};
const isReviewed = e => { const n = noteOf(e); return !!(n.reviewed || n.feedback || n.confirmedUrl || n.override || n.dismissed); };
function whyRelevant(e) {
  const by = {}; (e.matched || []).forEach(m => (by[m.group] = by[m.group] || []).push(m.term));
  const L = { primary: "Indication terms", synonym: "Indication synonyms", "asset (tracked)": "Tracked assets", asset: "Asset keywords", "company (tracked)": "Tracked companies", company: "Company keywords",
    combination: "Search conditions matched", secondary: "Secondary keywords", clinical: "Clinical development keywords", regulatory: "Regulatory keywords", "business development": "Business development keywords", exclusion: "Exclusion terms found" };
  const lines = Object.entries(by).map(([g, t]) => `<div class="kv2"><span>${esc(L[g] || g)}</span><span>${[...new Set(t)].map(x => `<span class="tag" style="background:${g === "exclusion" ? "var(--high-bg)" : "var(--blue-soft)"};color:var(--navy)">${esc(x)}</span>`).join("")}</span></div>`).join("");
  const rule = e.relevance === "Relevant" ? "It passed the profile's relevance rule: an indication term, tracked focus asset or search condition matched, with enough supporting mentions."
    : e.relevance === "Mention only" ? "It only mentions the indication in passing, so it is kept as a “passing mention” and hidden by default."
    : `Relevance: ${e.relevance}.`;
  const excl = (by.exclusion || []).length ? " An exclusion term was found but did not remove it because the indication is in the headline or a tracked asset is named." : "";
  return `${lines || '<div class="small muted">Added manually or from a registry/label source (no keyword match needed).</div>'}<div class="small" style="margin-top:4px">${rule}${excl}</div>`;
}
function shareText(e) {
  return [e.headline, `${e.sources[0].name} · published ${e.published ? fmtIST(e.published, true) : "date not reported"}`, e.sources[0].url,
    `Priority: ${e.band} · ${e.eventLabel} · ${e.indication}`, `Key development: ${e.keyDevelopment || "Not reported"}`, `Companies: ${e.companies.join(", ") || "Not reported"} · Assets: ${(e.trackedAssets.length ? e.trackedAssets : e.assets).join(", ") || "Not reported"}`,
    "", "(Shared from Pharma CI Monitor – facts are quoted from the source; verify before use.)"].join("\n");
}
function drawerActions(e) {
  const n = noteOf(e);
  return `<div class="flex dact"><button class="btn sm ${n.saved ? "primary" : ""}" id="dSave">${n.saved ? IC.starFill + " Saved" : IC.star + " Save"}</button>
    <button class="btn sm ${n.reviewed ? "primary" : ""}" id="dRev">${isReviewed(e) ? IC.check + " Reviewed" : "Mark reviewed"}</button>
    <button class="btn sm" id="dCopy">${IC.copy} Copy summary</button><a class="btn sm" id="dMail" href="mailto:?subject=${encodeURIComponent("[CI] " + e.headline)}&body=${encodeURIComponent(shareText(e))}">${IC.mail} Email…</a>
    ${e.sources[0].url ? `<a class="btn sm" href="${esc(e.sources[0].url)}" target="_blank" rel="noopener">Open original ↗</a>` : ""}</div>`;
}
function bindDrawerActions(e) {
  $("#dSave") && ($("#dSave").onclick = () => saveNote(e.id, n => { n.saved = !n.saved; n.savedAt = n.saved ? new Date().toISOString() : ""; }));
  $("#dRev") && ($("#dRev").onclick = () => saveNote(e.id, n => { n.reviewed = !n.reviewed; n.reviewedAt = new Date().toISOString(); }));
  $("#dCopy") && ($("#dCopy").onclick = async () => { try { await navigator.clipboard.writeText(shareText(e)); $("#dCopy").innerHTML = IC.check + " Copied"; } catch { prompt("Copy this summary:", shareText(e)); } });
}
function pSaved() {
  const list = applyFilters(scopeEvents(), { keepAll: true }).filter(e => noteOf(e).saved);
  $("#main").innerHTML = `<h2>Saved articles</h2><p class="lead">Articles you saved with “Save” in the article panel. Saved items stay here regardless of relevance.</p>${eventTable(list)}`;
  bindTable(list, "saved-intelligence");
}

/* cross-indication: the same article matched by more than one indication profile */
function crossProfiles(e) {
  if (S._crossFor !== S.events) { S._crossFor = S.events; S._cross = {}; S.events.forEach(x => { if (x.profileId === "P-global") return; (S._cross[x.id] = S._cross[x.id] || new Set()).add(x.profileName); }); }
  return [...((S._cross || {})[e.id] || [])];
}

/* ---------------- in-app notifications ---------------- */
async function updateBell() {
  if (S.notifSeen === undefined) { S.notifSeen = await db.getMeta("notifSeen", ""); }
  const ok = id => { const p = S.profiles.find(x => x.id === id); return p && !p.archived && (p.alerts || {}).inApp !== false; };
  const list = (S.alerts || []).filter(a => ok(a.profileId));
  const unseen = list.filter(a => a.at > (S.notifSeen || ""));
  const b = $("#bellN"); if (b) { b.textContent = unseen.length ? (unseen.length > 99 ? "99+" : unseen.length) : ""; b.style.display = unseen.length ? "" : "none"; }
  S.bellList = list.slice(0, 25); S.bellUnseen = new Set(unseen.map(a => a.eventId));
}
function openBell() {
  const pop = $("#notifPop"), list = S.bellList || [];
  pop.innerHTML = `<div class="flex" style="padding:8px 12px;border-bottom:1px solid var(--line)"><b>Notifications</b><button class="btn sm right" id="bellRead">Mark all as read</button></div>
    <div style="max-height:60vh;overflow:auto">${list.map(a => { const p = S.profiles.find(x => x.id === a.profileId) || {}; return `<div class="nrow ${S.bellUnseen.has(a.eventId) ? "unseen" : ""}" data-nev="${esc(a.eventId)}">${pill(a.band)} <span>${esc(a.headline)}</span><div class="small muted">${esc(p.name || "")} · ${esc(a.eventLabel)} · ${fmtIST(a.at)}</div></div>`; }).join("") || '<div class="small muted" style="padding:12px">No alerts yet. Alerts appear here when a development reaches a profile\'s minimum priority.</div>'}</div>
    <div class="small muted" style="padding:6px 12px;border-top:1px solid var(--line)">Set per profile in Monitoring Setup › Profiles › Edit › Alert preferences. <a href="#/news/alerts">Alert history</a></div>`;
  pop.classList.toggle("open");
  $("#bellRead").onclick = async () => { S.notifSeen = new Date().toISOString(); await db.setMeta("notifSeen", S.notifSeen); await updateBell(); openBell(); pop.classList.add("open"); };
  $$("[data-nev]").forEach(r => r.onclick = () => { pop.classList.remove("open"); openDrawer("event", r.dataset.nev); });
}
document.addEventListener("click", e => { const pop = $("#notifPop"); if (pop && !e.target.closest("#notifPop,#bellBtn")) pop.classList.remove("open");
  $$("details.pmenu[open]").forEach(d => { if (!d.contains(e.target)) d.open = false; }); });

/* ---------------- first open: loading screen and welcome note ---------------- */
function loadingCard(msg) {
  return `<div class="loadcard"><div class="spin"></div><h3>Collecting your first data…</h3>
    <p class="small">The first collection reads the official sources for each active profile. It usually takes about a minute; later updates are faster.</p>
    <ul class="small"><li>ClinicalTrials.gov – trials and their full records</li><li>PubMed – recent publications</li><li>openFDA – US drug labels</li></ul>
    <div class="small" id="loadMsg" style="margin-top:8px;color:var(--navy);font-weight:600">${esc(msg || "Starting…")}</div></div>`;
}
function welcomeBox() {
  if (S.welcomed) return "";
  return `<div class="welcome noprint"><div class="flex"><span><b>New here?</b> <span class="muted">A one-minute tour shows the dashboard, filters, news summaries and profile setup.</span></span><span class="right flex"><button class="btn sm primary" id="welcomeTour">${IC.play} Take the tour</button><button class="btn sm" id="welcomeOk">Dismiss</button></span></div></div>`;
}
function bindWelcome() { $("#welcomeTour") && ($("#welcomeTour").onclick = () => startTour()); $("#welcomeOk") && ($("#welcomeOk").onclick = async () => { S.welcomed = true; await db.setMeta("welcomed", true); render(); }); }

/* ---------------- collector health and setup guide ---------------- */
function collectorHealth() {
  const c = S.collector;
  if (!c || !c.generatedAt) return { level: "bad", text: "The website collector has not run yet", short: "never run" };
  const ageH = (Date.now() - new Date(c.generatedAt)) / 3600000;
  const starts = (c.runs || []).map(r => new Date(r.started || r.finished)).filter(d => !isNaN(d)).sort((a, b) => a - b);
  const gaps = starts.slice(1).map((d, i) => (d - starts[i]) / 3600000).filter(g => g > 0.5).sort((a, b) => a - b);
  const typical = gaps.length ? gaps[Math.floor(gaps.length / 2)] : null;
  const ago = ageH < 1 ? "less than an hour ago" : ageH < 48 ? `${Math.round(ageH)} h ago` : `${Math.round(ageH / 24)} days ago`;
  if (typical && typical <= 25 && gaps.length >= 2 && ageH < typical * 2 + 1) return { level: "ok", text: `Running automatically – last run ${ago} (about every ${Math.round(typical)} h)`, short: ago };
  if (ageH < 12) return { level: "ok", text: `Up to date – last run ${ago}`, short: ago };
  if (ageH < 48) return { level: "warn", text: `Last run ${ago}. Only occasional runs seen – automatic collection may not be set up yet`, short: ago };
  return { level: "bad", text: `Last run ${ago} – company websites and news feeds are out of date. Automatic collection does not seem to be running`, short: ago };
}
function collectorStatusCard() {
  const h = collectorHealth();   // the news collector runs twice a day (07:30, 19:30); the official APIs are paced by the profile (every 12 h)
  const cmd1 = "powershell -ExecutionPolicy Bypass -File collector\\collect.ps1", cmd2 = "powershell -ExecutionPolicy Bypass -File collector\\schedule-task.ps1", cmd3 = "powershell -ExecutionPolicy Bypass -File collector\\schedule-requests.ps1";
  const copy = (id, cmd) => `<div class="cmd"><code id="${id}">${esc(cmd)}</code><button class="btn sm" data-copy="${id}">Copy</button></div>`;
  const run = S.collectorRun;
  return `<div class="card cstat ${h.level}"><div class="flex"><span class="dot"></span><b>${esc(h.text)}.</b><span class="right"><button class="btn sm primary" id="ccRun" ${run ? "disabled" : ""}>${run ? "Collector running…" : "Run collector now"}</button></span></div>
    <p class="small muted" style="margin:4px 0 0">The collector is a small helper on this PC that reads company newsrooms and news feeds, which web pages are not allowed to read directly. It runs by itself twice a day (07:30 and 19:30); <b>Run collector now</b> (also at the top of every page) starts it within a minute and loads the results here when it finishes. Official APIs (ClinicalTrials.gov, PubMed, openFDA) are read by the dashboard itself.</p></div>
    <div class="card" style="margin-top:10px"><h3>Set up automatic collection (one time, about 2 minutes)</h3>
    <ol class="steps-list small">
      <li><b>Save the configuration</b> so the collector knows your profiles and sources: use <b>“Save to project folder…”</b> below (or Download and put the file in <code>pharma-ci-demo\\config\\</code>). Repeat this after changing profiles or sources.</li>
      <li><b>Open PowerShell in the project folder:</b> in File Explorer open the <b>pharma-ci-demo</b> folder, click the address bar, type <code>powershell</code> and press Enter.</li>
      <li><b>Schedule it</b> – copy this, paste it into PowerShell and press Enter (runs twice a day, 07:30 and 19:30, under your own account; no admin rights):${copy("cmdSched", cmd2)}</li>
      <li><b>Allow “Run collector” from the dashboard</b> – a tiny task that checks every minute for a run request from this page (it does nothing when there is none):${copy("cmdReq", cmd3)}</li>
      <li><b>Or collect right now from PowerShell:</b>${copy("cmdRun", cmd1)}The dashboard loads the results within 15 minutes, or press <b>Run now</b>.</li>
    </ol>
    <p class="small muted">To stop automatic collection later, open Windows Task Scheduler and delete the task “CI Monitor Collector”. The collector identifies itself, respects robots.txt and never bypasses blocked sites or logins.</p></div>`;
}
function bindCollectorCard() {
  $("#ccRun") && ($("#ccRun").onclick = async () => { await requestCollectorRun(); const b = $("#ccRun"); if (b && S.collectorRun) { b.disabled = true; b.textContent = "Collector running…"; } });
  $$("[data-copy]").forEach(b => b.onclick = async () => { const t = $("#" + b.dataset.copy).textContent; try { await navigator.clipboard.writeText(t); b.innerHTML = IC.check + " Copied"; } catch { prompt("Copy this command:", t); } });
}
