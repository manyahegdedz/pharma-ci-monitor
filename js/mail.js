/* =====================================================================
   EMAIL ALERTS THROUGH OUTLOOK (no server, no passwords)
   - each indication profile keeps its own recipient list (alerts.people):
     name, email, immediate alerts (Critical / Critical & High / off),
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
const mailCfg = () => Object.assign({ on: false, method: "flow" }, (S.app && S.app.email) || {});   // method: "flow" = Power Automate (works with new Outlook), "classic" = classic Outlook via PowerShell

/* ---------------- recipients editor (profile wizard › Alert preferences) ---------------- */
function recipientsEditor(p) {
  const ppl = p.alerts.people || [];
  return `<div class="recips"><div class="flex" style="margin-bottom:6px"><b>Recipients for this indication</b><span class="small muted">who receives emails for ${esc(p.name || "this profile")}</span></div>
    <div class="tablewrap"><table class="qtable"><tr><th>Name</th><th>Email</th><th title="Sent as soon as the alert is detected">Immediate alerts</th><th>Daily digest</th><th>Weekly summary</th><th></th></tr>
    ${ppl.map((x, i) => { const bad = x.email && !EMAIL_RX.test(x.email);
      return `<tr><td>${inp(`alerts.people.${i}.name`, "Name (optional)", "160px")}</td><td><input class="in ${bad ? "bad" : ""}" data-bind="alerts.people.${i}.email" value="${esc(x.email || "")}" placeholder="name@company.com" style="width:230px">${bad ? '<div class="small" style="color:#b42318">Check this address</div>' : ""}</td>
        <td><select class="in" data-bind="alerts.people.${i}.instant">${[["Critical", "Critical only"], ["High", "Critical & High"], ["", "Off"]].map(([v, l]) => `<option value="${v}" ${(x.instant ?? "High") === v ? "selected" : ""}>${l}</option>`).join("")}</select></td>
        <td style="text-align:center"><input type="checkbox" data-bindchk="alerts.people.${i}.daily" ${x.daily ? "checked" : ""}></td><td style="text-align:center"><input type="checkbox" data-bindchk="alerts.people.${i}.weekly" ${x.weekly ? "checked" : ""}></td>
        <td><button class="btn sm danger" data-rm="alerts.people|${i}" title="Remove">${IC.x}</button></td></tr>`; }).join("") || '<tr><td colspan="6" class="muted small">No recipients yet – add the people who should receive this indication\'s alerts.</td></tr>'}</table></div>
    <div class="flex" style="margin-top:8px"><button class="btn sm primary" id="rcAdd">+ Add person</button><input class="in" id="rcBulk" placeholder="or paste several emails, separated by ; or ," style="flex:1;min-width:240px"><button class="btn sm" id="rcBulkAdd">Add</button></div>
    <div class="small muted" style="margin-top:6px">${mailCfg().on ? `${IC.check} Emails are sent automatically (${mailCfg().method === "flow" ? "Power Automate" : "classic Outlook"}).` : `Automatic sending is off – switch it on in Settings › Email alerts. Until then alerts are logged and can be downloaded as Outlook drafts.`}</div></div>`;
}
function bindRecipients(p, redraw) {
  const add = (email, name = "") => { p.alerts.people = p.alerts.people || []; if (email && p.alerts.people.some(x => (x.email || "").toLowerCase() === email.toLowerCase())) return; p.alerts.people.push({ name, email, instant: "High", daily: false, weekly: true }); };
  $("#rcAdd") && ($("#rcAdd").onclick = () => { add(""); redraw(); });
  $("#rcBulkAdd") && ($("#rcBulkAdd").onclick = () => { String($("#rcBulk").value).split(/[;,\s]+/).map(x => x.trim()).filter(x => EMAIL_RX.test(x)).forEach(x => add(x)); redraw(); });
}
/* keep the plain recipients string in sync (used for .eml drafts and older code paths) */
function syncRecipients(p) { p.alerts.people = (p.alerts.people || []).filter(x => (x.email || "").trim() || (x.name || "").trim()); p.alerts.recipients = peopleOf(p).map(x => x.email).join("; "); }

/* ---------------- queueing ---------------- */
async function loadOutbox() { S.outbox = S.outbox || await db.getMeta("outbox", []); S.mailStatus = S.mailStatus || await db.getMeta("mailStatus", {}); return S.outbox; }
async function saveOutbox() { await db.setMeta("outbox", S.outbox || []); }
function alertMailHtml(e, p) {
  return reportHtml(`${e.band} alert – ${p.name}`, [e], `${e.eventLabel} · detected ${fmtIST(e.firstSeen, true)}`);
}
/* called after every rebuild: immediate alerts for newly logged alerts, digests when due */
async function queueEmails(freshAlerts) {
  const cfg = mailCfg(); if (!cfg.on) return;
  const box = await loadOutbox(), have = new Set(box.map(x => x.id)), since = cfg.since || new Date().toISOString(), now = Date.now();
  for (const a of freshAlerts || []) {
    if (a.at < since) continue;
    const e = S.events.find(x => x.id === a.eventId); if (!e) continue;
    // the same development can belong to several profiles: each profile's people decide for themselves
    const pids = uniq(S.events.filter(x => x.id === a.eventId).map(x => x.profileId));
    for (const pid of pids) {
      const p = S.profiles.find(x => x.id === pid); if (!p || p.archived || p.draft) continue;
      const to = peopleOf(p).filter(x => x.instant && RANK[e.band] >= RANK[x.instant]).map(x => x.email);
      const id = `A-${pid}-${a.eventId}`; if (!to.length || have.has(id)) continue;
      box.push({ id, kind: "alert", profileId: pid, eventId: a.eventId, to, subject: `[${e.band.toUpperCase()}] ${p.name} – ${e.companies[0] ? e.companies[0] + " – " : ""}${e.eventLabel}`, html: alertMailHtml(e, p), createdAt: new Date().toISOString() });
      have.add(id);
    }
  }
  // digests: daily (24 h) and weekly (7 days), per profile, only when there is something to report
  for (const p of S.profiles.filter(x => !x.archived && !x.draft)) {
    for (const [kind, days, label] of [["daily", 1, "Daily digest"], ["weekly", 7, "Weekly summary"]]) {
      const to = peopleOf(p).filter(x => x[kind]).map(x => x.email); if (!to.length) continue;
      const key = `digest-${kind}-${p.id}`, last = await db.getMeta(key, null);
      if (!last) { await db.setMeta(key, new Date().toISOString()); continue; }   // first period starts when sending is switched on
      if (now - new Date(last) < days * 86400000) continue;
      const list = S.events.filter(e => e.profileId === p.id && !e.dismissed && e.relevance === "Relevant" && e.verification === "Primary confirmed" && now - new Date(e.firstSeen) < days * 86400000 && !/Old item/.test(e.novelty));
      await db.setMeta(key, new Date().toISOString());
      if (!list.length) continue;
      const id = `D-${kind}-${p.id}-${new Date().toISOString().slice(0, 10)}`; if (have.has(id)) continue;
      box.push({ id, kind, profileId: p.id, to, subject: `[CI ${label.toUpperCase()}] ${p.name} – ${new Date().toISOString().slice(0, 10)}`, html: reportHtml(`${label} – ${p.name}`, list, `${p.name} · last ${days === 1 ? "24 hours" : "7 days"}`), createdAt: new Date().toISOString() });
      have.add(id);
    }
  }
  S.outbox = box.slice(-500); await saveOutbox(); await flushOutbox();
}

/* ---------------- outbox files + sent status ---------------- */
// sent status comes from two places: the classic Outlook sender's log (data/sent-log.js) and,
// for Power Automate, the dashboard noticing that the flow removed an email's file after sending it
const sentLog = () => Object.assign({}, window.CI_SENT || {}, S.mailStatus || {});
const pendingMail = () => (S.outbox || []).filter(x => !(sentLog()[x.id] && sentLog()[x.id].status === "sent"));
const mailFile = it => String(it.id).replace(/[^A-Za-z0-9._-]/g, "_") + ".json";
async function folderHandle(ask) {
  let h = await db.getMeta("folderHandle", null);
  if (h && (await h.queryPermission({ mode: "readwrite" })) === "granted") return h;
  if (!ask) return null;
  if (h && (await h.requestPermission({ mode: "readwrite" })) === "granted") return h;
  if (!window.showDirectoryPicker) return null;
  h = await showDirectoryPicker({ mode: "readwrite" }); await db.setMeta("folderHandle", h); return h;
}
async function flushOutbox(ask) {
  await loadOutbox();
  let h = null; try { h = await folderHandle(ask); } catch { h = null; }
  if (!h) { S.mailState = { written: false, pending: pendingMail().length }; return S.mailState; }
  const data = await h.getDirectoryHandle("data", { create: true }), cfg = mailCfg(), now = new Date().toISOString();
  if (cfg.method === "flow") {
    const dir = await data.getDirectoryHandle("outbox", { create: true });
    for (const it of pendingMail()) {
      const name = mailFile(it);
      if (it.fileWritten) {   // written earlier: if the file is gone, the flow has sent it
        try { await dir.getFileHandle(name); } catch { S.mailStatus[it.id] = { status: "sent", at: now, via: "Power Automate" }; }
        continue;
      }
      const fh = await dir.getFileHandle(name, { create: true }), w = await fh.createWritable();
      await w.write(JSON.stringify({ id: it.id, to: it.to.join("; "), subject: it.subject, html: it.html }));
      await w.close(); it.fileWritten = true; it.writtenAt = now;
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
  return `<span class="pill v-warn" title="${mailCfg().method === "flow" ? "Waiting for the Power Automate flow" : "Waiting for the Outlook sender"}">Queued</span>`;
}

/* ---------------- Settings › Email alerts ---------------- */
const FLOW_SCHEMA = `{"type":"object","properties":{"id":{"type":"string"},"to":{"type":"string"},"subject":{"type":"string"},"html":{"type":"string"}}}`;
const FLOW_CONTENT = "json(base64ToString(triggerBody()?['$content']))";
function mailSettingsCard() {
  const cfg = mailCfg(), box = S.outbox || [], log = sentLog();
  const sent = box.filter(x => (log[x.id] || {}).status === "sent").length, failed = box.filter(x => (log[x.id] || {}).status === "failed").length, pend = pendingMail().length;
  const people = S.profiles.filter(p => !p.archived).map(p => [p, peopleOf(p).length]);
  const ms = S.mailState || {}, flow = cfg.method === "flow";
  const copy = (id, c) => `<div class="cmd"><code id="${id}">${esc(c)}</code><button class="btn sm" data-copy="${id}">Copy</button></div>`;
  const folderStep = `<li><b>Connect the project folder</b> so the dashboard can hand emails over: ${ms.written ? `<span class="pill v-ok">${IC.check} connected (${esc(ms.folder || "")})</span>` : `<button class="btn sm primary" id="mailFolder">Connect folder…</button> <span class="muted">pick the <b>pharma-ci-demo</b> folder</span>`}</li>`;
  const testStep = `<li><b>Send a test email</b> to yourself: <input class="in" id="mailTestTo" placeholder="you@company.com" style="width:220px"> <button class="btn sm" id="mailTest">Queue test email</button> <span id="mailMsg" class="small"></span></li>`;
  const flowSteps = `<ol class="steps-list small">${folderStep}
      <li><b>Create the flow once</b> in <b>make.powerautomate.com</b> (sign in with your work account) › <b>Create</b> › <b>Automated cloud flow</b>:
        <ol type="a" class="sub">
          <li>Trigger: <b>OneDrive for Business – When a file is created</b>. Folder: <code>/AI in Action/pharma-ci-demo (2)/pharma-ci-demo/data/outbox</code> (the folder appears after step 1).</li>
          <li>Add <b>Data Operation – Parse JSON</b>. Content (as an expression):${copy("fCont", FLOW_CONTENT)}Schema:${copy("fSchema", FLOW_SCHEMA)}</li>
          <li>Add <b>Office 365 Outlook – Send an email (V2)</b>: To = <code>to</code>, Subject = <code>subject</code>, Body = <code>html</code> (from Parse JSON).</li>
          <li>Add <b>OneDrive for Business – Delete file</b>, File = <b>File identifier</b> from the trigger. (This tells the dashboard the email was sent.)</li>
          <li>Save. Emails then go out within a few minutes of being queued, from your own mailbox, and appear in your Sent Items.</li>
        </ol></li>
      ${testStep}</ol>
    <div class="small muted">Works with the new Outlook: emails are sent by Microsoft 365, not the desktop app. Uses standard connectors (no premium licence). If your organisation restricts Power Automate connectors, ask IT to allow OneDrive for Business and Office 365 Outlook.</div>`;
  const classicSteps = `<ol class="steps-list small">${folderStep}
      <li><b>Check Outlook is reachable</b> – a dry run lists what would be sent, without sending:${copy("mCmd1", "powershell -ExecutionPolicy Bypass -File collector\\send-alerts.ps1 -DryRun")}</li>
      <li><b>Send automatically every 15 minutes</b>:${copy("mCmd2", "powershell -ExecutionPolicy Bypass -File collector\\schedule-alerts.ps1 -Minutes 15")}</li>
      ${testStep}</ol>
    <div class="small muted">Needs the classic Outlook desktop app (the new Outlook cannot be automated this way). Classic Outlook may ask once to allow a program to send email.</div>`;
  return `<div class="card mailcard" style="margin-top:14px"><div class="flex"><h3 style="margin:0">${IC.mail} Email alerts</h3>
      <label class="switch right"><input type="checkbox" id="mailOn" ${cfg.on ? "checked" : ""}><span></span><b>${cfg.on ? "On" : "Off"}</b></label></div>
    <p class="small muted" style="margin:6px 0 10px">Alerts and digests go to the recipients of each indication (Monitoring Setup › Profiles › Edit › Alert preferences), sent from your own mailbox. No passwords are stored in this app.</p>
    <div class="seg" style="margin-bottom:10px"><button class="${flow ? "on" : ""}" data-mmethod="flow">Power Automate · new Outlook</button><button class="${!flow ? "on" : ""}" data-mmethod="classic">Classic Outlook desktop</button></div>
    <div class="mstats"><div><b>${people.reduce((s2, x) => s2 + x[1], 0)}</b><span>recipients</span></div><div><b>${pend}</b><span>waiting</span></div><div><b>${sent}</b><span>sent</span></div><div><b>${failed}</b><span>failed</span></div></div>
    <div class="small" style="margin:8px 0">${people.map(([p, n]) => `<span class="tag">${esc(p.name)}: ${n} recipient${n === 1 ? "" : "s"}</span>`).join(" ")}${ms.written ? ` <button class="btn sm" id="mailCheck">${IC.refresh} Check status</button>` : ""}</div>
    ${flow ? flowSteps : classicSteps}</div>`;
}
function bindMailSettings(rerender) {
  $("#mailOn") && ($("#mailOn").onchange = async e => { S.app.email = { ...mailCfg(), on: e.target.checked, since: e.target.checked ? new Date().toISOString() : mailCfg().since }; await db.setMeta("appSettings", S.app); if (e.target.checked) await flushOutbox(); rerender(); });
  $$("[data-mmethod]").forEach(b => b.onclick = async () => { S.app.email = { ...mailCfg(), method: b.dataset.mmethod }; await db.setMeta("appSettings", S.app); rerender(); });
  $("#mailCheck") && ($("#mailCheck").onclick = async () => { await flushOutbox(); rerender(); });
  $("#mailFolder") && ($("#mailFolder").onclick = async () => { try { await flushOutbox(true); } catch (e) { alert("Folder not connected: " + e.message); } rerender(); });
  $("#mailTest") && ($("#mailTest").onclick = async () => { const to = $("#mailTestTo").value.trim(); if (!EMAIL_RX.test(to)) { $("#mailMsg").innerHTML = '<span style="color:#b42318">Enter a valid email address.</span>'; return; }
    await loadOutbox(); S.outbox.push({ id: "T-" + Date.now(), kind: "test", to: [to], subject: "Pharma CI Monitor – test email", html: reportHtml("Test email", [], "If you can read this, email alerts through Outlook are working."), createdAt: new Date().toISOString() });
    await saveOutbox(); const st = await flushOutbox(true); $("#mailMsg").innerHTML = st.written ? `<span class="pill v-ok">Queued</span> ${mailCfg().method === "flow" ? "the flow sends it within a few minutes; press Check status afterwards." : "it is sent on the next run of the Outlook sender."}` : '<span class="pill v-warn">Queued</span> connect the project folder (step 1) so it can be sent.'; });
  bindCollectorCard();
}
/* on start: read the sender's results and drop sent items older than 30 days from the queue */
async function syncSentLog() {
  await loadOutbox(); const log = sentLog(), cut = Date.now() - 30 * 86400000;
  S.outbox = S.outbox.filter(x => !(log[x.id] && log[x.id].status === "sent" && new Date(log[x.id].at) < cut));
  await saveOutbox();
  if (mailCfg().on) { try { await flushOutbox(); } catch { /* folder not connected yet */ } }
}
