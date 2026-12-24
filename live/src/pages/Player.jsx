import { useEffect, useRef, useState } from "react";
import { answer, loadSeat, playerState, saveSeat } from "../lib/api";
import { errorText, MAIN_SITE_URL } from "../lib/supabase";
import { usePoke } from "../lib/realtime";
import { useCountdown, useLiveState } from "../lib/hooks";
import { go } from "../lib/router";
import { Board, Brand, Message, Podium, TILE } from "../components/ui.jsx";

export default function Player() {
  const [seat] = useState(loadSeat);
  if (!seat) return <><Brand /><Message title="You're not in a game" action={<button className="btn primary" onClick={() => go("/")}>Join a game</button>} /></>;
  return <Game seat={seat} />;
}

function Game({ seat }) {
  // Re-read on every poke (spread over a moment so a full hall doesn't arrive at once) and every 8 s as a fallback.
  const { state: s, error, stamp, reload } = useLiveState(() => playerState(seat), 8000, [seat.player_id]);
  const timer = useRef(null);
  usePoke(seat.session_id, () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(reload, Math.random() * 700);
  });
  // The get-ready countdown ends on its own: read again when it does.
  useEffect(() => {
    if (s?.phase !== "ready" || s.ready_ms == null) return undefined;
    const id = setTimeout(reload, s.ready_ms + 150);
    return () => clearTimeout(id);
  }, [s?.phase, s?.ready_ms, stamp, reload]);

  const [picked, setPicked] = useState(null);       // { idx, option } sent from this phone
  const [sendError, setSendError] = useState("");
  const ms = useCountdown(s?.remaining_ms ?? null, stamp, s?.paused);
  const qIdx = s?.question?.idx;
  useEffect(() => { setSendError(""); }, [qIdx]);

  function leave() {
    saveSeat(null);
    go("/");
  }

  if (error && !s) {
    const gone = /not in this game/i.test(errorText(error));
    return <><Brand small /><Message title={gone ? "This game is no longer available" : "Can't connect"} action={
      gone ? <button className="btn primary" onClick={leave}>Join another game</button>
           : <button className="btn primary" onClick={reload}>Try again</button>}>{gone ? null : errorText(error)}</Message></>;
  }
  if (!s) return <><Brand small /><div className="spinner" aria-label="Loading" /></>;

  const header = (
    <Brand small right={<span className="me-chip">{s.nickname}{s.score > 0 && <b> · {s.score.toLocaleString("en-IN")}</b>}</span>} />
  );

  if (s.phase === "removed") {
    return <>{header}<Message title="The host removed you from this game" action={<button className="btn primary" onClick={leave}>Join another game</button>} /></>;
  }

  if (s.phase === "lobby") {
    return (
      <div className={"page player" + (s.large_text ? " large" : "")}>{header}
        <main className="center">
          <p className="eyebrow">{s.title}</p>
          <h1>You're in!</h1>
          <p className="muted">Watch the big screen. The game starts soon.</p>
          <p className="muted small">{s.players} {s.players === 1 ? "player" : "players"} here</p>
        </main>
        <footer className="player-foot"><button className="link" onClick={leave}>Leave</button></footer>
      </div>
    );
  }

  if (s.phase === "ready") {
    return (
      <div className="page player">{header}
        <main className="center">
          <p className="eyebrow">Question {s.question_number} of {s.question_count}</p>
          <h1>Get ready…</h1>
        </main>
      </div>
    );
  }

  if (s.phase === "question" && s.question) {
    const mine = s.my_answer ?? (picked?.idx === qIdx ? picked.option : null);
    const closed = ms === 0;
    async function choose(option) {
      if (mine || closed || s.paused) return;
      setPicked({ idx: qIdx, option });
      try {
        await answer(seat, qIdx, option);
      } catch (e) {
        setPicked(null);
        setSendError(errorText(e));
      }
    }
    return (
      <div className="page player">{header}
        <div className="q-bar">
          <span>Question {s.question_number} of {s.question_count}</span>
          {ms != null && <span className={"secs" + (ms <= 5000 ? " low" : "")}>{s.paused ? "Paused" : `${Math.ceil(ms / 1000)} s`}</span>}
        </div>
        {ms != null && s.time_limit && <div className="progress"><div style={{ width: `${Math.min(100, (ms / (s.time_limit * 1000)) * 100)}%` }} /></div>}
        <p className="q-text-phone">{s.question.text}</p>
        {mine ? (
          <main className="center">
            <div className={"locked-tile " + TILE[s.question.options.indexOf(mine)]?.cls}><span className="shape" aria-hidden="true">{TILE[s.question.options.indexOf(mine)]?.shape}</span>{mine}</div>
            <h2>Answer locked</h2>
            <p className="muted">Wait for the reveal.</p>
          </main>
        ) : (
          <div className="tiles phone">
            {s.question.options.map((o, i) => (
              <button key={o} className={"tile " + TILE[i].cls} disabled={closed || s.paused} onClick={() => choose(o)}>
                <span className="shape" aria-hidden="true">{TILE[i].shape}</span><span>{o}</span>
              </button>
            ))}
          </div>
        )}
        {closed && !mine && <p className="center muted">Time's up</p>}
        {sendError && <p className="error center" role="alert">{sendError}</p>}
      </div>
    );
  }

  if (s.phase === "reveal" || s.phase === "leaderboard") {
    const skipped = s.skipped;
    const right = s.my_correct === true;
    return (
      <div className="page player">{header}
        <main className="center">
          {skipped ? <h1>Question skipped</h1>
           : !s.my_answer ? <h1 className="no-answer">No answer</h1>
           : right ? <h1 className="good">Correct!</h1> : <h1 className="bad">Not this time</h1>}
          {!skipped && s.my_points > 0 && <p className="points">+{s.my_points.toLocaleString("en-IN")} points</p>}
          {!skipped && s.correct_option && <p className="muted">Answer: <b>{s.correct_option}</b></p>}
          {!skipped && s.phase === "reveal" && s.results && s.question && <Results options={s.question.options} counts={s.results} correct={s.correct_option} mine={s.my_answer} />}
          {s.rank && <p className="muted">Rank {s.rank} of {s.players}</p>}
          {s.explanation && <div className="why"><b>Why</b><p>{s.explanation}</p></div>}
          {s.phase === "leaderboard" && s.top && <Board top={s.top} highlight={s.nickname} />}
          <p className="muted small">Next question soon</p>
        </main>
      </div>
    );
  }

  if (s.phase === "ended") {
    return (
      <div className="page player">{header}
        <main className="center">
          <p className="eyebrow">{s.title}</p>
          <h1>Game over</h1>
          <p className="points">You came {ordinal(s.rank)} with {s.score.toLocaleString("en-IN")} points</p>
          <Podium top={s.top || []} size={(s.top || []).length} />
          <a className="btn primary" href={MAIN_SITE_URL} target="_blank" rel="noopener noreferrer">More quizzes on IndiYatra</a>
          <button className="btn ghost" onClick={leave}>Join another game</button>
        </main>
      </div>
    );
  }

  return <>{header}<div className="spinner" aria-label="Loading" /></>;
}

/** How everyone answered, after the reveal (host setting "Show results on participants' screens"). */
function Results({ options, counts, correct, mine }) {
  const total = options.reduce((sum, o) => sum + (counts[o] ?? 0), 0);
  return (
    <section className="results" aria-label="How everyone answered">
      <h2>How everyone answered</h2>
      <ul>
        {options.map((o, i) => {
          const n = counts[o] ?? 0;
          const pct = total ? Math.round((n / total) * 100) : 0;
          return (
            <li key={o} className={TILE[i].cls + (o === correct ? " right" : "")}>
              <div className="r-line">
                <span className="shape" aria-hidden="true">{TILE[i].shape}</span>
                <span className="r-opt">{o}{o === correct && <b className="r-tick" aria-label="correct answer"> ✓</b>}{o === mine && <span className="r-you">You</span>}</span>
                <span className="r-num"><b>{pct}%</b> ({n.toLocaleString("en-IN")})</span>
              </div>
              <div className="r-track"><div style={{ width: `${pct}%` }} /></div>
            </li>
          );
        })}
      </ul>
      <p className="muted small">{total.toLocaleString("en-IN")} {total === 1 ? "answer" : "answers"}</p>
    </section>
  );
}

function ordinal(n) {
  if (!n) return "";
  const s = ["th", "st", "nd", "rd"], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
