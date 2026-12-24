import { useEffect, useState } from "react";
import { customQuiz } from "../lib/api";
import { hostLink, readSheet, saveImport } from "../lib/importer";
import { errorText } from "../lib/supabase";
import { go } from "../lib/router";
import { Brand, Message } from "../components/ui.jsx";

/** Import a quiz from a Google Sheet (new), or update one from its sheet (#/import/<id>). */
export default function Import({ auth, quizId }) {
  const { me, user } = auth;
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [link, setLink] = useState("");
  const [loadingQuiz, setLoadingQuiz] = useState(!!quizId);
  const [sheet, setSheet] = useState(null);          // { columns, questions }
  const [busy, setBusy] = useState("");              // "" | "reading" | "saving"
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState(null);            // { id, pictureErrors, saved, skipped }
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!quizId) return;
    customQuiz(quizId).then(q => {
      if (q) { setTitle(q.title); setDescription(q.description || ""); setLink(q.sheet_url || ""); }
      setLoadingQuiz(false);
    }).catch(e => { setError(errorText(e)); setLoadingQuiz(false); });
  }, [quizId]);

  if (!me?.quiz_host) {
    return <><Brand /><Message title="Only QuizHosts can import quizzes" action={<button className="btn primary" onClick={() => go("/host")}>Back</button>}>
      Ask IndiYatra to make you a QuizHost.</Message></>;
  }
  if (loadingQuiz) return <><Brand /><div className="spinner" /></>;

  async function read(e) {
    e?.preventDefault();
    setError(""); setSheet(null); setBusy("reading");
    try { setSheet(await readSheet(link)); }
    catch (err) { setError(err.message || String(err)); }
    finally { setBusy(""); }
  }

  const good = sheet ? sheet.questions.filter(q => q.problems.length === 0) : [];
  const bad = sheet ? sheet.questions.filter(q => q.problems.length > 0) : [];
  const tooMany = good.length > (me.custom_max_questions || 100);

  async function save() {
    setError(""); setBusy("saving");
    try {
      const r = await saveImport({ id: quizId, title: title.trim(), description, sheetUrl: link, questions: sheet.questions,
                                   userId: user.id, onProgress: setProgress });
      setDone({ ...r, saved: good.length, skipped: bad.length });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(""); setProgress(null);
    }
  }

  if (done) {
    const url = hostLink(done.id);
    return (
      <div className="page">
        <Brand right={<a className="link" href="#/host">My quizzes</a>} />
        <main className="sheet">
          <p className="eyebrow">Saved</p>
          <h1>{title}</h1>
          <p>{done.saved} questions are ready to host.{done.skipped ? ` ${done.skipped} ${done.skipped === 1 ? "row" : "rows"} with problems ${done.skipped === 1 ? "was" : "were"} left out.` : ""}</p>
          {done.pictureErrors.length > 0 && (
            <div className="notice warn">
              <b>{done.pictureErrors.length} {done.pictureErrors.length === 1 ? "picture" : "pictures"} couldn't be copied</b>, so those questions have no picture:
              <ul>{done.pictureErrors.map(p => <li key={p.row}>Row {p.row}: {p.error}</li>)}</ul>
            </div>
          )}
          <label htmlFor="hostlink">Your hosting link</label>
          <div className="row">
            <input id="hostlink" readOnly value={url} onFocus={e => e.target.select()} style={{ flex: 1 }} />
            <button className="btn" onClick={() => { navigator.clipboard?.writeText(url); setCopied(true); }}>{copied ? "Copied" : "Copy"}</button>
          </div>
          <p className="muted small">Only you (signed in) can host with this link. Players join with the game code as usual.</p>
          <div className="sheet-foot">
            <button className="btn ghost" onClick={() => go("/host")}>My quizzes</button>
            <button className="btn primary big" onClick={() => go(`/launch/c-${done.id}`)}>Host it now</button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="page">
      <Brand right={<a className="link" href="#/host">My quizzes</a>} />
      <main className="sheet wide-sheet">
        <p className="eyebrow">{quizId ? "Update from Google Sheet" : "Import from Google Sheet"}</p>
        <h1>{quizId ? title || "Update quiz" : "Add your own quiz"}</h1>
        {!quizId && (
          <ol className="steps">
            <li>Copy the <a href="/iymenti-quiz-template.csv" download>quiz template</a> into Google Sheets (File → Import), one question per row.</li>
            <li>Columns: Question · Correct answer · Wrong answer 1–3 · Picture link · Explanation. Picture and explanation are optional.</li>
            <li>Click Share and set General access to <b>Anyone with the link</b> (Viewer). Do the same for pictures on Google Drive.</li>
          </ol>
        )}
        <form onSubmit={read}>
          <label htmlFor="title">Quiz title</label>
          <input id="title" maxLength={120} value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Mahabharata for Class 7" />
          <label htmlFor="desc">Short description (optional)</label>
          <input id="desc" maxLength={500} value={description} onChange={e => setDescription(e.target.value)} />
          <label htmlFor="link">Google Sheet link</label>
          <div className="row">
            <input id="link" value={link} onChange={e => { setLink(e.target.value); setSheet(null); }} placeholder="https://docs.google.com/spreadsheets/d/…" style={{ flex: 1 }} />
            <button className="btn" disabled={!link.trim() || busy === "reading"}>{busy === "reading" ? "Reading…" : sheet ? "Read again" : "Read sheet"}</button>
          </div>
        </form>
        {error && <p className="error" role="alert">{error}</p>}

        {sheet && (
          <section className="preview">
            <h2>Preview</h2>
            <p>
              <b className="good-text">{good.length} ready</b>
              {bad.length > 0 && <> · <b className="bad-text">{bad.length} with problems</b> (left out until fixed in the sheet)</>}
              {sheet.columns.hasHeader ? "" : " · No header row found, so columns were read in the template order."}
            </p>
            {tooMany && <p className="error">A quiz can have at most {me.custom_max_questions} questions. Split the sheet into two quizzes.</p>}
            <div className="table-wrap">
              <table className="qtable">
                <thead><tr><th>Row</th><th>Question</th><th>Correct</th><th>Wrong answers</th><th>Picture</th><th>Explanation</th></tr></thead>
                <tbody>
                  {sheet.questions.map(q => (
                    <tr key={q.row} className={q.problems.length ? "has-problem" : ""}>
                      <td>{q.row}</td>
                      <td>{q.question}{q.problems.length > 0 && <div className="problem">{q.problems.join(" · ")}</div>}</td>
                      <td className="good-text">{q.correct}</td>
                      <td>{q.wrong.join(" · ")}</td>
                      <td>{q.picture ? "✓" : ""}</td>
                      <td className="ex">{q.explanation}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="sheet-foot">
              <button className="btn ghost" onClick={() => go("/host")}>Cancel</button>
              <button className="btn primary big" disabled={!!busy || good.length === 0 || tooMany || !title.trim()} onClick={save}>
                {busy === "saving"
                  ? (progress?.total ? `Copying pictures ${progress.done} of ${progress.total}…` : "Saving…")
                  : `Save ${good.length} ${good.length === 1 ? "question" : "questions"}`}
              </button>
            </div>
            {!title.trim() && <p className="muted small" style={{ textAlign: "right" }}>Add a quiz title to save.</p>}
          </section>
        )}
      </main>
    </div>
  );
}
