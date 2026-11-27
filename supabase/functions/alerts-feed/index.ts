// Pharma CI Monitor – waiting alert emails as a private RSS feed, for a Power Automate flow that sends them
// from your own Outlook (no company app registration, no PC needed). See supabase/README.md, "Email via Power Automate".
//
// The flow reads  https://<project>.supabase.co/functions/v1/alerts-feed?token=<FEED_TOKEN>
// and, for each new item, sends: To = the item's ID (its recipients, separated by ";"), Subject = title, Body = summary (HTML).
// The recipients are in the ID because Power Automate's To box accepts @{triggerBody()?['id']} (no commas needed);
// they are also listed as categories. The flow picks new items by publish date, so the ID need not be unique.
//
// Secrets (Supabase › Edge Functions › Secrets): FEED_TOKEN – a long random text (40+ characters). Anyone with the
// full link can read the waiting alerts, so keep the link inside the flow only.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const env = (k: string) => Deno.env.get(k) ?? "";
const MAX_AGE_HOURS = 48;   // older alerts are not sent late
const HANDED = "handed to Power Automate";
const xml = (s: string) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const cdata = (s: string) => "<![CDATA[" + String(s ?? "").replace(/]]>/g, "]]]]><![CDATA[>") + "]]>";

Deno.serve(async req => {
  const token = new URL(req.url).searchParams.get("token") || "";
  if (env("FEED_TOKEN").length < 32 || token !== env("FEED_TOKEN")) return new Response("forbidden", { status: 403 });
  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  const since = new Date(Date.now() - MAX_AGE_HOURS * 3600000).toISOString();

  // anything that waited too long is marked expired (never sent late)
  await db.from("mail_outbox").update({ status: "cancelled", error: "expired – waited more than 48 hours, not sent" })
    .eq("status", "queued").lt("created_at", since);

  // the flow polls every few minutes; after 2 hours in the feed an email counts as handed over (shown as sent)
  await db.from("mail_outbox").update({ status: "sent", sent_at: new Date().toISOString(), error: HANDED })
    .eq("status", "queued").lt("created_at", new Date(Date.now() - 2 * 3600000).toISOString());

  // listed for 48 hours whether handed over or not – the flow sends each item once (by its publish time)
  const { data, error } = await db.from("mail_outbox").select("id,to_addrs,subject,html,created_at")
    .or(`status.eq.queued,and(status.eq.sent,error.eq."${HANDED}")`)
    .gte("created_at", since).order("created_at", { ascending: false }).limit(50);
  if (error) return new Response("database error", { status: 500 });

  const items = (data || []).filter(m => (m.to_addrs || []).length).map(m => `
    <item>
      <title>${xml(m.subject)}</title>
      <guid isPermaLink="false">${xml((m.to_addrs as string[]).join(";"))}</guid>
      <link>https://pharma-ci-monitor.invalid/alert/${encodeURIComponent(m.id)}</link>
      <pubDate>${new Date(m.created_at).toUTCString()}</pubDate>
      ${(m.to_addrs as string[]).map(a => `<category>${xml(a)}</category>`).join("")}
      <description>${cdata(m.html)}</description>
    </item>`).join("");

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <title>Pharma CI Monitor – alert emails</title>
  <link>https://pharma-ci-monitor.invalid/</link>
  <description>High alert emails waiting to be sent (last ${MAX_AGE_HOURS} hours)</description>
  <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>${items}
</channel></rss>`;
  return new Response(body, { headers: { "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": "no-store" } });
});
