// src/lib/errorReport.js — the app reports its own errors to the client_errors table (Admin › Errors), so problems
// on launch day show up without anyone having to message us. Never throws, never blocks: at most 15 reports per
// page load, each different message once. Visitors without a session are reported too (as nobody).
import { supabaseClient } from "./api/client";

const MAX_REPORTS = 15;
const seen = new Set();
let sent = 0;

function appVersion() {
  try {
    const s = document.querySelector('script[type="module"][src*="/assets/index-"]');
    return s ? s.getAttribute("src").split("/").pop().slice(0, 80) : null;
  } catch { return null; }
}

export function reportError(message, detail) {
  try {
    const msg = String(message || "Unknown error").replace(/\s+/g, " ").trim().slice(0, 500);
    if (!msg || seen.has(msg) || sent >= MAX_REPORTS) return;
    // noise that is not ours
    if (/ResizeObserver loop|Script error\.?$|chrome-extension:|moz-extension:|__firefox__|runtime\.sendMessage/i.test(msg)) return;
    seen.add(msg); sent += 1;
    supabaseClient.from("client_errors").insert({
      message: msg,
      detail: detail ? String(detail).slice(0, 2000) : null,
      page: (window.location.hash || "#/").slice(0, 200),
      app_version: appVersion(),
      user_agent: (navigator.userAgent || "").slice(0, 300),
    }).then(() => {}, () => {});
  } catch { /* reporting must never break the app */ }
}

let installed = false;
export function installErrorReporting() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("error", (e) => {
    reportError(e?.message || e?.error?.message, e?.error?.stack || (e?.filename ? `${e.filename}:${e.lineno}:${e.colno}` : null));
  });
  window.addEventListener("unhandledrejection", (e) => {
    const r = e?.reason;
    reportError(r?.message || (typeof r === "string" ? r : "Unhandled promise rejection"), r?.stack || null);
  });
}

// After a new version is deployed, a phone that still has the old page asks for JS files that no longer exist.
// Reload once to pick up the new version (sessionStorage stops a reload loop).
export function reloadOnceForNewVersion(reason) {
  try {
    const KEY = "indiyatra_reloaded_for_version";
    const last = Number(sessionStorage.getItem(KEY) || 0);
    if (Date.now() - last < 60000) return false;   // already tried in the last minute
    sessionStorage.setItem(KEY, String(Date.now()));
    reportError("Reloaded for a new version", reason || null);
    window.location.reload();
    return true;
  } catch { return false; }
}

export const isChunkLoadError = (err) =>
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i
    .test(String(err?.message || err || ""));
