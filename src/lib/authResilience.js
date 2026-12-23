// src/lib/authResilience.js — a saved sign-in must never be able to hold up the whole app (23 Dec).
// Every request first waits for the Supabase client to finish checking the saved sign-in. If that check
// stalls (a lock kept by another tab the phone has put to sleep, or a refresh request that never answers),
// the pages stay grey and signing in hangs too. Two limits prevent that.

import { NavigatorLockAcquireTimeoutError } from "@supabase/supabase-js";

export const LOCK_WAIT_MS = 3000;
const STUCK_WAIT_MS = 150;     // once a wait has run out on this page, later requests hardly wait at all
let lockIsStuck = false;
export const AUTH_TIMEOUT_MS = 10000;

/** Lock for the Supabase client: waits for other tabs, but only for LOCK_WAIT_MS, then goes ahead without the lock. */
export function patientLock(name, acquireTimeout, fn, { locks = globalThis.navigator?.locks, waitMs = lockIsStuck ? STUCK_WAIT_MS : LOCK_WAIT_MS } = {}) {
  if (!locks?.request) return fn();
  if (acquireTimeout === 0) {     // background refresh: skip this turn if another tab is busy with it
    let busy = false;
    return Promise.resolve(locks.request(name, { mode: "exclusive", ifAvailable: true }, (lock) => (lock ? fn() : void (busy = true))))
      .then((result) => { if (busy) throw new NavigatorLockAcquireTimeoutError("Sign-in lock is busy"); return result; });
  }
  return new Promise((resolve, reject) => {
    let started = false;
    const run = () => {
      started = true;
      clearTimeout(timer);
      const p = Promise.resolve().then(fn);
      p.then(resolve, reject);
      return p.catch(() => {});       // the lock is held until fn has finished, whatever the outcome
    };
    const timer = setTimeout(() => { if (!started) { lockIsStuck = true; run(); } }, waitMs);
    Promise.resolve()
      .then(() => locks.request(name, { mode: "exclusive" }, () => { lockIsStuck = false; return started ? undefined : run(); }))
      .catch(() => { if (!started) run(); });
  });
}

/** fetch for the Supabase client: sign-in requests give up after AUTH_TIMEOUT_MS; all others are unchanged. */
export function fetchWithAuthTimeout(input, init = {}, { fetchFn = globalThis.fetch, timeoutMs = AUTH_TIMEOUT_MS } = {}) {
  const url = typeof input === "string" ? input : input?.url || String(input);
  if (!url.includes("/auth/v1/") || init.signal) return fetchFn(input, init);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  return fetchFn(input, { ...init, signal: ctl.signal }).finally(() => clearTimeout(timer));
}
