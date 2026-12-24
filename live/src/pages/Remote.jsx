import { useEffect } from "react";
import { useCountdown } from "../lib/hooks";
import { useHostGame } from "../lib/useHostGame";
import { errorText } from "../lib/supabase";
import { go } from "../lib/router";
import { nextLabel } from "../lib/steps";
import { Brand, Message } from "../components/ui.jsx";

/** The host's phone as a remote: big buttons, plus what only the host should see. */
export default function Remote({ sessionId }) {
  const { state: s, error, stamp, act, step, actionError, busy, waiting, locked } = useHostGame(sessionId);
  const ms = useCountdown(s?.remaining_ms ?? null, stamp, s?.paused);

  // The next quiz was started on the big screen: go along.
  useEffect(() => { if (s?.next_session) go(`/remote/${s.next_session}`); }, [s?.next_session]);

  if (error && !s) return <><Brand small /><Message title="Can't open this game" action={<button className="btn primary" onClick={() => go("/host")}>Back</button>}>{errorText(error)}</Message></>;
  if (!s) return <><Brand small /><div className="spinner" /></>;
  const q = s.question;
  const revealed = s.status === "reveal" || s.status === "leaderboard";

  return (
    <div className="page remote">
      <Brand small right={<span className="me-chip">Code {s.join_code}</span>} />
      <main>
        <p className="eyebrow">{s.status === "lobby" ? `${s.players} joined` : s.status === "ended" ? "Game over" : `Question ${s.question_number} of ${s.question_count}`}</p>
        {q && s.status !== "lobby" && s.status !== "ended" && (
          <div className="remote-card">
            <p className="q-text-phone">{q.text}</p>
            <p>Answer: <b>{q.correct_option}</b></p>
            {s.phase === "question" && <p className="muted">{s.answered} of {s.players} answered{ms != null ? ` · ${Math.ceil(ms / 1000)} s left` : ""}{s.paused ? " · paused" : ""}</p>}
            {revealed && <p className="muted">{Object.entries(s.counts || {}).map(([o, n]) => `${o}: ${n}`).join(" · ")}</p>}
          </div>
        )}
        {s.next_question && <p className="muted small">Next: {s.next_question}</p>}

        {s.status !== "ended" && (
          <div className="remote-grid">
            <button className={"btn huge-btn " + (s.phase === "question" ? "stop" : "primary") + (locked ? " wait" : "")} disabled={waiting} onClick={() => step(s.status === "lobby" ? "start" : "next")}>
              {nextLabel(s)}
            </button>
            {s.phase === "question" && <button className="btn" onClick={() => act(s.paused ? "resume" : "pause")}>{s.paused ? "Resume" : "Pause"}</button>}
            {s.phase === "question" && s.settings?.time_limit && <button className="btn" onClick={() => act("add_time")}>+10 s</button>}
            {revealed && <button className="btn" onClick={() => act("leaderboard")}>Leaderboard</button>}
            {revealed && s.settings?.show_explanation === "host" && q?.explanation && <button className="btn" onClick={() => act("explain")}>{s.explain_now ? "Hide why" : "Show why"}</button>}
            {s.phase === "question" && <button className="btn" disabled={waiting} onClick={() => step("skip")}>Skip</button>}
            <button className="btn" aria-pressed={!!s.settings?.phone_results} onClick={() => act("set", { phone_results: !s.settings?.phone_results })}>Phone results: {s.settings?.phone_results ? "on" : "off"}</button>
            <button className="btn" onClick={() => act(s.locked ? "unlock" : "lock")}>{s.locked ? "Unlock room" : "Lock room"}</button>
            <button className="btn danger" onClick={() => window.confirm("End the game now?") && act("end")}>End game</button>
          </div>
        )}
        {s.status === "ended" && (
          <>
            <p className="muted">{s.overall ? "The overall winners are on screen." : "Start another quiz from the big screen, and this remote follows."}</p>
            {s.round > 1 && !s.overall && <button className="btn primary" disabled={busy} onClick={() => act("finish_series")}>Finish and show overall winners</button>}
            <button className="btn" onClick={() => go(`/present/${sessionId}`)}>See results</button>
          </>
        )}
        {actionError && <p className="error" role="alert">{actionError}</p>}
      </main>
    </div>
  );
}
