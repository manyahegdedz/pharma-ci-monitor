// Pharma CI Monitor – email sender that runs on Supabase (Edge Function), so alerts go out with every PC off.
// Every few minutes (scheduled by supabase/003_mail_sender.sql) it takes the emails the dashboard queued in
// mail_outbox (status "queued"), sends them, and marks each one sent – or failed after 3 attempts.
//
// Settings: Supabase › Edge Functions › Secrets (never in this file, never in the dashboard)
//   MAIL_CRON_SECRET   a long random text; the same value is stored in the database vault (see 003_mail_sender.sql)
//   MAIL_PROVIDER      "graph" (Microsoft 365, set up by IT) or "resend"
//   MAIL_FROM          the sender address, e.g. ci-alerts@yourcompany.com
//   for graph:  GRAPH_TENANT_ID, GRAPH_CLIENT_ID, GRAPH_CLIENT_SECRET   (an app registration with Mail.Send for MAIL_FROM only)
//   for resend: RESEND_API_KEY                                          (and MAIL_FROM on a domain verified in Resend)
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const env = (k: string) => Deno.env.get(k) ?? "";
const BATCH = 20, MAX_ATTEMPTS = 3, MAX_AGE_HOURS = 48;

type Mail = { id: string; to_addrs: string[]; subject: string; html: string; attempts: number };

async function graphToken(): Promise<string> {
  const r = await fetch(`https://login.microsoftonline.com/${env("GRAPH_TENANT_ID")}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env("GRAPH_CLIENT_ID"), client_secret: env("GRAPH_CLIENT_SECRET"), scope: "https://graph.microsoft.com/.default", grant_type: "client_credentials" }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error("Microsoft sign-in failed: " + (j.error_description || r.status));
  return j.access_token;
}

async function sendOne(m: Mail, token: string | null): Promise<void> {
  const from = env("MAIL_FROM");
  if (env("MAIL_PROVIDER") === "graph") {
    const r = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(from)}/sendMail`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ message: { subject: m.subject, body: { contentType: "HTML", content: m.html },
        toRecipients: m.to_addrs.map(a => ({ emailAddress: { address: a } })) }, saveToSentItems: true }),
    });
    if (!r.ok) throw new Error(`Microsoft Graph ${r.status}: ${(await r.text()).slice(0, 300)}`);
    return;
  }
  if (env("MAIL_PROVIDER") === "resend") {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: m.to_addrs, subject: m.subject, html: m.html }),
    });
    if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 300)}`);
    return;
  }
  throw new Error("MAIL_PROVIDER is not set to graph or resend");
}

Deno.serve(async req => {
  // only the schedule (or an admin testing it) may run this
  if (!env("MAIL_CRON_SECRET") || req.headers.get("x-cron-secret") !== env("MAIL_CRON_SECRET")) return new Response("forbidden", { status: 403 });
  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

  // an email left in "sending" by a crash mid-run is NOT retried automatically (that could send it twice);
  // the dashboard's email log shows it, and an admin can re-queue it (README, step 6)

  // alerts are news: anything that waited more than 48 hours (e.g. before this sender was set up) is not sent late
  await db.from("mail_outbox").update({ status: "cancelled", error: "expired – waited more than 48 hours, not sent" })
    .eq("status", "queued").lt("created_at", new Date(Date.now() - MAX_AGE_HOURS * 3600000).toISOString());

  const { data: queued, error } = await db.from("mail_outbox").select("id,to_addrs,subject,html,attempts").eq("status", "queued").order("created_at").limit(BATCH);
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });
  if (!queued?.length) return Response.json({ sent: 0, failed: 0 });

  let token: string | null = null, sent = 0, failed = 0;
  try { if (env("MAIL_PROVIDER") === "graph") token = await graphToken(); }
  catch (e) { return new Response(JSON.stringify({ error: String(e) }), { status: 500 }); }   // leave everything queued

  for (const m of queued as Mail[]) {
    // claim it, so two runs never send the same email twice
    const { data: claimed } = await db.from("mail_outbox").update({ status: "sending", attempts: m.attempts + 1 }).eq("id", m.id).eq("status", "queued").select("id");
    if (!claimed?.length) continue;
    try {
      if (!m.to_addrs?.length) throw new Error("no recipients");
      await sendOne(m, token);
      await db.from("mail_outbox").update({ status: "sent", sent_at: new Date().toISOString(), error: null }).eq("id", m.id);
      sent++;
    } catch (e) {
      const last = m.attempts + 1 >= MAX_ATTEMPTS;
      await db.from("mail_outbox").update({ status: last ? "failed" : "queued", error: String(e).slice(0, 500) }).eq("id", m.id);
      failed++;
    }
  }
  return Response.json({ sent, failed });
});
