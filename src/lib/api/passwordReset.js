// src/lib/api/passwordReset.js — "Forgot password": a code by email, then a new password.
//
// A code rather than a link: a link would have to open in the same browser it was asked for in (PKCE), and many
// learners play inside WhatsApp's browser but read email in another. The Supabase "Reset password" email template
// must therefore show {{ .Token }}. Emails reach learners only when custom SMTP is set up in Supabase.
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_KEY } from "../supabase";
import { supabaseClient } from "./client";
import { signInWithEmail } from "./account";

export function sendResetCode(email) {
  return supabaseClient.auth.resetPasswordForEmail(email.trim());
}

// The code is checked on a client of its own that saves nothing, so the learner is not signed in (which would close
// the box) until the new password is stored. It then signs in the ordinary way, which also moves a guest's quizzes over.
function makeTempClient() {
  return createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "indiyatra-reset" },
  });
}

/** One reset: call it again with another password if the first is refused; a used code is not asked for twice. */
export function createPasswordReset({ makeClient = makeTempClient, signIn = signInWithEmail } = {}) {
  let client = null;
  let verifiedFor = "";
  return async function resetPassword({ email, code, password }) {
    const mail = email.trim().toLowerCase();
    client ||= makeClient();
    if (verifiedFor !== mail) {
      const { error } = await client.auth.verifyOtp({ email: mail, token: code.replace(/\s/g, ""), type: "recovery" });
      if (error) return { error, step: "code" };
      verifiedFor = mail;
    }
    const { error } = await client.auth.updateUser({ password });
    if (error && error.code !== "same_password") return { error, step: "password" };   // the old password again is fine
    const res = await signIn(mail, password);
    return { error: res.error || null, step: "signin" };
  };
}

// A code was asked for: remembered for an hour, because a phone may reload the page while the learner is in their
// email app. The box then opens again at the code step. Forgotten once the reset is done or the box is closed.
const PENDING_KEY = "indiyatra_reset_pending";
const PENDING_MS = 60 * 60 * 1000;
export function rememberReset(storage, email, now = Date.now()) {
  try { storage.setItem(PENDING_KEY, JSON.stringify({ email, at: now })); } catch { /* ignore */ }
}
export function pendingResetEmail(storage, now = Date.now()) {
  try {
    const v = JSON.parse(storage.getItem(PENDING_KEY) || "null");
    return v?.email && now - v.at < PENDING_MS ? v.email : "";
  } catch { return ""; }
}
export function forgetReset(storage) { try { storage.removeItem(PENDING_KEY); } catch { /* ignore */ } }
/** null where the browser refuses storage */
export function resetStorage() { try { return window.localStorage; } catch { return null; } }
