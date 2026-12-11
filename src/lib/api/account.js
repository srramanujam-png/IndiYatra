import { supabaseClient } from "./client";

export async function signInWithProvider(provider) {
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
