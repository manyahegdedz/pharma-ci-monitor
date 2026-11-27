// Pharma CI Monitor – FIH (First-in-Human) quarterly run on the server (GitHub Actions, Node 20+).
//   node server/fih-run.mjs                      current quarter, to date
//   node server/fih-run.mjs --year 2026 --quarter Q3 [--to 2026-09-30]
// Reads analyst decisions (meta "fih-overrides") and the drug-identity list (meta "fih-identity") from the database –
// seeded once from server/fih/seed/ – runs server/fih/fihengine.js and saves the quarter as meta "fih-<year>-<Q>",
// plus a small index (meta "fih-index") for the dashboard tab. Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";

const here = path.dirname(fileURLToPath(import.meta.url));
const URL_ = process.env.SUPABASE_URL, KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL_ || !KEY) { console.log("Not configured: add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY as repository secrets. Nothing done."); process.exit(0); }
await import(pathToFileURL(path.join(here, "fih", "fihengine.js")).href);
const FIH = globalThis.FIH;

const arg = k => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : ""; };
const now = FIH.quarterOf(new Date());
const year = +(arg("year") || now.year), quarter = (arg("quarter") || now.quarter).toUpperCase();
if (!/^Q[1-4]$/.test(quarter) || !(year > 2000)) { console.error("Use --year YYYY --quarter Q1..Q4"); process.exit(1); }
const today = new Date().toISOString().slice(0, 10), qEnd = `${year}-${FIH.QM[quarter][1]}`;
const toDate = arg("to") || (today < qEnd ? today : "");

const sb = createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
async function getMeta(key, dflt) {
  const { data, error } = await sb.from("records").select("value").eq("store", "meta").eq("key", key).maybeSingle();
  if (error) throw new Error(`read ${key}: ${error.message}`);
  return data ? data.value.value : dflt;
}
async function setMeta(key, value) {
  const { error } = await sb.from("records").upsert({ store: "meta", key, value: { key, value }, updated_at: new Date().toISOString() }, { onConflict: "store,key" });
  if (error) throw new Error(`save ${key}: ${error.message}`);
}
const seed = f => JSON.parse(fs.readFileSync(path.join(here, "fih", "seed", f), "utf8").replace(/^﻿/, ""));
const seedIf = f => fs.existsSync(path.join(here, "fih", "seed", f)) ? seed(f) : null;

async function runOne(year, quarter, toDate, overrides, identity) {
  const key = `${year}-${quarter}`, index = await getMeta("fih-index", []);
  const previous = await getMeta(`fih-${key}`, null);
  const otherQuarters = [];
  for (const e of index.filter(e => e.key !== key).slice(-8)) { const q = await getMeta(`fih-${e.key}`, null); if (q) otherQuarters.push({ key: q.key, trials: q.trials }); }
  const audit = seedIf(`audit_${year}_${quarter}.json`), landscape = seedIf(`landscape_${year}_${quarter}.json`);   // reviewed audit decisions and Part 2 landscape for that quarter, if the team made them
  console.log(`FIH run ${key}${toDate ? ` to ${toDate}` : ""}: ${overrides.length} decisions, ${otherQuarters.length} earlier quarter(s) in memory${audit ? ", reviewed audit decisions" : ""}.`);
  const q = await FIH.runQuarter({ year, quarter, toDate, overrides, identity, previous, otherQuarters, audit, landscape, log: m => console.log("  " + m) });
  await setMeta(`fih-${key}`, q);
  const counts = { screened: q.screen.length, assessed: q.trials.length, pending: q.pending.length };
  for (const t of q.trials) { const c = FIH.display(t.cls); counts[c] = (counts[c] || 0) + 1; }
  const entry = { key, label: q.label, from: q.from, to: q.to, partial: q.partial, ranAt: q.ranAt, counts, review: (q.review || []).length };
  await setMeta("fih-index", [...index.filter(e => e.key !== key), entry].sort((a, b) => a.key.localeCompare(b.key)));
  console.log(`${key} done. ${JSON.stringify(counts)} · requests ${q.run.calls}, errors ${q.run.errors.length}`);
}

const t0 = Date.now();
try {
  let overrides = await getMeta("fih-overrides", null);
  if (!overrides) { overrides = seed("overrides.json"); await setMeta("fih-overrides", overrides); console.log(`Seeded ${overrides.length} team decisions.`); }
  overrides.forEach(FIH.tagDecision);   // decision log: rule demonstrated + code/INN search keys (decision_log.ps1)
  let identity = await getMeta("fih-identity", null);
  if (!identity) { identity = seed("identity.json"); await setMeta("fih-identity", identity); console.log(`Seeded the drug-identity list (${(identity.aliases || []).length} aliases, ${(identity.groups || []).length} groups).`); }
  // the quarter that just ended was last run "to date": run it once more in full so trials starting in its last days are not missed
  if (!arg("quarter")) {
    const pq = quarter === "Q1" ? "Q4" : "Q" + (+quarter[1] - 1), py = quarter === "Q1" ? year - 1 : year;
    const pe = (await getMeta("fih-index", [])).find(e => e.key === `${py}-${pq}`);
    if (pe && pe.partial) await runOne(py, pq, "", overrides, identity);
  }
  await runOne(year, quarter, toDate, overrides, identity);
  console.log(`Done in ${Math.round((Date.now() - t0) / 60000)} min.`);
  process.exit(0);
} catch (e) { console.error("FIH run failed:", e && e.stack || e); process.exit(1); }
