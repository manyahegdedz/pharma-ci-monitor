/* =====================================================================
   SERVER RUN – collection, scoring and the email queue without any PC
   Runs the dashboard's own code (the same collection, scoring and email rules as in the browser)
   against the shared database. Started by server/run.mjs on a schedule (GitHub Actions);
   also loadable in a test page (tests/server-harness.html).

   One run:
     1. load indications and settings from the database (as the dashboard does at start-up)
     2. RSS / Atom feeds (news, regulators, wires, Google News queries, company feeds) that are due
        – a server can read them directly; web pages without a feed and SEC filings stay with the PC collector
     3. ClinicalTrials.gov, PubMed and openFDA for every indication that is due (its own frequency)
     4. score everything, log new alerts, queue High alert emails (held for Outlook or queued for the
        server sender, following Settings › Email alerts › Sent by)
   Needs: db in database mode (js/cloud.js), all dashboard scripts loaded, opts.fetchText(url) → text.
   ===================================================================== */

/* ---------- RSS / Atom parsing without a browser (DOMParser is not available on the server) ---------- */
const XML_ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
function xmlDecode(s) {
  return String(s || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : +e.slice(1)) : (XML_ENT[e.toLowerCase()] ?? m));
}
const stripHtml = s => xmlDecode(xmlDecode(s)).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
function xmlTag(block, name) {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  return m ? m[1] : "";
}
function xmlAttr(block, name, attr) {
  const re = new RegExp(`<${name}\\b([^>]*)/?>`, "gi"); let m, first = "";
  while ((m = re.exec(block))) { const a = m[1].match(new RegExp(`${attr}\\s*=\\s*["']([^"']*)["']`, "i")); if (!a) continue;
    if (/rel\s*=\s*["']alternate["']/i.test(m[1]) || !/rel\s*=/i.test(m[1])) return xmlDecode(a[1]); first = first || xmlDecode(a[1]); }
  return first;
}
/* → [{ title, link, text, date, publisher }] for RSS 2.0, Atom and RSS 1.0 (RDF) */
function parseFeed(xml) {
  xml = String(xml || "");
  const atom = /<feed[\s>]/i.test(xml) && !/<rss[\s>]/i.test(xml);
  const blocks = xml.match(atom ? /<entry[\s>][\s\S]*?<\/entry>/gi : /<item[\s>][\s\S]*?<\/item>/gi) || [];
  return blocks.map(b => ({
    title: stripHtml(xmlTag(b, "title")),
    link: atom ? xmlAttr(b, "link", "href") : (xmlDecode(xmlTag(b, "link")).trim() || xmlAttr(b, "link", "href") || (b.match(/rdf:about\s*=\s*["']([^"']+)/i) || [])[1] || ""),
    text: stripHtml(xmlTag(b, "description") || xmlTag(b, "summary") || xmlTag(b, "content")).slice(0, 4000),
    date: xmlDecode(xmlTag(b, "pubDate") || xmlTag(b, "published") || xmlTag(b, "updated") || xmlTag(b, "dc:date")).trim(),
    publisher: stripHtml(xmlTag(b, "source"))
  })).filter(x => x.title && /^https?:\/\//i.test(x.link));
}
/* the same item id as the PC collector (SHA-1 of the URL, 16 upper-case hex), so both never store an item twice */
async function itemId(url) {
  const b = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(url));
  return "R-" + [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("").slice(0, 16).toUpperCase();
}
const isoDate = s => { const t = Date.parse(s); return isNaN(t) ? "" : new Date(t).toISOString(); };

/* feeds due now: RSS sources of active indications (plus Google News queries), each at its own frequency */
async function collectFeedsServer(fetchText, log, force) {
  const cfg = collectorConfig(), now = new Date(), stamp = now.toISOString();
  const last = await db.getMeta("serverFeeds", {});
  const feeds = cfg.sources.filter(s => s.enabled && s.method === "rss" && /^https?:\/\//i.test(s.url || ""));
  const due = feeds.filter(s => force || !last[s.id] || now - new Date(last[s.id]) > (s.frequencyHours || 12) * 3600000 - 10 * 60000);
  const have = new Set((await db.all("raw")).map(r => r.id)), items = [], status = {};
  const limit = new Date(now.getTime() + 36 * 3600000);   // dates far in the future are feed errors
  for (const s of due) {
    try {
      const list = parseFeed(await fetchText(s.url));
      let n = 0;
      for (const e of list) {
        const id = await itemId(e.link); if (have.has(id)) continue; have.add(id);
        let pub = isoDate(e.date); if (pub && new Date(pub) > limit) pub = "";
        items.push({ id, sourceId: s.id, sourceName: s.name, sourceType: s.type, sourceCat: s.cat, company: s.company || "", profileIds: s.profileIds,
          url: e.link, title: e.title, text: e.text, published: pub || stamp, publishedRaw: e.date, fetched: stamp, via: e.publisher ? "Server (RSS) – " + e.publisher : "Server (RSS)" });
        n++;
      }
      last[s.id] = stamp; status[s.id] = { id: s.id, name: s.name, url: s.url, method: "RSS (server)", lastRun: stamp, lastOk: stamp, status: "OK", error: "", newItems: n };
      log(`${s.name}: ${n} new`);
    } catch (e) {
      status[s.id] = { id: s.id, name: s.name, url: s.url, method: "RSS (server)", lastRun: stamp, status: "Error", error: String(e.message || e).slice(0, 200), newItems: 0 };
      log(`${s.name}: error ${String(e.message || e).slice(0, 120)}`);
    }
  }
  if (items.length) await db.putMany("raw", items);
  if (items.length) await fixFutureDates();
  await db.setMeta("serverFeeds", last);
  // feed status next to the PC collector's (Settings shows both); the PC collector's own entries are kept
  if (Object.keys(status).length) {
    const col = (await db.getMeta("collector", null)) || { sources: {} };
    col.sources = Object.assign({}, col.sources || {}, Object.fromEntries(Object.entries(status).map(([k, v]) => [k, { ...((col.sources || {})[k] || {}), ...v, lastOk: v.lastOk || ((col.sources || {})[k] || {}).lastOk }])));
    await db.setMeta("collector", col);
  }
  return { feeds: due.length, of: feeds.length, items: items.length, errors: Object.values(status).filter(x => x.status !== "OK").length };
}

/* ---------- one complete run ---------- */
async function serverRun(opts = {}) {
  const log = opts.log || (() => {}), started = new Date().toISOString(), fetchText = opts.fetchText;
  await db.open();
  // 1. indications and settings, as at dashboard start-up (nothing is written here)
  S.profiles = (await db.all("profiles")).map(p => migrateProfile(p));
  if (!S.profiles.length) { log("No indications in the database yet – nothing to do."); return { ok: true, nothing: true }; }
  S.profiles.sort((a, b) => (a.kind === "global" ? -1 : b.kind === "global" ? 1 : a.name.localeCompare(b.name)));
  applyEventCustomisation(null);
  S.app = Object.assign({ autoRun: true }, await db.getMeta("appSettings", {}));
  S.pid = "all";
  S.cfg = structuredClone(DEFAULT_SCORING);
  S.views = await db.all("views");
  S.sumTpl = await db.getMeta("summaryTemplates", {});
  S.extTrials = await db.getMeta("extTrials", []);
  await loadAreas();
  S.sumFormats = await db.getMeta("summaryFormats", { list: [], active: "default" });
  if (S.app.serverRun === false && !opts.force) { log("Server collection is switched off in Settings."); return { ok: true, off: true }; }
  const active = S.profiles.filter(p => p.active && !p.archived && !p.draft);
  log(`${S.profiles.length} profiles, ${active.length} active`);

  // 2. feeds
  let feeds = { feeds: 0, of: 0, items: 0, errors: 0 };
  if (fetchText) feeds = await collectFeedsServer(fetchText, log, opts.force);

  // 3. official APIs for indications that are due (each at its own frequency; a dashboard run counts too)
  const due = [];
  for (const p of active) { const lr = await db.getMeta("lastRun-" + p.id, null); if (opts.force || !lr || Date.now() - new Date(lr) > (p.frequencyHours || 12) * 3600000 - 10 * 60000) due.push(p); }
  const apiRuns = due.length ? await runBrowserCollection(due, log) : [];
  log(`APIs: ${due.length} indication(s) collected, ${apiRuns.filter(r => r.ok === false).length} source error(s)`);

  // 4. score, log new alerts, queue emails (rebuild → queueEmails → the database email queue)
  const alertsBefore = (await db.all("alerts")).length;
  await rebuild();
  const alertsNew = (S.alerts || []).length - alertsBefore;
  const summary = { at: new Date().toISOString(), started, feeds, apis: { indications: due.map(p => p.name), errors: apiRuns.filter(r => r.ok === false).length },
    events: (S.events || []).length, newAlerts: alertsNew, emailsWaiting: (typeof pendingMail === "function" ? pendingMail().length : 0), sender: (S.app.email || {}).sender === "cloud" ? "server" : "Outlook on a PC" };
  await db.setMeta("serverRun", summary);
  log(`Scored ${summary.events} items · ${alertsNew} new alert(s) · ${summary.emailsWaiting} email(s) waiting (${summary.sender})`);
  return { ok: true, ...summary };
}
