import { useEffect, useRef, useState } from "react";
import { overallResults, results } from "../lib/api";
import { errorText } from "../lib/supabase";
import { useCountdown } from "../lib/hooks";
import { useHostGame } from "../lib/useHostGame";
import { go, joinLink } from "../lib/router";
import { nextLabel } from "../lib/steps";
import { useFit } from "../lib/useFit";
import { beep, Board, Brand, Message, Podium, QR, TimerRing } from "../components/ui.jsx";

export default function Presenter({ sessionId }) {
  const { state: s, error, stamp, reload, act, step, actionError, busy, waiting, locked } = useHostGame(sessionId);
  const [showJoin, setShowJoin] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [showRemote, setShowRemote] = useState(false);
  const [muted, setMuted] = useState(false);
  const [brokenPic, setBrokenPic] = useState(null);   // a picture that failed to load: fall back to the one-column layout
  const [idle, setIdle] = useState(false);
  const ms = useCountdown(s?.remaining_ms ?? null, stamp, s?.paused);
  const settings = s?.settings || {};
  const sound = settings.sound && !muted;

  // Re-read when the get-ready countdown ends.
  useEffect(() => {
    if (s?.phase !== "ready" || s.ready_ms == null) return undefined;
    const id = setTimeout(reload, s.ready_ms + 100);
    return () => clearTimeout(id);
  }, [s?.phase, s?.ready_ms, stamp, reload]);

  // Reveal automatically when time is up (after the database's 1.5 s grace) or when everyone has answered.
  // The local time the question closes: taken from the last reading that still had time left,
  // so later readings of "0 ms left" don't keep pushing it back.
  const revealing = useRef(-1);
  const deadline = useRef({ idx: null, at: 0 });
  if (s?.phase === "question" && s.remaining_ms != null) {
    const idx = s.question?.idx;
    if (deadline.current.idx !== idx || s.remaining_ms > 0) deadline.current = { idx, at: stamp + s.remaining_ms };
  }
  useEffect(() => {
    if (!s || s.phase !== "question" || s.paused || busy) return;
    const idx = s.question?.idx;
    if (revealing.current === idx) return;
    const allIn = settings.end_early && s.players > 0 && s.answered >= s.players;
    const timeUp = ms === 0 && deadline.current.idx === idx && Date.now() > deadline.current.at + 1600;
    if (allIn || timeUp) { revealing.current = idx; act("reveal"); }
  }, [s, ms, busy, act, settings.end_early]);

  // Automatic advance after a reveal or leaderboard.
  useEffect(() => {
    if (!s || !settings.auto_advance || !["reveal", "leaderboard"].includes(s.status)) return undefined;
    const id = setTimeout(() => act("next"), settings.auto_advance * 1000);
    return () => clearTimeout(id);
  }, [s?.status, s?.question_number, settings.auto_advance, act]);  // eslint-disable-line react-hooks/exhaustive-deps

  // Sounds at question start and reveal.
  const lastPhase = useRef(null);
  useEffect(() => {
    if (!s) return;
    const key = `${s.phase}:${s.question_number}`;
    if (lastPhase.current !== key) {
      if (sound && s.phase === "question") beep("start");
      if (sound && s.phase === "reveal") beep("good");
      lastPhase.current = key;
    }
  }, [s, sound]);

  // Control bar fades after 4 s without the mouse.
  useEffect(() => {
    let t = setTimeout(() => setIdle(true), 4000);
    const wake = () => { setIdle(false); clearTimeout(t); t = setTimeout(() => setIdle(true), 4000); };
    window.addEventListener("mousemove", wake);
    window.addEventListener("keydown", wake);
    return () => { clearTimeout(t); window.removeEventListener("mousemove", wake); window.removeEventListener("keydown", wake); };
  }, []);

  // Keyboard shortcuts.
  useEffect(() => {
    function onKey(e) {
      if (!s || e.target.closest("input, select, textarea")) return;
      const k = e.key.toLowerCase();
      if (e.repeat) { if (k === " ") e.preventDefault(); return; }   // a held-down key counts once
      if (k === " " || k === "arrowright") { e.preventDefault(); next(); }
      else if (k === "arrowleft") act("back");
      else if (k === "r" && s.phase === "question") step("reveal");
      else if (k === "l") act("leaderboard");
      else if (k === "p") act(s.paused ? "resume" : "pause");
      else if (k === "+" || k === "=") act("add_time");
      else if (k === "s" && s.phase === "question") step("skip");
      else if (k === "e") act("explain");
      else if (k === "j") setShowJoin(v => !v);
      else if (k === "k") act(s.locked ? "unlock" : "lock");
      else if (k === "m") setMuted(v => !v);
      else if (k === "f") toggleFullscreen();
      else if (k === "escape") setConfirmEnd(true);
    }
    // Capture phase: runs before the "wake" listener above, whose re-render would otherwise swap this one out mid-press.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  function next() { if (s?.status === "lobby" ? s.players > 0 || window.confirm("No one has joined yet. Start anyway?") : true) step(s?.status === "lobby" ? "start" : "next"); }

  const fitRef = useFit([s?.phase, s?.question_number, s?.explain_now, s?.paused, s?.skipped, s?.top?.length, !!s?.overall, brokenPic, settings.large_text, settings.show_image].join(":"), {
    min: 0.5, max: s?.question?.image_url && settings.show_image ? 1.35 : 1.7,   // with a picture, leave it room
    hold: s?.phase === "question" || s?.phase === "reveal" ? s.question_number : null,
  });

  if (error && !s) return <><Brand /><Message title="Can't open this game" action={<button className="btn primary" onClick={() => go("/host")}>Back to quizzes</button>}>{errorText(error)}</Message></>;
  if (!s) return <><Brand /><div className="spinner" /></>;

  const link = joinLink(s.join_code);
  const codeText = s.join_code.replace(/(\d{3})(\d{3})/, "$1 $2");
  const q = s.question;
  const revealed = s.status === "reveal" || s.status === "leaderboard";
  const showBars = revealed || settings.live_bars;
  const winners = s.overall || s.top || [];
  const maxCount = Math.max(1, ...Object.values(s.counts || {}));
  const hasPic = !!(settings.show_image && q?.image_url && brokenPic !== q.image_url);
  const showExplain = revealed && q?.explanation && (settings.show_explanation === "always" || (settings.show_explanation === "host" && s.explain_now));

  return (
    <div ref={fitRef} className={"present" + (settings.large_text ? " large" : "") + (s.status !== "ended" ? " with-controls" : "")}>
      <div className="present-top">
        <span>{s.status === "lobby" || s.status === "ended" ? s.title : `Question ${s.question_number} of ${s.question_count}`}</span>
        <span className="join-strip">Join at <b>{window.location.host}</b> · code <b>{codeText}</b>{s.locked ? " · locked" : ""}</span>
        <span>{s.players} {s.players === 1 ? "player" : "players"}</span>
      </div>

      {s.status === "lobby" && (
        <main className="lobby">
          <p className="notice host-note"><b>Host: share these joining details with your participants.</b> You don't need to enter the code yourself. Press Start once they have joined.</p>
          <div className="lobby-join">
            <QR text={link} size={260} />
            <div>
              <p className="muted">Scan, or go to <b>{window.location.host}</b> and enter</p>
              <p className="big-code">{codeText}</p>
              {s.mode === "friends" && (
                <a className="btn whatsapp" target="_blank" rel="noopener noreferrer"
                   href={`https://wa.me/?text=${encodeURIComponent(`Join my IndiYatra live quiz "${s.title}": ${link}`)}`}>Share on WhatsApp</a>
              )}
            </div>
          </div>
          <h2 className="lobby-count">{s.players} of {s.player_limit.toLocaleString("en-IN")} joined</h2>
          <ul className="chips">
            {(s.lobby || []).map(p => (
              <li key={p.id}>{p.nickname}<button aria-label={`Remove ${p.nickname}`} onClick={() => act("remove_player", { player_id: p.id })}>×</button></li>
            ))}
          </ul>
        </main>
      )}

      {s.phase === "ready" && (
        <main className="center"><p className="eyebrow">Question {s.question_number}</p><h1 className="huge">Get ready…</h1></main>
      )}

      {(s.phase === "question" || revealed) && q && s.status !== "leaderboard" && (
        <main className={"stage" + (hasPic ? " with-pic" : "")}>
          <div className="stage-head">
            <h1 className="q-text">{q.text}</h1>
            {s.phase === "question" && <TimerRing ms={ms} total={(settings.time_limit || 0) + 0} size={84} />}
          </div>
          <div className="stage-main">
            <div className="tiles">
              {q.options.map(o => {
                const n = s.counts?.[o] ?? 0;
                const isRight = o === q.correct_option;
                return (
                  <div key={o} className={"tile" + (revealed ? (isRight ? " right" : " dim") : "")}>
                    <span className="opt">{o}</span>
                    {showBars && <span className="count">{n}</span>}
                    {showBars && <span className="bar" style={{ width: `${(n / maxCount) * 100}%` }} />}
                    {revealed && isRight && <span className="tick" aria-label="correct">✓</span>}
                  </div>
                );
              })}
            </div>
            {s.phase === "question" && <p className="answered">{s.answered} of {s.players} have answered{s.paused ? " · paused" : ""}</p>}
            {s.skipped && revealed && <p className="answered">Question skipped</p>}
            {showExplain && !hasPic && <div className="why big"><b>Why</b><p>{q.explanation}</p></div>}
          </div>
          {hasPic && (
            <div className="stage-pic">
              <div className="stage-pic-in">
                <div className="pic"><img src={q.image_url} alt="" onError={() => setBrokenPic(q.image_url)} /></div>
                {showExplain && <WhyBox text={q.explanation} />}
              </div>
            </div>
          )}
        </main>
      )}

      {s.status === "leaderboard" && (
        <main className="center"><h1>Leaderboard</h1><Board top={s.top || []} /></main>
      )}

      {s.status === "ended" && (
        <main className="center">
          {s.overall ? <p className="eyebrow">All {s.round} {s.round === 1 ? "quiz" : "quizzes"}</p> : s.round > 1 && <p className="eyebrow">Quiz {s.round}</p>}
          <h1>{s.overall ? "Overall winners" : "Winners"}</h1>
          <Podium top={winners} size={settings.podium || 3} />
          <Board top={winners.slice(settings.podium || 3)} from={(settings.podium || 3) + 1} />
          <div className="row center-row">
            {s.next_session
              ? <button className="btn primary" onClick={() => go(`/present/${s.next_session}`)}>Go to the next quiz</button>
              : (
                <>
                  <button className={"btn " + (s.overall ? "ghost" : "primary")} onClick={() => go(`/host?after=${sessionId}&mode=${s.mode}`)}>Start another quiz</button>
                  {s.round > 1 && !s.overall && <button className="btn primary" disabled={busy} onClick={() => act("finish_series")}>Finish and show overall winners</button>}
                </>
              )}
          </div>
          <div className="row center-row">
            {s.overall && <button className="btn ghost" onClick={() => exportOverall(sessionId)}>Download overall results (CSV)</button>}
            <button className="btn ghost" onClick={() => exportCsv(sessionId, s.title)}>Download {s.round > 1 ? "this quiz's" : ""} results (CSV)</button>
            <button className="btn ghost" onClick={() => go("/host")}>Back to quizzes</button>
          </div>
        </main>
      )}

      {s.status !== "ended" && (
        <>
          <SidePanel idle={idle}>
            <button aria-pressed={!!settings.phone_results} onClick={() => act("set", { phone_results: !settings.phone_results })} title="Show how everyone answered on participants' screens after each reveal">Phone results: {settings.phone_results ? "on" : "off"}</button>
            <button onClick={() => setShowJoin(v => !v)} title="Join info (J)">Join info</button>
            <button onClick={() => act(s.locked ? "unlock" : "lock")} title="Lock room (K)">{s.locked ? "Unlock" : "Lock"}</button>
            <button onClick={() => setShowRemote(true)} title="Phone remote">Remote</button>
            <button onClick={() => setMuted(v => !v)} title="Sound (M)">{sound ? "Mute" : "Sound"}</button>
            <button onClick={toggleFullscreen} title="Full screen (F)">Full screen</button>
            <button className="end" onClick={() => setConfirmEnd(true)} title="End (Esc)">End game</button>
          </SidePanel>
          <nav className={"controls" + (idle ? " idle" : "")} aria-label="Game controls">
            {s.status === "leaderboard" && <button onClick={() => act("back")} title="Back to the answer (←)">Back</button>}
            {s.status === "reveal" && settings.show_explanation === "host" && q?.explanation && <button onClick={() => act("explain")} title="Explanation (E)">{s.explain_now ? "Hide why" : "Show why"}</button>}
            {s.status === "reveal" && nextLabel(s) !== "Show leaderboard" && <button onClick={() => act("leaderboard")} title="Leaderboard (L)">Leaderboard</button>}
            {s.phase === "question" && <button onClick={() => act(s.paused ? "resume" : "pause")} title="Pause (P)">{s.paused ? "Resume" : "Pause"}</button>}
            {s.phase === "question" && settings.time_limit && <button onClick={() => act("add_time")} title="+10 seconds (+)">+10 s</button>}
            {s.phase === "question" && <button disabled={waiting} onClick={() => step("skip")} title="Skip (S)">Skip</button>}
            <button className={"next" + (s.phase === "question" ? " stop" : "") + (locked ? " wait" : "")} disabled={waiting} onClick={next}
                    title={s.phase === "question" ? "Close the question now and show the answer (Space). It also happens by itself when time runs out." : "Space"}>{nextLabel(s)}</button>
          </nav>
        </>
      )}
      {actionError && <p className="toast error" role="alert">{actionError}</p>}

      {showJoin && (
        <div className="overlay" onClick={() => setShowJoin(false)}>
          <div className="overlay-card"><QR text={link} size={300} /><p className="big-code">{codeText}</p><p className="muted">{window.location.host}</p></div>
        </div>
      )}
      {showRemote && (
        <div className="overlay" onClick={() => setShowRemote(false)}>
          <div className="overlay-card">
            <QR text={`${window.location.origin}/#/remote/${sessionId}`} size={260} />
            <p>Scan with your phone to use it as a remote.</p>
            <p className="muted small">Your phone must be signed in with this host account.</p>
          </div>
        </div>
      )}
      {confirmEnd && (
        <div className="overlay">
          <div className="overlay-card">
            <h2>End the game now?</h2>
            <p className="muted">Everyone goes to the final results.</p>
            <div className="row center-row">
              <button className="btn ghost" onClick={() => setConfirmEnd(false)}>Keep playing</button>
              <button className="btn danger" onClick={() => { setConfirmEnd(false); act("end"); }}>End game</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Room and screen buttons. They stay out of the way behind a small "More" tab on the left edge, and slide over the
 * screen when the mouse reaches that edge or the tab is tapped.
 */
function SidePanel({ idle, children }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const closing = useRef(null);
  useEffect(() => () => clearTimeout(closing.current), []);
  useEffect(() => {
    if (!open) return undefined;
    const away = e => { if (!ref.current?.contains(e.target)) setOpen(false); };
    window.addEventListener("pointerdown", away);
    return () => window.removeEventListener("pointerdown", away);
  }, [open]);
  const enter = e => { if (e.pointerType === "mouse") { clearTimeout(closing.current); setOpen(true); } };
  const leave = e => { if (e.pointerType === "mouse") { clearTimeout(closing.current); closing.current = setTimeout(() => setOpen(false), 350); } };
  return (
    <div ref={ref} className={"side" + (open ? " open" : "") + (idle ? " idle" : "")} onPointerEnter={enter} onPointerLeave={leave}>
      <button className="side-tab" aria-expanded={open} aria-controls="side-panel" title="More buttons" onClick={() => setOpen(true)}>More <span aria-hidden="true">›</span></button>
      <nav id="side-panel" className="rail" aria-label="Room and screen">{children}</nav>
    </div>
  );
}

/** The explanation under a picture: its text shrinks to the space the picture leaves. */
function WhyBox({ text }) {
  const ref = useFit(text, { min: 0.8, box: true });
  return <div ref={ref} className="why big"><b>Why</b><p>{text}</p></div>;
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.documentElement.requestFullscreen?.();
}

function saveCsv(rows, name) {
  const esc = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = rows.map(l => l.map(esc).join(",")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
  a.download = name;
  a.click();
}

async function exportCsv(sessionId, title) {
  try {
    const rows = await results(sessionId);
    const qs = [...new Set(rows.flatMap(r => Object.keys(r.answers || {})))].map(Number).sort((a, b) => a - b);
    const head = ["Rank", "Nickname", "Score", "Correct", ...qs.map(n => `Q${n}`)];
    const lines = rows.map(r => [r.rank, r.nickname, r.score, r.correct, ...qs.map(n => r.answers?.[n]?.chosen ?? "")]);
    saveCsv([head, ...lines], `${title.replace(/[^\w\- ]+/g, "").trim() || "results"} - live results.csv`);
  } catch (e) {
    alert(errorText(e));
  }
}

async function exportOverall(sessionId) {
  try {
    const { quizzes, rows } = await overallResults(sessionId);
    const head = ["Rank", "Nickname", "Total", "Correct", ...quizzes.map(q => `Quiz ${q.round}: ${q.title}`)];
    saveCsv([head, ...rows.map(r => [r.rank, r.nickname, r.total, r.correct, ...quizzes.map(q => r.scores?.[q.round] ?? "")])], "Overall live results.csv");
  } catch (e) {
    alert(errorText(e));
  }
}
