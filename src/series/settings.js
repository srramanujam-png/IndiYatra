// src/series/settings.js — reads the series's switches and texts out of site_settings rows (pure, unit-tested).
export const SERIES_SETTING_KEYS = ["pilot_guests_can_play_quizzes", "pilot_guest_nudge", "pilot_about", "pilot_team", "pilot_whatsapp_url"];

// Only a WhatsApp group invite or channel link, or a page on IndiYatra's own site (e.g. the
// permanent https://indiyatra.in/whatsapp-links/ page that lists the current groups), is shown as a
// button; anything else is ignored.
const WHATSAPP_LINK = /^https:\/\/(chat\.whatsapp\.com\/|(www\.)?whatsapp\.com\/channel\/|(www\.)?indiyatra\.in\/)\S+$/;

/** Only the exact word 'true' opens the quizzes to guests; a missing row or any other value keeps them closed. */
export function parseSeriesSettings(rows) {
  const m = new Map((rows || []).map((r) => [r.key, r.value]));
  const whatsapp = String(m.get("pilot_whatsapp_url") ?? "").trim();
  return {
    guestsCanPlay: String(m.get("pilot_guests_can_play_quizzes") ?? "").trim().toLowerCase() === "true",
    guestNudge: String(m.get("pilot_guest_nudge") ?? "").trim(),
    aboutText: String(m.get("pilot_about") ?? "").trim(),      // About page text; empty = the built-in draft (strings.js)
    teamText: String(m.get("pilot_team") ?? "").trim(),        // "Team Mahabharata" on About; empty = not shown
    whatsappUrl: WHATSAPP_LINK.test(whatsapp) ? whatsapp : "",  // empty = no WhatsApp button
  };
}
