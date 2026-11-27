/* =====================================================================
   DATABASE MODE (Supabase)
   When config/supabase.js is present, every storage operation of `db` (js/store.js) goes to the
   shared Supabase database instead of this browser, behind sign-in:
     - sign-in with email and password (accounts created by an admin in Supabase); only invited addresses become members
     - the dashboard's stores live in the table "records" (store, key, value) – same records as before
     - emails are queued in "mail_outbox" (js/mail.js), so a server-side sender can deliver them
   Without config/supabase.js nothing here runs and the app works exactly as before.
   The folder permission (folderHandle) only means something in this browser, so it stays local.
   ===================================================================== */
(() => {
  const C = window.CI_SUPABASE;
  if (!C || !C.url || /YOUR-PROJECT/.test(C.url) || !window.supabase) return;
  const sb = window.supabase.createClient(C.url, C.anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
  window.CI_SB = sb;

  // an untouched copy of the browser storage (its own open/_tx), for browser-only settings and the one-time copy
  const local = Object.assign({}, db);
  window.localDb = local;
  const LOCAL_META = new Set(["folderHandle"]);
  // per person: last indication opened, notifications read, welcome seen; and these fields of the app settings
  const PERSONAL_META = new Set(["activeProfile", "notifSeen", "welcomed"]);
  const PERSONAL_APP = ["theme", "cleanLook", "defaultDate", "defaultFrom", "defaultTo", "defaultScope", "collapsed"];
  const myId = () => window.CI_USER && window.CI_USER.id;
  const PAGE = 1000, CHUNK = 500;
  const keyOf = (store, v) => { const k = v[STORES[store].keyPath]; return k === undefined || k === null || k === "" ? null : String(k); };
  const num = k => (/^\d+$/.test(String(k)) ? Number(k) : k);
  const fail = (what, error) => { if (error) { console.error("Database:", what, error); throw new Error(`Database ${what}: ${error.message || error}`); } };

  // large records (full trial records, snapshots, article text) are read in smaller pages
  const PAGE_OF = { trials: 200, snapshots: 200, raw: 300, labels: 100 };
  async function allOf(store) {
    // pages follow the key ("after the last key read") – each page costs the same, however far in
    const out = [], size = PAGE_OF[store] || PAGE; let last = null;
    for (;;) {
      let q = sb.from("records").select("key,value").eq("store", store).order("key").limit(size);
      if (last !== null) q = q.gt("key", last);
      const { data, error } = await q;
      fail(`read ${store}`, error); out.push(...data.map(r => r.value));
      if (data.length < size) return out;
      last = data[data.length - 1].key;
    }
  }
  /* give records without a key a number (auto-numbered stores), keep the counter ahead of numbers already present */
  async function withKeys(store, vals) {
    const def = STORES[store], missing = vals.filter(v => keyOf(store, v) === null);
    if (missing.length) {
      if (!def.autoIncrement) throw new Error(`A ${store} record has no "${def.keyPath}"`);
      const { data: first, error } = await sb.rpc("next_keys", { p_store: store, n: missing.length }); fail("numbering", error);
      missing.forEach((v, i) => { v[def.keyPath] = Number(first) + i; });
    } else if (def.autoIncrement) {
      const max = Math.max(0, ...vals.map(v => Number(keyOf(store, v))).filter(Number.isFinite));
      if (max) { const { error } = await sb.rpc("bump_counter", { p_store: store, p_at_least: max + 1 }); fail("numbering", error); }
    }
    return vals;
  }
  async function upsert(store, vals) {
    vals = vals.filter(v => !(store === "meta" && LOCAL_META.has(v.key)));
    await withKeys(store, vals);
    // batches of at most 500 records and about 1 MB (news items carry their full text), well under the API's request limit
    const now = new Date().toISOString(), MAXB = 1000000;
    let batch = [], bytes = 0;
    const send = async () => { if (!batch.length) return; const { error } = await sb.from("records").upsert(batch, { onConflict: "store,key" }); fail(`save ${store}`, error); batch = []; bytes = 0; };
    // the same key twice in one save (e.g. an alert shared by two indications): the last one wins, as in the
    // browser's own storage – the database refuses a batch that touches one row twice
    const uniq = [...new Map(vals.map(v => [keyOf(store, v), v])).values()];
    for (const v of uniq) {
      const row = { store, key: keyOf(store, v), value: v, updated_at: now }, n = JSON.stringify(v).length;
      if (batch.length && (batch.length >= CHUNK || bytes + n > MAXB)) await send();
      batch.push(row); bytes += n;
    }
    await send();
    return vals.map(v => num(keyOf(store, v)));
  }

  Object.assign(db, {
    cloud: true,
    async open() { return true; },
    async get(store, key) {
      if (store === "meta" && LOCAL_META.has(key)) return local.get(store, key);
      const { data, error } = await sb.from("records").select("value").eq("store", store).eq("key", String(key)).maybeSingle();
      fail(`read ${store}`, error); return data ? data.value : undefined;
    },
    all: allOf,
    async byIndex(store, ix, val) { return (await allOf(store)).filter(r => r[ix] === val); },
    async put(store, val) { if (store === "meta" && LOCAL_META.has(val.key)) return local.put(store, val); return (await upsert(store, [val]))[0]; },
    async putMany(store, vals) { await upsert(store, vals); },
    async del(store, key) { const { error } = await sb.from("records").delete().eq("store", store).eq("key", String(key)); fail(`delete from ${store}`, error); },
    async clear(store) { const { error } = await sb.from("records").delete().eq("store", store); fail(`clear ${store}`, error); },
    // personal settings live under "<key>@<user id>"; shared ones under "<key>" (only admins change shared app settings)
    async getMeta(key, dflt) {
      const me = myId();
      if (me && key === "appSettings") {
        const [sh, mine] = await Promise.all([this.get("meta", "appSettings"), this.get("meta", "appSettings@" + me)]);
        return Object.assign({}, sh ? sh.value : dflt, mine ? mine.value : {});
      }
      if (me && PERSONAL_META.has(key)) { const r = await this.get("meta", key + "@" + me); if (r) return r.value; }   // else: the shared value of earlier versions
      const r = await this.get("meta", key); return r ? r.value : dflt;
    },
    async setMeta(key, value) {
      const me = myId();
      if (me && key === "appSettings") {
        const mine = {}, shared = Object.assign({}, value);
        PERSONAL_APP.forEach(k => { if (k in shared) { mine[k] = shared[k]; delete shared[k]; } });
        await this.put("meta", { key: "appSettings@" + me, value: mine });
        if (window.CI_USER.role === "admin") await this.put("meta", { key: "appSettings", value: shared });
        return;
      }
      if (me && PERSONAL_META.has(key)) return this.put("meta", { key: key + "@" + me, value });
      return this.put("meta", { key, value });
    },
  });

  /* ---------------- sign-in ---------------- */
  const shell = html => { const el = document.getElementById("cloudGate") || document.body.appendChild(Object.assign(document.createElement("div"), { id: "cloudGate" }));
    el.innerHTML = `<div class="cg-box"><div class="cg-brand"><span class="mark"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h4l3-7 4 14 3-7h4"/></svg></span><div><b>Pharma CI Monitor</b><small>Competitive intelligence</small></div></div>${html}</div>`; return el; };
  const say = (t, bad) => { const m = document.getElementById("cgMsg"); if (m) { m.textContent = t; m.className = "cg-msg" + (bad ? " bad" : ""); } };

  /* email + password. Accounts are created by an admin in Supabase (Authentication › Users › Add user),
     so no sign-in emails are needed (the free plan's email templates cannot be edited without SMTP). */
  function loginScreen() {
    const el = shell(`<h2>Sign in</h2><p>Use the work email and password your admin set up for Pharma CI Monitor.</p>
      <label>Work email<input id="cgEmail" type="email" autocomplete="username" placeholder="name@company.com"></label>
      <label>Password<input id="cgPass" type="password" autocomplete="current-password"></label>
      <button class="cg-btn" id="cgGo">Sign in</button>
      <div id="cgMsg" class="cg-msg"></div>
      <p class="small" style="margin:10px 0 0">No account or forgot your password? Ask your Pharma CI Monitor admin.</p>`);
    const go = async () => {
      const email = el.querySelector("#cgEmail").value.trim().toLowerCase(), password = el.querySelector("#cgPass").value;
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return say("Enter a valid email address.", true);
      if (!password) return say("Enter your password.", true);
      say("Signing in…"); el.querySelector("#cgGo").disabled = true;
      const { error } = await sb.auth.signInWithPassword({ email, password });
      el.querySelector("#cgGo").disabled = false;
      if (error) return say(/invalid/i.test(error.message) ? "Email or password is not right." : "Could not sign in: " + error.message, true);
      location.reload();
    };
    el.querySelector("#cgGo").onclick = go;
    el.querySelectorAll("input").forEach(i => i.onkeydown = e => { if (e.key === "Enter") go(); });
    el.querySelector("#cgEmail").focus();
  }
  function notInvited(mail) {
    const el = shell(`<h2>Not invited yet</h2><p>You are signed in as <b>${esc(mail)}</b>, but this address is not on the Pharma CI Monitor invite list. Ask an admin to add it, then sign in again.</p><button class="cg-btn" id="cgOut">Sign out</button>`);
    el.querySelector("#cgOut").onclick = async () => { await sb.auth.signOut(); location.reload(); };
  }
  /* first start on an empty database: offer to copy this browser's data across */
  async function offerCopy() {
    const { count, error } = await sb.from("records").select("key", { count: "exact", head: true }).eq("store", "profiles"); fail("check", error);
    if (count) return true;
    const mine = await local.all("profiles").catch(() => []);
    if (!mine.length) return true;
    return new Promise(resolve => {
      const el = shell(`<h2>Empty database</h2><p>The database has no data yet. This browser holds ${mine.length} monitoring profile(s) and their news, trials, notes and settings.</p>
        <button class="cg-btn" id="cgCopy">Copy this browser's data to the database</button><button class="cg-btn ghost" id="cgSkip">Start empty</button><div id="cgMsg" class="cg-msg"></div>`);
      el.querySelector("#cgSkip").onclick = () => { el.remove(); resolve(true); };
      el.querySelector("#cgCopy").onclick = async () => {
        el.querySelectorAll("button").forEach(b => b.disabled = true);
        try { const data = await local.exportAll(); let n = 0;
          for (const s of Object.keys(STORES)) { const list = (data[s] || []).filter(v => !(s === "meta" && LOCAL_META.has(v.key))); if (!list.length) continue; say(`Copying ${s} (${list.length})…`); await upsert(s, list); n += list.length; }
          say(`Copied ${n} records.`); setTimeout(() => { el.remove(); resolve(true); }, 600);
        } catch (e) { say("Copy stopped: " + e.message, true); el.querySelectorAll("button").forEach(b => b.disabled = false); }
      };
    });
  }

  /* any database problem at start-up is shown on screen (not only in the browser console) */
  window.cloudAuthGate = async () => {
    try { return await gate(); }
    catch (e) {
      console.error("Database start-up", e);
      const el = shell(`<h2>Database problem</h2><p>The dashboard signed in but could not use the database:</p><pre style="white-space:pre-wrap;background:#F3F5F4;border-radius:8px;padding:10px 12px;font-size:12.5px;margin:0 0 14px">${esc(e.message || String(e))}</pre>
        <p class="small">If it says “permission denied”, the table permissions are missing: run the grant lines at the end of supabase/schema.sql in the Supabase SQL Editor.</p>
        <button class="cg-btn" id="cgRetry">Try again</button><button class="cg-btn ghost" id="cgOut2">Sign out</button>`);
      el.querySelector("#cgRetry").onclick = () => location.reload();
      el.querySelector("#cgOut2").onclick = async () => { await sb.auth.signOut(); location.reload(); };
      return false;
    }
  };
  async function gate() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { loginScreen(); return false; }
    let { data: me, error } = await sb.from("app_users").select("*").eq("id", session.user.id).maybeSingle(); fail("read members", error);
    if (!me) { const j = await sb.rpc("join_if_invited"); fail("join", j.error); ({ data: me, error } = await sb.from("app_users").select("*").eq("id", session.user.id).maybeSingle()); fail("read members", error); }
    if (!me || !me.active) { notInvited(session.user.email); return false; }
    window.CI_USER = me;
    sb.from("app_users").update({ last_seen: new Date().toISOString() }).eq("id", me.id).then(() => {});
    await loadAccess();
    return offerCopy();
  };
  /* this person's access per indication (database rules enforce it; the screens use it to hide what they can't do) */
  async function loadAccess() {
    window.CI_ACCESS = {};
    const { data, error } = await sb.from("profile_access").select("profile_id,access").eq("user_id", window.CI_USER.id);
    if (error && !/profile_access/.test(error.message)) fail("read access", error);   // before 002_indication_access.sql is run: everyone is treated as before
    window.CI_ACCESS_ON = !error;
    (data || []).forEach(r => { window.CI_ACCESS[r.profile_id] = r.access; });
  }
  /* "owner" | "editor" | "viewer" | null for an indication; admins own everything; Global Monitoring is view-only for non-admins */
  window.cloudAccess = (pid, p) => {
    const me = window.CI_USER; if (!me) return "owner";
    if (me.role === "admin" || !window.CI_ACCESS_ON) return "owner";
    if (p && p.kind === "global" || pid === "P-global") return "viewer";
    return window.CI_ACCESS[pid] || null;
  };
  window.cloudMembers = async () => { const { data, error } = await sb.from("app_users").select("id,email,name,role,active").order("email"); fail("read members", error); return data; };
  window.cloudSharing = async pid => { const { data, error } = await sb.from("profile_access").select("user_id,access").eq("profile_id", pid); fail("read sharing", error); return data; };
  window.cloudSetShare = async (pid, userId, access) => {
    const r = access ? await sb.from("profile_access").upsert({ profile_id: pid, user_id: userId, access }, { onConflict: "profile_id,user_id" })
                     : await sb.from("profile_access").delete().eq("profile_id", pid).eq("user_id", userId);
    fail("change sharing", r.error);
  };
  window.cloudSignOut = async () => { await sb.auth.signOut(); location.reload(); };
  /* server email sender: what happened in the last 7 days, and a test email to yourself */
  window.cloudMailStatus = async () => {
    const since = new Date(Date.now() - 7 * 86400000).toISOString();
    const { data, error } = await sb.from("mail_outbox").select("status,sent_at,created_at,error").gte("created_at", since).neq("status", "held").order("created_at", { ascending: false }).limit(1000);
    fail("read the email log", error);
    const rows = data || [], by = s => rows.filter(r => r.status === s);
    const q = by("queued").concat(by("sending")), f = by("failed");
    return { sent: by("sent").length, queued: q.length, failed: f.length, lastSent: (by("sent").map(r => r.sent_at).filter(Boolean).sort().pop()) || null,
      lastError: (f[0] || {}).error || null, oldestQueued: q.map(r => r.created_at).sort()[0] || null };
  };
  window.cloudMailTest = async to => {
    const r = await sb.from("mail_outbox").insert({ id: "TEST-" + Date.now().toString(36), kind: "test", to_addrs: [to], status: "queued",
      subject: "Pharma CI Monitor – test email from the server",
      html: `<p>This is a test from the Pharma CI Monitor server sender.</p><p>If you can read this, High alerts will reach people even when every PC is off.</p><p style="color:#6B7280;font-size:12px">Sent ${new Date().toUTCString()}</p>` });
    fail("queue the test email", r.error);
  };
  /* People page (admins; the database allows these changes only for admins) */
  window.cloudPeople = async () => {
    const [u, i, a] = await Promise.all([
      sb.from("app_users").select("id,email,name,role,active,created_at,last_seen").order("email"),
      sb.from("allowed_emails").select("email,role,added_at").order("email"),
      sb.from("profile_access").select("profile_id,user_id,access")]);
    fail("read people", u.error); fail("read invite list", i.error);
    return { users: u.data || [], invites: i.data || [], access: a.error ? [] : (a.data || []) };
  };
  window.cloudInvite = async (email, role) => { const r = await sb.from("allowed_emails").upsert({ email: String(email).trim().toLowerCase(), role }, { onConflict: "email" }); fail("add to the invite list", r.error); };
  window.cloudUninvite = async email => { const r = await sb.from("allowed_emails").delete().eq("email", email); fail("remove from the invite list", r.error); };
  window.cloudSetMember = async (id, patch) => {
    const r = await sb.from("app_users").update(patch).eq("id", id).select("email"); fail("change the account", r.error);
    if (!r.data || !r.data.length) throw new Error("Not changed – only admins can change accounts.");
    if (patch.role) { const e = r.data[0].email; const r2 = await sb.from("allowed_emails").upsert({ email: e, role: patch.role }, { onConflict: "email" }); fail("update the invite list", r2.error); }
  };
})();
