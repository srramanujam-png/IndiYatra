import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_KEY } from "../supabase";

export const supabaseClient = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    persistSession:   true,  // store session in localStorage — survives page refresh
    autoRefreshToken: true,  // silently refresh JWT before it expires
    storageKey:       "indiyatra-auth",
    // PKCE: Google sends the sign-in back as ?code=… instead of #access_token=…. The app's hash router
    // (#/today, #/me…) could overwrite the #access_token before Supabase read it, leaving the learner on
    // their old guest session after a Google sign-in. A ?code is out of the router's way.
    flowType:         "pkce",
  },
});
