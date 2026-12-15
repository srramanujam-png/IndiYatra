// src/series/badgeAward.js — which series badges a finished quiz has just earned.
// Compares the map state from before the quiz with the one after it (get_map_state lists the catalogue badges with
// an `earned` flag; the server awards them when the attempt is saved, see 20261215000100_series_badges_fix.sql).
export const SERIES_BADGE_IDS = ["BADGE_P02", "BADGE_S02", "BADGE_P05"];   // Gargi, Nachiketa, Dhruva — in that order

export function newSeriesBadges(before, after) {
  if (!before || !after) return [];
  const had = new Set((before.badges || []).filter((b) => b.earned).map((b) => b.badgeId));
  return (after.badges || [])
    .filter((b) => b.earned && !had.has(b.badgeId) && SERIES_BADGE_IDS.includes(b.badgeId))
    .sort((a, b) => SERIES_BADGE_IDS.indexOf(a.badgeId) - SERIES_BADGE_IDS.indexOf(b.badgeId));
}

/** A badge icon is either a letter / emoji, or a picture: a site path ("/badges/gargi.webp") or a full web address. */
export const isBadgePicture = (icon) => typeof icon === "string" && /^(\/|https?:\/\/)/.test(icon);
