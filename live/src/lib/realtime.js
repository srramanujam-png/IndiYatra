// One Realtime Broadcast channel per game: live:<session id>.
// A message is only a "poke": whoever hears it re-reads their state from the database,
// so a forged message can do no more than cause an extra read.
import { useEffect, useRef } from "react";
import { supabase } from "./supabase";

const channels = new Map();

function channelFor(sessionId) {
  let ch = channels.get(sessionId);
  if (!ch) {
    ch = supabase.channel(`live:${sessionId}`, { config: { broadcast: { self: false } } });
    ch.listeners = new Set();
    ch.on("broadcast", { event: "poke" }, () => ch.listeners.forEach(fn => fn()));
    ch.subscribe();
    channels.set(sessionId, ch);
  }
  return ch;
}

/** Calls onPoke whenever someone pokes this game. */
export function usePoke(sessionId, onPoke) {
  const cb = useRef(onPoke);
  useEffect(() => { cb.current = onPoke; }, [onPoke]);
  useEffect(() => {
    if (!sessionId) return undefined;
    const ch = channelFor(sessionId);
    const fn = () => cb.current?.();
    ch.listeners.add(fn);
    return () => { ch.listeners.delete(fn); };
  }, [sessionId]);
}

/** Tells every screen in this game to re-read its state. */
export function poke(sessionId) {
  if (!sessionId) return;
  channelFor(sessionId).send({ type: "broadcast", event: "poke", payload: { t: Date.now() } });
}
