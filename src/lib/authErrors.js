// src/lib/authErrors.js — turn raw Supabase auth errors into words a learner can act on.
//
// The main case: Supabase limits how many guest (anonymous) sign-ins one internet address may start per hour.
// Mobile carriers often put many phones behind one address, so at the 6 AM rush a first-time guest can hit it.

export function isRateLimitError(err) {
  if (!err) return false;
  const status = Number(err.status);
  const text = `${err.code || ""} ${err.message || ""}`.toLowerCase();
  return status === 429 || text.includes("rate limit") || text.includes("too many") || text.includes("over_request_rate_limit");
}

export const BUSY_MESSAGE = "Lots of people are starting right now. Please try again in a moment, or sign in with Google.";

export function friendlyAuthError(err, fallback = "Could not start. Please try again.") {
  if (isRateLimitError(err)) return BUSY_MESSAGE;
  return err?.message || fallback;
}

// Email sign-in. Supabase gives the same answer for "no such account", "wrong password" and "joined with Google".
export const NOT_RECOGNISED_MESSAGE = "Email or password not recognised. New here? Create an account. Joined with Google? Use the Google button.";

export function emailSignInError(err) {
  if (err?.code === "invalid_credentials" || /invalid login credentials/i.test(err?.message || "")) return NOT_RECOGNISED_MESSAGE;
  return friendlyAuthError(err);
}

// Forgot password. step: "send" | "code" | "password" | "signin"
export function resetPasswordError(err, step) {
  if (isRateLimitError(err)) return step === "send"
    ? "A code was asked for a moment ago. Please check your email, or wait a minute and try again."
    : "Too many tries. Please wait a few minutes and try again.";
  if (step === "send") return "Couldn't send the code. Please try again, or sign in with Google.";
  if (step === "code" && (Number(err?.status) >= 400 && Number(err?.status) < 500 || err?.code === "otp_expired")) {
    return "That code is wrong or too old. Check it, or ask for a new one.";
  }
  if (step === "password" && err?.code === "weak_password") return "Please choose a longer or less common password.";
  return "Couldn't change the password. Please check your connection and try again.";
}

export const ALREADY_REGISTERED_MESSAGE = "This email already has an account. Please sign in.";
export function isAlreadyRegistered(err) {
  return err?.code === "user_already_exists" || err?.code === "email_exists" || /already registered/i.test(err?.message || "");
}
