import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";
import { whoami } from "./api";

/** Signed-in user + what they may host. user === undefined while loading. */
export function useAuth() {
  const [user, setUser] = useState(undefined);
  const [me, setMe] = useState(null);
  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data }) => { if (alive) setUser(data.session?.user ?? null); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => setUser(session?.user ?? null));
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []);
  useEffect(() => {
    if (!user) { setMe(null); return; }
    whoami().then(setMe).catch(() => setMe(null));
  }, [user]);
  return { user, me, loading: user === undefined || (user && !me) };
}

/** Calls fn every ms milliseconds while ms is a number (null pauses). */
export function useInterval(fn, ms) {
  const cb = useRef(fn);
  useEffect(() => { cb.current = fn; }, [fn]);
  useEffect(() => {
    if (ms == null) return undefined;
    const id = setInterval(() => cb.current(), ms);
    return () => clearInterval(id);
  }, [ms]);
}

/**
 * Live countdown from a server reading: ms left at the moment `stamp` was taken.
 * Returns whole milliseconds left, ticking locally; null when there is no limit.
 */
export function useCountdown(remainingMs, stamp, paused) {
  const [now, setNow] = useState(() => Date.now());
  useInterval(() => setNow(Date.now()), remainingMs == null || paused ? null : 200);
  if (remainingMs == null) return null;
  if (paused) return remainingMs;
  return Math.max(0, remainingMs - (now - stamp));
}

/**
 * Loads state with `load`, re-loads on demand (reload) and every `everyMs`.
 * Keeps the time of each reading so countdowns can tick between reads.
 */
export function useLiveState(load, everyMs, deps) {
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  const [stamp, setStamp] = useState(0);
  const busy = useRef(false);
  const again = useRef(false);
  const reload = useCallback(async () => {
    if (busy.current) { again.current = true; return; }
    busy.current = true;
    try {
      const s = await load();
      setState(s); setStamp(Date.now()); setError(null);
    } catch (e) {
      setError(e);
    } finally {
      busy.current = false;
      if (again.current) { again.current = false; reload(); }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { reload(); }, [reload]);
  useInterval(reload, everyMs);
  return { state, error, stamp, reload };
}
