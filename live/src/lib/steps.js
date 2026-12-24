// What the host's main button does next, in words. Used on the big screen and the phone remote.
export function nextLabel(s) {
  if (s.status === "lobby") return "Start";
  if (s.phase === "ready") return "Get ready…";
  if (s.phase === "question") return "Stop and Show";
  if (s.is_last) return "Show winners";
  if (s.status === "reveal" && s.lb_after) return "Show leaderboard";
  return "Next question";
}
