import { useCallback, useState } from "react";
import { hostAction, hostState } from "./api";
import { errorText } from "./supabase";
import { poke, usePoke } from "./realtime";
import { useLiveState } from "./hooks";

/** Host side of a game: state (re-read often during a question, for answer counts) and actions. */
export function useHostGame(sessionId) {
  const [every, setEvery] = useState(2000);
  const live = useLiveState(async () => {
    const s = await hostState(sessionId);
    setEvery(s.status === "ended" ? null : s.phase === "question" ? 1000 : s.status === "lobby" ? 2000 : 3000);
    return s;
  }, every, [sessionId]);
  const { reload } = live;
  usePoke(sessionId, reload);

  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const act = useCallback(async (action, arg) => {
    setBusy(true); setActionError("");
    try {
      await hostAction(sessionId, action, arg);
      poke(sessionId);
      await reload();
    } catch (e) {
      setActionError(errorText(e));
    } finally {
      setBusy(false);
    }
  }, [sessionId, reload]);

  return { ...live, act, actionError, busy };
}
