import { useEffect, useState } from "react";
import { closeAll, deleteCustomQuiz, myCustomQuizzes, mySessions, openCounts, quizCatalog } from "../lib/api";
import { hostLink } from "../lib/importer";
import { supabase, errorText } from "../lib/supabase";
import { go } from "../lib/router";
import { poke } from "../lib/realtime";
import { Brand } from "../components/ui.jsx";

export default function HostHome({ auth, after = null, afterMode = null }) {
  const { me } = auth;
  const [search, setSearch] = useState("");
  const [quizzes, setQuizzes] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    const id = setTimeout(() => {
      quizCatalog(search).then(setQuizzes).catch(e => setError(errorText(e)));
    }, 250);
    return () => clearTimeout(id);
  }, [search]);
  const [open, setOpen] = useState(null);       // live quizzes still open: { mine, everyone (admins only) }
  const [closing, setClosing] = useState(false);
  const loadSessions = () => Promise.all([
    mySessions().then(setSessions).catch(() => {}),
    openCounts().then(setOpen).catch(() => setOpen(null)),
  ]);
  useEffect(() => { loadSessions(); }, []);
  async function closeOpen(everyone) {
    setClosing(true); setError("");
    try {
      const now = await openCounts();            // fresh numbers for the question
      setOpen(now);
      const n = everyone ? now.everyone : now.mine;
      if (n.quizzes === 0) { await loadSessions(); return; }
      const who = everyone ? `every live quiz on the site (${n.quizzes} open, including other hosts')` : `your ${count(n.quizzes, "live quiz", "live quizzes")}`;
      const people = n.players > 0 ? ` ${count(n.players, "player goes", "players go")} straight to the final results.` : "";
      if (!window.confirm(`Close ${who}?${people} This can't be undone.`)) return;
      const ids = await closeAll(everyone);
      ids.slice(0, 50).forEach(poke);            // tells their screens now; any others notice within 8 seconds
      await loadSessions();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setClosing(false);
    }
  }
  const [mine, setMine] = useState(null);
  const [copied, setCopied] = useState(null);
  const loadMine = () => myCustomQuizzes(false).then(setMine).catch(() => setMine([]));
  useEffect(() => { if (me?.quiz_host) loadMine(); }, [me?.quiz_host]);
  async function removeQuiz(q) {
    if (!window.confirm(`Delete "${q.title}"? Its past games are deleted too.`)) return;
    try { await deleteCustomQuiz(q.id); loadMine(); } catch (e) { setError(errorText(e)); }
  }

  const live = sessions.filter(s => s.status !== "ended");
  const past = sessions.filter(s => s.status === "ended").slice(0, 10);
  // Picking the next quiz for participants who are already in (see "Start another quiz" on the winners screen).
  const tail = after ? `&after=${after}` : "";
  const may = m => !after || afterMode === m;
  const mode = me?.admin_host ? "admin" : "friends";

  return (
    <div className="page host-home">
      <Brand right={<div className="row">
        {me?.is_admin && <a className="link" href="#/hosts">QuizHosts</a>}
        <button className="link" onClick={() => supabase.auth.signOut({ scope: "local" }).then(() => go("/"))}>Sign out</button>
      </div>} />
      <main className="wide">
        {after && (
          <div className="notice after-note">
            <b>Pick the next quiz.</b> Everyone who is still in moves across by themselves, with the same join code.
            <button className="link" onClick={() => go(`/present/${after}`)}>Back to the winners</button>
          </div>
        )}
        {!me?.admin_host && !me?.can_friends && (
          <p className="notice">Play with friends is switched off right now.</p>
        )}
        {!after && live.length > 0 && (
          <section>
            <div className="section-head">
              <h2>Live now</h2>
              {open?.mine.quizzes > 0 && <button className="btn close-all" disabled={closing} onClick={() => closeOpen(false)}>Close all my live quizzes</button>}
            </div>
            <ul className="session-list">
              {live.map(s => (
                <li key={s.session_id}>
                  <div><b>{s.title}</b><span className="muted"> · code {s.join_code} · {count(s.players, "player", "players")}</span></div>
                  <div className="row">
                    <button className="btn primary" onClick={() => go(`/present/${s.session_id}`)}>Open big screen</button>
                    <button className="btn ghost" onClick={() => go(`/remote/${s.session_id}`)}>Phone remote</button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {!after && open?.everyone?.quizzes > open?.mine.quizzes && (
          <section className="section-head all-hosts">
            <span><b>All hosts:</b> {count(open.everyone.quizzes, "live quiz", "live quizzes")} open, {count(open.everyone.players, "player", "players")}</span>
            <button className="btn close-all" disabled={closing} onClick={() => closeOpen(true)}>Close all for every host</button>
          </section>
        )}

        {me?.quiz_host && may("admin") && (
          <section>
            <div className="section-head">
              <h2>My quizzes</h2>
              <button className="btn primary" onClick={() => go("/import")}>Import from Google Sheet</button>
            </div>
            {mine === null ? <div className="spinner" /> : mine.length === 0 ? (
              <p className="muted">Your own quizzes appear here. Make one in Google Sheets and import it.</p>
            ) : (
              <ul className="quiz-list">
                {mine.map(q => (
                  <li key={q.id}>
                    <div>
                      <b>{q.title}</b>{q.disabled && <span className="badge-off">Disabled by IndiYatra</span>}
                      <span className="muted small"> · {q.question_count} questions · updated {new Date(q.updated_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}</span>
                      {q.disabled && q.disabled_note && <div className="muted small">{q.disabled_note}</div>}
                    </div>
                    <div className="row">
                      {!q.disabled && <button className="btn primary" onClick={() => go(`/launch/c-${q.id}?mode=admin${tail}`)}>{after ? "Play next" : "Host live"}</button>}
                      <button className="btn ghost" onClick={() => go(`/import/${q.id}`)}>Update from sheet</button>
                      <button className="btn ghost" onClick={() => { navigator.clipboard?.writeText(hostLink(q.id)); setCopied(q.id); }}>{copied === q.id ? "Link copied" : "Copy link"}</button>
                      <button className="btn ghost" onClick={() => removeQuiz(q)}>Delete</button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <section>
          <h2>{me?.quiz_host ? "IndiYatra quizzes" : "Pick a quiz"}</h2>
          <p className="muted">
            {me?.admin_host ? "Every quiz, up to 10,000 players." : `Open quizzes, up to ${me?.friends_max_players ?? 20} friends.`}
          </p>
          <input className="search" type="search" placeholder="Search by title or code" value={search} onChange={e => setSearch(e.target.value)} />
          {error && <p className="error">{error}</p>}
          {quizzes === null ? <div className="spinner" /> : quizzes.length === 0 ? <p className="muted">No quizzes found.</p> : (
            <ul className="quiz-list">
              {quizzes.map(q => (
                <li key={q.quiz_id}>
                  <div>
                    <b>{q.title}</b>
                    <span className="muted small"> · {q.question_count} questions{!q.is_published ? " · not published" : !q.released ? " · not open yet" : ""}</span>
                  </div>
                  <div className="row">
                    {me?.admin_host && may("admin") && <button className="btn primary" onClick={() => go(`/launch/${encodeURIComponent(q.quiz_id)}?mode=admin${tail}`)}>{after ? "Play next" : "Host live"}</button>}
                    {me?.can_friends && may("friends") && q.is_published && q.released && (
                      <button className={"btn " + (mode === "admin" ? "ghost" : "primary")} onClick={() => go(`/launch/${encodeURIComponent(q.quiz_id)}?mode=friends${tail}`)}>{after ? "Play next" : "Play with friends"}</button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {!after && past.length > 0 && (
          <section>
            <h2>Past games</h2>
            <ul className="session-list">
              {past.map(s => (
                <li key={s.session_id}>
                  <div><b>{s.title}</b><span className="muted small"> · {new Date(s.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} · {s.summary?.players ?? s.players} {(s.summary?.players ?? s.players) === 1 ? "player" : "players"}{s.summary?.top?.[0] ? ` · winner ${s.summary.top[0].nickname}` : ""}</span></div>
                  <button className="btn ghost" onClick={() => go(`/present/${s.session_id}`)}>Results</button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}

function count(n, one, many) { return `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`; }
