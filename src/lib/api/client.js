import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_KEY } from "../supabase";

export const supabaseClient = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    persistSession:   true,  // store session in localStorage — survives page refresh
    autoRefreshToken: true,  // silently refresh JWT before it expires
    storageKey:       "indiyatra-auth",
  },
});
