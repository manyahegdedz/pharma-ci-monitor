// Netlify build: copy only the files the dashboard needs into dist/ and write dist/config/supabase.js from the
// environment variables SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY (set in Netlify, never committed).
// Nothing else from the repository is published (no collector, server code, tests, notes or team decision files).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const url = (process.env.SUPABASE_URL || "").trim(), key = (process.env.SUPABASE_PUBLISHABLE_KEY || "").trim();

if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(url) || !key) {
  console.error("Missing or invalid SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY in Netlify › Site configuration › Environment variables.\n" +
    "Without them the dashboard would run without sign-in, so this deploy is stopped.");
  process.exit(1);
}
if (/^sb_secret_|service_role/i.test(key) || (key.startsWith("eyJ") && /service_role/.test(Buffer.from(key.split(".")[1] || "", "base64").toString()))) {
  console.error("SUPABASE_PUBLISHABLE_KEY looks like the SECRET key. Use the publishable (anon) key – the secret key must never be on a website.");
  process.exit(1);
}

fs.rmSync(dist, { recursive: true, force: true });
const copy = rel => fs.cpSync(path.join(root, rel), path.join(dist, rel), { recursive: true });
for (const rel of ["index.html", "css", "js", "pi360", "server/fih/fihengine.js"]) copy(rel);
fs.mkdirSync(path.join(dist, "config"), { recursive: true });
fs.writeFileSync(path.join(dist, "config", "supabase.js"),
  `/* written by the Netlify build from environment variables – publishable key only */\nwindow.CI_SUPABASE = ${JSON.stringify({ url: url.replace(/\/$/, ""), anonKey: key })};\n`);
const count = d => fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? count(path.join(d, e.name)) : 1), 0);
console.log(`Dashboard published: ${count(dist)} files in dist/ (database connection from environment variables).`);
