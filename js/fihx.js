/* =====================================================================
   FIH TRACKER – dashboard across quarters, FIH landscape and downloads
   (ports of the team's tool_template.html dashboard / landscape views, export_excel.ps1,
   export_fih_xlsx.ps1, export_tracker_xlsx.ps1 and the landscape workbook). Uses js/fih.js helpers.
   ===================================================================== */

/* ---------- dashboard: every quarter under the same team funnel, side by side ---------- */
const FIH_SER = [["fih", "FIH", "s1"], ["notfih", "NOT FIH", "s2"], ["excluded", "Excluded", "s3"], ["notsure", "Not sure", "s4"]];
const FIH_DIMS = [
  ["Phase", t => (t.phase || "NA").replace("EARLY_PHASE1", "Early Phase 1").replace("PHASE1/PHASE2", "Phase 1/2").replace("PHASE1", "Phase 1")],
  ["Evidence", t => (t.label || "FIH").replace(/^FIH \(|\)$/g, "").replace("single registration, actual start; no dosing announcement", "single registration (team rule P1)")],
  ["Start month", t => (t.start ? fihFmt(t.start.slice(0, 7)) : "Not reported") + (t.startType === "ESTIMATED" ? " (est.)" : "")],
  ["First site country", t => ((t.countries || "").split("; ")[0] || "Not reported")]];
function fihStats(q) {
  if (!q) return null;
  const c = fihDefaultCrit(q), tr = q.trials.filter(t => fihCritPass(c, t)), n = {};
  FIH_SER.forEach(([k]) => { n[k] = tr.filter(FIH_CATS[k][1]).length; });
  return { q, funnel: fihFunnel(q), trials: tr, n, total: tr.length, fih: tr.filter(FIH_CATS.fih[1]) };
}
function fihDelta(a, b, unit) {
  if (b == null) return '<span class="muted">no comparison</span>';
  const d = Math.round((a - b) * 10) / 10; if (d === 0) return '<span class="muted">no change vs comparison</span>';
  return `<span class="${d > 0 ? "up" : "down"}">${d > 0 ? "▲ +" : "▼ "}${d}${unit || ""}</span> <span class="muted">vs comparison</span>`;
}
function fihRankBars(list, f, max) {
  const t = fihTally(list, f).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])), top = t.slice(0, 8), rest = t.slice(8).reduce((s, x) => s + x[1], 0);
  if (rest) top.push(["Other", rest]);
  const m = Math.max(1, max || 0, ...top.map(x => x[1]));
  return top.length ? `<div class="fihrbars">${top.map(([k, v]) => `<div class="fihrrow" title="${esc(k)}: ${v} FIH trial${v === 1 ? "" : "s"}"><span class="fihrk">${esc(k)}</span><span class="fihrtrack"><span class="fihrbar" style="width:${v / m * 100}%"></span></span><span class="fihrv">${v}</span></div>`).join("")}</div>` : '<p class="small muted" style="margin:0">No FIH trials.</p>';
}
async function fihDash() {
  const f = fihState(), idx = S.fih.index;
  const all = []; for (const e of idx) { const q = await fihQuarter(e.key); all.push({ e, q, s: fihStats(q) }); }
  const ready = all.filter(x => x.s);
  if (!f.dqA || !all.some(x => x.e.key === f.dqA && x.s)) f.dqA = ready.length ? ready[ready.length - 1].e.key : idx[0].key;
  if (!f.dqB || f.dqB === f.dqA) { const i = all.findIndex(x => x.e.key === f.dqA); f.dqB = (all[i - 1] || all[i + 1] || all[i]).e.key; }
  const A = all.find(x => x.e.key === f.dqA), B = all.find(x => x.e.key === f.dqB), a = A && A.s, b = B && B !== A ? B.s : null;
  const sel = (id, cur, l) => `<label class="fc on"><span class="fcap">${l}</span><select id="${id}">${all.map(x => `<option value="${esc(x.e.key)}" ${x.e.key === cur ? "selected" : ""}>${esc(x.e.label)}${x.e.partial ? " (to date)" : ""}${x.s ? "" : " (not readable)"}</option>`).join("")}</select></label>`;
  const tile = (l, v, sub) => `<div class="stile"><div class="sv">${v}</div><div class="sl">${l}</div><div class="sd">${sub}</div></div>`;
  const maxT = Math.max(1, ...ready.map(x => x.s.total));
  let h = `<div class="banner info">All quarters use the same team funnel: not Not-yet-recruiting/Withdrawn/Terminated → Phase 1, 1/2, Early Phase 1 → industry sponsor. Classifications follow the team rulebook (P1–P4) with analyst decisions as final.</div>
    <div class="flex" style="gap:12px;flex-wrap:wrap;margin:12px 0">${sel("fihDqA", f.dqA, "Focus quarter")}${sel("fihDqB", f.dqB, "Compare with")}</div>`;
  if (a) h += `<div class="sctiles fihdtiles">${tile(`FIH trials, ${esc(a.q.label)}`, a.n.fih, fihDelta(a.n.fih, b ? b.n.fih : null))}${tile("FIH share of funnel", fihPct(a.n.fih, a.total) + "%", fihDelta(fihPct(a.n.fih, a.total), b ? fihPct(b.n.fih, b.total) : null, " pts"))}
    ${tile("Trials in funnel", a.total, fihDelta(a.total, b ? b.total : null))}${tile("NOT FIH", a.n.notfih, fihDelta(a.n.notfih, b ? b.n.notfih : null))}${tile("Excluded", a.n.excluded, fihDelta(a.n.excluded, b ? b.n.excluded : null))}${tile("Not sure", a.n.notsure, a.n.notsure ? "needs confirmation" : "none open")}</div>`;
  else h += `<div class="card"><b>${esc(A ? A.e.label : "")} could not be read.</b></div>`;
  h += `<div class="card" style="margin-top:12px"><h3 style="margin-top:0">Classification by quarter</h3><div class="fihlegend">${FIH_SER.map(([, l, s]) => `<span><i class="fihsw ${s}"></i>${l}</span>`).join("")}</div>
    <div class="fihqbars">${all.map(x => `<div class="fihqrow"><a href="#/fih/fih" data-qk="${esc(x.e.key)}">${esc(x.e.label)}</a>${x.s ? `<div class="fihqtrack">${FIH_SER.filter(([k]) => x.s.n[k]).map(([k, l, s]) => `<span class="fihseg ${s}" style="width:${x.s.n[k] / maxT * 100}%" title="${esc(x.e.label)} · ${l}: ${x.s.n[k]} of ${x.s.total} (${fihPct(x.s.n[k], x.s.total)}%)"></span>`).join("")}</div><span class="small">${x.s.n.fih} FIH / ${x.s.total}</span>` : '<div class="fihqtrack small muted">not readable</div><span></span>'}</div>`).join("")}</div></div>
    <div class="card" style="margin-top:12px"><h3 style="margin-top:0">Quarter comparison</h3><div class="tablewrap" style="max-height:none"><table class="qtable"><tr><th>Quarter</th><th>Compiled from CT.gov</th><th>Active (no NYR/Withdrawn/Terminated)</th><th>Phase 1, 1/2, Early 1</th><th>Industry (in funnel)</th><th>FIH</th><th>FIH share</th><th>Δ FIH vs previous quarter</th><th>NOT FIH</th><th>Excluded</th><th>Not sure</th></tr>
    ${all.map((x, i) => { const p = i > 0 ? all[i - 1].s : null, s = x.s; return `<tr><td class="nowrap"><a href="#/fih/fih" data-qk="${esc(x.e.key)}">${esc(x.e.label)}</a></td>${s ? s.funnel.map(v => `<td>${v}</td>`).join("") + `<td><b>${s.n.fih}</b></td><td>${fihPct(s.n.fih, s.total)}%</td><td>${p ? (s.n.fih - p.n.fih > 0 ? "+" : "") + (s.n.fih - p.n.fih) : '<span class="muted">–</span>'}</td><td>${s.n.notfih}</td><td>${s.n.excluded}</td><td>${s.n.notsure}</td>` : '<td colspan="10" class="muted">not readable</td>'}</tr>`; }).join("")}</table></div></div>`;
  if (A && B && B !== A) h += `<div class="card" style="margin-top:12px"><h3 style="margin-top:0">FIH trials: ${esc(A.e.label)} vs ${esc(B.e.label)}</h3>${FIH_DIMS.map(([l, fn]) => { const m = Math.max(a ? Math.max(0, ...fihTally(a.fih, fn).map(x => x[1])) : 0, b ? Math.max(0, ...fihTally(b.fih, fn).map(x => x[1])) : 0);
      return `<h4 class="tsh4">${l}</h4><div class="fihpair"><div><div class="small muted">${esc(A.e.label)}${a ? ` · ${a.n.fih} FIH` : ""}</div>${a ? fihRankBars(a.fih, fn, m) : ""}</div><div><div class="small muted">${esc(B.e.label)}${b ? ` · ${b.n.fih} FIH` : ""}</div>${b ? fihRankBars(b.fih, fn, m) : ""}</div></div>`; }).join("")}</div>
    <div class="card" style="margin-top:12px"><h3 style="margin-top:0">FIH assets</h3><div class="fihpair">${[[A, a], [B, b]].map(([X, s]) => `<div><div class="small muted">${esc(X.e.label)}</div>${s ? `<ul class="small fihalist">${s.fih.slice().sort((x, y) => String(x.fihAsset).localeCompare(String(y.fihAsset))).map(t => `<li><a href="#/fih/fih" data-qk="${esc(X.e.key)}">${esc(t.fihAsset || t.nct)}</a> <span class="muted">${esc(t.nct)} · ${esc(t.sponsor || "")}</span></li>`).join("")}</ul>` : ""}</div>`).join("")}</div></div>`;
  $("#fihBody").innerHTML = h;
  ["fihDqA", "fihDqB"].forEach(id => $("#" + id).onchange = e => { f[id === "fihDqA" ? "dqA" : "dqB"] = e.target.value; fihDash(); });
  $$("[data-qk]").forEach(l => l.onclick = () => { f.q = l.dataset.qk; });
}

/* ---------- FIH landscape (research rules: PART2_RULES.md): Q2 "Final (2)" columns; yellow = needs team review ---------- */
const fihLandSrc = s => String(s || "").replace(/Part 2 research under PART2_RULES\.md/i, "Landscape research").replace(/\bPart 2\b\s*/gi, "");   // older runs stored the source with the "Part 2" wording
const FIH_LCOLS = [["A", "Generic Drug Name"], ["B", "Company"], ["C", "Partner"], ["D", "Clean Target"], ["E", "Other Target Category"], ["F", "Clearn Modality"], ["G", "Modality Detail"], ["H", "Company HQ Country"],
  ["I", "Phil Target Category"], ["J", "Solid/Heme"], ["K", "Potential Indications"], ["L", "Study"], ["M", "Link"], ["N", "Start"], ["O", "Designations"], ["P", "Other info"]];
const FIH_LF = [["lmod", "F", "Modality"], ["lsh", "J", "Solid/Heme"], ["lhq", "H", "HQ country"], ["lphil", "I", "Phil category"]];
const FIH_MASTER = {
  "Clearn Modality": ["ADC", "Small Molecules", "Antibody", "RPT", "Cell Therapy", "TCE", "Vaccines", "Virus"],
  "Other Target Category": ["Inhibitor", "Degrader", "Agonist", "Antagonist", "Modulator", "Blocker", "Activator", "Payload delivery", "T-cell redirection", "Cell-killing", "Immune stimulation", "Gene expression", "NA"],
  "Phil Target Category": ["Surface Antigens / Receptors", "MAPK / Kinase Signaling", "Cell Cycle / Mitosis", "DDR", "Epigenetics / Gene Expression", "Immune Modulation", "Metabolism / Transport", "Viral", "Other", "Unknown"],
  "Solid/Heme": ["Solid", "Heme", "Solid/ Heme"],
  "Modality Detail": ["Bispecific", "Dual-payload", "TOPO1 payload", "MMAE payload", "Exatecan payload", "DxD payload", "Degrader payload (DAC)", "Immune-stimulating (ISAC)", "Peptide-drug conjugate", "Site-specific conjugation", "Degrader (PROTAC)", "Molecular glue degrader", "Covalent", "Allosteric", "CNS-penetrant", "Intratumoral", "Trispecific", "Tetravalent", "Fc-fusion", "Nanobody", "Cytokine fusion", "Masked/conditionally active", "AI-engineered", "Ac-225", "Lu-177", "Pb-212", "I-131", "Cu-67", "Radio-DARPin", "Pretargeted", "Antibody-radioconjugate", "Peptide radioligand", "Small-molecule radioligand", "Autologous CAR-T", "Allogeneic CAR-T", "In vivo CAR-T", "CAR-NK", "TCR-T", "TIL", "Dendritic cell", "Tetraspecific", "Masked (e.g. TRACTr)", "TCR-based", "NK engager (TriKE)", "In vivo-encoded", "mRNA", "Personalised neoantigen", "Peptide", "DNA", "Adenoviral vector", "Oncolytic HSV", "Oncolytic adenovirus", "AAV gene therapy", "Armed (with payload)", "NA"]};
const FIH_HEME = /lymphoma|leuk(a)?emia|myeloma|myelodysplastic|\bMDS\b|\bAML\b|\bCLL\b|\bALL\b|\bDLBCL\b|myeloproliferative|hodgkin|waldenstr|haematolog|hematolog|mastocytosis/i;
const FIH_SOLID = /solid|carcinoma|cancer|tumou?r|sarcoma|melanoma|glioma|glioblastoma|mesothelioma|neuroblastoma|blastoma/i;
const fihCleanCo = v => String(v || "").replace(/,?\s*(Inc\.?|Co\.,?\s*Ltd\.?|Co\.?|Ltd\.?|Limited|GmbH|Corporation|Corp\.?|LLC|S\.A\.|AB|plc|Pty|A\/S|AG|N\.V\.|B\.V\.|K\.K\.)\s*$/i, "").replace(/,?\s*(Inc\.?|Co\.,?\s*Ltd\.?|Ltd\.?)\s*$/i, "").trim();
function fihLandBase(q) {
  if (q.landscape && q.landscape.rows && q.landscape.rows.length) return q.landscape.rows;
  // no researched landscape for this quarter yet: draft rows from the FIH trials (team funnel), registry facts only; everything else is left for the team (PART2_RULES.md)
  const c = fihDefaultCrit(q), todo = "not researched yet (needs an official source)";
  return q.trials.filter(t => fihCritPass(c, t) && FIH.display(t.cls) === "FIH").map(t => {
    const K = t.conditions || "", heme = FIH_HEME.test(K), solid = FIH_SOLID.test(K) && !/^(lymphoma|leukemia)/i.test(K);
    return { A: t.fihAsset || "", B: fihCleanCo(t.sponsor), C: "", D: "NA", E: "NA", F: "NA", G: "NA", H: "NA", I: "Unknown", J: heme && solid ? "Solid/ Heme" : heme ? "Heme" : solid ? "Solid" : "NA", K, L: t.nct, M: t.link, N: t.start || "", O: "NA", P: "", est: t.startType !== "ACTUAL", draft: true,
      review: [..."DEFGHIO".split("").map(fl => ({ field: fl, reason: todo })), { field: "J", reason: "derived from the registry conditions; confirm" }, { field: "A", reason: "asset name as in the registry; clean to code / INN" }] };
  });
}
function fihLandRows(q) {
  const ed = (S.fih.land || {})[q.key] || {};
  return fihLandBase(q).map(r => ed[r.L] ? { ...r, ...ed[r.L], edited: true } : r);
}
function fihLandFiltered(q) {
  const f = fihState(), s = f.text.trim().toLowerCase(), lf = f.lf || {};
  const rows = fihLandRows(q).filter(r => FIH_LF.every(([id, c]) => !lf[id] || r[c] === lf[id])
    && (!lf.lst || (lf.lst === "est" ? r.est : lf.lst === "act" ? !r.est : lf.lst === "rev" ? (r.review || []).length > 0 : lf.lst === "q2" ? r.q2 : true))
    && (!s || FIH_LCOLS.map(([c]) => r[c]).join(" ").toLowerCase().includes(s)));
  const k = /^[A-P]$/.test(f.sort) ? f.sort : "N", dir = f.dir;
  return rows.sort((a, b) => (String(a[k] || "").localeCompare(String(b[k] || "")) || String(a.A).localeCompare(String(b.A))) * dir);
}
function fihLandView(q) {
  const f = fihState(), lf = f.lf || {}, all = fihLandRows(q), rows = fihLandFiltered(q), base = q.landscape && q.landscape.rows && q.landscape.rows.length;
  const nRev = all.filter(r => (r.review || []).length).length, nEst = all.filter(r => r.est).length;
  const sh = c => fihTally(all, r => r[c]).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${esc(k)} <b>${n}</b>`).join(" · ");
  const sel = (id, c, l) => `<select class="in" id="${id}"><option value="">${l}: all</option>${fihTally(all, r => r[c]).map(([v, n]) => `<option value="${esc(v)}" ${lf[id] === v ? "selected" : ""}>${esc(v)} (${n})</option>`).join("")}</select>`;
  return `<div class="card" style="margin-top:12px"><h3 style="margin-top:0">FIH Landscape – ${esc(q.label)}</h3>
    <p class="small muted" style="margin:0 0 8px">${base ? `${esc(fihLandSrc(q.landscape.source))}. ` : `No researched landscape for ${esc(q.label)} yet: these are draft rows for the ${all.length} FIH trials with the registry facts filled in (company, indications, study, start); target, modality, HQ and the other fields are left NA for the team to research. `}
      The FIH trials from Part 1 in the Q2 landscape format. Highlighted cells need team review (hover for the reason). ${nEst} trial(s) have an estimated start only (team rule P4). Values are never guessed: undisclosed = NA. Click a row to edit it; edits are saved for everyone.</p>
    <div class="small muted" style="display:grid;gap:4px"><div><b>Modality:</b> ${sh("F")}</div><div><b>Solid/Heme:</b> ${sh("J")}</div><div><b>HQ country:</b> ${sh("H")}</div></div></div>
    <div class="flex" style="gap:8px;flex-wrap:wrap;margin:12px 0 8px"><input class="in" id="fihText" type="search" placeholder="Search drug, company, target, indication, NCT" value="${esc(f.text)}" style="flex:1;min-width:220px">
      ${FIH_LF.map(([id, c, l]) => sel(id, c, l)).join("")}
      <select class="in" id="lst"><option value="">Rows: all</option>${[["act", "Actual start in quarter", all.length - nEst], ["est", "Estimated start (P4)", nEst], ["rev", "Needs team review", nRev], ["q2", "Also in Q2 landscape", all.filter(r => r.q2).length]].map(([v, l, n]) => `<option value="${v}" ${lf.lst === v ? "selected" : ""}>${l} (${n})</option>`).join("")}</select>
      <span class="small muted">${rows.length} shown</span></div>
    <div class="tablewrap"><table class="qtable fihtable">${fihTh(FIH_LCOLS)}
    ${rows.map(r => { const rv = {}; (r.review || []).forEach(x => { rv[x.field] = (rv[x.field] ? rv[x.field] + " | " : "") + x.reason; }); if (r.est) rv.N = "Estimated start (team rule P4): no actual start yet";
      const td = (c, inner, cls) => `<td class="${cls || "fihw"}${rv[c] ? " fihrev" : ""}"${rv[c] ? ` title="Team review: ${esc(rv[c])}"` : ""}>${inner}</td>`;
      return `<tr data-land="${esc(r.L)}" tabindex="0">${td("A", `<b>${esc(r.A)}</b>${r.q2 ? '<span class="fihflag">In Q2</span>' : ""}${r.edited ? '<span class="fihflag fihovr">edited</span>' : ""}`)}${td("B", esc(r.B))}${td("C", esc(r.C))}${td("D", esc(r.D))}${td("E", esc(r.E), "nowrap")}${td("F", esc(r.F), "nowrap")}
        ${td("G", esc(r.G))}${td("H", esc(r.H), "nowrap")}${td("I", esc(r.I))}${td("J", esc(r.J), "nowrap")}${td("K", esc(r.K))}${td("L", esc(r.L), "nowrap")}<td class="nowrap">${fihLink(r.M, "Open")}</td>
        ${td("N", `<span class="fihdt">${esc(fihFmt(r.N))}<span class="fihty${r.est ? " e" : ""}">${r.est ? "Estimated" : "Actual"}</span></span>`, "nowrap")}${td("O", esc(r.O))}${td("P", esc(r.P), "small fihrem")}</tr>`; }).join("") || '<tr><td colspan="16" class="small muted">No rows match. Clear the search or change a filter.</td></tr>'}</table></div>`;
}
function fihBindLand(q) {
  const f = fihState();
  FIH_LF.map(([id]) => id).concat(["lst"]).forEach(id => { const el = $("#" + id); if (el) el.onchange = e => { f.lf = { ...f.lf, [id]: e.target.value }; pFih("land"); }; });
  $$("[data-land]").forEach(tr => { const open = () => fihLandEdit(q, tr.dataset.land); tr.onclick = e => { if (!e.target.closest("a")) open(); }; tr.onkeydown = e => { if (e.key === "Enter") open(); }; });
}
function fihLandEdit(q, nct) {
  const r = fihLandRows(q).find(x => x.L === nct); if (!r) return;
  const opts = (k, v) => { const list = { F: FIH_MASTER["Clearn Modality"], E: FIH_MASTER["Other Target Category"], I: FIH_MASTER["Phil Target Category"], J: FIH_MASTER["Solid/Heme"] }[k];
    return list ? `<select class="in" data-lk="${k}"><option value="NA">NA</option>${list.map(x => `<option ${x === v ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>` : `<input class="in" data-lk="${k}" value="${esc(v || "")}">`; };
  const m = modalShell("tags", `<div><div class="small muted">${esc(nct)} · ${esc(q.label)} · FIH landscape</div><div class="cim-title">${esc(r.A)}</div></div>`,
    `<p class="small muted" style="margin-top:0">Never guess: a value without an official or secondary source is NA and listed for team review.</p>
    <div class="form">${FIH_LCOLS.filter(([k]) => !["L", "M", "N"].includes(k)).map(([k, l]) => `<label>${k} · ${esc(l)}</label>${opts(k, r[k])}`).join("")}
      <label>Needs team review</label><textarea class="in" id="lrev" rows="4" placeholder="One per line: field letter: reason, e.g. H: HQ not stated by the company">${esc((r.review || []).map(x => `${x.field}: ${x.reason}`).join("\n"))}</textarea>
      <label></label><div class="flex"><button class="btn primary" id="lsave">Save row</button>${r.edited ? '<button class="btn ghost" id="lreset">Undo my edits</button>' : ""}<span id="lmsg" class="small"></span></div></div>`, "");
  const root = m.querySelector ? m : document, key = `fih-land-${q.key}`;
  const store = async v => { const all = await db.getMeta(key, {}); if (v) all[nct] = v; else delete all[nct]; await db.setMeta(key, all); S.fih.land[q.key] = all; closePops(); pFih("land"); };
  root.querySelector("#lsave").onclick = () => { const v = { est: r.est, review: root.querySelector("#lrev").value.split(/\n+/).map(l => /^\s*([A-P])\s*:\s*(.+)$/.exec(l)).filter(Boolean).map(x => ({ field: x[1], reason: x[2].trim() })), by: (window.CI_USER && (window.CI_USER.name || window.CI_USER.email)) || "dashboard", at: new Date().toISOString() };
    root.querySelectorAll("[data-lk]").forEach(el => { v[el.dataset.lk] = el.value.trim(); }); store(v).catch(e => { root.querySelector("#lmsg").textContent = "Not saved: " + e.message; }); };
  const rs = root.querySelector("#lreset"); if (rs) rs.onclick = () => store(null);
}

/* ---------- table export (tab, filters and criteria as shown) ---------- */
const FIH_XCOLS = [["fihAsset", "Asset/Drug Name"], ["nct", "NCT ID"], ["title", "Study Title"], ["phase", "Phase"], ["start", "Study Start Date"], ["startType", "Start Date Type"], ["startQ", "Start Quarter"],
  ["pcd", "Primary Completion Date"], ["pcdType", "PCD Type"], ["pcdQ", "PCD Quarter"], ["comp", "Study Completion Date"], ["compType", "Completion Date Type"], ["status", "Study Status"],
  ["conditions", "Indication"], ["sponsor", "Sponsor"], ["countries", "Country"], ["clsDisplay", "FIH Classification"], ["label", "FIH Evidence Label"], ["remarks", "FIH Evidence/Remarks"], ["link", "CT.gov Link"],
  ["flagsText", "Flags"], ["selectedDate", "Selected FIH Date"], ["perAssetText", "Per-asset Notes"], ["acronym", "Acronym"], ["protocol", "Protocol Number"], ["otherIds", "Other Registry IDs"],
  ["collaborators", "Collaborators"], ["interventions", "Interventions"], ["purpose", "Primary Purpose"], ["enrollment", "Enrolment"], ["enrollmentType", "Enrolment Type"],
  ["firstSubmitted", "First Submitted"], ["firstPosted", "First Posted"], ["lastUpdate", "Last Update"], ["decisionSource", "Decision"]];
const FIH_XALL = [["nct", "NCT ID"], ["title", "Study Title"], ["sponsor", "Sponsor"], ["sponsorClass", "Sponsor class"], ["status", "Study Status"], ["start", "Study Start Date"], ["startType", "Start Date Type"], ["pcd", "Primary Completion Date"], ["pcdType", "PCD Type"], ["comp", "Study Completion Date"], ["compType", "Completion Date Type"],
  ["phase", "Phase"], ["purpose", "Primary purpose"], ["oncology", "Oncology basis"], ["conditions", "Conditions"], ["interventions", "Interventions"], ["countries", "Country"], ["clsDisplay", "Classification"], ["lastUpdate", "Last Update"], ["link", "CT.gov Link"]];
const fihVal = (r, c) => c === "clsDisplay" ? (r.cls ? fihDisp(r) : (r.sponsorClass ? fihNotClassified(r) : "Estimated start")) : c === "flagsText" ? (r.flags || []).join("; ") : c === "perAssetText" ? (r.perAsset || []).join(" | ") : (r[c] == null ? "" : r[c]);
function fihExportTable(q, cat) {
  const crit = fihCrit(q), pass = r => fihCritPass(crit, r);
  if (cat === "land") return { q, list: fihLandFiltered(q), cols: FIH_LCOLS.map(([k, l]) => [k, l]).concat([["review", "Team review (fields: reason)"]]), val: (r, c) => c === "review" ? (r.review || []).map(x => `${x.field}: ${x.reason}`).concat(r.est ? ["N: estimated start (P4)"] : []).join(" | ") : (r[c] == null ? "" : r[c]), tabName: "Landscape Final" };
  if (cat === "all") return { q, list: fihRows(q, "all", pass), cols: FIH_XALL, val: fihVal, tabName: `All ${q.quarter} trials` };
  return { q, list: fihRows(q, cat, pass), cols: FIH_XCOLS, val: fihVal, tabName: (FIH_CATS[cat] || ["Trials"])[0] };
}
const fihCsvText = x => { const c = v => `"${String(v ?? "").replace(/"/g, '""')}"`; return [x.cols.map(k => c(k[1])).join(",")].concat(x.list.map(r => x.cols.map(([k]) => c(x.val(r, k))).join(","))).join("\r\n"); };
const fihFileBase = x => (`FIH_Tracker_${x.q.key}_${x.tabName}` + (fihState().upd === "custom" ? `_updated-${fihState().updFrom || "start"}-to-${fihState().updTo || "today"}` : fihState().upd ? `_updated-${fihState().upd}d` : "") + "_" + new Date().toISOString().slice(0, 10)).replace(/[^A-Za-z0-9_-]+/g, "_");

/* ---------- Excel: styled workbooks (xlsx-js-style; falls back to plain SheetJS) ---------- */
let fihXlsxP = null;
function fihXlsxLib() {
  if (window.XLSX && window.XLSX.__fihStyled) return Promise.resolve(window.XLSX);
  const load = src => new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = () => res(window.XLSX); s.onerror = () => rej(new Error("The Excel library could not be loaded")); document.head.appendChild(s); });
  return (fihXlsxP = fihXlsxP || load("https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js").then(X => { X.__fihStyled = true; return X; })
    .catch(() => window.XLSX ? window.XLSX : load("https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js")).catch(e => { fihXlsxP = null; throw e; }));
}
const FIH_DATEKEYS = ["start", "pcd", "comp", "firstSubmitted", "firstPosted", "lastUpdate", "earlierDate", "prDate", "date", "primaryCompletion"];
const FIH_FILL = { FIH: "C6EFCE", "NOT FIH": "FFC7CE", Excluded: "D9D9D9" };
// cols: [key, label, width]; opt: { links: [keys], rowFill(r) -> rgb, cellStyle(r, key) -> style, numbered }
function fihSheet(X, cols, list, val, opt = {}) {
  const aoa = [cols.map(c => c[1])].concat(list.map((r, i) => cols.map(([k]) => { if (k === "#") return i + 1; const v = val(r, k); if (FIH_DATEKEYS.includes(k) && /^\d{4}-\d{2}-\d{2}$/.test(v)) { const p = v.split("-"); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); } return v; })));
  const ws = X.utils.aoa_to_sheet(aoa, { cellDates: true, dateNF: "dd-mmm-yyyy" });
  const thin = { style: "thin", color: { rgb: "BFBFBF" } }, border = { top: thin, bottom: thin, left: thin, right: thin };
  cols.forEach(([k], j) => {
    const h = ws[X.utils.encode_cell({ r: 0, c: j })]; if (h) h.s = { font: { bold: true, color: { rgb: "FFFFFF" }, name: "Calibri", sz: 11 }, fill: { fgColor: { rgb: "44546A" } }, alignment: { wrapText: true, vertical: "top" }, border };
    list.forEach((r, i) => { const ref = X.utils.encode_cell({ r: i + 1, c: j }); const cell = ws[ref] || (ws[ref] = { t: "s", v: "" });
      const s = { font: { name: "Calibri", sz: 11 }, alignment: { vertical: "top" }, border };
      if (cell.t === "d") { cell.z = "dd-mmm-yyyy"; s.numFmt = "dd-mmm-yyyy"; s.alignment.horizontal = "center"; }
      const rf = opt.rowFill && opt.rowFill(r); if (rf) s.fill = { fgColor: { rgb: rf } };
      const cs = opt.cellStyle && opt.cellStyle(r, k); if (cs) { if (cs.fill) s.fill = { fgColor: { rgb: cs.fill } }; if (cs.font) s.font = { ...s.font, color: { rgb: cs.font } }; if (cs.bold) s.font.bold = true; }
      cell.s = s;
      if ((opt.links || []).includes(k) && /^https:\/\//.test(String(cell.v || ""))) cell.l = { Target: String(cell.v) }; });
  });
  ws["!cols"] = cols.map(c => ({ wch: c[2] || 14 }));
  ws["!autofilter"] = { ref: X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(1, list.length), c: cols.length - 1 } }) };
  ws["!freeze"] = { xSplit: 0, ySplit: 1 };
  return ws;
}
const fihNotes = (X, lines) => { const ws = X.utils.aoa_to_sheet(lines.map(l => [l])); ws["!cols"] = [{ wch: 120 }]; if (ws.A1) ws.A1.s = { font: { bold: true, sz: 13 } }; return ws; };
const fihWidth = k => ({ title: 60, remarks: 70, conditions: 40, perAssetText: 40, interventions: 40, fihAsset: 28, sponsor: 30, label: 34, link: 40, flagsText: 26, selectedDate: 30 }[k] || 14);
async function fihXlsxExport(q, cat) {
  const b = $("#fihXlsx"); if (b) { b.disabled = true; b.textContent = "Preparing Excel…"; }
  try {
    const X = await fihXlsxLib(), x = fihExportTable(q, cat);
    const ws = fihSheet(X, x.cols.map(([k, l]) => [k, l, fihWidth(k)]), x.list, x.val, { links: ["link", "M"],
      cellStyle: (r, k) => k === "clsDisplay" && FIH_FILL[FIH.display(r.cls)] ? { fill: FIH_FILL[FIH.display(r.cls)] } : cat === "land" && (r.review || []).some(v => v.field === k) ? { fill: "FFFF00" } : null });
    const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, `${x.tabName} ${q.label}`.slice(0, 31));
    X.utils.book_append_sheet(wb, fihNotes(X, ["FIH Tracker export", `${q.label}, tab: ${x.tabName}${fihState().upd ? `, ${fihUpdLabel(fihState())}` : ""}, ${x.list.length} rows${fihIsDefault(q) ? "" : " (custom screening criteria)"}`,
      `Source: ClinicalTrials.gov (fetched ${fmtIST(q.ranAt)}), classified under the team FIH rulebook; analyst decisions are final.`, "Date Type columns say ACTUAL or ESTIMATED, exactly as on ClinicalTrials.gov.", `Exported ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`]), "Notes");
    X.writeFile(wb, fihFileBase(x) + ".xlsx", { cellStyles: true });
  } catch (e) { alert("Could not build the Excel file here (" + e.message + "). Use Download CSV instead."); }
  finally { if (b) { b.disabled = false; b.textContent = "Download Excel"; } }
}

/* ---------- workbooks ---------- */
function fihEarlier(t) {
  const a = (t.assets || []).filter(v => v.earlierId && !/^Established/.test(v.status)).sort((u, v) => String(u.earlierDate || "9").localeCompare(String(v.earlierDate || "9")))[0] || (t.assets || []).find(v => v.earlierId);
  return a ? { earlierId: a.earlierId, earlierDate: a.earlierDate, earlierSponsor: a.earlierSponsor } : { earlierId: "", earlierDate: "", earlierSponsor: "" };
}
async function fihWorkbook(kind, q, file) {
  let X; try { X = await fihXlsxLib(); } catch (e) { alert(e.message); return; }
  const wb = X.utils.book_new(), stamp = new Date().toISOString().slice(0, 10);
  const clsFill = k => (r, c) => c === k && FIH_FILL[FIH.display(r.cls)] ? { fill: FIH_FILL[FIH.display(r.cls)] } : null;
  if (kind === "prelim") {   // export_excel.ps1: the full working workbook of one quarter
    const tv = (t, k) => { const e = fihEarlier(t); return k === "classification" ? fihDisp(t) : k === "evidence" ? (t.label || "") : k === "unverified" ? (t.unverifiedNote || "") : k === "#reg" ? "ClinicalTrials.gov" : k === "primaryCompletion" ? (t.pcd || "") : k === "quarter" ? q.label : k in e ? e[k] : (t[k] == null ? "" : t[k]); };
    const C = [["#", "S.No", 6], ["nct", "Primary Trial ID", 13], ["classification", "Final Classification", 30], ["fihAsset", "Asset(s) assessed", 28], ["earlierId", "Earlier Trial ID", 13], ["earlierDate", "Earlier Date", 12], ["earlierSponsor", "Earlier Sponsor", 24],
      ["fihWording", "Registry FIH Wording (quote)", 45], ["prStatement", "Press Release Statement (quote)", 40], ["prSource", "Press Release Source", 24], ["prDate", "Press Release Date", 12], ["prUrl", "Press Release Link", 30],
      ["evidence", "Evidence Strength", 34], ["unverified", "What Could Not Be Verified", 50], ["prSearch", "News Searched (term, hits)", 30], ["title", "Official Study Title", 60], ["acronym", "Acronym", 12], ["protocol", "Protocol Number", 16], ["otherIds", "All Other Registry IDs", 26],
      ["ctrIds", "China CTR IDs (from CT.gov)", 18], ["sponsor", "Lead Sponsor", 28], ["sponsorClass", "Sponsor Type", 12], ["collaborators", "Collaborators", 24], ["countries", "Countries", 24], ["#reg", "Registry Name", 16], ["link", "Official Registry Link", 38], ["studyType", "Study Type", 14], ["phase", "Phase", 14],
      ["allocation", "Allocation", 14], ["model", "Intervention Model", 16], ["masking", "Masking", 12], ["purpose", "Primary Purpose", 14], ["interventions", "Interventions (other names)", 40], ["interventionTypes", "Intervention Type", 16], ["conditions", "Conditions", 35],
      ["oncologyBasis", "Oncology Basis", 18], ["status", "Recruitment Status", 16], ["enrollment", "Enrolment", 10], ["enrollmentType", "Enrolment Type", 12], ["start", "Actual Study Start Date", 12], ["startType", "Start Date Type", 11], ["primaryCompletion", "Primary Completion Date", 12],
      ["firstSubmitted", "First Submitted", 12], ["firstPosted", "First Posted", 12], ["lastUpdate", "Last Update", 12], ["quarter", "Assigned Quarter", 12], ["category", "Monitoring Category", 28]];
    const sheet = (name, list) => X.utils.book_append_sheet(wb, fihSheet(X, C, list, tv, { links: ["link", "prUrl"], cellStyle: clsFill("classification") }), name);
    sheet("FIH (Final)", q.trials.filter(FIH_CATS.fih[1])); sheet("NA - Not confirmed", q.trials.filter(FIH_CATS.notsure[1])); sheet("NOT FIH", q.trials.filter(FIH_CATS.notfih[1])); sheet("Excluded", q.trials.filter(FIH_CATS.excluded[1]));
    X.utils.book_append_sheet(wb, fihSheet(X, [["#", "S.No", 6], ["nct", "Primary Trial ID", 13], ["classification", "Status", 20], ["title", "Official Study Title", 60], ["sponsor", "Lead Sponsor", 28], ["countries", "Countries", 24], ["phase", "Phase", 14], ["interventions", "Interventions (other names)", 40], ["conditions", "Conditions", 35], ["status", "Recruitment Status", 16], ["start", "Estimated Start Date", 12], ["startType", "Start Date Type", 11], ["firstSubmitted", "First Submitted", 12], ["firstPosted", "First Posted", 12], ["lastUpdate", "Last Update", 12], ["link", "Official Registry Link", 38]],
      q.pending, (t, k) => k === "classification" ? fihDisp(t) : (t[k] == null ? "" : t[k]), { links: ["link"] }), "Pending estimated starts");
    const reg = (q.screen || []).filter(r => r.firstPosted && r.firstPosted >= q.from && r.firstPosted <= q.to);
    X.utils.book_append_sheet(wb, fihSheet(X, [["#", "S.No", 6], ["nct", "Primary Trial ID", 13], ["title", "Official Study Title", 60], ["sponsor", "Lead Sponsor", 28], ["countries", "Countries", 24], ["phase", "Phase", 14], ["interventions", "Interventions (other names)", 40], ["conditions", "Conditions", 35], ["status", "Recruitment Status", 16], ["start", "Start Date", 12], ["startType", "Start Date Type", 11], ["firstPosted", "First Posted", 12], ["link", "Official Registry Link", 38]],
      reg, (t, k) => t[k] == null ? "" : t[k], { links: ["link"] }), "Newly registered");
    X.utils.book_append_sheet(wb, fihSheet(X, FIH_XALL.map(([k, l]) => [k, l, fihWidth(k)]), q.screen || [], fihVal, { links: ["link"] }), "All screened trials");
    const assets = q.trials.flatMap(t => (t.assets || []).map(a => ({ nct: t.nct, ...a })));
    X.utils.book_append_sheet(wb, fihSheet(X, [["#", "S.No", 6], ["nct", "Trial ID", 13], ["asset", "Asset", 26], ["type", "Intervention Type", 14], ["aliases", "Names Searched", 30], ["searched", "Search Result per Name", 45], ["status", "Asset Status", 34], ["earlierId", "Earlier Trial ID", 13], ["earlierDate", "Earlier Date", 12], ["earlierType", "Earlier Exposure Type", 24], ["earlierSponsor", "Earlier Sponsor", 24], ["earlierCount", "No. of Earlier Studies", 10]],
      assets, (t, k) => t[k] == null ? "" : t[k]), "Asset checks");
    X.utils.book_append_sheet(wb, fihSheet(X, [["#", "S.No", 6], ["nct", "Trial ID", 13], ["asset", "Asset", 24], ["searchTerm", "Search Term", 18], ["feed", "Feed", 12], ["date", "Date", 12], ["source", "Source", 24], ["official", "Official Source?", 18], ["kind", "Statement Type", 24], ["relation", "Relation to This Trial", 30], ["quote", "Headline (quote)", 60], ["url", "Link", 40]],
      q.trials.flatMap(t => t.prHits || []), (t, k) => t[k] == null ? "" : t[k], { links: ["url"] }), "Press-release hits");
    const run = [["Quarter", q.label], ["Period", `${q.from} – ${q.to}${q.partial ? " (to date)" : ""}`], ["Fetched", fmtIST(q.ranAt)], ["Trials compiled", (q.screen || []).length], ["Trials classified", q.trials.length], ["Pending (estimated start)", q.pending.length], ["Requests", q.run.calls], ["Failed requests", q.run.errors.length], ...Object.entries(q.run.coverage || {})];
    const wr = X.utils.aoa_to_sheet([["Item", "Value"], ...run]); wr["!cols"] = [{ wch: 30 }, { wch: 110 }]; X.utils.book_append_sheet(wb, wr, "Run & coverage");
    X.utils.book_append_sheet(wb, fihNotes(X, ["Method & caveats", ...FIH_METHOD, "PRELIMINARY: built by the dashboard from the latest run; analyst decisions are applied."]), "Method & caveats");
    X.writeFile(wb, `FIH_Trials_${q.year}_${q.quarter}_PRELIMINARY.xlsx`, { cellStyles: true }); return;
  }
  if (kind === "fihonly") {   // export_fih_xlsx.ps1
    const crit = fihCrit(q), list = q.trials.filter(t => fihCritPass(crit, t) && FIH_CATS.fih[1](t)).sort((a, b) => String(a.start).localeCompare(String(b.start)));
    const C = [["fihAsset", "Asset/Drug Name", 28], ["nct", "NCT ID", 13], ["title", "Study Title", 60], ["phase", "Phase", 14], ["start", "Study Start Date", 13], ["startType", "Start Date Type", 11], ["startQ", "Start Quarter", 10], ["pcd", "Primary Completion Date (PCD)", 13], ["pcdType", "PCD Type", 11], ["pcdQ", "PCD Quarter", 10], ["comp", "Study Completion Date", 13], ["compType", "Completion Date Type", 11],
      ["status", "Study Status", 16], ["conditions", "Indication", 40], ["sponsor", "Sponsor", 32], ["countries", "Country", 28], ["clsDisplay", "FIH Classification", 11], ["label", "FIH Evidence Label", 36], ["remarks", "FIH Evidence/Remarks", 80], ["flagsText", "Flags", 24], ["selectedDate", "Selected FIH Date", 34], ["link", "CT.gov Link", 42], ["protocol", "Protocol Number", 18], ["otherIds", "Other Registry IDs", 28], ["enrollment", "Enrolment", 10], ["lastUpdate", "CT.gov Last Update", 13]];
    const est = { start: "startType", pcd: "pcdType", comp: "compType" };
    X.utils.book_append_sheet(wb, fihSheet(X, C, list, fihVal, { links: ["link"], cellStyle: (r, k) => est[k] && r[est[k]] === "ESTIMATED" ? { font: "C06000" } : null }), `FIH ${q.quarter} ${q.year}`);
    X.utils.book_append_sheet(wb, fihNotes(X, [`FIH trials, ${q.label}`, `${list.length} FIH trials in the screening scope${fihIsDefault(q) ? " (team funnel)" : " (custom criteria)"}.`, "Dates in orange are ESTIMATED on ClinicalTrials.gov; all others are ACTUAL.", `Source: ClinicalTrials.gov (fetched ${fmtIST(q.ranAt)}), team FIH rulebook; analyst decisions are final.`, `Exported ${stamp}`]), "Notes");
    X.writeFile(wb, `FIH_Trials_${q.year}_${q.quarter}.xlsx`, { cellStyles: true }); return;
  }
  if (kind === "land") {   // FIH landscape: Landscape Final + Master Sheet (allowed values, extended with the values used)
    const rows = fihLandRows(q).slice().sort((a, b) => String(a.N).localeCompare(String(b.N)));
    X.utils.book_append_sheet(wb, fihSheet(X, FIH_LCOLS.map(([k, l]) => [k, k === "C" ? "" : l, { A: 26, B: 26, K: 40, P: 50, M: 38, G: 20, D: 18 }[k] || 14]), rows, (r, k) => r[k] == null ? "" : r[k],
      { links: ["M"], cellStyle: (r, k) => (r.review || []).some(v => v.field === k) || (k === "N" && r.est) ? { fill: "FFFF00" } : null }), "Landscape Final");
    const lists = { ...FIH_MASTER, "Clean Target": [...new Set(rows.map(r => r.D).filter(v => v && v !== "NA"))].sort(), "Company HQ Country": [...new Set(rows.map(r => r.H).filter(v => v && v !== "NA"))].sort(), Company: [...new Set(rows.map(r => r.B).filter(Boolean))].sort() };
    for (const [k, v] of Object.entries(FIH_MASTER)) lists[k] = [...new Set([...v, ...rows.map(r => r[{ "Clearn Modality": "F", "Other Target Category": "E", "Phil Target Category": "I", "Solid/Heme": "J", "Modality Detail": "G" }[k]]).filter(x => x && x !== "NA").flatMap(x => String(x).split("; "))])];
    const keys = Object.keys(lists), n = Math.max(...keys.map(k => lists[k].length));
    const wm = X.utils.aoa_to_sheet([keys, ...Array.from({ length: n }, (_, i) => keys.map(k => lists[k][i] || ""))]); wm["!cols"] = keys.map(() => ({ wch: 28 }));
    keys.forEach((k, j) => { const c = wm[X.utils.encode_cell({ r: 0, c: j })]; if (c) c.s = { font: { bold: true, color: { rgb: "FFFFFF" } }, fill: { fgColor: { rgb: "44546A" } } }; });
    X.utils.book_append_sheet(wb, wm, "Master Sheet");
    X.utils.book_append_sheet(wb, fihNotes(X, [`${q.quarter} FIH Oncology – landscape`, (q.landscape && fihLandSrc(q.landscape.source)) || "Draft rows from the FIH trials; fields not yet researched are NA and highlighted.", "Yellow cells need team review (PART2_RULES.md: never guess; undisclosed = NA).", `Exported ${stamp}`]), "Notes");
    X.writeFile(wb, `${q.quarter} FIH Oncology ${q.year}.xlsx`, { cellStyles: true }); return;
  }
  if (kind === "tracker") {   // export_tracker_xlsx.ps1: one sheet per quarter; updates in place by NCT ID when the team's file is given
    const cols = ["Asset/Drug Name", "NCT ID", "Study Title", "Phase", "Study Start Date", "Start Date Type", "Start Quarter", "Primary Completion Date (PCD)", "PCD Type", "PCD Quarter", "Study Completion Date", "Completion Date Type", "Study Status", "Indication", "Sponsor", "Country",
      "FIH Classification", "Basis / Evidence", "Selected FIH Date", "Flags", "Decision Source", "Rule Applied", "Tool's Own Finding (if different)", "Sources", "CT.gov Link", "Last Update (CT.gov)", "Analyst notes"];
    const widths = [26, 13, 50, 13, 12, 10, 9, 12, 9, 9, 12, 10, 16, 34, 28, 22, 13, 60, 30, 28, 14, 26, 40, 40, 38, 12, 30];
    let old = null; if (file) { try { old = X.read(await file.arrayBuffer(), { type: "array" }); } catch (e) { alert("That file could not be read as Excel: " + e.message); return; } }
    const quarters = []; for (const e of S.fih.index.filter(e => e.key.startsWith(q.year + "-"))) { const qq = await fihQuarter(e.key); if (qq) quarters.push(qq); }
    const done = new Set();
    for (const qq of quarters) {
      const name = `${qq.quarter} ${qq.year}`; done.add(name);
      const rows = qq.trials.filter(inTeamScope).map(t => {
        const o = (S.fih.overrides || []).find(v => v.nct === t.nct && v.status), disp = FIH.display(t.cls);
        const ids = [...new Set((`${t.remarks} ${(t.perAsset || []).join(" ")} ${(t.toolFinding || {}).remarks || ""}`.match(/NCT\d{8}/g) || []))].filter(x => x !== t.nct);
        const xl = qq.audit && qq.audit.facts && qq.audit.facts[t.nct] && qq.audit.facts[t.nct].analyst;
        const src = [`https://clinicaltrials.gov/study/${t.nct}`, ...ids.map(x => `https://clinicaltrials.gov/study/${x}`), ...(t.prUrl ? [t.prUrl] : [])];
        const tool = t.toolFinding && t.decisionSource === "Manual" && t.toolFinding.classification !== disp ? `${t.toolFinding.classification}: ${t.toolFinding.remarks}` : "";
        const dsrc = t.decisionSource === "Manual" || (xl && FIH.display(/^Not sure/i.test(xl) ? "NA" : xl.replace(/^not fih$/i, "NOT FIH")) === disp) ? "Manual" : (t.decisionSource || "Automated");
        return [(o && o.asset) || t.fihAsset || t.interventions || "", t.nct, t.title, t.phase, t.start, t.startType, t.startQ, t.pcd, t.pcdType, t.pcdQ, t.comp, t.compType, t.status, t.conditions, t.sponsor, t.countries,
          disp, t.remarks, t.selectedDate || "", (t.flags || []).join("; "), dsrc, o ? (o.rule || FIH.ruleOf(o)) : "", tool, src.join(" | "), t.link, t.lastUpdate || "", ""];
      });
      const prevWs = old && old.Sheets[name]; const prev = {}, order = [];
      if (prevWs) for (const r of X.utils.sheet_to_json(prevWs, { header: 1, defval: "" }).slice(1)) { const k = String(r[1] || ""); if (k) { prev[k] = cols.map((_, c) => r[c] ?? ""); order.push(k); } }
      const nw = {}; rows.forEach(r => { nw[r[1]] = r; });
      const keys = [...order, ...rows.map(r => r[1]).filter(k => !order.includes(k))];
      const out = keys.map(k => { if (nw[k]) { const r = nw[k].slice(); if (prev[k]) r[26] = prev[k][26]; r.gone = false; return r; } const r = prev[k].slice(); r[19] = [String(r[19] || ""), "Not in current run"].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join("; "); r.gone = true; return r; });
      const ws = X.utils.aoa_to_sheet([cols, ...out.map(r => r.slice(0, cols.length))]);
      const thin = { style: "thin", color: { rgb: "BFBFBF" } }, border = { top: thin, bottom: thin, left: thin, right: thin };
      cols.forEach((_, j) => { const h = ws[X.utils.encode_cell({ r: 0, c: j })]; if (h) h.s = { font: { bold: true, color: { rgb: "FFFFFF" } }, fill: { fgColor: { rgb: "44546A" } }, alignment: { wrapText: true, vertical: "top" }, border };
        out.forEach((r, i) => { const ref = X.utils.encode_cell({ r: i + 1, c: j }); const cell = ws[ref] || (ws[ref] = { t: "s", v: "" });
          cell.s = { font: { name: "Calibri", sz: 11, color: { rgb: r.gone ? "808080" : "000000" } }, alignment: { vertical: "top" }, border, ...(r[20] === "Manual" && !r.gone ? { fill: { fgColor: { rgb: "FFFF00" } } } : j === 26 ? { fill: { fgColor: { rgb: "F2F2F2" } } } : {}) };
          if (j === 24 && /^https:\/\//.test(String(cell.v || ""))) cell.l = { Target: String(cell.v) }; }); });
      ws["!cols"] = widths.map(w => ({ wch: w })); ws["!autofilter"] = { ref: X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(1, out.length), c: cols.length - 1 } }) }; ws["!freeze"] = { xSplit: 0, ySplit: 1 };
      X.utils.book_append_sheet(wb, ws, name);
    }
    if (old) for (const n of old.SheetNames) if (!done.has(n)) X.utils.book_append_sheet(wb, old.Sheets[n], n);   // the team's other sheets stay as they were
    X.writeFile(wb, `FIH_Tracker_${q.year}.xlsx`, { cellStyles: true });
  }
}
