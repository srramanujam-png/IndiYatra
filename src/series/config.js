// src/series/config.js — the quiz-series app is switched on by setting VITE_SERIES_COURSE_ID (the older name
// VITE_PILOT_COURSE_ID still works, so the live Hostinger setting keeps working until it is renamed)
// (in .env.local or the host's build settings) to the course's uuid. Unset = the full app, unchanged.
export const SERIES_COURSE_ID = (import.meta.env?.VITE_SERIES_COURSE_ID || import.meta.env?.VITE_PILOT_COURSE_ID || "").trim() || null;
export const IS_SERIES = !!SERIES_COURSE_ID;

// The series's own pages. Everything else that the full app can reach is redirected to one of these.
// Welcome is the full app's "gateway" page (#/welcome), shown to first-time visitors.
export const SERIES_PAGES = ["today", "journey", "explore", "me", "book", "about", "gateway"];
export const SERIES_REDIRECT = {
  home: "today", "for-you": "explore", discover: "explore",
  "all-courses": "journey", navigator: "journey", modules: "journey", lessons: "journey", course: "journey",
  dashboard: "me",
};

// Picture on the first intro screen (public/welcome.jpg). It is shown whole, never cropped.
export const WELCOME_PICTURE_URL = "/welcome.jpg";

// Paintings by MTV Acharya, from the picture site (used with the publisher's OK).
export const DEMO_PICTURE_URL = "https://pics.indiyatra.in/q02-07.jpg";   // the example on the second intro screen
export const DEFAULT_COVER_URL = "https://pics.indiyatra.in/q02-06.jpg";  // shown where a course or day has no cover of its own
