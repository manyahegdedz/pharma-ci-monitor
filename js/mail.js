/* =====================================================================
   EMAIL ALERTS THROUGH OUTLOOK (no server, no passwords)
   - each indication profile keeps its own recipient list (alerts.people):
     name, email, immediate alerts (High / off),
     daily digest, weekly summary
   - the dashboard queues emails in IndexedDB and writes the pending ones
     to data/outbox.json in the project folder (folder permission granted
     once, the same one used for the collector configuration)
   - collector\send-alerts.ps1 sends them with the user's own classic
     Outlook and records the result in data/sent-log.js, which the
     dashboard reads back to show Sent / Failed in Alert History
   ===================================================================== */

const EMAIL_RX = /^[^\s@;,]+@[^\s@;,]+\.[^\s@;,]{2,}$/;
const peopleOf = p => ((p.alerts || {}).people || []).filter(x => x.email && EMAIL_RX.test(x.email));
const mailCfg = () => Object.assign({}, (S.app && S.app.email) || {}, { on: true, method: "flow" });   // one way: per-email files in data/outbox, sent by Outlook on this PC (collector/send-alerts.ps1)   // method: "flow" = Power Automate (works with new Outlook), "classic" = classic Outlook via PowerShell

/* ---------------- recipients (one list of emails per indication) ---------------- */
function recipientsEditor(p) {
  const ppl = (p.alerts.people || []).filter(x => x.email);
  return `<div class="recips"><b>Who gets this indication's emails</b>
    <div class="qrec-list" style="margin-top:8px">${ppl.map((x, i) => `<span class="qrec-chip ${EMAIL_RX.test(x.email) ? "" : "badmail"}">${esc(x.email)}<button data-rcdel="${i}" title="Remove">${IC.x}</button></span>`).join("") || '<span class="muted small">Nobody yet.</span>'}
      <input class="in sm" id="rcIn" placeholder="add email(s), press Enter" style="width:240px"></div>
    <div class="small muted" style="margin-top:8px">${IC.mail} Only <b>High</b> items are emailed, at once. <b>Medium</b> and <b>Low</b> stay in the dashboard feed (no digest emails).</div></div>`;
}
function bindRecipients(p, redraw) {
  const add = s => { p.alerts.people = (p.alerts.people || []).filter(x => x.email); String(s).split(/[;,\s]+/).map(x => x.trim()).filter(x => EMAIL_RX.test(x)).forEach(m => { if (!p.alerts.people.some(x => x.email.toLowerCase() === m.toLowerCase())) p.alerts.people.push({ name: "", email: m, instant: "High" }); }); };
  $("#rcIn") && ($("#rcIn").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); add(e.target.value); redraw(); } });
  $("#rcIn") && ($("#rcIn").onblur = e => { if (e.target.value.trim()) { add(e.target.value); redraw(); } });
  $$("[data-rcdel]").forEach(b => b.onclick = () => { p.alerts.people = (p.alerts.people || []).filter(x => x.email); p.alerts.people.splice(+b.dataset.rcdel, 1); redraw(); });
}
/* keep the plain recipients string in sync (used for .eml drafts and older code paths) */
function syncRecipients(p) { p.alerts.people = (p.alerts.people || []).filter(x => (x.email || "").trim() || (x.name || "").trim()); p.alerts.recipients = peopleOf(p).map(x => x.email).join("; "); }

/* ---------------- queueing ---------------- */
async function loadOutbox() { S.outbox = S.outbox || await db.getMeta("outbox", []); S.mailStatus = S.mailStatus || await db.getMeta("mailStatus", {}); return S.outbox; }
async function saveOutbox() { await db.setMeta("outbox", S.outbox || []); }
/* the alert email is Template B of the summary prompt (js/brief.js) */
function alertMailHtml(e, p) { return briefAlert(e, p).html; }
function alertMailHtmlOld(e, p) {
  const t = T();
  return `<div style="font-family:Inter,'Segoe UI',Arial,sans-serif;max-width:780px;border:1px solid #e5e8ed;border-radius:10px;overflow:hidden;background:#fff">
    <div style="background:${t.hdr};color:#fff;padding:14px 22px;border-bottom:4px solid ${t.accent}"><div style="font-size:10.5px;letter-spacing:.1em;text-transform:uppercase;opacity:.7">${esc(p.name)} · ${e.band} alert${e.docUpdated ? " · updated document" : ""}</div>
      <div style="font-size:16px;font-weight:650;margin-top:4px">${esc(e.headline)}</div></div>
    <div style="padding:14px 22px">${renderCard(e)}
      <div style="margin-top:14px">${e.sources[0] && e.sources[0].url ? `<a href="${esc(e.sources[0].url)}" style="display:inline-block;background:${t.accent};color:#fff;text-decoration:none;padding:8px 14px;border-radius:6px;font-size:13px;font-weight:600;margin-right:8px">Read source</a>` : ""}<span style="font-size:12px;color:#667085">To move this alert to Medium / Low or mute a keyword, open it in the Pharma CI Monitor dashboard.</span></div></div></div>`;
}
/* Alert delivery: only High is emailed, within minutes; Medium and Low stay in the dashboard feed
   (no digest emails), so inboxes stay quiet.
   Subject: [HIGH] Company | Asset — event. One story, one email. More than 3 High items for the same
   recipients within 30 minutes are combined into one email. */
const highSubject = ev => typeof briefData === "function" ? (d => `[HIGH] ${d.tags.companies.join(" × ") || "Company not reported"}${d.tags.assets[0] ? " | " + d.tags.assets[0].replace(/\s*\(.*\)$/, "") : ""} — ${d.cat}${d.tags.ind[0] ? " in " + bInSentence(d.tags.ind[0]) : ""}`)(briefData(ev)) : highSubjectOld(ev);
const highSubjectOld = ev => `[HIGH] ${ev.companies[0] || "Company not reported"}${(ev.trackedAssets[0] || ev.assets[0]) ? " | " + (ev.trackedAssets[0] || ev.assets[0]) : ""} — ${ev.eventLabel}`;
async function queueEmails(freshAlerts) {
  const cfg = mailCfg(); if (!cfg.on) return;
  const box = await loadOutbox(), have = new Set(box.map(x => x.id)), since = cfg.since || new Date().toISOString(), now = Date.now();
  const perProfile = {};
  for (const a of freshAlerts || []) {
    if (a.at < since) continue;
    const pids = uniq(S.events.filter(x => x.id === a.eventId).map(x => x.profileId));
    for (const pid of pids) {
      const p = S.profiles.find(x => x.id === pid); if (!p || p.archived || p.draft) continue;
      const ev = S.events.find(x => x.id === a.eventId && x.profileId === pid);
      if (!ev || ev.band !== "High" || ev.relevance !== "Relevant" || ev.feedOnly) continue;   // only High for THIS watchlist is emailed at once
      const id = `A-${pid}-${a.eventId}${a.updateKey ? "-u" + String(a.updateKey).replace(/\D/g, "").slice(0, 14) : ""}`;
      if (!peopleOf(p).length || have.has(id)) continue;
      (perProfile[pid] = perProfile[pid] || []).push({ id, ev, a });
    }
  }
  for (const [pid, items] of Object.entries(perProfile)) {
    const p = S.profiles.find(x => x.id === pid), to = peopleOf(p).map(x => x.email);
    const recent = box.filter(x => x.profileId === pid && x.kind === "alert" && now - new Date(x.createdAt) < 30 * 60000).length;
    if (items.length + recent > 3 && items.length > 1) {   // burst protection: one combined email
      const bid = `B-${pid}-${new Date().toISOString().slice(0, 16).replace(/\D/g, "")}`;
      const dg = briefDigest(p, items.map(x => x.ev), new Date(now - 30 * 60000), new Date(now), "HIGH alerts");
      box.push({ id: bid, kind: "alert", burst: items.map(x => x.id), profileId: pid, eventId: items[0].ev.id, eventIds: items.map(x => x.ev.id), to,
        subject: `[HIGH] ${items.length} developments – ${p.name}`, html: dg.html, createdAt: new Date().toISOString() });
      items.forEach(x => have.add(x.id));
    } else for (const { id, ev, a } of items) {
      box.push({ id, kind: "alert", profileId: pid, eventId: ev.id, to, subject: `${highSubject(ev)}${a.updateKey ? " [UPDATED]" : ""}`, html: alertMailHtml(ev, p), createdAt: new Date().toISOString() });
      have.add(id);
    }
  }
  await queueDigests(box, have);
  S.outbox = box.slice(-500); await saveOutbox(); await flushOutbox();
}
/* Email is for High items only: no daily or weekly digests are sent. Medium and Low stay in the in-app feed.
   (The digest code below is kept but switched off; set DIGESTS_ON = true to bring it back.) */
const DIGESTS_ON = false;
async function queueDigests(box, have) {
  const cfg = mailCfg(); if (!cfg.on || !DIGESTS_ON) return;
  const d = new Date(), day = d.getDay(), today = d.toISOString().slice(0, 10), hour = d.getHours(), since = cfg.since || today;
  const plan = [];
  // Template A: the daily digest carries High (already alerted, shown first) + Medium; the weekly one covers all three levels.
  // Template C (one row per item) replaces the weekly digest when "weeklyStyle" is "roundup".
  if (hour >= 8 && day >= 1 && day <= 5) plan.push(["daily", ["High", "Medium"], 1, "CI Digest"]);
  if (hour >= 8 && day === 1) plan.push(["weekly", ["High", "Medium", "Low"], 7, cfg.weeklyStyle === "roundup" ? "CI Roundup" : "CI Weekly Digest"]);
  for (const p of S.profiles.filter(x => !x.archived && !x.draft && x.active)) {
    const to = peopleOf(p).map(x => x.email); if (!to.length) continue;
    for (const [kind, band, days, label] of plan) {
      const key = `digest-${kind}-${p.id}`, last = await db.getMeta(key, null);
      if (last === today) continue;
      const from = Math.max(new Date(since), Date.now() - days * 86400000);
      const list = S.events.filter(e => e.profileId === p.id && band.includes(e.band) && e.relevance === "Relevant" && !e.dismissed && !e.feedOnly && !e.untracked
        && e.verification === "Primary confirmed" && new Date(e.firstSeen) >= from && !/Old item/.test(e.novelty));
      await db.setMeta(key, today);
      if (!list.length || (kind === "daily" && !list.some(e => e.band === "Medium"))) continue;   // High alone was already emailed
      const id = `D-${kind}-${p.id}-${today}`; if (have.has(id)) continue;
      const m = label === "CI Roundup" ? briefRoundup(p, list, new Date(from), d) : briefDigest(p, list, new Date(from), d, label);
      box.push({ id, kind, profileId: p.id, to, subject: m.subject, html: m.html, createdAt: new Date().toISOString() });
      have.add(id);
    }
  }
}
/* digest / combined email: one card per item, High first, each with its source link */
function digestHtml(title, list, p, note) {
  const t = T(), order = { High: 0, Medium: 1, Low: 2 };
  const items = list.slice().sort((a, b) => order[a.band] - order[b.band] || new Date(evDate(b)) - new Date(evDate(a)));
  return `<div style="font-family:Inter,'Segoe UI',Arial,sans-serif;max-width:780px;border:1px solid #e5e8ed;border-radius:10px;overflow:hidden;background:#fff">
    <div style="background:${t.hdr};color:#fff;padding:14px 22px;border-bottom:4px solid ${t.accent}"><div style="font-size:10.5px;letter-spacing:.1em;text-transform:uppercase;opacity:.7">${esc(p.name)}</div>
      <div style="font-size:16px;font-weight:650;margin-top:4px">${esc(title)}</div><div style="font-size:12px;opacity:.8">${esc(note)}</div></div>
    <div style="padding:6px 22px 14px">${items.map(e => `<div style="padding:12px 0;border-bottom:1px solid #eef0f3">${renderCard(e, { compact: true })}</div>`).join("")}</div></div>`;
}

/* ---------------- outbox files + sent status ---------------- */
// sent status comes from two places: the classic Outlook sender's log (data/sent-log.js) and,
// for Power Automate, the dashboard noticing that the flow removed an email's file after sending it
const sentLog = () => Object.assign({}, window.CI_SENT || {}, S.mailStatus || {});
function mailStillValid(it) {
  if ((it.kind === "daily" || it.kind === "weekly") && !DIGESTS_ON) return false;   // a digest queued before digests were switched off is cancelled
  if (it.kind !== "alert" || !(S.events || []).length) return true;
  const ev = S.events.find(x => x.id === it.eventId && x.profileId === it.profileId); if (!ev) return false;
  if (it.burst) return true;   // a combined email stays valid once queued
  if (ev.band !== "High" || ev.relevance !== "Relevant" || ev.dismissed || ev.feedOnly) return false;
  if (/-u\d+$/.test(it.id) && !ev.docUpdated) return false;   // the "update" was withdrawn
  return true;
}
const pendingMail = () => (S.outbox || []).filter(x => !(sentLog()[x.id] && ["sent", "cancelled"].includes(sentLog()[x.id].status)));
const mailFile = it => String(it.id).replace(/[^A-Za-z0-9._-]/g, "_") + ".json";
/* the project folder is the one that contains index.html; if a parent folder was picked, use its project subfolder */
async function projectDir(h) {
  const has = async (d, n) => { try { await d.getFileHandle(n); return true; } catch { return false; } };
  if (await has(h, "index.html")) return h;
  for await (const [name, sub] of h.entries()) if (sub.kind === "directory" && /pharma-ci-demo/i.test(name) && await has(sub, "index.html")) return sub;
  return null;
}
async function folderHandle(ask, change) {
  let h = change ? null : await db.getMeta("folderHandle", null);
  if (h && (await h.queryPermission({ mode: "readwrite" })) === "granted") {
    const p = await projectDir(h); if (p && p !== h && p.name !== h.name) { await db.setMeta("folderHandle", p); return p; } return p ? h : null;
  }
  if (!ask) return null;
  if (h && (await h.requestPermission({ mode: "readwrite" })) === "granted") { const p = await projectDir(h); if (p) { if (p.name !== h.name) await db.setMeta("folderHandle", p); return p; } }
  if (!window.showDirectoryPicker) return null;
  h = await showDirectoryPicker({ mode: "readwrite" });
  const p = await projectDir(h);
  if (!p) { alert("That folder doesn't contain the dashboard. Please pick the pharma-ci-demo folder – the one with index.html in it."); return null; }
  await db.setMeta("folderHandle", p); return p;
}
/* read Outlook's send log again (data/sent-log.js is written by collector/send-alerts.ps1 after each email) */
async function reloadSentLog() {
  await new Promise(res => { const sc = document.createElement("script"); sc.src = "data/sent-log.js?t=" + Date.now(); sc.onload = sc.onerror = () => { sc.remove(); res(); }; document.head.appendChild(sc); });
}
/* database mode: every email is stored in mail_outbox.
   sender "cloud" – stored as queued; the server-side sender delivers it and sets its status
   sender "pc"    – stored as held; Outlook on this PC sends it (files below) and the row is marked sent
   Returns true when the database sender handles delivery (no files are written then). */
async function cloudMailSync() {
  if (!db.cloud || !window.CI_SB) return false;
  const sb = window.CI_SB, cloud = mailCfg().sender === "cloud", now = new Date().toISOString(), list = pendingMail();
  const ids = list.map(x => x.id), rows = {};
  for (let i = 0; i < ids.length; i += 200) { const { data } = await sb.from("mail_outbox").select("id,status,sent_at,error").in("id", ids.slice(i, i + 200)); (data || []).forEach(r => rows[r.id] = r); }
  for (const it of list) {
    const r = rows[it.id];
    if (!mailStillValid(it)) { S.mailStatus[it.id] = { status: "cancelled", at: now }; if (r && ["held", "queued"].includes(r.status)) await sb.from("mail_outbox").update({ status: "cancelled" }).eq("id", it.id); continue; }
    if (!r) { await sb.from("mail_outbox").upsert({ id: it.id, kind: it.kind, profile_id: it.profileId || null, event_id: it.eventId || null, to_addrs: it.to, subject: it.subject, html: it.html, status: cloud ? "queued" : "held" }, { onConflict: "id", ignoreDuplicates: true }); continue; }
    if (r.status === "sent") S.mailStatus[it.id] = { status: "sent", at: r.sent_at || now, via: cloud ? "server" : "Outlook" };
    else if (r.status === "failed") S.mailStatus[it.id] = { status: "failed", at: now, error: r.error || "" };
    else if (r.status === "held" && cloud) await sb.from("mail_outbox").update({ status: "queued" }).eq("id", it.id);   // switched to the server sender
    // Outlook on this PC sent a held email: record it in the database too
    const L = (window.CI_SENT || {})[it.id]; if (!cloud && r.status === "held" && L && L.status === "sent") await sb.from("mail_outbox").update({ status: "sent", sent_at: L.at || now }).eq("id", it.id);
  }
  await db.setMeta("mailStatus", S.mailStatus);
  if (cloud) S.mailState = { written: true, pending: pendingMail().length, at: now, folder: "database" };
  return cloud;
}
async function flushOutbox(ask) {
  await loadOutbox(); await reloadSentLog();
  try { if (await cloudMailSync()) return S.mailState; } catch (e) { console.warn("database email queue", e); }
  let h = null; try { h = await folderHandle(ask); } catch { h = null; }
  if (!h) { S.mailState = { written: false, pending: pendingMail().length }; return S.mailState; }
  if (!(S.events || []).length) { S.mailState = { written: true, pending: pendingMail().length, folder: h.name }; return S.mailState; }   // wait until the data is analysed
  const data = await h.getDirectoryHandle("data", { create: true }), cfg = mailCfg(), now = new Date().toISOString();
  if (cfg.method === "flow") {
    const dir = await data.getDirectoryHandle("outbox", { create: true });
    for (const it of pendingMail()) {
      const name = mailFile(it);
      if (!mailStillValid(it)) {   // no longer High for this indication: cancel, and remove its file if one was written
        S.mailStatus[it.id] = { status: "cancelled", at: now }; try { await dir.removeEntry(name); } catch { /* not written */ } continue;
      }
      if (it.fileWritten && it.writtenTo && it.writtenTo !== h.name) it.fileWritten = false;   // written to another folder: write it again here
      if (it.fileWritten) {   // written earlier: still waiting if the file is there; if it is gone, Outlook's log decides
        let there = true; try { await dir.getFileHandle(name); } catch { there = false; }
        if (there) continue;
        const L = (window.CI_SENT || {})[it.id];
        if (L && L.status === "sent") { S.mailStatus[it.id] = { status: "sent", at: L.at || now, via: "Outlook" }; continue; }
        it.fileWritten = false;   // gone but not sent (e.g. removed by hand): write it again
      }
      const fh = await dir.getFileHandle(name, { create: true }), w = await fh.createWritable();
      await w.write(JSON.stringify({ id: it.id, to: it.to.join("; "), subject: it.subject, html: it.html }));
      await w.close(); it.fileWritten = true; it.writtenAt = now; it.writtenTo = h.name;
    }
    await db.setMeta("mailStatus", S.mailStatus); await saveOutbox();
  } else {
    const fh = await data.getFileHandle("outbox.json", { create: true }), w = await fh.createWritable();
    await w.write(JSON.stringify({ generatedAt: now, items: pendingMail() }, null, 1)); await w.close();
  }
  S.mailState = { written: true, pending: pendingMail().length, at: now, folder: h.name };
  return S.mailState;
}
/* status of one alert's email for Alert History */
function mailStatusOf(a) {
  const items = (S.outbox || []).filter(x => x.eventId === a.eventId); if (!items.length) return mailCfg().on ? '<span class="muted small">Not emailed</span>' : '<span class="muted small">Email off</span>';
  const st = items.map(x => sentLog()[x.id]).filter(Boolean);
  if (st.some(x => x.status === "failed")) { const f = st.find(x => x.status === "failed"); return `<span class="pill v-bad" title="${esc(f.error || "")}">Failed</span>`; }
  if (st.length === items.length) return `<span class="pill v-ok" title="Sent${st[0].via ? " via " + esc(st[0].via) : " by Outlook"} – ${esc(fmtIST(st[0].at))}">${IC.check} Sent</span><div class="small muted">${fmtIST(st[0].at, true)}</div>`;
  return `<span class="pill v-warn" title="Waiting for Outlook on this PC (every 15 minutes)">Queued</span>`;
}

/* ---------------- Settings › Email alerts ---------------- */
const FLOW_SCHEMA = `{"type":"object","properties":{"id":{"type":"string"},"to":{"type":"string"},"subject":{"type":"string"},"html":{"type":"string"}}}`;
// OneDrive may hand the file over as base64 ($content) or as text/JSON – this expression accepts all three
const FLOW_CONTENT = "json(if(contains(string(triggerBody()), '$content'), base64ToString(triggerBody()?['$content']), string(triggerBody())))";

/* quick recipients per indication, right in Settings (the same list as the profile wizard's step 6) */
function quickRecipients() {
  return `<div class="qrec">${S.profiles.filter(p => !p.archived && !p.draft).map(p => {
    const ppl = peopleOf(p);
    return `<div class="qrec-row"><div class="qrec-name">${esc(p.name)}</div><div class="qrec-list">
      ${ppl.map(x => `<span class="qrec-chip" title="High alerts by email">${esc(x.email)}<button data-qrdel="${esc(p.id)}|${esc(x.email)}" title="Remove">${IC.x}</button></span>`).join("") || '<span class="muted small">nobody yet</span>'}
      <input class="in sm" data-qradd="${esc(p.id)}" placeholder="add email(s), press Enter" style="width:200px"></div></div>`; }).join("")}
    <div class="small muted">Type an email and press Enter.</div></div>`;
}
function bindQuickRecipients(rerender) {
  $$("[data-qradd]").forEach(i => i.onkeydown = async e => {
    if (e.key !== "Enter") return;
    const p = S.profiles.find(x => x.id === i.dataset.qradd); if (!p) return;
    const mails = String(i.value).split(/[;,\s]+/).map(x => x.trim()).filter(x => EMAIL_RX.test(x));
    if (!mails.length) { i.classList.add("bad"); return; }
    p.alerts.people = p.alerts.people || [];
    for (const m of mails) if (!p.alerts.people.some(x => (x.email || "").toLowerCase() === m.toLowerCase())) p.alerts.people.push({ name: "", email: m, instant: "High", daily: false, weekly: true });
    syncRecipients(p); await db.put("profiles", p); rerender();
  });
  $$("[data-qrdel]").forEach(b => b.onclick = async () => {
    const [pid, mail] = b.dataset.qrdel.split("|"), p = S.profiles.find(x => x.id === pid); if (!p) return;
    p.alerts.people = (p.alerts.people || []).filter(x => (x.email || "").toLowerCase() !== mail.toLowerCase());
    syncRecipients(p); await db.put("profiles", p); rerender();
  });
}
/* setup progress shown at the top of the card */
function mailSetupSteps() {
  const cfg = mailCfg(), ms = S.mailState || {}, log = sentLog();
  const nPeople = S.profiles.filter(p => !p.archived && !p.draft).reduce((s, p) => s + peopleOf(p).length, 0);
  const flowOk = Object.values(log).some(x => x.status === "sent");
  const steps = [["Recipients added", nPeople > 0], ["Switched on", cfg.on], ["Project folder connected", !!ms.written], ["First email delivered", flowOk]];
  const done = steps.filter(x => x[1]).length;
  return `<div class="msetup"><div class="msetup-bar"><span style="width:${done * 25}%"></span></div><div class="msetup-steps">${steps.map(([l, ok], i) => `<span class="${ok ? "ok" : ""}">${ok ? IC.check : `<b>${i + 1}</b>`} ${l}</span>`).join("")}</div>
    <div class="small ${done === 4 ? "" : "muted"}">${done === 4 ? `${IC.check} Email alerts are working. Keep the dashboard open on one PC so new alerts are emailed as soon as the collector finds them.` : `${done} of 4 done.`}</div></div>`;
}
function mailSettingsCard() {
  const ms = S.mailState || {}, pend = pendingMail().length;
  return `<div class="card mailcard" style="margin-top:14px"><h3 style="margin:0 0 4px">${IC.mail} Email alerts</h3>
    <p class="small muted" style="margin:0 0 10px">Only High news is emailed, as soon as it is found. Medium and Low are not emailed; they stay in the dashboard feed. <a href="#" id="mailPreview">Preview the High alert email</a></p>
    ${db.cloud ? `<label class="small" style="display:flex;gap:8px;align-items:center;margin:0 0 10px"><b>Sent by</b><select id="mailSender" class="in sm"><option value="pc"${mailCfg().sender !== "cloud" ? " selected" : ""}>Outlook on this PC (emails are also stored in the database)</option><option value="cloud"${mailCfg().sender === "cloud" ? " selected" : ""}>The database server – works with this PC off (needs the server sender set up)</option></select></label>
      ${mailCfg().sender === "cloud" ? `<div class="small" style="margin:-4px 0 10px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span id="srvMail" class="muted">Checking the server sender…</span><button class="btn sm" id="srvTest">Send a test email to me</button></div>` : ""}` : ""}
    ${ms.written ? "" : `<div class="banner" style="margin-bottom:10px"><button class="btn sm primary" id="mailFolder">Allow sending from this browser</button> <span class="small">One time: pick the <b>pharma-ci-demo</b> folder and choose <b>Allow on every visit</b>.${pend ? ` ${pend} email${pend === 1 ? " is" : "s are"} waiting.` : ""}</span></div>`}
    ${quickRecipients()}${ms.written ? `<div class="small muted" style="margin-top:10px">${IC.check} Sending through Outlook on this PC · folder: <b>${esc(ms.folder || "")}</b> · <a href="#" id="mailChange">Change folder</a></div>` : ""}</div>`;
}
function bindMailSettings(rerender) {
  $("#mailOn") && ($("#mailOn").onchange = async e => { S.app.email = { ...mailCfg(), on: e.target.checked, since: e.target.checked ? new Date().toISOString() : mailCfg().since }; await db.setMeta("appSettings", S.app); if (e.target.checked) await flushOutbox(); rerender(); });
  $("#mailCheck") && ($("#mailCheck").onclick = async () => { await flushOutbox(); rerender(); });
  bindQuickRecipients(rerender);
  $("#mailWeekly") && ($("#mailWeekly").onchange = async ev => { S.app.email = { ...mailCfg(), weeklyStyle: ev.target.value }; await db.setMeta("appSettings", S.app); });
  $("#mailPreview") && ($("#mailPreview").onclick = ev => { ev.preventDefault(); previewEmails(); });
  if ($("#srvMail")) {
    window.cloudMailStatus().then(st => { const el = $("#srvMail"); if (!el) return;
      el.innerHTML = `Last 7 days: <b>${st.sent}</b> sent · ${st.queued} waiting${st.failed ? ` · <span class="scwarn">${st.failed} failed</span>` : ""}${st.lastSent ? ` · last sent ${fmtIST(st.lastSent)}` : ""}${st.lastError ? `<div class="scwarn">Last error: ${esc(st.lastError)}</div>` : ""}${st.queued && st.oldestQueued && Date.now() - new Date(st.oldestQueued) > 15 * 60000 ? `<div class="scwarn">Emails have waited over 15 minutes – the server sender may not be set up yet (supabase/README.md, step 6).</div>` : ""}`; })
      .catch(e => { const el = $("#srvMail"); if (el) el.textContent = "Could not read the email log: " + e.message; });
    $("#srvTest").onclick = async () => { const me = (window.CI_USER || {}).email; if (!me) return;
      try { await window.cloudMailTest(me); alert(`Test email queued for ${me}. The server sends it within 5 minutes; this line then shows it as sent (or the error).`); rerender(); } catch (e) { alert("Not queued: " + e.message); } };
  }
  $("#mailSender") && ($("#mailSender").onchange = async ev => { S.app.email = { ...mailCfg(), sender: ev.target.value }; await db.setMeta("appSettings", S.app); await flushOutbox(); rerender(); });
  $("#mailChange") && ($("#mailChange").onclick = async ev => { ev.preventDefault(); try { await folderHandle(true, true); await flushOutbox(); } catch (e) { alert("Not changed: " + e.message); } rerender(); });
  $("#mailFolder") && ($("#mailFolder").onclick = async () => { try { await flushOutbox(true); } catch (e) { alert("Not allowed: " + e.message); } rerender(); });
  $("#mailTest") && ($("#mailTest").onclick = async () => { const to = $("#mailTestTo").value.trim(); if (!EMAIL_RX.test(to)) { $("#mailMsg").innerHTML = '<span style="color:#b42318">Enter a valid email address.</span>'; return; }
    await loadOutbox(); S.outbox.push({ id: "T-" + Date.now(), kind: "test", to: [to], subject: "Pharma CI Monitor – test email", html: reportHtml("Test email", [], "If you can read this, email alerts are working."), createdAt: new Date().toISOString() });
    await saveOutbox(); const st = await flushOutbox(true); $("#mailMsg").innerHTML = st.written ? '<span class="pill v-ok">Queued</span> Outlook sends it within 15 minutes.' : '<span class="pill v-warn">Queued</span> connect the project folder first.'; });
  bindCollectorCard();
}
/* while the dashboard is open:
   - every minute, if emails are waiting, check whether the flow has sent them (their files disappear)
   - every 15 minutes, pick up a newer data/collected.js from the scheduled collector, analyse it and
     email any new alerts – so leaving the dashboard open on one PC is enough for automatic emails */
let mailTick = 0;
function startMailWatch() {
  if (window.__mailWatch) return;
  window.__mailWatch = setInterval(async () => {
    mailTick++;
    try {
      if (mailCfg().on && (S.outbox || []).some(x => x.fileWritten && pendingMail().includes(x))) {
        const before = pendingMail().length; await flushOutbox();
        if (pendingMail().length !== before && typeof render === "function") { updateBell && updateBell(); if (/settings|alerts/.test(location.hash)) render(); }
      }
      if (mailTick % 15 === 0) await refreshCollected();
      if (mailCfg().on && (S.events || []).length) { const box = await loadOutbox(), have = new Set(box.map(x => x.id)), n = box.length; await queueDigests(box, have); if (box.length !== n) { S.outbox = box.slice(-500); await saveOutbox(); await flushOutbox(); } }
    } catch (e) { console.warn("mail watch", e); }
  }, 60000);
}
/* "Run collector": the browser cannot start the PowerShell collector itself, so it leaves a request file
   (data/requests/run-collector.json). The Windows task "CI Monitor Run Requests" (collector/run-requests.ps1)
   checks for it every minute and starts the collector; this page then watches data/collected.js and loads the
   new results as soon as they are written (the usual 15-minute check is too slow after a manual run). */
async function requestCollectorRun() {
  const btn = $("#runCollector"), say = (t, ok) => { if (typeof toast === "function") toast(t); else alert(t); if (btn) btn.title = t; };
  let h; try { h = await folderHandle(true); } catch (e) { say("Not started: allow this browser to use the pharma-ci-demo folder first (Settings › General › Email alerts › Allow sending from this browser)."); return; }
  if (!h) { say("Not started: allow this browser to use the pharma-ci-demo folder first (Settings › General › Email alerts)."); return; }
  const dir = await (await h.getDirectoryHandle("data", { create: true })).getDirectoryHandle("requests", { create: true });
  const f = await (await dir.getFileHandle("run-collector.json", { create: true })).createWritable();
  await f.write(JSON.stringify({ requestedAt: new Date().toISOString(), by: "dashboard" })); await f.close();
  const was = (window.CI_COLLECTED || {}).generatedAt || "", t0 = Date.now();
  S.collectorRun = { requestedAt: new Date().toISOString(), was };
  if (btn) { btn.disabled = true; btn.innerHTML = btn.innerHTML.replace(/Run collector|Collector running…/, "Collector running…"); }
  say("Collector requested – it starts within a minute; new items load here automatically when it finishes (usually 3–5 minutes).");
  clearInterval(window.__colWatch);
  window.__colWatch = setInterval(async () => {
    const changed = await refreshCollected().catch(() => false), now = (window.CI_COLLECTED || {}).generatedAt || "";
    const picked = await loadRunReq();
    if (now && now !== was) { clearInterval(window.__colWatch); S.collectorRun = null; resetRunBtn(); if (!changed) { await rebuild(); render(); }
      say(`Collector finished – results from ${fmtIST(now)} loaded.`); }
    else if (Date.now() - t0 > 3 * 60000 && !picked) { clearInterval(window.__colWatch); S.collectorRun = null; resetRunBtn();
      say("The collector was not started: the Windows task “CI Monitor Run Requests” is not set up on this PC. Run once: powershell -ExecutionPolicy Bypass -File collector\\schedule-requests.ps1"); }
    else if (Date.now() - t0 > 20 * 60000) { clearInterval(window.__colWatch); S.collectorRun = null; resetRunBtn(); say("No new collector results after 20 minutes – check Settings › General › Collector."); }
  }, 20000);
}
/* a short message at the bottom right that disappears by itself */
function toast(t, ms = 9000) {
  let el = document.getElementById("ciToast"); if (!el) { el = document.createElement("div"); el.id = "ciToast"; el.setAttribute("role", "status");
    el.style.cssText = "position:fixed;right:18px;bottom:18px;max-width:420px;z-index:9999;background:#101828;color:#fff;padding:11px 14px;border-radius:10px;font-size:13px;line-height:1.45;box-shadow:0 6px 24px rgba(0,0,0,.25);transition:opacity .3s"; document.body.appendChild(el); }
  el.textContent = t; el.style.opacity = "1"; clearTimeout(el._t); el._t = setTimeout(() => { el.style.opacity = "0"; }, ms);
}
/* the watcher task writes data/requests/status.js when it picks a request up */
async function loadRunReq() {
  const at = (S.collectorRun || {}).requestedAt; if (!at) return false;
  await new Promise(res => { const s = document.createElement("script"); s.src = "data/requests/status.js?t=" + Date.now(); s.onload = s.onerror = () => { s.remove(); res(); }; document.head.appendChild(s); });
  return !!(window.CI_RUNREQ && window.CI_RUNREQ.at && new Date(window.CI_RUNREQ.at) >= new Date(at) - 5000);
}
function resetRunBtn() { const b = $("#runCollector"); if (b) { b.disabled = false; b.innerHTML = b.innerHTML.replace("Collector running…", "Run collector"); } }
async function refreshCollected() {
  const was = (window.CI_COLLECTED || {}).generatedAt;
  await new Promise(res => { const s = document.createElement("script"); s.src = "data/collected.js?t=" + Date.now(); s.onload = s.onerror = () => { s.remove(); res(); }; document.head.appendChild(s); });
  const now = (window.CI_COLLECTED || {}).generatedAt;
  let reg = 0; try { reg = await autoImportRegistries(); } catch { reg = 0; }   // new or changed files in data/registry
  const r = now && now !== was ? await importCollected() : { items: 0 };
  if (r.items || reg) { await rebuild(); render(); }   // rebuild logs new alerts and queues their emails
  return !!(r.items || reg);
}

/* on start: read the sender's results and drop sent items older than 30 days from the queue */
async function syncSentLog() {
  await loadOutbox();
  for (const [id, st] of Object.entries(S.mailStatus || {})) if (st.status === "sent" && /Outlook|Power Automate/.test(st.via || "") && !((window.CI_SENT || {})[id] || {}).status) delete S.mailStatus[id];
  await db.setMeta("mailStatus", S.mailStatus || {});
  const log = sentLog(), cut = Date.now() - 30 * 86400000;
  S.outbox = S.outbox.filter(x => !(log[x.id] && log[x.id].status === "sent" && new Date(log[x.id].at) < cut));
  await saveOutbox();
  if (mailCfg().on) { try { await flushOutbox(); } catch { /* folder not connected yet */ } }
}
