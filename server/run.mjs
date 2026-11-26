// Pharma CI Monitor – server collection run (Node 20+, started by .github/workflows/server-collection.yml)
// Loads the dashboard's own scripts (js/*.js, in the order of index.html) with a minimal stand-in for the
// browser page, connects them to Supabase with the service key, and runs server/serverrun.js once.
//   env SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   (GitHub › Settings › Secrets and variables › Actions)
//   node server/run.mjs [--force]                 (--force: collect everything now, ignoring frequencies)
// The log never prints email addresses, keys or article text.
import vm from "node:vm";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const URL_ = process.env.SUPABASE_URL, KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL_ || !KEY) { console.log("Not configured: add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY as repository secrets. Nothing done."); process.exit(0); }

// ---------- a minimal stand-in for the browser page (the screens are never drawn on the server) ----------
const el = () => {
  const o = { style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, children: [],
    appendChild(c) { setTimeout(() => (c && (c.onerror || c.onload) || (() => {}))(), 0); return c; },   // <script> tags "load" at once
    insertAdjacentHTML() {}, addEventListener() {}, removeEventListener() {}, setAttribute() {}, getAttribute: () => null, remove() {},
    querySelector: () => el(), querySelectorAll: () => [], closest: () => null, getBoundingClientRect: () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }),
    focus() {}, click() {}, innerHTML: "", textContent: "", value: "" };
  return o;
};
const mem = new Map();
Object.assign(globalThis, {
  window: globalThis,
  document: { querySelector: () => el(), querySelectorAll: () => [], getElementById: () => el(), createElement: () => el(), addEventListener() {}, head: el(), body: el(), documentElement: el(), title: "" },
  location: { hash: "", search: "", href: "https://server.invalid/", pathname: "/", reload() {} },
  history: { replaceState() {}, pushState() {} },
  localStorage: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) },
  addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }),
  requestAnimationFrame: f => setTimeout(f, 0), getComputedStyle: () => ({ getPropertyValue: () => "" }),
  alert: m => console.log("[alert]", String(m).slice(0, 200)), confirm: () => false, scrollTo() {}, innerWidth: 1400, innerHeight: 900,
});
if (!globalThis.navigator) globalThis.navigator = { userAgent: "node" };
// the database connection: js/cloud.js switches `db` to Supabase when these are present
globalThis.CI_SUPABASE = { url: URL_, anonKey: KEY };
globalThis.supabase = { createClient: (u, k) => createClient(u, k, { auth: { persistSession: false, autoRefreshToken: false } }) };

// ---------- the dashboard's scripts, in the order index.html loads them ----------
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const scripts = [...html.matchAll(/<script src="(js\/[^"?]+)/g)].map(m => m[1]);
for (const f of [...scripts, "server/serverrun.js"]) {
  let code = fs.readFileSync(path.join(root, f), "utf8");
  if (f === "js/app.js") code = code.replace(/^boot\(\)\.catch\(.*$/m, "");   // no page to start
  vm.runInThisContext(code, { filename: f });
}

// ---------- feeds are read directly (a server is not limited by browser rules for other sites) ----------
const UA = "PharmaCIMonitor/1.0 (internal competitive-intelligence feed reader; scheduled, low frequency)";
async function fetchText(url) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 30000);
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5" }, signal: ctl.signal, redirect: "follow" });
    if (r.status === 403 || r.status === 429) throw new Error(`HTTP ${r.status} – the site refuses automated access; left to the PC collector`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.text();
  } finally { clearTimeout(t); }
}

const force = process.argv.includes("--force");
const t0 = Date.now();
try {
  const res = await globalThis.serverRun({ fetchText, force, log: m => console.log(String(m).replace(/[^\s@<>]+@[^\s@<>]+/g, "[email]")) });
  console.log(`Done in ${Math.round((Date.now() - t0) / 1000)} s.`, JSON.stringify({ newAlerts: res.newAlerts, events: res.events, feeds: res.feeds, emailsWaiting: res.emailsWaiting }));
  process.exit(0);
} catch (e) {
  console.error("Server run failed:", e && e.stack ? e.stack.replace(/[^\s@<>]+@[^\s@<>]+/g, "[email]") : e);
  process.exit(1);
}
