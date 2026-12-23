import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_KEY } from "../supabase";
import { patientLock, fetchWithAuthTimeout } from "../authResilience";

// A sign-in that comes back with an error (e.g. "this Google account already belongs to another IndiYatra account"
// when a guest tried to keep their progress) carries error / error_code in the address. Read it before the
// Supabase client starts, so App.jsx can react to it.
function readAuthCallbackError() {
  try {
    const q = new URLSearchParams(window.location.search);
    const h = new URLSearchParams((window.location.hash || "").replace(/^#\/?/, "").split("?").pop());
    const code = q.get("error_code") || h.get("error_code");
    const error = q.get("error") || h.get("error");
    if (!code && !error) return null;
    return { code: code || error, description: q.get("error_description") || h.get("error_description") || "" };
  } catch { return null; }
}
export const AUTH_CALLBACK_ERROR = typeof window !== "undefined" ? readAuthCallbackError() : null;

export const supabaseClient = createClient(SUPABASE_URL, SUPABASE_KEY, {
  global: { fetch: (input, init) => fetchWithAuthTimeout(input, init) },
  auth: {
    persistSession:   true,  // store session in localStorage — survives page refresh
    autoRefreshToken: true,  // silently refresh JWT before it expires
    storageKey:       "indiyatra-auth",
    // PKCE: Google sends the sign-in back as ?code=… instead of #access_token=…. The app's hash router
    // (#/today, #/me…) could overwrite the #access_token before Supabase read it, leaving the learner on
    // their old guest session after a Google sign-in. A ?code is out of the router's way.
    flowType:         "pkce",
    lock:             (name, acquireTimeout, fn) => patientLock(name, acquireTimeout, fn),   // never waits for ever (see authResilience.js)
  },
});
