/* Pharma CI Monitor – connection to the Supabase database.
   1. Copy this file to config/supabase.js (same folder). config/supabase.js is git-ignored: it never goes to GitHub.
   2. Fill in the two values from Supabase › Project Settings › API:
        url      = Project URL
        anonKey  = the "anon" / "publishable" public key
      NEVER put the "service_role" / secret key here – it would give everyone full access.
   3. Reload the dashboard: it asks you to sign in, then keeps all data in the database.
   Delete config/supabase.js to go back to storing data in this browser only. */
window.CI_SUPABASE = {
  url: "https://YOUR-PROJECT.supabase.co",
  anonKey: "YOUR-ANON-PUBLIC-KEY"
};
