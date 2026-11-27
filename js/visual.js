/* =====================================================================
   DASHBOARD, INLINE SUMMARIES AND GUIDED TOUR (20 Nov 2026)
   - Dashboard: stat tiles with 12-week sparklines, weekly activity by
     category, priority mix, pipeline race, most active companies,
     company × category heatmap, key-development timeline
   - News tables: clicking a headline expands its summary in place
   - Guided tour: a short walkthrough of the main features
   All charts are plain SVG (no library, work offline). Colours follow a
   fixed, colour-blind-validated categorical order (reference palette
   slots 1-6) and the app's existing priority colours.
   ===================================================================== */

/* ---------------- colour themes ---------------- */
const THEMES = {
  // default: the same quiet palette as Intelligence 360° (white surfaces, slate ink, one blue accent)
  clean: { name: "Clean (Intelligence 360°)", hdr: "#17212A", hdrLine: "#2B363F", accent: "#2747A8", hover: "#2F55C4", ink: "#1D3A8A", soft: "#E7ECFA", line: "#C9D4F2", bg: "#F3F5F4",
    dark: "#1A3480", light: "#8AA4F2", ramp: ["#EEF2FC", "#D6DFF7", "#B4C4EF", "#8AA4E4", "#5E80D4", "#3D5FC4", "#2747A8", "#1A3480"], mark: ["#3D5FC4", "#2747A8"] },
  teal: { name: "Ink & Teal", hdr: "#0e2229", hdrLine: "#1d363d", accent: "#0f766e", hover: "#0d8a80", ink: "#134e48", soft: "#e8f4f2", line: "#b5dbd5", bg: "#f5f7f7",
    dark: "#0b4a45", light: "#5fb3a8", ramp: ["#eef7f6", "#cfe9e5", "#a3d5ce", "#6fbcb2", "#3f9f94", "#1f7f75", "#14635b", "#0c4842"], mark: ["#14a394", "#0f766e"] },
  navy: { name: "Navy & Azure", hdr: "#0d1b31", hdrLine: "#1d2d47", accent: "#2f5fb3", hover: "#3a6dc4", ink: "#1d3f80", soft: "#eef3fb", line: "#c6d4ee", bg: "#f5f6f8",
    dark: "#0d2f5f", light: "#6f9be0", ramp: ["#eef4fc", "#cde2fb", "#9ec5f4", "#6da7ec", "#3987e5", "#256abf", "#184f95", "#0d366b"], mark: ["#3a6fd8", "#2a4fa0"] },
  indigo: { name: "Graphite & Indigo", hdr: "#18181f", hdrLine: "#2a2a35", accent: "#4f46e5", hover: "#6058ef", ink: "#312e81", soft: "#eff0fe", line: "#c9cbf7", bg: "#f6f6f8",
    dark: "#2e2a8f", light: "#9a96ef", ramp: ["#f1f1fe", "#dedffd", "#c3c4fa", "#a3a2f5", "#7f7bee", "#5f57e2", "#4338ca", "#312e81"], mark: ["#6d66f0", "#4338ca"] }
};
const themeKey = () => (S.app && THEMES[S.app.theme]) ? S.app.theme : "clean";
const T = () => THEMES[themeKey()];
function applyTheme(k) {
  const t = THEMES[k] || THEMES.clean, r = document.documentElement.style;
  Object.entries({ "--hdr": t.hdr, "--hdr-line": t.hdrLine, "--accent": t.accent, "--accent-hover": t.hover, "--accent-ink": t.ink, "--accent-soft": t.soft, "--accent-line": t.line,
    "--blue": t.accent, "--blue-soft": t.soft, "--bg": t.bg, "--mark-a": t.mark[0], "--mark-b": t.mark[1] }).forEach(([n, v]) => r.setProperty(n, v));
}

/* ---------------- chart helpers ---------------- */
const DCAT = [["Clinical", "Clinical"], ["Regulatory", "Regulatory"], ["BD", "Deals"], ["Commercial", "Commercial"], ["Scientific", "Scientific"], ["Corporate", "Corporate"]];
const DCOL = { Clinical: "#2a78d6", Regulatory: "#eb6834", BD: "#1baf7a", Commercial: "#eda100", Scientific: "#e87ba4", Corporate: "#008300" };   // fixed order, never re-assigned by rank
const BAND_COL = { High: "#E8590C", Medium: "#2563EB", Low: "#C9CFD8" };   // High orange, Medium blue, Low grey (summary template)
const SEQ_ = () => T().ramp;   // one hue, light → dark (follows the theme)
const GRID = "#e6eaf0", INK2 = "#5b6b80";
const DAY = 86400000;
const nice = v => { if (v <= 5) return 5; const p = Math.pow(10, Math.floor(Math.log10(v))); const m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; };
const tipAttr = t => `data-tip="${esc(t)}"`;
function roundTop(x, y, w, h, r) { r = Math.min(r, h, w / 2); return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`; }
function roundRight(x, y, w, h, r) { r = Math.min(r, w, h / 2); return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`; }
const legend = items => `<div class="vlegend">${items.map(([c, l]) => `<span><i style="background:${c}"></i>${esc(l)}</span>`).join("")}</div>`;
const weeksBack = n => { const now = new Date(); now.setHours(0, 0, 0, 0); const mon = new Date(now - ((now.getDay() + 6) % 7) * DAY); return [...Array(n)].map((_, i) => new Date(+mon - (n - 1 - i) * 7 * DAY)); };
const fmtDay = d => d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/* the events the dashboard works on: current scope + all header filters (date handled per chart) */
function dashEvents(withDate) { return [...new Map(applyFilters(scopeEvents(), withDate ? {} : { ignore: ["date"] }).map(e => [e.id, e])).values()]; }

/* ---------------- stat tiles ---------------- */
function statTile({ label, value, delta, spark, go, hint }) {
  const max = Math.max(1, ...spark), W = 120, H = 28;
  const pts = spark.map((v, i) => [i * (W / (spark.length - 1)), H - 3 - (v / max) * (H - 6)]);
  const path = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
  const last = pts[pts.length - 1];
  return `<button class="stile" ${go ? `data-dgo="${esc(go)}"` : ""} title="${esc(hint || "")}">
    <div class="sl">${esc(label)}</div><div class="sv">${value.toLocaleString("en-GB")}</div>
    <div class="sd">${delta}</div>
    <svg viewBox="0 0 ${W} ${H}" class="spark" aria-hidden="true"><path d="${path}" fill="none" stroke="#c3cbd6" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${last[0]}" cy="${last[1]}" r="3.5" fill="${T().accent}" stroke="#fff" stroke-width="2"/></svg></button>`;
}

/* ---------------- charts ---------------- */
const WCAT_ = () => [["Clinical", "Clinical", T().ramp[5]], ["Regulatory", "Regulatory", "#d9822b"], ["BD", "Deals", "#8e6bbf"], ["Other", "Other", "#cdd3db"]];
const wcatOf = e => ["Clinical", "Regulatory", "BD"].includes(e.category) ? e.category : "Other";
function weeklyStack(evs) {
  const WCAT = WCAT_();
  const weeks = weeksBack(12), W = 640, H = 190, L = 34, B = 26, T = 8, plotW = W - L - 8, plotH = H - B - T;
  const data = weeks.map(w => { const end = +w + 7 * DAY, inW = evs.filter(e => { const t = new Date(evDate(e)); return t >= w && t < end; }); return Object.fromEntries(WCAT.map(([k]) => [k, inW.filter(e => wcatOf(e) === k).length])); });
  const totals = data.map(d => Object.values(d).reduce((a, b) => a + b, 0)), ymax = nice(Math.max(1, ...totals));
  const slot = plotW / weeks.length, bw = Math.min(24, slot * 0.6);
  let s = "";
  [0, ymax / 2, ymax].forEach(v => { const y = T + plotH - (v / ymax) * plotH; s += `<line x1="${L}" x2="${W - 8}" y1="${y}" y2="${y}" stroke="${GRID}"/><text x="${L - 6}" y="${y + 4}" text-anchor="end" class="vt">${v}</text>`; });
  weeks.forEach((w, i) => {
    const x = L + i * slot + (slot - bw) / 2; let y = T + plotH;
    const segs = WCAT.map(([k, l, c]) => [k, l, data[i][k], c]).filter(x2 => x2[2]);
    segs.forEach(([k, l, v, c], j) => { const h = (v / ymax) * plotH, top = j === segs.length - 1; const hh = Math.max(1, h - (top ? 0 : 2)); y -= h;
      s += top ? `<path d="${roundTop(x, y, bw, hh, 4)}" fill="${c}" ${tipAttr(`Week of ${fmtDay(w)}\n${l}: ${v}`)}/>` : `<rect x="${x}" y="${y + 2}" width="${bw}" height="${hh}" fill="${c}" ${tipAttr(`Week of ${fmtDay(w)}\n${l}: ${v}`)}/>`; });
    if (totals[i]) s += `<rect x="${L + i * slot}" y="${T}" width="${slot}" height="${plotH}" fill="transparent" ${tipAttr(`Week of ${fmtDay(w)}\nTotal: ${totals[i]}\n${segs.map(([, l, v]) => `${l}: ${v}`).join("\n")}`)} class="vhit"/>`;
    if (i % 2 === 0 || i === weeks.length - 1) s += `<text x="${L + i * slot + slot / 2}" y="${H - 8}" text-anchor="middle" class="vt">${fmtDay(w)}</text>`;
  });
  s += `<line x1="${L}" x2="${W - 8}" y1="${T + plotH}" y2="${T + plotH}" stroke="#cfd6e0"/>`;
  return `${legend(WCAT.map(([, l, c]) => [c, l]))}<svg viewBox="0 0 ${W} ${H}" class="vchart" role="img" aria-label="Developments per week by category">${s}</svg>`;
}
function priorityMix(evs) {
  const counts = BANDS.map(b => [b, evs.filter(e => e.band === b).length]).filter(x => x[1]), tot = counts.reduce((a, b) => a + b[1], 0);
  if (!tot) return '<div class="small muted">No developments in this period.</div>';
  return `<div class="segbar">${counts.map(([b, n]) => `<span style="flex:${n};background:${BAND_COL[b]}" ${tipAttr(`${b}: ${n} (${Math.round(100 * n / tot)}%)`)} data-dband="${b}"></span>`).join("")}</div>
    <div class="seglist">${counts.map(([b, n]) => `<button data-dband="${b}"><i style="background:${BAND_COL[b]}"></i><span>${b}</span><b>${n}</b><span class="muted">${Math.round(100 * n / tot)}%</span></button>`).join("")}</div>`;
}
const STAGES = ["Phase 1", "Phase 2", "Phase 3", "Approved"];
function pipelineRace() {
  const rows = scopeAssets().map(a => ({ a, s: assetStatus(a) })).filter(x => assetMatch(x.a.name, x.a.company, x.s.top))
    .sort((x, y) => STAGES.indexOf(y.s.top) - STAGES.indexOf(x.s.top) || x.a.name.localeCompare(y.a.name)).slice(0, 12);
  if (!rows.length) return '<div class="small muted">No tracked drugs in this scope. Add them in Monitoring Setup › Profiles.</div>';
  const W = 640, L = 190, R = 70, rh = 26, H = rows.length * rh + 26, cw = (W - L - R) / STAGES.length;
  let s = STAGES.map((st, i) => `<line x1="${L + (i + 1) * cw}" x2="${L + (i + 1) * cw}" y1="18" y2="${H}" stroke="${GRID}"/><text x="${L + (i + 0.5) * cw}" y="12" text-anchor="middle" class="vt">${st}</text>`).join("") + `<line x1="${L}" x2="${L}" y1="18" y2="${H}" stroke="#cfd6e0"/>`;
  rows.forEach((r, i) => {
    const y = 22 + i * rh, k = STAGES.indexOf(r.s.top), tip = `${r.a.name}${r.a.company ? ` (${r.a.company})` : ""}\nHighest stage: ${r.s.top}\n${r.s.active.length} active trial(s) · ${r.s.recent} news items in 90 days`;
    s += `<text x="${L - 10}" y="${y + 11}" text-anchor="end" class="vl" data-ent="asset" data-name="${esc(r.a.name)}" style="cursor:pointer">${esc(r.a.name.length > 22 ? r.a.name.slice(0, 21) + "…" : r.a.name)}</text>`;
    s += `<text x="${L - 10}" y="${y + 22}" text-anchor="end" class="vt">${esc((r.a.company || "").slice(0, 26))}</text>`;
    if (k >= 0) { const w = (k + 1) * cw - 6; s += `<path d="${roundRight(L, y + 5, w, 10, 4)}" fill="${T().accent}" ${tipAttr(tip)} data-ent="asset" data-name="${esc(r.a.name)}" style="cursor:pointer"/><text x="${L + w + 6}" y="${y + 14}" class="vt">${r.s.active.length ? r.s.active.length + " active" : ""}</text>`; }
    else s += `<text x="${L + 6}" y="${y + 14}" class="vt" ${tipAttr(tip)}>Stage not reported</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="vchart" role="img" aria-label="Tracked drugs by highest development stage">${s}</svg>`;
}
function topCompanies(evs) {
  const m = {}; evs.forEach(e => e.companies.slice(0, 1).forEach(c => (m[c] = (m[c] || 0) + 1)));
  const rows = Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 8); if (!rows.length) return '<div class="small muted">No company activity in this period.</div>';
  const W = 420, L = 150, rh = 28, H = rows.length * rh + 4, max = Math.max(...rows.map(r => r[1]));
  return `<svg viewBox="0 0 ${W} ${H}" class="vchart" role="img" aria-label="Most active companies">${rows.map(([c, n], i) => { const y = 4 + i * rh, w = Math.max(4, (n / max) * (W - L - 44));
    return `<text x="${L - 10}" y="${y + 14}" text-anchor="end" class="vl">${esc(c.length > 20 ? c.slice(0, 19) + "…" : c)}</text><path d="${roundRight(L, y + 5, w, 12, 4)}" fill="${T().accent}" data-dco="${esc(c)}" style="cursor:pointer" ${tipAttr(`${c}: ${n} developments\nClick to filter by this company`)}/><text x="${L + w + 6}" y="${y + 15}" class="vt">${n}</text>`; }).join("")}</svg>`;
}
function heatmap(evs) {
  const m = {}; evs.forEach(e => e.companies.slice(0, 1).forEach(c => { m[c] = m[c] || {}; m[c][e.category] = (m[c][e.category] || 0) + 1; }));
  const cos = Object.entries(m).map(([c, v]) => [c, Object.values(v).reduce((a, b) => a + b, 0)]).sort((a, b) => b[1] - a[1]).slice(0, 8).map(x => x[0]);
  if (!cos.length) return '<div class="small muted">No company activity in this period.</div>';
  const max = Math.max(1, ...cos.flatMap(c => DCAT.map(([k]) => (m[c][k] || 0))));
  const SEQ = SEQ_(), step = v => v ? SEQ[Math.min(SEQ.length - 1, 1 + Math.floor((v / max) * (SEQ.length - 2)))] : "#f4f6f8";
  const SHORT = { Clinical: "Clin.", Regulatory: "Reg.", BD: "Deals", Commercial: "Comm.", Scientific: "Sci.", Corporate: "Corp." };
  return `<table class="heat"><colgroup><col style="width:34%">${DCAT.map(() => "<col>").join("")}</colgroup><tr><th></th>${DCAT.map(([k, l]) => `<th title="${l}">${SHORT[k]}</th>`).join("")}</tr>${cos.map(c => `<tr><th title="${esc(c)}">${esc(c)}</th>${DCAT.map(([k, l]) => { const v = m[c][k] || 0, bg = step(v), dark = SEQ.indexOf(bg) >= 4;
    return `<td style="background:${bg};color:${dark ? "#fff" : "#1b2a41"}" ${tipAttr(`${c} · ${l}: ${v}`)} ${v ? `data-dco="${esc(c)}"` : ""}>${v || ""}</td>`; }).join("")}</tr>`).join("")}</table>
    <div class="heatkey small muted">Fewer <span>${SEQ.slice(1).map(c => `<i style="background:${c}"></i>`).join("")}</span> More</div>`;
}
function keyTimeline(evs) {
  const end = Date.now(), start = end - 90 * DAY, W = 640, L = 86, Rr = 12, lane = 26, H = DCAT.length * lane + 30;
  const pts = evs.filter(e => e.band === "High").map(e => ({ e, t: +new Date(evDate(e)) })).filter(p => p.t >= start && p.t <= end);
  const X = t => L + ((t - start) / (end - start)) * (W - L - Rr);
  let s = DCAT.map(([k, l], i) => `<line x1="${L}" x2="${W - Rr}" y1="${14 + i * lane}" y2="${14 + i * lane}" stroke="${GRID}"/><text x="${L - 10}" y="${18 + i * lane}" text-anchor="end" class="vt">${l}</text>`).join("");
  [0, 30, 60, 90].forEach(d => { const t = end - d * DAY; s += `<text x="${X(t)}" y="${H - 6}" text-anchor="middle" class="vt">${d ? fmtDay(new Date(t)) : "Today"}</text>`; });
  pts.forEach(p => { const i = DCAT.findIndex(([k]) => k === p.e.category); if (i < 0) return;
    const r = 6;
    s += `<circle cx="${X(p.t).toFixed(1)}" cy="${14 + i * lane}" r="${r}" fill="${T().dark}" stroke="#fff" stroke-width="2" data-ev="${esc(p.e.id)}" class="vdot" ${tipAttr(`${p.e.band} · ${fmtIST(evDate(p.e), true)}\n${p.e.headline.slice(0, 110)}\nClick for details`)}/>`; });
  return `${legend([[T().dark, "High priority"]])}
    <svg viewBox="0 0 ${W} ${H}" class="vchart" role="img" aria-label="High-priority developments over the last 90 days">${s}</svg>`;
}

/* ---------------- "in brief": plain sentences built from the data (no AI) ---------------- */
function briefItems(cur) {
  const n = p => cur.filter(p).length, cos = {};
  cur.forEach(e => e.companies.slice(0, 1).forEach(c => (cos[c] = (cos[c] || 0) + 1)));
  const top = Object.entries(cos).sort((a, b) => b[1] - a[1])[0];
  return [
    [n(e => e.eventType === "trial_initiation"), "new trial|new trials", "registered", { etype: "trial_initiation" }],
    [n(e => e.eventType === "topline_readout"), "clinical readout|clinical readouts", "", { etype: "topline_readout" }],
    [n(e => ["regulatory_decision", "crl"].includes(e.eventType)), "regulatory decision|regulatory decisions", "", { cat: "Regulatory" }],
    [n(e => e.eventType === "trial_termination"), "trial stopped|trials stopped", "", { etype: "trial_termination" }],
    [n(e => e.category === "BD"), "deal|deals", "", { cat: "BD" }],
    top ? [top[1], `most active: ${top[0]}`, "", { company: top[0] }, true] : null
  ].filter(x => x && x[0]).map(([v, l, suf, f, raw]) => ({ v, text: raw ? l : `${(v === 1 ? l.split("|")[0] : l.split("|")[1])}${suf ? " " + suf : ""}`, f, raw }));
}
function briefStrip(cur, period) {
  const items = briefItems(cur);
  return `<div class="brief"><span class="bl">In brief · ${esc(period)}</span>${items.length ? items.map((it, i) => `<button class="bi" data-brief="${i}">${it.raw ? `${esc(it.text)} <b>(${it.v})</b>` : `<b>${it.v}</b> ${esc(it.text)}`}</button>`).join('<span class="bsep"></span>') : '<span class="muted">A quiet period – no major developments.</span>'}</div>`;
}
const periodLabel = () => S.f.date === "custom" ? customLabel() : ({ "1": "last 24 hours", "7": "last 7 days", "30": "last 30 days", "90": "last 90 days", "365": "last 12 months", all: "all history" })[S.f.date] || "this period";

/* one-page leadership briefing: opens a print-ready page (Save as PDF from the print dialog) */
function openBriefing() {
  const cur = dashEvents(true), all = dashEvents(false), ps = activeProfiles(), scope = S.pid === "all" ? "All indication profiles" : (ps[0] || {}).name || "";
  const kpi = (l, v) => `<div class="k"><div class="kv">${v}</div><div class="kl">${l}</div></div>`;
  const top = cur.filter(e => e.band === "High").slice(0, 8);
  const t = T(), when = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>CI briefing – ${esc(scope)} – ${when}</title>
  <style>@page{size:A4;margin:14mm} *{box-sizing:border-box} body{font-family:Inter,"Segoe UI",Arial,sans-serif;color:#18243a;font-size:11.5px;margin:0}
  .hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid ${t.accent};padding-bottom:8px;margin-bottom:12px} .hd h1{font-size:20px;margin:0;letter-spacing:-.02em} .hd .s{color:#667085;font-size:11px}
  .ks{display:grid;grid-template-columns:repeat(6,1fr);gap:8px;margin-bottom:10px} .k{border:1px solid #e5e8ed;border-radius:8px;padding:8px 10px} .kv{font-size:20px;font-weight:700} .kl{font-size:9px;text-transform:uppercase;letter-spacing:.07em;color:#98a2b3;font-weight:600}
  .br{background:${t.soft};border-radius:8px;padding:8px 12px;margin-bottom:12px;font-size:11.5px} .br b{color:${t.ink}}
  h2{font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:#667085;margin:14px 0 6px} .g{display:grid;grid-template-columns:1fr 1fr;gap:14px} svg{width:100%;height:auto}
  .vt{font-size:10px;fill:#8a94a6} .vl{font-size:11px;fill:#344054} .vlegend{display:flex;gap:10px;font-size:10px;margin-bottom:4px} .vlegend i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:4px}
  .it{border-top:1px solid #eef0f3;padding:7px 0;break-inside:avoid} .it .t{font-weight:600;font-size:12px} .it .m{color:#667085;font-size:10.5px;margin:2px 0} .it q{color:#344054}
  .p{display:inline-block;font-size:9.5px;font-weight:700;border-radius:4px;padding:1px 6px;margin-right:6px} .p-High{background:#fdeceb;color:#b42318}
  .ft{margin-top:14px;border-top:1px solid #e5e8ed;padding-top:6px;color:#98a2b3;font-size:9.5px}</style></head><body>
  <div class="hd"><div><div class="s">Competitive intelligence briefing</div><h1>${esc(scope)}</h1></div><div class="s">${esc(periodLabel())} · generated ${when}</div></div>
  <div class="ks">${kpi("Developments", cur.length)}${kpi("High priority", cur.filter(e => e.band === "High").length)}${kpi("Trial updates", cur.filter(e => e.kind === "Registry").length)}${kpi("Regulatory", cur.filter(e => e.category === "Regulatory").length)}${kpi("Deals & M&A", cur.filter(e => e.category === "BD").length)}${kpi("Unverified", cur.filter(e => e.verification !== "Primary confirmed").length)}</div>
  <div class="br"><b>In brief:</b> ${briefItems(cur).map(it => it.raw ? `${esc(it.text)} (${it.v})` : `<b>${it.v}</b> ${esc(it.text)}`).join(" · ") || "a quiet period."}</div>
  <div class="g"><div><h2>Activity by week</h2>${weeklyStack(all)}</div><div><h2>Pipeline race</h2>${pipelineRace()}</div></div>
  <h2>Key developments</h2>${top.map(e => `<div class="it"><div class="t"><span class="p p-${e.band}">${e.band}</span>${esc(e.headline)}</div><div class="m">${esc(e.companies[0] || "")}${e.companies[0] ? " · " : ""}${esc(e.eventLabel)} · ${fmtIST(evDate(e), true)} · ${esc(e.sources[0].name)}</div>${(e.summary || [])[0] ? `<q>${esc(e.summary[0].slice(0, 320))}</q>` : ""}</div>`).join("") || "<p>No High-priority developments in this period.</p>"}
  <div class="ft">Facts are quoted from the linked sources; priorities are rule-based. Unverified items are flagged in the dashboard. Pharma CI Monitor.</div>
  <script>window.onload=()=>setTimeout(()=>window.print(),300)<\/script></body></html>`;
  const w = window.open("", "_blank"); if (!w) { alert("Allow pop-ups for this page to open the briefing."); return; }
  w.document.open(); w.document.write(html); w.document.close();
}

/* ---------------- the page ---------------- */
function pDashboard() {
  const all = dashEvents(false), cur = dashEvents(true);
  // the period and the one just before it, of the same length (a custom range compares with the days before it)
  const pr = periodRange(), pEnd = pr.until || Date.now(), span = pr.since ? pEnd - pr.since : 0;
  const days = span ? Math.max(1, Math.round(span / DAY)) : null;
  const prevCount = pred => { if (!days) return null; const a = pr.since - span, b = pr.since; return all.filter(e => { const t = +new Date(evDate(e)); return t >= a && t < b && pred(e); }).length; };
  const weeks = weeksBack(12);
  const sparkOf = pred => weeks.map(w => all.filter(e => { const t = new Date(evDate(e)); return t >= w && t < +w + 7 * DAY && pred(e); }).length);
  const tile = (label, pred, go, hint) => { const v = cur.filter(pred).length, p = prevCount(pred);
    const per = days === 1 ? "24 h" : `${days} d`;
    const delta = p == null ? '<span class="muted">all history</span>' : v === p ? `<span class="muted">= prior ${per}</span>` : `<span class="${v > p ? "up" : "down"}">${v > p ? "▲" : "▼"} ${Math.abs(v - p)}</span> <span class="muted">vs prior ${per}</span>`;
    return statTile({ label, value: v, delta, spark: sparkOf(pred), go, hint }); };
  const ps = activeProfiles(), scopeName = S.pid === "all" ? "All indication profiles" : (ps[0] || {}).name || "";
  filterNote("tiles and the priority mix follow the date filter; the weekly chart and sparklines show 12 weeks and the timeline 90 days. All other filters apply everywhere.");
  $("#main").innerHTML = `<div class="dhead"><div><h2>Dashboard</h2><p class="lead">${esc(scopeName)} · click any number, bar or dot to drill in. Sparklines show the last 12 weeks.</p></div>
      <span class="flex noprint" style="margin-left:auto"><button class="btn" id="briefPdf">${IC.ext} Briefing PDF</button><button class="btn" id="tourBtn2">${IC.play} Take the tour</button></span></div>
    ${welcomeBox()}
    ${briefStrip(cur, periodLabel())}
    <div class="stiles">
      ${tile("All developments", () => true, "news/latest|", "Every relevant development in the period")}
      ${tile("High priority", e => e.band === "High", "news/latest|hi", "Items that need attention now")}
      ${tile("Trial updates", e => e.kind === "Registry", "news/latest|Trials", "Changes detected in ClinicalTrials.gov records")}
      ${tile("Regulatory", e => e.category === "Regulatory", "news/latest|Regulatory", "Approvals, submissions, designations, label changes")}
      ${tile("Deals & M&A", e => e.category === "BD", "news/latest|BD", "Licensing, partnerships, acquisitions")}
      ${tile("Clinical readouts", e => e.eventType === "topline_readout", "news/latest|et:topline_readout", "Topline and registry results")}
    </div>
    <div class="dgrid">
      <div class="card dspan2"><div class="ch"><h3>Activity by week</h3><span class="small muted">12 weeks</span></div>${weeklyStack(all)}</div>
      <div class="card"><div class="ch"><h3>Priority mix</h3><span class="small muted">this period</span></div>${priorityMix(cur)}
        <div class="ch" style="margin-top:16px"><h3>Most active companies</h3></div>${topCompanies(cur)}</div>
      <div class="card dspan2"><div class="ch"><h3>Key developments – last 90 days</h3><span class="small muted">High priority</span></div>${keyTimeline(all)}</div>
      <div class="card"><div class="ch"><h3>Who is doing what</h3><span class="small muted">this period</span></div>${heatmap(cur)}</div>
      <div class="card dspan2"><div class="ch"><h3>Pipeline race</h3><span class="small muted">highest stage</span></div>${pipelineRace()}</div>
      <div class="card"><div class="ch"><h3>Latest high priority</h3><a href="#" data-dgo="news/latest|hi" class="small">See all →</a></div>
        ${cur.filter(e => e.band === "High").slice(0, 6).map(e => `<div class="dlist" data-ev="${esc(e.id)}">${pill(e.band)}<div><b>${esc(e.headline.length > 110 ? e.headline.slice(0, 108) + "…" : e.headline)}</b><div class="small muted">${esc(e.companies[0] || "")}${e.companies[0] ? " · " : ""}${esc(e.eventLabel)} · ${fmtIST(evDate(e), true)}</div></div></div>`).join("") || '<div class="small muted">Nothing High in this period.</div>'}</div>
    </div>`;
  bindDashboard();
}
function bindDashboard() {
  $$("[data-dgo]").forEach(b => b.onclick = ev => { ev.preventDefault(); const [route, x] = b.dataset.dgo.split("|"); const [sec, tab] = route.split("/");
    S.f.cat = ""; S.curView = null; if (x === "hi") S.f.band = "High"; if (["Trials", "Regulatory", "BD"].includes(x)) S.f.cat = x; if (x && x.startsWith("et:")) S.f.etype = x.slice(3);
    go(sec, tab); });
  $$("[data-dband]").forEach(b => b.onclick = () => { S.f.band = b.dataset.dband; S.curView = null; go("news", "latest"); });
  $$("[data-dco]").forEach(b => b.onclick = () => { S.f.company = b.dataset.dco; S.curView = null; go("news", "latest"); });
  $("#tourBtn2") && ($("#tourBtn2").onclick = () => startTour()); bindWelcome();
  $("#briefPdf") && ($("#briefPdf").onclick = openBriefing);
  const bi = briefItems(dashEvents(true));
  $$("[data-brief]").forEach(b => b.onclick = () => { const it = bi[+b.dataset.brief]; if (!it) return; S.curView = null; S.f.cat = "";
    if (it.f.etype) S.f.etype = it.f.etype; if (it.f.company) S.f.company = it.f.company; if (it.f.cat) S.f.cat = it.f.cat; go("news", "latest"); });
}

/* hover tooltip shared by all charts */
(() => {
  const tip = document.createElement("div"); tip.className = "vtip"; document.body.appendChild(tip);
  document.addEventListener("mouseover", e => { const t = e.target.closest && e.target.closest("[data-tip]"); if (!t) { tip.style.display = "none"; return; } tip.innerHTML = esc(t.dataset.tip).replace(/\n/g, "<br>"); tip.style.display = "block"; });
  document.addEventListener("mousemove", e => { if (tip.style.display !== "block") return; const x = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8), y = e.clientY + 16 + tip.offsetHeight > innerHeight ? e.clientY - tip.offsetHeight - 10 : e.clientY + 16; tip.style.left = x + "px"; tip.style.top = y + "px"; });
  document.addEventListener("scroll", () => (tip.style.display = "none"), true);
})();

/* ---------------- news tables: click a headline to read its summary in place ---------------- */
/* pop-ups: summary and tags */
const scopedEvent = id => (typeof scopeEvents === "function" && scopeEvents().find(x => x.id === id)) || S.events.find(x => x.id === id);
function closePops() { $$(".cimodal").forEach(x => x.remove()); $$("tr.row.msel").forEach(r => r.classList.remove("msel")); }
function modalShell(cls, head, body, foot) {
  closePops();
  const m = document.createElement("div"); m.className = "cimodal " + cls;
  m.innerHTML = `<div class="cim-box" role="dialog" aria-modal="true"><div class="cim-head">${head}<button class="cim-x" title="Close (Esc)">${IC.x}</button></div><div class="cim-body">${body}</div>${foot ? `<div class="cim-foot">${foot}</div>` : ""}</div>`;
  document.body.appendChild(m);
  m.onclick = ev => { if (ev.target === m || ev.target.closest(".cim-x")) m.remove(); };
  return m;
}
function openSummaryModal(id) {
  const e = scopedEvent(id); if (!e) return; const n = noteOf(e);
  const m = modalShell("sum", `<div class="cim-title">Summary</div>`,
    tcSummary(e) + tcBox(e),   // clinical items: the trial compared with earlier trials of the drug (js/trialcompare.js)
    `<button class="btn sm primary" data-mopen>Open full details</button>${e.sources[0].url ? `<a class="btn sm" href="${esc(e.sources[0].url)}" target="_blank" rel="noopener">${IC.ext} Open source</a>` : ""}<button class="btn sm" data-mtags>${IC.bookmark} Edit tags</button><button class="btn sm" data-msave>${n.saved ? IC.starFill + " Saved" : IC.star + " Save"}</button><span class="small muted right">Facts from the source; [Analysis] marks interpretation</span>`);
  tcMount(m.querySelector(".tcmount"), e);
  m.querySelector("[data-mopen]").onclick = () => { m.remove(); openDrawer("event", id); };
  m.querySelector("[data-mtags]").onclick = () => openTagsModal(id);
  m.querySelector("[data-msave]").onclick = async () => { await quickNote(id, x => { x.saved = !x.saved; x.savedAt = x.saved ? new Date().toISOString() : ""; }); openSummaryModal(id); };
}
async function quickNote(id, fn) {
  const n = S.notes[id] || { eventId: id, tags: [], comments: [] }; fn(n); n.updated = new Date().toISOString();
  await db.put("notes", n); S.notes[id] = n;
  S.events.filter(x => x.id === id).forEach(x => { x.tags = n.tags || []; });
  const r = $(`tr.row[data-ev="${CSS.escape(id)}"]`); if (r && typeof render === "function") { const y = window.scrollY; render(); window.scrollTo(0, y); }
}
function openTagsModal(id) {
  const e = scopedEvent(id); if (!e) return;
  const tags = noteOf(e).tags || [];
  const known = [...new Set(Object.values(S.notes || {}).flatMap(x => x.tags || []))].filter(t => !tags.includes(t)).sort();
  const m = modalShell("tags", `<div><div class="small muted">Edit tags</div><div class="cim-title">${esc(e.headline.length > 120 ? e.headline.slice(0, 118) + "…" : e.headline)}</div></div>`,
    `<div class="tagrow">${tags.map(t => `<span class="tagchip">#${esc(t)}<button data-tdel="${esc(t)}" title="Remove">${IC.x}</button></span>`).join("") || '<span class="muted small">No tags yet.</span>'}</div>
     <div class="flex" style="margin-top:12px"><input class="in" id="tagNew" placeholder="New tag, e.g. competitor-readout" style="flex:1" list="tagKnown"><datalist id="tagKnown">${known.map(t => `<option value="${esc(t)}">`).join("")}</datalist><button class="btn sm primary" id="tagSave">Add</button></div>
     ${known.length ? `<div class="small muted" style="margin-top:10px">Used before: ${known.slice(0, 12).map(t => `<button class="tagsug" data-tadd="${esc(t)}">#${esc(t)}</button>`).join(" ")}</div>` : ""}`, "");
  const add = async t => { t = String(t || "").trim().replace(/^#/, ""); if (!t) return; await quickNote(id, x => { x.tags = [...new Set([...(x.tags || []), t])]; }); openTagsModal(id); };
  m.querySelector("#tagSave").onclick = () => add(m.querySelector("#tagNew").value);
  m.querySelector("#tagNew").onkeydown = ev => { if (ev.key === "Enter") add(ev.target.value); };
  m.querySelectorAll("[data-tadd]").forEach(b => b.onclick = () => add(b.dataset.tadd));
  m.querySelectorAll("[data-tdel]").forEach(b => b.onclick = async () => { await quickNote(id, x => { x.tags = (x.tags || []).filter(t => t !== b.dataset.tdel); }); openTagsModal(id); });
  setTimeout(() => m.querySelector("#tagNew").focus(), 30);
}
document.addEventListener("keydown", ev => { if (ev.key === "Escape") closePops(); });

/* clicking a news row expands it underneath: Open source · Edit tags · Edit priority (with reason) · Show summary (pop-up) */
function inlineSummary(e, panel) {
  const n = noteOf(e), tags = n.tags || [];
  const lead = (typeof briefData === "function" && briefData(e).what) || studySents(sumSentences({ text: (e.facts || []).join(" ") + " " + (e.text || "").slice(0, 1500) }))[0] || (e.summary || [])[0];
  const known = [...new Set(Object.values(S.notes || {}).flatMap(x => x.tags || []))].filter(t => !tags.includes(t)).sort();
  const tagPanel = `<div class="xpanel"><div class="xph">Tags</div><div class="tagrow">${tags.map(t => `<span class="tagchip">#${esc(t)}<button data-xtdel="${esc(t)}" title="Remove">${IC.x}</button></span>`).join("") || '<span class="muted small">No tags yet.</span>'}</div>
    <div class="flex" style="margin-top:8px"><input class="in sm" id="xTagIn" placeholder="New tag, press Enter" style="width:220px" list="xTagKnown"><datalist id="xTagKnown">${known.map(t => `<option value="${esc(t)}">`).join("")}</datalist><button class="btn sm primary" id="xTagAdd">Add</button>${known.slice(0, 8).map(t => `<button class="tagsug" data-xtadd="${esc(t)}">#${esc(t)}</button>`).join("")}</div></div>`;
  const prioPanel = `<div class="xpanel"><div class="xph">Priority <span class="small muted">calculated: ${esc(e.computedBand || e.band)}${e.override ? ` · changed to ${esc(e.override.band)} by an analyst` : ""}</span></div>
    <div class="flex"><select class="in sm" id="xBand"><option value="">Keep as set by the rules (${esc(e.computedBand || e.band)})</option>${BANDS.map(b => `<option ${n.override && n.override.band === b ? "selected" : ""}>${b}</option>`).join("")}</select>
      <input class="in sm" id="xReason" placeholder="Reason (required to move it)" value="${esc(n.override ? n.override.reason : "")}" style="flex:1;min-width:220px"><button class="btn sm primary" id="xPrioSave">Save</button></div>
    <div class="small muted" style="margin-top:4px">Why it is ${esc(e.band)}: ${esc((e.reason || "").slice(0, 220))}${(e.reason || "").length > 220 ? "…" : ""}</div></div>`;
  return `<div class="xin">
    ${lead ? `<p class="xq">“${esc(lead)}”</p>` : ""}
    <div class="flex xacts">${e.sources[0] && e.sources[0].url ? `<a class="btn sm" href="${esc(e.sources[0].url)}" target="_blank" rel="noopener">${IC.ext} Open source</a>` : `<button class="btn sm" disabled>${IC.ext} Open source</button>`}
      <button class="btn sm ${panel === "tags" ? "on" : ""}" data-xp="tags">${IC.bookmark} Edit tags${tags.length ? ` <span class="tcnt">${tags.length}</span>` : ""}</button>
      <button class="btn sm" data-xmute>${IC.x} Mute keyword</button>
      <button class="btn sm ${panel === "prio" ? "on" : ""}" data-xp="prio">${IC.warn} Move to High / Medium / Low${e.override ? ' <span class="tcnt">edited</span>' : ""}</button>
      <button class="btn sm primary" data-xsum>${IC.info} Show summary</button>
      <button class="btn sm right" data-xopen title="All details, sources and history in the side panel">Full details</button></div>
    ${panel === "tags" ? tagPanel : panel === "prio" ? prioPanel : ""}</div>`;
}
function toggleInline(row, panel, keep) {
  const id = row.dataset.ev, next = row.nextElementSibling, open = next && next.classList.contains("xrow") && next.dataset.for === id;
  $$("tr.xrow").forEach(x => x.remove()); $$("tr.row.xopen").forEach(r => r.classList.remove("xopen"));
  if (open && !keep) return;
  const e = scopedEvent(id); if (!e) return;
  const tr = document.createElement("tr"); tr.className = "xrow"; tr.dataset.for = id; tr.innerHTML = `<td colspan="${row.children.length}">${inlineSummary(e, panel)}</td>`;
  row.after(tr); row.classList.add("xopen");
  const reopen = p => { const r = $(`tr.row[data-ev="${CSS.escape(id)}"]`); if (r) toggleInline(r, p, true); };
  tr.querySelector("[data-xopen]").onclick = () => openDrawer("event", id);
  tr.querySelector("[data-xsum]").onclick = () => openSummaryModal(id);
  tr.querySelector("[data-xmute]") && (tr.querySelector("[data-xmute]").onclick = () => muteKeyword(e));
  tr.querySelectorAll("[data-xp]").forEach(b => b.onclick = () => toggleInline(row, panel === b.dataset.xp ? "" : b.dataset.xp, true));
  const addTag = async t => { t = String(t || "").trim().replace(/^#/, ""); if (!t) return; await quickNote(id, x => { x.tags = [...new Set([...(x.tags || []), t])]; }); reopen("tags"); };
  const ti = tr.querySelector("#xTagIn");
  if (ti) { ti.focus(); ti.onkeydown = ev => { if (ev.key === "Enter") addTag(ti.value); }; tr.querySelector("#xTagAdd").onclick = () => addTag(ti.value); }
  tr.querySelectorAll("[data-xtadd]").forEach(b => b.onclick = () => addTag(b.dataset.xtadd));
  tr.querySelectorAll("[data-xtdel]").forEach(b => b.onclick = async () => { await quickNote(id, x => { x.tags = (x.tags || []).filter(t => t !== b.dataset.xtdel); }); reopen("tags"); });
  const ps = tr.querySelector("#xPrioSave");
  if (ps) ps.onclick = async () => {
    const b = tr.querySelector("#xBand").value, r = tr.querySelector("#xReason").value.trim();
    if (b && !r) { tr.querySelector("#xReason").classList.add("bad"); tr.querySelector("#xReason").placeholder = "A reason is required to change the priority"; tr.querySelector("#xReason").focus(); return; }
    ps.disabled = true; ps.textContent = "Saving…";
    await saveNote(id, x => { x.override = b ? { band: b, reason: r, at: new Date().toISOString(), from: e.computedBand } : null; });   // re-scores and re-renders
    if (b) await offerRuleFromMove(e, b);   // "Always do this for [event type] in [watchlist]?"
    reopen("prio");
  };
}

/* ---------------- guided tour ---------------- */
/* one walk through every section; steps with `when` only show where they apply (shared database, admins) */
const cloudOn = () => !!(window.db && db.cloud), adminOn = () => cloudOn() && (window.CI_USER || {}).role === "admin";
const TOUR = [
  // Dashboard
  { route: "dash/main", sel: ".stiles", title: "Dashboard – the headline numbers", text: "The selected indication at a glance, with a 12-week trend under each number. Click any tile to jump to the matching list." },
  { route: "dash/main", sel: ".dgrid", title: "See the landscape", text: "Weekly activity by category, the priority mix, who is doing what, key developments over 90 days and the pipeline race. Hover for details; click to drill in." },
  { route: "dash/main", sel: "#profileSel", title: "Pick an indication", text: "Each indication (SCLC, NSCLC…) is its own monitoring profile with its own watchlist, sources and email recipients. Global Monitoring covers everything you follow." },
  { route: "dash/main", sel: "#gfilter .fbar", title: "One set of filters for every page", text: "Period (including a custom date range), priority, company and drug; more under “More filters”. Filters you set appear under “Showing” and can be removed with ×; save combinations as presets." },
  // News & Alerts
  { route: "news/latest", sel: "table.evt tr.xrow", title: "News & Alerts – click a headline", text: "One row per development, the official source first and press coverage merged underneath. The source name opens the original. Clicking a headline opens the summary right here: tags, priority change with a reason, and the Clinical Intelligence Summary.",
    after: () => { const w = $("#main .tablewrap"); if (w) w.scrollTop = 0; window.scrollTo(0, 0); const r = $("table.evt tr.row"); if (r && !$("tr.xrow")) toggleInline(r); } },
  { route: "news/latest", sel: ".steps.noprint", title: "Jump to what matters", text: "Clinical, regulatory, deals and more – plus Trial updates: changes detected in ClinicalTrials.gov records, such as new trials, stopped trials and date slips." },
  { route: "news/latest", sel: "#bellBtn", title: "Alerts", text: "High-priority developments raise an alert here and are emailed to the indication's recipients. Medium and Low stay in the feed." },
  { route: "news/alerts", sel: "#main .tablewrap, #main h2", title: "Alert history", text: "Every alert, logged once, with its priority and when it was raised. Saved articles (next tab) keeps the items you starred." },
  // Reports & Analytics
  { route: "reports/reports", sel: "#main h2", title: "Reports & Analytics", text: "Ready-made reports for the selected indication and period – download as Excel, print to PDF or send by email. Trends (next tab) shows activity per month over the last 12 months." },
  // Explore
  { route: "pi360/main", sel: "#pi360frame", title: "Intelligence 360°", text: "Bristol Myers Squibb and Boehringer Ingelheim in depth: company pages, drugs, trials, therapeutic areas, evidence, regulatory items, news and deals – built from the monitor's own live data. The menu on the left stays in place while you scroll; press / to search.", wait: 1200 },
  { route: "pi360/priority", sel: ".cti-kpis", alt: "#main h2", title: "Priority companies", text: "For BMS and BI: therapeutic-area and indication landscape against competitors, activity signal, upcoming trial milestones and competitor activity in shared indications. “+ Add a company” adds another priority company – it then also appears in Intelligence 360°.", wait: 2500 },
  { route: "pi360/bench", sel: ".hub-cmp", alt: "#main h2", title: "Benchmarking", text: "The priority company against the competitors that overlap most with its pipeline: most advanced programme per indication, programmes by phase and rule-based comparative insights. Pick competitors with the chips.", wait: 1500 },
  { route: "pi360/radar", sel: ".hub-cards", alt: "#main h2", title: "Threats & opportunities", text: "Fixed rules scan ClinicalTrials.gov programmes and the monitor's news. Each card keeps the evidence record apart from the rule's interpretation; opportunities are hypotheses to validate, not recommendations.", wait: 1500 },
  { route: "fih/dash", sel: ".fihdtiles, #fihBody", title: "FIH Tracker", text: "First-in-Human oncology trials per quarter, classified with the team rulebook. The dashboard compares quarters: FIH counts and share, classification by quarter and what the FIH trials look like. Updated every Monday on the server.", wait: 1000 },
  { route: "fih/fih", sel: ".fihtable", alt: "#fihBody", title: "FIH, NOT FIH, Not sure, Excluded", text: "One tab per classification with the rulebook columns; dates are marked Actual or Estimated. Screening criteria (default: the team funnel) and filters narrow the list. Click a trial for the evidence and to record an analyst decision.", wait: 1000 },
  { route: "fih/fih", sel: ".fihmenu", alt: "#fihBody", title: "Downloads", text: "Copy or download the table as shown, or build a workbook: the full quarter, FIH trials only, the cumulative tracker for the year (or update your own tracker – your notes are kept) and the landscape.", wait: 600 },
  { route: "fih/land", sel: "#fihView .tablewrap", alt: "#fihBody", title: "Landscape", text: "The quarter's FIH trials in the landscape format: target, modality, HQ country, indications and more. Highlighted cells need team review; click a row to edit it.", wait: 1000 },
  { route: "cti/ask", sel: "#main h2", title: "Trials Intelligence", text: "Every interventional ClinicalTrials.gov trial for your watchlist indications – loaded automatically the first time (a minute or two) and refreshed daily. Ask a question, or explore and build your own charts.", wait: 1500 },
  { route: "cti/ask", sel: "#main .card", title: "Ask in plain words", text: "e.g. “Which hospitals in the United States have the most recruiting trials?” The question is turned into filters by rules (no AI model); the answer shows the filters used, a chart, a table, links to every trial, limitations and an export.", wait: 800 },
  { route: "cti/explorer", sel: ".cti-ex-wrap", alt: "#main h2", title: "Trial Explorer", text: "Filter by phase, status, sponsor, disease, biomarker, country or hospital. Click an NCT ID for the full trial profile and its sites; save filter combinations for your team; export to Excel.", wait: 1500 },
  { route: "cti/sites", sel: ".cti-grid2", alt: "#main h2", title: "Site Intelligence", text: "Hospitals ranked by trials, sponsors and recruiting sites, a map of every listed location, and competitor overlap – the hospitals where two to four sponsors all run trials.", wait: 1500 },
  { route: "cti/builder", sel: ".cti-nw", alt: "#main h2", title: "Dashboard Builder", text: "Pick a metric, a grouping and a chart; combinations that make no sense are refused with the reason. Save dashboards for the team – they reopen from Saved Analyses.", wait: 1000 },
  // Set up
  { route: "config/profiles", sel: "#newP", title: "Monitoring Setup – add an indication", text: "One short form: the indication, the names to watch (Suggest drugs and companies fills them from ClinicalTrials.gov) and who gets the email alerts. It starts collecting as soon as it is saved." },
  { route: "config/profiles", sel: ".pgrid .pcard .pmenu", title: "Edit, pause or share", text: "Each indication's ⋯ menu: edit, pause monitoring, change history – and with the shared database, Share… to give colleagues viewer, editor or owner access.", when: cloudOn },
  { route: "config/profiles", sel: "#hstatus", title: "Always know if data is fresh", text: "When the data was last updated. With the shared database the server collects every 3 hours on its own; a warning appears if it has not run for a while." },
  // Settings
  { route: "settings/general", sel: "#main .card", title: "Settings – your preferences", text: "Default date range, starting indication, sidebar and colour theme – saved for you only. Summary and Alert rules (next tabs) set how summaries look and what counts as High, Medium or Low." },
  { route: "settings/check", sel: ".sctiles, #main h2", title: "Scoring check", text: "Rate a sample of recent items as you would. The dashboard shows how often it agrees with you and which rules to adjust." },
  { route: "settings/people", sel: "#main .card", title: "People (admins)", text: "Invite colleagues, set analyst or admin, deactivate leavers and see who can open which indication.", when: adminOn },
  { route: "dash/main", sel: "#acctBtn", title: "Your account", text: "Your role, the indications you can open and how, and Sign out.", when: cloudOn },
  { route: "dash/main", sel: "#tourBtn", title: "That's the tour", text: "Start it again any time with the ? button. Tip: press / in Intelligence 360° to search everything." }
];
const tourSteps = () => TOUR.filter(s => !s.when || s.when());
function startTour(i = 0) { S.tour = i; showTourStep(); }
function endTour() { S.tour = null; $$(".tourmask,.tourcard").forEach(x => x.remove()); }
async function showTourStep() {
  $$(".tourmask,.tourcard").forEach(x => x.remove());
  const steps = tourSteps(), st = steps[S.tour]; if (!st) return endTour();
  const [sec, tab] = st.route.split("/"); const r = parseRoute();
  if (r.sec !== sec || r.tab !== tab) { if (sec === "config") S.stab = tab; S.editor = null; history.replaceState(null, "", `#/${sec}/${tab}`); render(); }
  if (st.after) st.after();
  // pages that load their content a moment later (FIH Tracker, Intelligence 360°, People): wait for the element
  let el = $(st.sel); const t0 = Date.now();
  while ((!el || st.wait) && Date.now() - t0 < (st.wait || 1500)) { await new Promise(res => setTimeout(res, 120)); el = $(st.sel) || el; }
  if (!el && st.alt) el = $(st.alt);   // e.g. the trial data is still loading on a first visit: point at the page heading
  const myStep = S.tour; if (S.tour == null || myStep !== S.tour) return;   // the user moved on meanwhile
  if (el) el.scrollIntoView({ block: "nearest" });
  const TOUR = steps;   // the card counts only the steps that apply here
  requestAnimationFrame(() => {
    const b = el ? el.getBoundingClientRect() : { left: innerWidth / 2 - 150, top: innerHeight / 2 - 50, width: 300, height: 100 };
    const pad = 6, mask = document.createElement("div"); mask.className = "tourmask";
    mask.style.cssText = `left:${b.left - pad}px;top:${b.top - pad}px;width:${b.width + 2 * pad}px;height:${Math.min(b.height, innerHeight - 40) + 2 * pad}px`;
    const card = document.createElement("div"); card.className = "tourcard";
    card.innerHTML = `<div class="small muted">Step ${S.tour + 1} of ${TOUR.length}</div><h3>${esc(st.title)}</h3><p>${esc(st.text)}</p>
      <div class="flex"><button class="btn sm" id="tSkip">End tour</button><span class="right flex">${S.tour ? '<button class="btn sm" id="tBack">← Back</button>' : ""}<button class="btn sm primary" id="tNext">${S.tour === TOUR.length - 1 ? "Finish" : "Next →"}</button></span></div>`;
    document.body.append(mask, card);
    const cw = Math.min(360, innerWidth - 24), below = b.bottom + 14 + 170 < innerHeight;
    card.style.width = cw + "px"; card.style.left = Math.max(12, Math.min(b.left, innerWidth - cw - 12)) + "px";
    card.style.top = (below ? Math.min(b.top + Math.min(b.height, innerHeight - 40) + 14, innerHeight - card.offsetHeight - 12) : Math.max(12, b.top - card.offsetHeight - 14)) + "px";
    $("#tNext").onclick = () => { S.tour++; showTourStep(); };
    $("#tBack") && ($("#tBack").onclick = () => { S.tour--; showTourStep(); });
    $("#tSkip").onclick = endTour;
  });
}
document.addEventListener("keydown", e => { if (S.tour == null) return; if (e.key === "Escape") endTour(); if (e.key === "ArrowRight") { S.tour++; showTourStep(); } if (e.key === "ArrowLeft" && S.tour) { S.tour--; showTourStep(); } });
