import { supabaseClient } from "./client";
import { prepareHandoff, claimHandoff } from "../guestHandoff";

// null where the browser refuses storage (reading it can throw); the handoff then does nothing
function phoneStorage() { try { return window.localStorage; } catch { return null; } }

// A guest who signs in with Google keeps their quiz answers: the guest account becomes their Google account
// (linkIdentity). Needs "Allow manual linking" on in Supabase › Authentication. If linking is not possible
// (switched off, or any other refusal before leaving the page), it falls back to the ordinary sign-in.
// If the Google account already belongs to another IndiYatra account, Google sends the learner back with
// error_code=identity_already_exists; App.jsx then signs them in to that account (signInWithProviderPlain).
// Whenever the learner ends up in a different account (that case, the fallback, or email), the guest's quizzes are
// moved into it afterwards: see ../guestHandoff.js.
export async function signInWithProvider(provider) {
  await prepareHandoff(supabaseClient, phoneStorage());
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
  await prepareHandoff(supabaseClient, phoneStorage());
  return supabaseClient.auth.signInWithPassword({ email, password });
}

export async function signUpWithEmail(email, password) {
  await prepareHandoff(supabaseClient, phoneStorage());
  return supabaseClient.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } });
}

export async function signOut() {
  return supabaseClient.auth.signOut({ scope: 'local' });
}

/** After signing in: move the quizzes played as a guest on this phone into this account. */
export function claimGuestQuizzes(userId) {
  return claimHandoff(supabaseClient, phoneStorage(), userId);
}

export const SAVED_SIGN_IN_UNREACHABLE = "saved_sign_in_unreachable";

export async function signInAnonymously() {
  // already a guest: keep that session (a new one would leave the quizzes played so far behind)
  // signed in: keep that too. And if a saved sign-in could not be checked (weak network), never replace it with a
  // guest session: the learner would be signed out without knowing.
  const { data: { session }, error } = await supabaseClient.auth.getSession();
  if (session?.user) return { data: { user: session.user, session }, error: null };
  if (error) return { data: { user: null, session: null }, error: { code: SAVED_SIGN_IN_UNREACHABLE, message: "Can't connect right now. Please try again." } };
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
