// src/pilot/config.js — the one-course pilot is switched on by setting VITE_PILOT_COURSE_ID
// (in .env.local or the host's build settings) to the course's uuid. Unset = the full app, unchanged.
export const PILOT_COURSE_ID = (import.meta.env?.VITE_PILOT_COURSE_ID || "").trim() || null;
export const IS_PILOT = !!PILOT_COURSE_ID;

// The pilot's own pages. Everything else that the full app can reach is redirected to one of these.
// Welcome is the full app's "gateway" page (#/welcome), shown to first-time visitors.
export const PILOT_PAGES = ["today", "journey", "explore", "me", "about", "gateway"];
export const PILOT_REDIRECT = {
  home: "today", "for-you": "explore", discover: "explore",
  "all-courses": "journey", navigator: "journey", modules: "journey", lessons: "journey", course: "journey",
  dashboard: "me",
};
