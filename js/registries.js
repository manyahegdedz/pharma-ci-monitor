/* =====================================================================
   OTHER TRIAL REGISTRIES – China Drug Trials (NMPA / CDE) and the WHO ICTRP
   These sites do not allow automated reading, so their data comes in through
   files your team exports or compiles (Excel / CSV, or ICTRP's own XML export)
   via Monitoring Setup › Import registry data. Each record becomes a trial event
   for every profile whose drugs it mentions, and is compared with ClinicalTrials.gov.
   Only trial fields are kept – contact names and emails in exports are not stored.
   ===================================================================== */

const EXT_TYPES = {
  china: { label: "China Drug Trials registry (CDE) – team spreadsheet", registry: "China Drug Trials (CDE)",
    fields: [["regId", "CTR number *"], ["drug", "Drug name"], ["formerName", "Former drug name"], ["title", "Trial title"], ["protocolNo", "Protocol number"], ["phase", "Phase"], ["scope", "China-only / international"],
      ["sponsor", "Sponsor"], ["consentDate", "First subject signed consent"], ["enrollDate", "First subject enrolled"], ["enrolled", "Subjects enrolled"], ["status", "Status"], ["indication", "Indication"], ["url", "Record link"]],
    guess: { regId: /^ctr|ctr ?(no|number|id)|registration (no|number)|登记号/i, drug: /^drug( name)?$|药物名称|试验药/i, formerName: /former|曾用名/i, title: /title|题目/i, protocolNo: /protocol|方案编号/i,
      phase: /phase|分期/i, scope: /scope|international|china.only|国际/i, sponsor: /sponsor|申办/i, consentDate: /consent|知情/i, enrollDate: /enrol|入组/i, enrolled: /subjects|number enrolled|人数/i,
      status: /status|状态/i, indication: /indication|适应症/i, url: /url|link|网址/i } },
  ictrp: { label: "WHO ICTRP export (CSV / Excel / XML)", registry: "WHO ICTRP",
    fields: [["regId", "Trial ID *"], ["register", "Source register"], ["title", "Public title"], ["sponsor", "Primary sponsor"], ["regDate", "Date of registration"], ["enrollDate", "Date of first enrolment"],
      ["status", "Recruitment status"], ["phase", "Phase"], ["countries", "Countries"], ["condition", "Condition"], ["drug", "Intervention"], ["enrolled", "Target size"], ["url", "Web address"]],
    guess: { regId: /^trial.?id$/i, register: /source.?regist/i, title: /^public.?title$/i, sponsor: /primary.?sponsor/i, regDate: /^date.?registration$/i, enrollDate: /date.?enrol/i,
      status: /recruitment/i, phase: /^phase$/i, countries: /^countries$/i, condition: /^condition$/i, drug: /^intervention$/i, enrolled: /target.?size/i, url: /web.?address|^url$/i } }
};
Object.entries(EXT_TYPES).forEach(([k, t]) => { IMPORT_TYPES[k] = { label: t.label, fields: t.fields, guess: t.guess, ext: true }; });

/* dates in registry exports: 2026-03-14, 14/03/2026, 2026年3月14日, 14 March 2026 … -> ISO (empty when unknown) */
function regDate(s) {
  s = String(s || "").trim(); if (!s || /not (filled|provided|available)|未填写|n\/a/i.test(s)) return "";
  let m = s.match(/(20\d\d)\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})/); if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = s.match(/(\d{1,2})[/.](\d{1,2})[/.](20\d\d)/); if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const d = new Date(s); return isNaN(d) ? "" : d.toISOString().slice(0, 10);
}
function regPhase(s) {
  s = String(s || "").trim(); const roman = { "Ⅰ": "1", "Ⅱ": "2", "Ⅲ": "3", "Ⅳ": "4", I: "1", II: "2", III: "3", IV: "4" };
  if (/bioequivalence|生物等效/i.test(s)) return "Bioequivalence";
  // a phase number only counts next to the word "phase" or 期, or when the cell holds nothing else
  const N = "(IV|III|II|I|Ⅳ|Ⅲ|Ⅱ|Ⅰ|[1-4])";
  const m = s.match(new RegExp(`phase\\s*${N}(?:\\s*[/-]\\s*(?:phase\\s*)?${N})?\\b`, "i")) || s.match(new RegExp(`${N}(?:\\s*[/-]\\s*${N})?\\s*期`)) || s.match(new RegExp(`^${N}(?:\\s*[/-]\\s*${N})?$`, "i"));
  if (!m) return s || "Not reported";
  const conv = x => roman[x.toUpperCase()] || roman[x] || x, a = conv(m[1]), b = m[2] ? conv(m[2]) : "";
  return "Phase " + a + (b ? "/" + b : "");
}

/* import wizard hooks (called from validateImport / doImport in js/config.js) */
function extValidate(st, rows) {
  const T = EXT_TYPES[st.type], have = new Set((S.extTrials || []).map(x => x.id)), seen = new Set();
  const val = (r, f) => st.map[f] === undefined ? "" : String(r[st.map[f]] ?? "").trim();
  return rows.map((r, i) => {
    const rec = Object.fromEntries(T.fields.map(([f]) => [f, val(r, f)])), row = i + (st.hasHeader ? 2 : 1), k = rec.regId.replace(/\s+/g, "");
    if (!k) return { row, key: "", rec, status: "missing", note: "Trial ID is empty" };
    const id = `X-${k}`; if (seen.has(id)) return { row, key: k, rec, status: "dup", note: "Duplicate of an earlier row" }; seen.add(id);
    return { row, key: k, rec, status: have.has(id) ? "exists" : "new", dec: have.has(id) ? "overwrite" : undefined, note: have.has(id) ? "Already imported – will be updated" : [rec.drug, rec.sponsor].filter(Boolean).join(" · ") };
  });
}
async function extImport(st, items) {
  const T = EXT_TYPES[st.type], when = new Date().toISOString(), list = [...(S.extTrials || [])];
  let added = 0, updated = 0;
  for (const x of items) {
    const r = x.rec, reg = st.type === "ictrp" ? (r.register || (/^ChiCTR/i.test(x.key) ? "ChiCTR" : "WHO ICTRP")) : T.registry;
    const rec = { id: `X-${x.key}`, type: st.type, registry: reg, regId: x.key, drug: r.drug || "", formerName: r.formerName || "", title: r.title || "", protocolNo: r.protocolNo || "",
      phase: regPhase(r.phase), scope: r.scope || "", sponsor: r.sponsor || "", consentDate: regDate(r.consentDate), enrollDate: regDate(r.enrollDate), regDate: regDate(r.regDate), enrolled: r.enrolled || "",
      status: r.status || "", indication: r.indication || r.condition || "", countries: r.countries || "", url: r.url || extUrl(st.type, x.key), profileId: st.profileId, importedAt: when, file: st.fileName };
    const i = list.findIndex(y => y.id === rec.id); if (i >= 0) { list[i] = { ...list[i], ...rec, importedAt: list[i].importedAt }; updated++; } else { list.push(rec); added++; }
  }
  S.extTrials = list; await db.setMeta("extTrials", list);
  return { added, updated };
}
const extUrl = (type, id) => type === "china" ? "https://www.chinadrugtrials.org.cn/" : /^ChiCTR/i.test(id) ? "https://www.chictr.org.cn/" : "https://trialsearch.who.int/";

/* ClinicalTrials.gov counterpart: same protocol number, else same sponsor and a shared drug name */
function ctgovMatch(rec, names) {
  const prot = normName(rec.protocolNo), T = S.trials || [];
  const exact = prot && prot.length > 4 && T.find(t => [t.current.orgStudyId, ...(t.current.secondaryIds || [])].some(x => normName(x) === prot));
  if (exact) return { t: exact, how: "protocol" };
  const sp = normName(rec.sponsor).slice(0, 8);
  const loose = sp && T.filter(t => normName(t.current.sponsor).includes(sp) && names.some(n => hasTerm([...t.current.interventions, ...t.current.interventionAliases, t.current.title].join(" | "), n)));
  return loose && loose.length ? { t: loose[0], how: "sponsor", n: loose.length } : null;
}
const monthsBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / (30.44 * 86400000));
function buildExtTrialEvents(p, cfg, notes) {
  const pv = p.kind === "global" ? profileView(p, S.profiles) : p, out = [];
  for (const rec of S.extTrials || []) {
    const txt = [rec.drug, rec.formerName, rec.title].join(" | ");
    const hits = pv.assets.filter(a => assetNames(a).some(n => hasTerm(txt, n)));
    if (!hits.length && rec.profileId !== p.id) continue;
    const names = hits.length ? hits.flatMap(a => assetNames(a)) : [rec.drug].filter(Boolean);
    const m = ctgovMatch(rec, names), ct = m && m.how === "protocol" ? m.t : null, first = rec.consentDate || rec.enrollDate || rec.regDate;
    const facts = [`${rec.registry} ${rec.regId}: ${rec.title || "title not reported"}.`,
      `Sponsor: ${rec.sponsor || "Not reported"}. Phase: ${rec.phase}. ${rec.scope ? "Scope: " + rec.scope + "." : ""}`,
      `First subject signed consent: ${rec.consentDate || "Not reported"}. First subject enrolled: ${rec.enrollDate || "Not reported"} (enrolment, not necessarily dosing). Subjects enrolled: ${rec.enrolled || "Not reported"}.`];
    const keyFindings = [];
    if (ct) { const s = regDate(ct.current.startDate);
      keyFindings.push(`Same protocol number on ClinicalTrials.gov: ${ct.nctId} (start ${ct.current.startDate || "not reported"}, ${ct.current.status}).`);
      if (first && s && first < s) keyFindings.push(`China started earlier: first China date ${first} is ${monthsBetween(first, s)} month(s) before the ClinicalTrials.gov start ${s}.`); }
    else if (m) keyFindings.push(`Possible ClinicalTrials.gov counterpart (same sponsor and drug, protocol number not matched – not verified): ${m.t.nctId}${m.n > 1 ? ` and ${m.n - 1} other trial(s)` : ""}.`);
    else keyFindings.push("No ClinicalTrials.gov counterpart found among the trials stored for your profiles.");
    const ev = { id: rec.id, kind: "Registry", profileId: p.id, headline: `${rec.registry}: ${rec.drug || "drug not reported"} – ${rec.title || rec.regId} (${rec.regId}${rec.sponsor ? ", " + rec.sponsor : ""})`,
      eventType: "trial_initiation", category: "Clinical", companies: rec.sponsor ? [rec.sponsor] : [], trackedAssets: hits.map(a => a.name), assets: hits.length ? hits.map(a => a.name) : [rec.drug].filter(Boolean), discovered: [], targets: [],
      modality: "Not reported", trialIds: [rec.regId, ...(ct ? [ct.nctId] : [])], subtypes: [], phase: rec.phase, indication: rec.indication || pv.indications.map(i => i.name).join(", "), relevance: "Relevant", verification: "Primary confirmed",
      sources: [{ name: rec.registry, type: "Primary", cat: "Registry", url: rec.url, title: rec.title || rec.regId, published: first, fetched: rec.importedAt }],
      published: first, eventDate: first || "Not reported", firstSeen: rec.importedAt, lastSeen: rec.importedAt, facts, keyFindings, summary: [...facts, ...keyFindings], money: [], boolHits: [], changes: [],
      baselineObservation: true,   // imported in bulk: shown and searchable, never alerted or emailed
      ruleBand: /3|2/.test(rec.phase) ? "High" : "Medium", ruleReason: `Trial imported from ${rec.registry} (${rec.file || "file"}). Phase 2/3 trials are High, others Medium – the same rule as new ClinicalTrials.gov registrations.` };
    ev.scores = { sig: 0, stage: 0, comp: 0, mag: 0, strat: 0, conf: 100 };
    finalise(ev, pv, cfg, notes, Date.now()); out.push(ev);
  }
  return out;
}

/* one-click checks in the registries' own websites (opened in your browser; the drug code is copied for pasting) */
function registryLinks(codes) {
  const c = codes.filter(Boolean)[0] || ""; if (!c) return "";
  const L = [["China registry (CDE)", "https://www.chinadrugtrials.org.cn/"], ["ChiCTR", "https://www.chictr.org.cn/searchproj.html"], ["WHO ICTRP", "https://trialsearch.who.int/"]];
  return `<div class="reglinks small"><b>Check other registries</b> <span class="muted">– opens the site and copies “${esc(c)}” so you can paste it into its search box</span><div class="flex" style="margin-top:6px">${L.map(([l, u]) => `<a class="btn sm" href="${u}" target="_blank" rel="noopener" data-regcopy="${esc(c)}">${IC.ext} ${l}</a>`).join("")}</div></div>`;
}
document.addEventListener("click", e => { const a = e.target.closest("[data-regcopy]"); if (a) { try { navigator.clipboard.writeText(a.dataset.regcopy); } catch { /* clipboard not allowed */ } } });

/* ---------------- automatic import from data/registry/ ----------------
   Drop a file in the project's data\registry folder and the dashboard loads it on start, on Run now and every
   15 minutes – only when the file is new or changed. Names: cde*.csv / china*.xlsx (China Drug Trials) and
   ictrp*.csv / ictrp*.xml (WHO ICTRP). Columns are matched by their headings, as in the import wizard. */
async function importRegistryFile(file, name) {
  const type = /^ictrp/i.test(name) ? "ictrp" : "china", T = EXT_TYPES[type];
  const wb = await readSheet(file), all = wb.get(wb.sheets[0]); if (!all.length) return { added: 0, updated: 0, note: "empty file" };
  const headers = all[0].map(h => String(h || "").trim()), map = {};
  T.fields.forEach(([f]) => { const i = headers.findIndex(h => (T.guess[f] || /^$/).test(h)); if (i >= 0) map[f] = i; });
  if (map.regId === undefined) return { added: 0, updated: 0, note: `no “${T.fields[0][1].replace(" *", "")}” column found` };
  const st = { type, map, hasHeader: true, fileName: name, profileId: "P-global" };
  return extImport(st, extValidate(st, all.slice(1)).filter(x => x.status === "new" || x.status === "exists"));
}
async function autoImportRegistries() {
  let h = null; try { h = await folderHandle(false); } catch { h = null; } if (!h) return 0;
  let dir; try { dir = await (await h.getDirectoryHandle("data")).getDirectoryHandle("registry"); } catch { return 0; }
  const seen = await db.getMeta("regAutoMod", {}), log = []; let total = 0;
  for await (const [name, fh] of dir.entries()) {
    if (fh.kind !== "file" || !/^(cde|china|ictrp)[^.]*\.(csv|tsv|txt|xlsx|xls|xml)$/i.test(name)) continue;
    const f = await fh.getFile(); if (seen[name] === f.lastModified) continue;
    try { const r = await importRegistryFile(f, name); total += r.added + r.updated; seen[name] = f.lastModified; log.push({ name, at: new Date().toISOString(), ...r }); }
    catch (e) { log.push({ name, at: new Date().toISOString(), added: 0, updated: 0, note: e.message }); }
  }
  await db.setMeta("regAutoMod", seen); if (log.length) await db.setMeta("regAutoLog", [...log, ...(await db.getMeta("regAutoLog", []))].slice(0, 30));
  return total;
}
