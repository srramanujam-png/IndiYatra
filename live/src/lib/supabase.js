import { createClient } from "@supabase/supabase-js";

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
export const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const MAIN_SITE_URL = import.meta.env.VITE_MAIN_SITE_URL || "https://path.indiyatra.in";

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    storageKey: "indiyatra-live-auth",
    flowType: "pkce",          // Google returns ?code=…, out of the way of the #/ routes
    detectSessionInUrl: true,
  },
  realtime: { params: { eventsPerSecond: 10 } },
});

/** Turns a Postgres error into the sentence the database wrote for people. */
export function errorText(error) {
  if (!error) return "";
  const m = error.message || String(error);
  if (/Failed to fetch|NetworkError|network/i.test(m)) return "No connection. Check your internet and try again.";
  return m.replace(/^.*?ERROR:\s*/, "");
}
