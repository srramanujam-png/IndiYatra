// src/pilot/settings.js — reads the pilot's switches and texts out of site_settings rows (pure, unit-tested).
export const PILOT_SETTING_KEYS = ["pilot_guests_can_play_quizzes", "pilot_guest_nudge", "pilot_about"];

/** Only the exact word 'true' opens the quizzes to guests; a missing row or any other value keeps them closed. */
export function parsePilotSettings(rows) {
  const m = new Map((rows || []).map((r) => [r.key, r.value]));
  return {
    guestsCanPlay: String(m.get("pilot_guests_can_play_quizzes") ?? "").trim().toLowerCase() === "true",
    guestNudge: String(m.get("pilot_guest_nudge") ?? "").trim(),
    aboutText: String(m.get("pilot_about") ?? "").trim(),      // About page text; empty = the built-in draft (strings.js)
  };
}
