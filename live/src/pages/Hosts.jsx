import { useCallback, useEffect, useState } from "react";
import { deleteCustomQuiz, findPeople, myCustomQuizzes, setQuizDisabled, setQuizHost } from "../lib/api";
import { errorText } from "../lib/supabase";
import { go } from "../lib/router";
import { Brand, Message } from "../components/ui.jsx";

/** Admins only: give or remove the QuizHost role, and review every imported quiz. */
export default function Hosts({ auth }) {
  const { me } = auth;
  const [search, setSearch] = useState("");
  const [people, setPeople] = useState(null);
  const [quizzes, setQuizzes] = useState(null);
  const [error, setError] = useState("");

  const loadPeople = useCallback(() => {
    findPeople(search).then(setPeople).catch(e => setError(errorText(e)));
  }, [search]);
  const loadQuizzes = useCallback(() => {
    myCustomQuizzes(true).then(setQuizzes).catch(e => setError(errorText(e)));
  }, []);
  useEffect(() => { const id = setTimeout(loadPeople, 250); return () => clearTimeout(id); }, [loadPeople]);
  useEffect(() => { loadQuizzes(); }, [loadQuizzes]);

  if (!me?.is_admin) return <><Brand /><Message title="Admins only" action={<button className="btn primary" onClick={() => go("/host")}>Back</button>} /></>;

  async function toggle(p) {
    setError("");
    setPeople(list => list.map(x => x.id === p.id ? { ...x, quiz_host: !p.quiz_host } : x));   // flip at once
    try { await setQuizHost(p.id, !p.quiz_host); }
    catch (e) { setError(errorText(e)); loadPeople(); }
  }
  async function disable(q) {
    const note = q.disabled ? null : window.prompt(`Disable "${q.title}"? Its QuizHost won't be able to host it.\n\nReason (shown to them, optional):`, "");
    if (!q.disabled && note === null) return;
    try { await setQuizDisabled(q.id, !q.disabled, note || null); loadQuizzes(); }
    catch (e) { setError(errorText(e)); }
  }
  async function remove(q) {
    if (!window.confirm(`Delete "${q.title}" by ${q.owner_name}? This can't be undone.`)) return;
    try { await deleteCustomQuiz(q.id); loadQuizzes(); }
    catch (e) { setError(errorText(e)); }
  }

  return (
    <div className="page">
      <Brand right={<a className="link" href="#/host">Quizzes</a>} />
      <main className="wide">
        {error && <p className="error" role="alert">{error}</p>}
        <section>
          <h2>QuizHosts</h2>
          <p className="muted">QuizHosts can import their own quizzes from Google Sheets and host full games of those and of IndiYatra quizzes that are already open. Search by name or email to add someone; they need an IndiYatra account.</p>
          <input className="search" type="search" placeholder="Search by name or email" value={search} onChange={e => setSearch(e.target.value)} />
          {people === null ? <div className="spinner" /> : people.length === 0 ? (
            <p className="muted">{search ? "No one found." : "No QuizHosts yet. Search above to add someone."}</p>
          ) : (
            <ul className="session-list">
              {people.map(p => (
                <li key={p.id}>
                  <div>
                    <b>{p.display_name}</b><span className="muted small"> · {p.email}</span>
                    {p.quiz_host && <span className="muted small"> · {p.quizzes} {p.quizzes === 1 ? "quiz" : "quizzes"}</span>}
                  </div>
                  <label className="host-toggle">
                    <span>QuizHost</span>
                    <input type="checkbox" className="switch" checked={p.quiz_host} onChange={() => toggle(p)} aria-label={`QuizHost: ${p.display_name}`} />
                  </label>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h2>Imported quizzes</h2>
          {quizzes === null ? <div className="spinner" /> : quizzes.length === 0 ? <p className="muted">None yet.</p> : (
            <ul className="session-list">
              {quizzes.map(q => (
                <li key={q.id}>
                  <div>
                    <b>{q.title}</b>{q.disabled && <span className="badge-off">Disabled</span>}
                    <span className="muted small"> · {q.question_count} questions · by {q.owner_name} · {new Date(q.updated_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}</span>
                    {q.sheet_url && <> · <a className="small" href={q.sheet_url} target="_blank" rel="noopener noreferrer">Sheet</a></>}
                  </div>
                  <div className="row">
                    <button className="btn ghost" onClick={() => go(`/launch/c-${q.id}`)}>Preview as host</button>
                    <button className="btn ghost" onClick={() => disable(q)}>{q.disabled ? "Enable" : "Disable"}</button>
                    <button className="btn ghost" onClick={() => remove(q)}>Delete</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
