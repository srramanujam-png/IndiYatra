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
