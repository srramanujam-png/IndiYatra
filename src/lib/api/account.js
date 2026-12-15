import { supabaseClient } from "./client";

// A guest who signs in with Google keeps their quiz answers: the guest account becomes their Google account
// (linkIdentity). Needs "Allow manual linking" on in Supabase › Authentication. If linking is not possible
// (switched off, or any other refusal before leaving the page), it falls back to the ordinary sign-in.
// If the Google account already belongs to another IndiYatra account, Google sends the learner back with
// error_code=identity_already_exists; App.jsx then signs them in to that account (signInWithProviderPlain).
export async function signInWithProvider(provider) {
  try {
    const { data: { session } } = await supabaseClient.auth.getSession();
    if (session?.user?.is_anonymous && typeof supabaseClient.auth.linkIdentity === "function") {
      const res = await supabaseClient.auth.linkIdentity({ provider, options: { redirectTo: window.location.origin } });
      if (!res.error) return res;
      console.warn("[signInWithProvider] link failed, signing in instead:", res.error.message);
    }
  } catch (e) {
    console.warn("[signInWithProvider] link check failed:", e?.message);
  }
  return signInWithProviderPlain(provider);
}

export function signInWithProviderPlain(provider) {
  return supabaseClient.auth.signInWithOAuth({
    provider,
    options: { redirectTo: window.location.origin },
  });
}

export async function signInWithEmail(email, password) {
  return supabaseClient.auth.signInWithPassword({ email, password });
}

export async function signUpWithEmail(email, password) {
  return supabaseClient.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } });
}

export async function signOut() {
  return supabaseClient.auth.signOut({ scope: 'local' });
}

export async function signInAnonymously() {
  return supabaseClient.auth.signInAnonymously();
}

export async function getProfile(userId) {
  const { data, error } = await supabaseClient
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .single();
  return { data, error };
}

export async function updateDisplayName(userId, displayName) {
  const { data, error } = await supabaseClient
    .from("profiles")
    .update({ display_name: displayName.trim(), updated_at: new Date().toISOString() })
    .eq("id", userId)
    .select()
    .single();
  return { data, error };
}

export async function updateShareMessage(userId, message) {
  const { data, error } = await supabaseClient
    .from("profiles")
    .update({ share_message: message.trim(), updated_at: new Date().toISOString() })
    .eq("id", userId)
    .select()
    .single();
  return { data, error };
}

export async function updateSnippetShareMessage(userId, message) {
  const { data, error } = await supabaseClient
    .from("profiles")
    .update({ snippet_share_message: message.trim(), updated_at: new Date().toISOString() })
    .eq("id", userId)
    .select()
    .single();
  return { data, error };
}
