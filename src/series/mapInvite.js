// src/series/mapInvite.js — "Your map of Bharat is ready": who sees the invitation to sign in, and when (pure, unit-tested).
// For guests who keep coming back: at least MIN_QUIZZES finished. Shown on a quiz's score screen, or on Today / Journey
// once the day's quiz is done, so it never stands between a learner and a quiz. At most once per quiz day on a phone.
import { doneCount, isDone, todayDay } from "./schedule";

export const MIN_QUIZZES = 2;
const SEEN_KEY = "indiyatra_map_invite_day";
const GO_KEY = "indiyatra_go_to_map";
const GO_MAX_AGE = 30 * 60 * 1000;

/** The number of finished quizzes to mention, or 0 when the invitation should not show here. */
export function inviteCount({ isGuest, days, now, page, scoreShown = false }) {
  if (!isGuest) return 0;
  const n = doneCount(days);
  if (n < MIN_QUIZZES) return 0;
  if (page === "quiz") return scoreShown ? n : 0;
  if (page !== "today" && page !== "journey") return 0;
  const today = todayDay(days, now);
  return today && isDone(today) ? n : 0;
}

/** Which quiz day it is, so the invitation comes at most once a day. */
export const inviteDay = (days, now) => String(todayDay(days, now)?.day ?? "");

export function inviteSeen(storage, day) { try { return storage.getItem(SEEN_KEY) === day; } catch { return false; } }
export function markInviteSeen(storage, day) { try { storage.setItem(SEEN_KEY, day); } catch { /* ignore */ } }

/** "Sign in to see my map": after signing in (Google leaves the page and comes back), open the map. */
export function rememberGoToMap(storage, now = Date.now()) { try { storage.setItem(GO_KEY, String(now)); } catch { /* ignore */ } }
export function takeGoToMap(storage, now = Date.now()) {
  try {
    const at = Number(storage.getItem(GO_KEY));
    storage.removeItem(GO_KEY);
    return at > 0 && now - at < GO_MAX_AGE;
  } catch { return false; }
}
