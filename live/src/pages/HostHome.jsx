import { useEffect, useState } from "react";
import { mySessions, quizCatalog } from "../lib/api";
import { supabase, errorText } from "../lib/supabase";
import { go } from "../lib/router";
import { Brand } from "../components/ui.jsx";

export default function HostHome({ auth }) {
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
  useEffect(() => { mySessions().then(setSessions).catch(() => {}); }, []);

  const live = sessions.filter(s => s.status !== "ended");
  const past = sessions.filter(s => s.status === "ended").slice(0, 10);
  const mode = me?.admin_host ? "admin" : "friends";

  return (
    <div className="page host-home">
      <Brand right={<button className="link" onClick={() => supabase.auth.signOut().then(() => go("/"))}>Sign out</button>} />
      <main className="wide">
        {!me?.admin_host && !me?.can_friends && (
          <p className="notice">Play with friends is switched off right now.</p>
        )}
        {live.length > 0 && (
          <section>
            <h2>Live now</h2>
            <ul className="session-list">
              {live.map(s => (
                <li key={s.session_id}>
                  <div><b>{s.title}</b><span className="muted"> · code {s.join_code} · {s.players} players</span></div>
                  <div className="row">
                    <button className="btn primary" onClick={() => go(`/present/${s.session_id}`)}>Open big screen</button>
                    <button className="btn ghost" onClick={() => go(`/remote/${s.session_id}`)}>Phone remote</button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section>
          <h2>Pick a quiz</h2>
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
                    {me?.admin_host && <button className="btn primary" onClick={() => go(`/launch/${encodeURIComponent(q.quiz_id)}?mode=admin`)}>Host live</button>}
                    {me?.can_friends && q.is_published && q.released && (
                      <button className={"btn " + (mode === "admin" ? "ghost" : "primary")} onClick={() => go(`/launch/${encodeURIComponent(q.quiz_id)}?mode=friends`)}>Play with friends</button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {past.length > 0 && (
          <section>
            <h2>Past games</h2>
            <ul className="session-list">
              {past.map(s => (
                <li key={s.session_id}>
                  <div><b>{s.title}</b><span className="muted small"> · {new Date(s.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} · {s.summary?.players ?? s.players} players{s.summary?.top?.[0] ? ` · winner ${s.summary.top[0].nickname}` : ""}</span></div>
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
