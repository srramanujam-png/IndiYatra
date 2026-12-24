import { useCallback, useEffect, useRef, useState } from "react";
import { hostAction, hostState } from "./api";
import { errorText } from "./supabase";
import { poke, usePoke } from "./realtime";
import { useLiveState } from "./hooks";

const STEPS = new Set(["start", "next", "reveal", "skip"]);   // actions that move the game on
const LOCK_MS = 2000;

/**
 * Host side of a game: state (re-read often during a question, for answer counts) and actions.
 * `step` is `act` for the host's own presses of Next and friends: it ignores presses for 2 seconds after every screen
 * change and during "Get ready", so repeated presses can't rush through questions.
 */
export function useHostGame(sessionId) {
  const [every, setEvery] = useState(2000);
  const live = useLiveState(async () => {
    const s = await hostState(sessionId);
    setEvery(s.status === "ended" ? 5000 : s.phase === "question" ? 1000 : s.status === "lobby" ? 2000 : 3000);
    return s;
  }, every, [sessionId]);
  const { state, reload } = live;
  usePoke(sessionId, reload);

  const latest = useRef(null);
  latest.current = state;
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const act = useCallback(async (action, arg) => {
    const s = latest.current;
    setBusy(true); setActionError("");
    try {
      // Say which screen the press was meant for: the database ignores it if the game has already moved on.
      const expect = STEPS.has(action) && s ? { expect: `${s.status}:${s.question_number - 1}` } : {};
      await hostAction(sessionId, action, { ...expect, ...arg });
      poke(sessionId);
      await reload();
    } catch (e) {
      setActionError(errorText(e));
    } finally {
      setBusy(false);
    }
  }, [sessionId, reload]);

  // The 2-second lock. The ref answers at once; the state redraws the button.
  const screen = state ? `${state.phase}:${state.question_number}` : null;
  const seen = useRef(null);
  const lockedUntil = useRef(0);
  const stepping = useRef(false);
  const [locked, setLocked] = useState(false);
  if (screen !== seen.current) {
    if (seen.current !== null) lockedUntil.current = Date.now() + LOCK_MS;
    seen.current = screen;
  }
  useEffect(() => {
    const left = lockedUntil.current - Date.now();
    if (left <= 0) return undefined;
    setLocked(true);
    const id = setTimeout(() => setLocked(false), left);
    return () => clearTimeout(id);
  }, [screen]);
  const step = useCallback(async (action) => {
    if (stepping.current || Date.now() < lockedUntil.current || latest.current?.phase === "ready") return;
    stepping.current = true;
    try { await act(action); } finally { stepping.current = false; }
  }, [act]);

  return { ...live, act, step, actionError, busy, waiting: busy || locked || state?.phase === "ready", locked };
}
