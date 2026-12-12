import { Fragment, useEffect, useState } from "react";
import { adminQuizResults, adminQuizAttemptDetail, supabaseClient } from "../../lib/auth";

// Admin > Results (12 Dec 2026): every quiz attempt, newest first, filterable by quiz and by person.
// Tap a row to see that attempt's answers. "Include unfinished" adds runs started but not finished.
const PAGE = 200;

function fmtWhen(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}
function rowKey(r) { return r.attempt_id != null ? `a${r.attempt_id}` : `o${r.profile_id}|${r.quiz_id}`; }
function csvCell(v) { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }

export default function ResultsTab({ active }) {
  const [quizzes, setQuizzes] = useState([]);
  const [quizId, setQuizId] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");            // search text actually sent (on Enter / after a pause)
  const [person, setPerson] = useState(null);        // { id, name } when filtered to one person
  const [includeOpen, setIncludeOpen] = useState(false);
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");
  const [openKey, setOpenKey] = useState(null);
  const [detail, setDetail] = useState({});          // rowKey -> answers[] | "loading"
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!active || quizzes.length) return;
    supabaseClient.from("quiz_sets").select("quiz_id, title").order("title")
      .then(({ data }) => setQuizzes(data || []));
  }, [active, quizzes.length]);

  useEffect(() => {
    const id = setTimeout(() => setQuery(search.trim()), 400);
    return () => clearTimeout(id);
  }, [search]);

  async function load(offset = 0) {
    setLoading(true); setMsg("");
    const { data, error } = await adminQuizResults({ quizId: quizId || null, search: query || null, profileId: person?.id || null, includeOpen, limit: PAGE, offset });
    setLoading(false);
    if (error) { setMsg("Couldn't load results — has 20261212000100_results_resume_counts.sql been run? (" + (error.message || "") + ")"); return; }
    setRows(prev => (offset ? [...prev, ...data] : data));
    setTotal(data[0]?.total_count ? Number(data[0].total_count) : (offset ? total : 0));
  }
  useEffect(() => {
    if (!active) return;
    setOpenKey(null);
    load(0);
  }, [active, quizId, query, person?.id, includeOpen, reload]); // eslint-disable-line react-hooks/exhaustive-deps

  async function toggle(r) {
    const k = rowKey(r);
    if (openKey === k) { setOpenKey(null); return; }
    setOpenKey(k);
    if (detail[k]) return;
    setDetail(d => ({ ...d, [k]: "loading" }));
    const { data } = await adminQuizAttemptDetail(r.attempt_id != null ? { attemptId: r.attempt_id } : { profileId: r.profile_id, quizId: r.quiz_id });
    setDetail(d => ({ ...d, [k]: data }));
  }

  function downloadCsv() {
    const head = ["When", "Status", "Quiz", "Name", "Email", "Guest", "Attempt", "Score", "Out of", "Percent", "Answered"];
    const lines = rows.map(r => [
      r.completed_at || r.started_at, r.status, r.quiz_title || r.quiz_id, r.display_name, r.email, r.is_guest ? "yes" : "",
      r.attempt_no, r.score, r.max_score, r.max_score ? Math.round((r.score / r.max_score) * 100) : "", r.answered,
    ].map(csvCell).join(","));
    const blob = new Blob([[head.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `quiz-results-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  if (!active) return null;
  const finished = rows.filter(r => r.status === "finished");
  const avgPct = finished.length ? Math.round(finished.reduce((n, r) => n + (r.max_score ? r.score / r.max_score : 0), 0) / finished.length * 100) : null;

  return (
    <div className="page-section">
      <div className="page-section-head">
        <div className="page-section-title">Quiz Results</div>
        <div className="page-section-meta">
          {total} {total === 1 ? "row" : "rows"}{avgPct != null ? ` · average ${avgPct}% (shown rows)` : ""}
        </div>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", marginBottom: 16 }}>
        <select className="admin-search" style={{ maxWidth: 320 }} value={quizId} onChange={e => setQuizId(e.target.value)} aria-label="Quiz">
          <option value="">All quizzes</option>
          {quizzes.map(q => <option key={q.quiz_id} value={q.quiz_id}>{q.title}</option>)}
        </select>
        {person ? (
          <span className="role-pill admin" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            {person.name}
            <button type="button" onClick={() => setPerson(null)} aria-label="Show everyone" style={{ border: 0, background: "none", cursor: "pointer", color: "inherit", fontWeight: 700 }}>✕</button>
          </span>
        ) : (
          <input className="admin-search" style={{ maxWidth: 260 }} placeholder="Search name or email…" value={search}
            onChange={e => setSearch(e.target.value)} onKeyDown={e => { if (e.key === "Enter") setQuery(search.trim()); }} />
        )}
        <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.875rem" }}>
          <input type="checkbox" checked={includeOpen} onChange={e => setIncludeOpen(e.target.checked)} /> Include unfinished
        </label>
        <button type="button" className="btn-outline" onClick={() => setReload(x => x + 1)} disabled={loading}>Refresh</button>
        <button type="button" className="btn-outline" onClick={downloadCsv} disabled={!rows.length}>Download CSV</button>
      </div>

      {msg && <p style={{ color: "#DC2626" }}>{msg}</p>}

      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead><tr><th>When</th><th>Quiz</th><th>Person</th><th>Try</th><th>Score</th><th>Answered</th></tr></thead>
          <tbody>
            {rows.map(r => {
              const k = rowKey(r);
              const pct = r.max_score ? Math.round((r.score / r.max_score) * 100) : null;
              const ans = detail[k];
              return (
                <Fragment key={k}>
                  <tr onClick={() => toggle(r)} style={{ cursor: "pointer", background: openKey === k ? "#F3F8FF" : undefined }}>
                    <td style={{ whiteSpace: "nowrap", color: "var(--color-text-muted)" }}>{fmtWhen(r.completed_at || r.started_at)}</td>
                    <td style={{ fontWeight: 600 }}>{r.quiz_title || r.quiz_id}</td>
                    <td>
                      <button type="button" title="Show only this person" onClick={e => { e.stopPropagation(); setSearch(""); setQuery(""); setPerson({ id: r.profile_id, name: r.display_name || r.email || "Guest" }); }}
                        style={{ border: 0, background: "none", padding: 0, cursor: "pointer", color: "var(--color-primary)", fontWeight: 600, textAlign: "left" }}>
                        {r.display_name || (r.is_guest ? "Guest" : "—")}
                      </button>
                      {r.is_guest && <span className="role-pill learner" style={{ marginLeft: 6 }}>guest</span>}
                      {r.email && <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>{r.email}</div>}
                    </td>
                    <td>{r.status === "finished" ? `#${r.attempt_no}` : <span className="role-pill learner">unfinished</span>}</td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      {r.status === "finished" ? <><b>{r.score}</b>/{r.max_score}{pct != null && <span style={{ color: "var(--color-text-muted)" }}> · {pct}%</span>}</> : <>{r.score} right</>}
                    </td>
                    <td>{r.answered}</td>
                  </tr>
                  {openKey === k && (
                    <tr><td colSpan={6} style={{ background: "#FAFCFF", padding: "8px 16px 14px" }}>
                      {ans === "loading" || !ans ? <span style={{ color: "#aaa" }}>Loading…</span>
                        : ans.length === 0 ? <span style={{ color: "#aaa" }}>No answers recorded</span>
                        : (
                          <ol style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 6 }}>
                            {ans.map(a => (
                              <li key={a.n} style={{ fontSize: "0.875rem" }}>
                                <span style={{ marginRight: 6 }}>{a.is_correct === true ? "✅" : a.is_correct === false ? "❌" : "⏭️"}</span>
                                {a.question || <i>(question not found)</i>}
                                <div style={{ color: "var(--color-text-muted)" }}>
                                  {a.chosen_option == null ? "Not answered" : <>Chose: <b style={{ color: a.is_correct ? "#00924A" : "#DC2626" }}>{a.chosen_option}</b></>}
                                  {a.is_correct !== true && a.correct_option && <> · Correct: <b style={{ color: "#00924A" }}>{a.correct_option}</b></>}
                                </div>
                              </li>
                            ))}
                          </ol>
                        )}
                    </td></tr>
                  )}
                </Fragment>
              );
            })}
            {!loading && rows.length === 0 && <tr><td colSpan={6} style={{ textAlign: "center", color: "#aaa", padding: "32px" }}>No attempts found</td></tr>}
            {loading && <tr><td colSpan={6} style={{ textAlign: "center", color: "#aaa", padding: "20px" }}>Loading…</td></tr>}
          </tbody>
        </table>
      </div>
      {!loading && rows.length < total && (
        <div style={{ textAlign: "center", marginTop: 14 }}>
          <button type="button" className="btn-outline" onClick={() => load(rows.length)}>Load more ({total - rows.length} left)</button>
        </div>
      )}
    </div>
  );
}
