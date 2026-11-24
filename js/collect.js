/* =====================================================================
   BROWSER COLLECTORS — official APIs that allow direct browser access:
   ClinicalTrials.gov v2, PubMed E-utilities, openFDA drug labels.
   Plus import of the local collector's output (data/collected.js).
   ===================================================================== */

const q = s => /\s/.test(s) ? `"${s}"` : s;
const kwTerms = (p, ...groups) => (p.kw || []).filter(k => k.enabled && groups.includes(k.group) && k.term).map(k => k.term);
function indicationTerms(p) { return [...new Set([...p.indications.flatMap(i => [i.name, ...(i.synonyms || [])]), ...kwTerms(p, "primary", "synonym")].filter(Boolean))]; }
function excludeTerms(p) { return [...new Set([...p.indications.flatMap(i => i.exclude || []), ...kwTerms(p, "exclusion")].filter(Boolean))]; }
async function sha(s) { const b = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("").slice(0, 16); }
async function getJSON(url) { const r = await fetch(url); if (!r.ok) throw new Error(`HTTP ${r.status} from ${new URL(url).host}`); return r.json(); }

/* ---- ClinicalTrials.gov: full records -> snapshot history ---- */
async function collectTrials(profile, log) {
  const terms = indicationTerms(profile), ex = excludeTerms(profile);
  const cond = `(${terms.map(q).join(" OR ")})` + (ex.length ? ` NOT (${ex.map(q).join(" OR ")})` : "");
  const since = new Date(Date.now() - 3 * 365 * 86400000).toISOString().slice(0, 10);
  const fields = ["protocolSection.identificationModule", "protocolSection.statusModule", "protocolSection.sponsorCollaboratorsModule", "protocolSection.conditionsModule", "protocolSection.designModule", "protocolSection.armsInterventionsModule", "protocolSection.outcomesModule", "protocolSection.eligibilityModule", "protocolSection.contactsLocationsModule", "hasResults"].join(",");
  let token = "", page = 0, records = [];
  do {
    const u = new URL("https://clinicaltrials.gov/api/v2/studies");
    u.searchParams.set("query.cond", cond); u.searchParams.set("pageSize", "100"); u.searchParams.set("fields", fields);
    u.searchParams.set("filter.advanced", `AREA[LastUpdatePostDate]RANGE[${since},MAX]`);
    if (token) u.searchParams.set("pageToken", token);
    const js = await getJSON(u.toString());
    records.push(...(js.studies || []).map(normaliseCtgov));
    token = js.nextPageToken || ""; page++;
    log(`ClinicalTrials.gov: ${records.length} records…`);
  } while (token && page < 12);
  // specific trial IDs configured or imported for this profile (tracked even if outside the indication search)
  const extraIds = (profile.trialIds || []).filter(id => /^NCT\d{8}$/.test(id) && !records.some(r => r.nctId === id));
  for (let i = 0; i < extraIds.length; i += 50) {
    const u = new URL("https://clinicaltrials.gov/api/v2/studies"); u.searchParams.set("filter.ids", extraIds.slice(i, i + 50).join(",")); u.searchParams.set("pageSize", "50"); u.searchParams.set("fields", fields);
    const js = await getJSON(u.toString()); records.push(...(js.studies || []).map(normaliseCtgov));
  }
  const now = new Date().toISOString();
  let newTrials = 0, changed = 0;
  const firstEver = !(await db.getMeta("ctgov-baseline-" + profile.id, null));
  for (const rec of records) {
    const existing = await db.get("trials", rec.nctId);
    const hash = await sha(JSON.stringify({ ...rec, lastUpdated: "" }));
    const profileIds = [...new Set([...(existing ? existing.profileIds : []), profile.id])];
    if (!existing) newTrials++;
    if (!existing || existing.hash !== hash) {
      if (existing) changed++;
      await db.put("snapshots", { nctId: rec.nctId, takenAt: now, record: rec, hash, baseline: !existing, firstRunOfProfile: firstEver });
    }
    await db.put("trials", { nctId: rec.nctId, profileIds, current: rec, hash, firstSeen: existing ? existing.firstSeen : now, firstSeenInBaseline: existing ? existing.firstSeenInBaseline : firstEver, lastChecked: now });
  }
  if (firstEver) await db.setMeta("ctgov-baseline-" + profile.id, now);
  return { source: "ClinicalTrials.gov", ok: true, items: records.length, note: `${records.length} trials checked, ${newTrials} first seen, ${changed} changed since last snapshot${firstEver ? " (baseline run)" : ""}` };
}

/* ---- PubMed abstracts: summaries are then quoted from the abstract, not just the title ---- */
async function pubmedAbstracts(ids) {
  const out = {};
  for (let i = 0; i < ids.length; i += 100) {
    try {
      const r = await fetch(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pubmed&retmode=xml&rettype=abstract&id=${ids.slice(i, i + 100).join(",")}`);
      if (!r.ok) continue;
      const x = new DOMParser().parseFromString(await r.text(), "text/xml");
      x.querySelectorAll("PubmedArticle").forEach(a => { const id = (a.querySelector("MedlineCitation > PMID") || {}).textContent;
        const abs = [...a.querySelectorAll("Abstract > AbstractText")].map(t => t.textContent.replace(/\s+/g, " ").trim()).filter(Boolean).join(" ");
        if (id && abs) out[id] = abs; });
    } catch { /* abstracts are a bonus; the title-only record is kept */ }
  }
  return out;
}
const pubmedText = (d, abs) => `${abs ? abs + " " : ""}Journal: ${d.fulljournalname || d.source || ""}. Publication type: ${(d.pubtype || []).join(", ")}.`;
/* one-time upgrade of PubMed items stored before abstracts were collected */
async function backfillPubmedAbstracts(limit = 300) {
  const todo = (await db.all("raw")).filter(r => r.sourceId === "api-pubmed" && !r.absChecked).slice(0, limit);
  if (!todo.length) return 0;
  const abs = await pubmedAbstracts(todo.map(r => r.id.replace(/^PM-/, "")));
  todo.forEach(r => { const a = abs[r.id.replace(/^PM-/, "")]; if (a) r.text = `${a} ${r.text.replace(/^.*?Journal:/, "Journal:")}`; r.absChecked = true; });
  await db.putMany("raw", todo);
  return Object.keys(abs).length;
}

/* ---- PubMed dates: the journal issue date can lie weeks in the future, so use when the paper actually
   appeared: the online (e-pub) date, else the date it was added to PubMed – never a future date ---- */
const MON = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
function pmDate(str) {   // "2026 Nov 6", "2026 Nov", "2026/11/10 18:13"
  if (!str) return null; const t = String(str).trim();
  let m = t.match(/^(\d{4})\/(\d{2})\/(\d{2})/); if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12));
  m = t.match(/^(\d{4})\s+([A-Z][a-z]{2})(?:\s+(\d{1,2}))?/); if (m && MON[m[2]] != null) return new Date(Date.UTC(+m[1], MON[m[2]], +(m[3] || 1), 12));
  return null;
}
function pubmedPublished(d) {
  const hist = s => (d.history || []).find(h => h.pubstatus === s), now = Date.now();
  const cands = [pmDate(d.epubdate), pmDate((hist("pubmed") || {}).date), pmDate((hist("entrez") || {}).date), pmDate(d.sortpubdate)].filter(x => x && !isNaN(x) && +x <= now + 86400000);
  return cands.length ? cands[0].toISOString() : "";
}
/* one-time correction of PubMed items stored with the issue date */
async function backfillPubmedDates() {
  const todo = (await db.all("raw")).filter(r => r.sourceId === "api-pubmed" && !r.dateChecked);
  if (!todo.length) return 0;
  let fixed = 0;
  for (let i = 0; i < todo.length; i += 150) {
    const part = todo.slice(i, i + 150);
    try {
      const sum = await getJSON(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id=${part.map(r => r.id.replace(/^PM-/, "")).join(",")}`);
      part.forEach(r => { const d = (sum.result || {})[r.id.replace(/^PM-/, "")]; if (!d) return; const p = pubmedPublished(d);
        if (p && p !== r.published) { r.issueDate = d.pubdate || r.publishedRaw || ""; r.published = p; fixed++; } r.dateChecked = true; });
    } catch { /* try again on the next collection */ }
  }
  await db.putMany("raw", todo.filter(r => r.dateChecked));
  return fixed;
}

/* ---- PubMed: last 60 days ---- */
async function collectPubmed(profile) {
  const terms = indicationTerms(profile), ex = excludeTerms(profile);
  const term = `(${terms.map(t => `${q(t)}[tiab]`).join(" OR ")})` + (ex.length ? ` NOT (${ex.map(t => `${q(t)}[tiab]`).join(" OR ")})` : "");
  const s = await getJSON(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=80&datetype=edat&reldate=60&term=${encodeURIComponent(term)}`);
  const ids = (s.esearchresult || {}).idlist || [];
  if (!ids.length) return { source: "PubMed", ok: true, items: 0, note: "No new publications in 60 days" };
  const sum = await getJSON(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id=${ids.join(",")}`);
  const now = new Date().toISOString(); const items = [];
  const fresh = []; for (const id of ids) if (!(await db.get("raw", "PM-" + id))) fresh.push(id);
  const abs = await pubmedAbstracts(fresh);
  for (const id of ids) {
    const d = (sum.result || {})[id]; if (!d) continue;
    const url = `https://pubmed.ncbi.nlm.nih.gov/${id}/`;
    if (await db.get("raw", "PM-" + id)) continue;
    const pub = pubmedPublished(d);
    items.push({ id: "PM-" + id, sourceId: "api-pubmed", sourceName: "PubMed", sourceType: "Primary", sourceCat: "Literature", company: "", profileIds: [profile.id],
      url, title: d.title || "", text: pubmedText(d, abs[id]), absChecked: true, dateChecked: true, published: pub, publishedRaw: d.pubdate || "", issueDate: d.pubdate || "", fetched: now, via: d.source || "" });
  }
  if (items.length) await db.putMany("raw", items);
  const upgraded = await backfillPubmedAbstracts(), redated = await backfillPubmedDates();
  return { source: "PubMed", ok: true, items: items.length, note: `${ids.length} found, ${items.length} new${upgraded ? `, ${upgraded} earlier items given abstracts` : ""}${redated ? `, ${redated} dates corrected` : ""}` };
}

/* ---- openFDA labels: version history per label set ---- */
async function collectOpenFda(profile) {
  const terms = indicationTerms(profile).filter(t => t.length > 4);
  const search = terms.map(t => `indications_and_usage:"${t}"`).join("+");
  const js = await getJSON(`https://api.fda.gov/drug/label.json?search=${encodeURIComponent(search).replace(/%2B/g, "+")}&limit=100`);
  const now = new Date().toISOString(); let changed = 0, kept = 0;
  const firstEver = !(await db.getMeta("openfda-baseline-" + profile.id, null));
  for (const l of js.results || []) {
    const ind = (l.indications_and_usage || []).join(" ");
    if (!textHasIndication(ind, profile)) continue; // e.g. drop labels that only mention NSCLC
    kept++;
    const of = l.openfda || {};
    const rec = { setId: l.set_id, version: l.version, effective: l.effective_time, brand: (of.brand_name || [])[0] || "", generic: (of.generic_name || [])[0] || "", manufacturer: (of.manufacturer_name || [])[0] || "", indication: ind.slice(0, 1500), boxed: (l.boxed_warning || []).join(" ").slice(0, 800) };
    const hist = await db.byIndex("labels", "setId", l.set_id);
    const last = hist.sort((a, b) => (a.takenAt < b.takenAt ? 1 : -1))[0];
    if (!last || last.version !== rec.version) { if (last) changed++; await db.put("labels", { ...rec, takenAt: now, baseline: !last, firstRunOfProfile: firstEver, profileIds: [profile.id] }); }
  }
  if (firstEver) await db.setMeta("openfda-baseline-" + profile.id, now);
  return { source: "openFDA labels", ok: true, items: kept, note: `${kept} labels mention the indication, ${changed} new versions${firstEver ? " (baseline run)" : ""}` };
}

/* ---- local collector output (company newsrooms, RSS) ---- */
/* safety net: a publication date later than the moment an item was collected is impossible – it was read from a
   date mentioned in the text. Use the date in the web address if it has one, otherwise "Not reported". */
function safePublished(r) {
  const limit = new Date(r.fetched || Date.now()).getTime() + 86400000;
  if (!r.published || new Date(r.published).getTime() <= limit) return r.published || "";
  const m = String(r.url || "").match(/(20\d{2})[-/](0[1-9]|1[0-2])[-/](0[1-9]|[12]\d|3[01])/);
  if (m) { const u = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12)); if (u.getTime() <= limit) return u.toISOString(); }
  return "";
}
async function fixFutureDates() {
  const bad = (await db.all("raw")).filter(r => r.published && safePublished(r) !== r.published);
  bad.forEach(r => { r.publishedTextDate = r.publishedRaw || r.published; r.published = safePublished(r); r.publishedRaw = r.published ? r.published.slice(0, 10) : ""; });
  if (bad.length) await db.putMany("raw", bad);
  return bad.length;
}
async function importCollected() {
  const c = window.CI_COLLECTED;
  if (!c || !Array.isArray(c.items)) { await fixFutureDates(); return { ok: false, items: 0, note: "No collector data yet (data/collected.js not found)" }; }
  const have = new Map((await db.all("raw")).map(r => [r.id, r]));
  // new items, plus items whose source document was edited since we stored it (collector sets updatedAt / prevText)
  const fresh = c.items.filter(i => !have.has(i.id) || (i.updatedAt || "") !== (have.get(i.id).updatedAt || ""));
  fresh.forEach(i => { if (!i.updatedAt) { delete i.prevText; delete i.prevTitle; delete i.prevFetched; } });
  if (fresh.length) await db.putMany("raw", fresh);
  await fixFutureDates();
  await db.setMeta("collector", { generatedAt: c.generatedAt, runs: c.runs, sources: c.sources, userAgent: c.userAgent });
  return { ok: true, items: fresh.length, note: `${fresh.length} new items imported from the local collector run of ${fmtIST(c.generatedAt)}` };
}

async function runBrowserCollection(profiles, log = () => {}) {
  const results = [];
  for (const p of profiles) {
    const jobs = [["ctgov", collectTrials], ["pubmed", collectPubmed], ["openfda", collectOpenFda]];
    for (const [k, fn] of jobs) {
      if (!(p.apiSources || {})[k]) continue;
      const started = new Date().toISOString();
      try { log(`${p.name}: ${k}…`); const r = await fn(p, log); results.push({ ...r, profileId: p.id, key: k, started, finished: new Date().toISOString() }); }
      catch (e) { results.push({ source: k, ok: false, items: 0, note: e.message, profileId: p.id, key: k, started, finished: new Date().toISOString() }); }
    }
  }
  for (const r of results) await db.put("runs", r);
  for (const p of profiles) await db.setMeta("lastRun-" + p.id, new Date().toISOString());   // per-profile schedule
  await db.setMeta("lastBrowserRun", new Date().toISOString());
  return results;
}
