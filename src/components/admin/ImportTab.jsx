import { useState, useRef } from "react";
import { adminDryRunImport, adminImportQuestions, adminImportSnippetsFull, getNextQuestionKey, supabaseClient } from "../../lib/auth";
import * as XLSX from "xlsx";

// Admin > Import tab (moved out of AdminPage.jsx unchanged).
export default function ImportTab({ active }) {
  // ── Import ────────────────────────────────��──────────────────────────────────
  const [importFile,      setImportFile]      = useState(null);
  const [nextSnippetKey,  setNextSnippetKey]  = useState(null);
  const [nextQuestionKey, setNextQuestionKey] = useState(null);
  const [importSheets,  setImportSheets]  = useState(null);   // { Snippets: [...], Lessons: [...], Mapping: [...] }
  const [importRunning, setImportRunning] = useState(false);
  const [importMsg,     setImportMsg]     = useState("");
  const [importResults, setImportResults] = useState(null);
  const [validateRunning, setValidateRunning] = useState(false);
  const [validateResults, setValidateResults] = useState(null);
  const [validated,       setValidated]       = useState(false);
  const importInputRef = useRef(null);

  // ── Import handlers ──────────────────────────────────────────────────────────
  async function fetchNextSnippetKey() {
    const { data } = await supabaseClient
      .from("snippet_core")
      .select("import_key")
      .order("import_key", { ascending: false })
      .limit(1);
    const maxKey = data?.[0]?.import_key ?? 0;
    setNextSnippetKey(maxKey + 1);
  }

  async function fetchNextQuestionKey() {
    const next = await getNextQuestionKey();
    setNextQuestionKey(next);
  }

  function handleImportFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFile(file);
    setImportSheets(null);
    setImportResults(null);
    setImportMsg("");
    setValidateResults(null);
    setValidated(false);
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const wb = XLSX.read(ev.target.result, { type: "array" });
        // Accept a sheet named "Snippets", or fall back to the first sheet
        const sheetName = wb.SheetNames.includes("Snippets") ? "Snippets" : wb.SheetNames[0];
        if (!sheetName) { setImportMsg("The file has no sheets."); return; }
        const rawRows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { defval: "" });
        // Normalise header names: trim, lowercase, spaces → underscores
        const rows = rawRows.map(r => {
          const out = {};
          for (const [k, v] of Object.entries(r))
            out[k.trim().toLowerCase().replace(/\s+/g, "_")] = v;
          return out;
        });
        if (!rows.length) { setImportMsg("Sheet is empty."); return; }
        setImportSheets({ Snippets: rows });
      } catch (err) {
        setImportMsg("Could not parse file: " + err.message);
      }
    };
    reader.readAsArrayBuffer(file);
  }

  async function handleImportAll() {
    const rows = importSheets?.Snippets || [];
    if (!rows.length) return;
    setImportRunning(true);
    setImportResults(null);
    setImportMsg("");

    // Step 1: snippets first (creates snippet_ids needed by question import)
    const snippetRows = rows.filter(r => String(r.english_hook || "").trim());
    let combined = { errors: [] };
    if (snippetRows.length) {
      const stats = await adminImportSnippetsFull(snippetRows);
      Object.assign(combined, stats);
      combined.errors = stats.errors || [];
    }

    // Step 2: questions (any row with a question_key and question text)
    const qStats = await adminImportQuestions(rows);
    combined.questionsCreated = qStats.questionsCreated;
    combined.questionsUpdated = qStats.questionsUpdated;
    combined.questionsSkipped = qStats.questionsSkipped;
    combined.errors = [...(combined.errors || []), ...(qStats.errors || [])];

    setImportResults(combined);
    setImportMsg(combined.errors.length
      ? "Import finished with " + combined.errors.length + " error(s) — see details below."
      : "Import complete ✓");
    setImportRunning(false);
  }

  async function handleValidate() {
    const rows = importSheets?.Snippets || [];
    // Only rows with english_hook contain snippet data to validate;
    // question-only rows (have question_key but no english_hook) skip snippet validation.
    const snippetRows = rows.filter(r => String(r.english_hook || "").trim());
    if (!snippetRows.length) {
      // Questions-only re-import — auto-pass
      setValidateResults({ counts: { ok: 0, warn: 0, error: 0, total: 0 }, rowIssues: [], resolutions: {} });
      setValidated(true);
      return;
    }
    setValidateRunning(true);
    setValidateResults(null);
    setValidated(false);
    const results = await adminDryRunImport(snippetRows);
    setValidateResults(results);
    setValidated(results.counts.error === 0);
    setValidateRunning(false);
  }

  async function downloadTemplate() {
    // Single merged sheet: snippet fields + question fields in each row.
    // A row may have snippet data only, question data only, or both.
    const COLS = [
      // ── Snippet fields ─────────────────────────────────────────────────────
      "snippet_key",         // stable integer — dedup key for snippets
      "english_hook",        // required for snippet rows
      "difficulty_level",
      "snippet_value",
      "picture_url","picture_alt","picture_attribution",
      "language",
      "hook","explanation","key_term","key_term_meaning",
      "life_connection","refresher_question","source_reference",
      "lesson","module","theme","level","course","order_index",
      // ── Question fields ────────────────────────────────────────────────────
      "question_key",        // stable integer — dedup key for questions (shared namespace across Type 1 + 2)
      "question",
      "hint",                // optional — leave blank if none
      "option_1",            // CORRECT answer
      "option_2","option_3","option_4",  // wrong answers
    ];
    const EXAMPLE = [
      "1",                   // snippet_key
      "The stone chariot stands at Hampi","3","10",
      "https://example.com/hampi.jpg","Stone Chariot at Hampi","Archaeological Survey of India",
      "English",
      "The stone chariot stands at Hampi",
      "The stone chariot is a famous monument in Hampi.",
      "Chariot","A vehicle used in ancient India",
      "Architecture connects us to our past.",
      "What is the stone chariot made of?","Source: ASI records",
      "Hampi Heritage","Architecture Module","Sacred Geography","Preparatory","Heritage Course","1",
      "1",                   // question_key
      "What material is the stone chariot at Hampi carved from?",
      "Think about ancient Indian architecture",
      "Granite","Sandstone","Limestone","Marble",
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([COLS, EXAMPLE]), "Snippets");

    // Reference sheet — fetch live data
    try {
      const [langR, levelR, courseR] = await Promise.all([
        supabaseClient.from("languages").select("language").order("language"),
        supabaseClient.from("levels").select("title").order("title"),
        supabaseClient.from("courses").select("course_name").order("course_name"),
      ]);
      const refRows = [
        ["Field", "Notes"],
        [],
        ["── Lookup values ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────", ""],
        ["language",       (langR.data  || []).map(r => r.language).join(", ")],
        ["level",          (levelR.data || []).map(r => r.title).join(", ")],
        ["course",         (courseR.data|| []).map(r => r.course_name).join(", ")],
        [],
        ["── Snippet fields ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────", ""],
        ["snippet_key",      "Stable integer. Dedup key for snippets. Required for snippet rows. Use 'Check next snippet_key' in the import tab."],
        ["english_hook",     "English version of the hook — required for snippet rows. Used to identify the snippet conceptually."],
        ["difficulty_level", "1  2  3  4  5  (1 = easiest, 5 = hardest)"],
        ["snippet_value",    "Dharma points awarded for this snippet (number)"],
        ["order_index",      "Position of this snippet within the lesson (1, 2, 3, …)"],
        ["picture_url",      "Direct public URL to the image (https://…). Leave blank if none. On re-import, replaces the existing image."],
        ["picture_alt",      "Alt text / caption for the image"],
        ["picture_attribution", "Credit line, e.g. Archaeological Survey of India"],
        [],
        ["module",  "Free text. If it does not exist it will be created and linked to the theme/level/course above."],
        ["theme",   "Free text. If it does not exist it will be created."],
        ["lesson",  "Free text. If it does not exist it will be created and linked to the module above."],
        [],
        ["── Question fields ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────", ""],
        ["question_key", "Stable integer. Dedup/upsert key for questions. Shared namespace across Type 1 and Type 2. Use 'Check next question_key' in the import tab."],
        ["question",     "The question text shown to the learner."],
        ["option_1",     "CORRECT answer — always put the right answer here."],
        ["option_2–4",   "Wrong answers — all three required, none can be blank."],
        ["hint",         "Optional hint shown to learner on request (may carry a score penalty). Leave blank if none."],
        [],
        ["── Re-import behaviour ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────", ""],
        ["Snippets",   "If snippet_key already exists: non-empty cells overwrite the existing value. Blank cells are ignored."],
        ["Questions",  "If question_key already exists: all question fields are overwritten with the new values."],
        [],
        ["Note", "Spelling variations in any lookup field are tolerated (fuzzy matching). Unrecognised language names are the only hard error — validate the file in the Admin Import tab before importing."],
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(refRows), "Reference");
    } catch { /* Reference sheet is optional — proceed without it */ }

    XLSX.writeFile(wb, "indiyatra_import_template.xlsx");
  }

  if (!active) return null;
  return (
    <>
              <div className="page-section">
                <div className="page-section-head">
                  <div className="page-section-title">Import from Excel</div>
                </div>
                <p style={{ color: "#555", marginBottom: 16, fontSize: "0.9rem" }}>
                  Import snippets and/or Type 1 questions from a single <strong>.xlsx</strong> file ("Snippets" sheet).
                  Use <code>snippet_key</code> as a stable ID for snippets and <code>question_key</code> for questions — both enable reliable re-imports and upserts.
                  On re-import, non-empty snippet fields overwrite existing values; question rows are fully replaced by <code>question_key</code>.
                  Rows with only question fields (no <code>english_hook</code>) skip snippet processing.
                </p>

                {/* ── Next key banners ── */}
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 20 }}>
                  {nextSnippetKey === null
                    ? <button className="btn-secondary" style={{ fontSize: "0.8rem", padding: "5px 14px" }} onClick={fetchNextSnippetKey}>Check next snippet_key</button>
                    : (
                    <div style={{ padding: "10px 16px", background: "#f0f7ff", border: "1px solid #c0d8f0", borderRadius: 10, display: "flex", alignItems: "center", gap: 10 }}>
                      <i className="ti ti-key" style={{ color: "var(--color-primary)", fontSize: "1.1rem" }} />
                      <span style={{ fontSize: "0.9rem", color: "var(--color-text-main)" }}>
                        Next <strong>snippet_key</strong>: <strong style={{ color: "var(--color-primary)", fontSize: "1.1rem" }}>{nextSnippetKey}</strong>
                      </span>
                    </div>
                  )}
                  {nextQuestionKey === null
                    ? <button className="btn-secondary" style={{ fontSize: "0.8rem", padding: "5px 14px" }} onClick={fetchNextQuestionKey}>Check next question_key</button>
                    : (
                    <div style={{ padding: "10px 16px", background: "#f0f7ff", border: "1px solid #c0d8f0", borderRadius: 10, display: "flex", alignItems: "center", gap: 10 }}>
                      <i className="ti ti-question-mark" style={{ color: "var(--color-primary)", fontSize: "1.1rem" }} />
                      <span style={{ fontSize: "0.9rem", color: "var(--color-text-main)" }}>
                        Next <strong>question_key</strong>: <strong style={{ color: "var(--color-primary)", fontSize: "1.1rem" }}>{nextQuestionKey}</strong>
                      </span>
                    </div>
                  )}
                </div>

                {/* ── Step 1: Download template ── */}
                <div style={{ marginBottom: 20, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <button className="btn-secondary" style={{ padding: "7px 18px", fontSize: "0.875rem" }} onClick={downloadTemplate}>
                    ⬇ Download Template
                  </button>
                  <span style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
                    Single "Snippets" sheet with all columns + a Reference sheet. Fill snippet fields, question fields, or both per row.
                  </span>
                </div>

                {/* ── Step 2: Choose file ── */}
                <div style={{ marginBottom: 20, display: "flex", alignItems: "center", gap: 14 }}>
                  <label className="btn-primary" style={{ cursor: "pointer", display: "inline-block", padding: "7px 18px", fontSize: "0.875rem" }}>
                    📂 Choose Excel File
                    <input ref={importInputRef} type="file" accept=".xlsx,.xls" style={{ display: "none" }} onChange={handleImportFile} />
                  </label>
                  {importFile && (
                    <span style={{ fontSize: "0.875rem", color: "#555" }}>
                      {importFile.name} ({(importFile.size / 1024).toFixed(1)} KB)
                    </span>
                  )}
                </div>

                {importMsg && !importResults && (
                  <div className={"crud-msg " + (importMsg.includes("error") || importMsg.includes("Could not") ? "err" : "ok")} style={{ marginBottom: 16 }}>
                    {importMsg}
                  </div>
                )}

                {/* Sheet preview */}
                {importSheets && Object.entries(importSheets).map(([sheetName, rows]) => {
                  if (!rows.length) return null;
                  const cols = Object.keys(rows[0]);
                  return (
                    <div key={sheetName} style={{ marginBottom: 24 }}>
                      <div style={{ fontFamily: "'Alumni Sans', sans-serif", fontWeight: 700, fontSize: "1rem", color: "var(--color-text-main)", marginBottom: 8 }}>
                        {sheetName} — {rows.length} row{rows.length !== 1 ? "s" : ""}
                      </div>
                      <div className="admin-table-wrap" style={{ maxHeight: 200, overflowY: "auto" }}>
                        <table className="admin-table">
                          <thead><tr>{cols.map(c => <th key={c}>{c}</th>)}</tr></thead>
                          <tbody>
                            {rows.slice(0, 5).map((row, i) => (
                              <tr key={i}>{cols.map(c => (
                                <td key={c} style={{ maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                  {String(row[c] ?? "")}
                                </td>
                              ))}</tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {rows.length > 5 && <div style={{ color: "#aaa", fontSize: "0.8rem", padding: "4px 0" }}>Showing 5 of {rows.length} rows</div>}
                    </div>
                  );
                })}

                {/* ── Step 3: Validate ── */}
                {importSheets && (
                  <div style={{ marginBottom: 16, display: "flex", alignItems: "center", gap: 10 }}>
                    <button
                      className="btn-secondary"
                      style={{ padding: "9px 22px", fontSize: "0.9rem" }}
                      onClick={handleValidate}
                      disabled={validateRunning}
                    >
                      {validateRunning ? "Validating…" : "🔍 Validate"}
                    </button>
                    {validateResults && !validateRunning && (
                      <span style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
                        {validated ? "Validation passed — ready to import." : "Fix errors before importing."}
                      </span>
                    )}
                  </div>
                )}

                {/* Validation results panel */}
                {validateResults && !validateRunning && (() => {
                  const { counts, rowIssues, resolutions } = validateResults;
                  const hasErr  = counts.error > 0;
                  const hasWarn = counts.warn  > 0;
                  const borderColor = hasErr ? "#fcc" : hasWarn ? "#ffe0a0" : "#b8e6cc";
                  const bgColor     = hasErr ? "#fff8f8" : hasWarn ? "#fffbf0" : "#f2fbf6";
                  return (
                    <div style={{ marginBottom: 24, padding: "16px 18px", borderRadius: 10, border: "1px solid " + borderColor, background: bgColor }}>

                      {/* Summary row */}
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 20px", marginBottom: (rowIssues.length || Object.keys(resolutions).some(f => Object.values(resolutions[f] || {}).some(r => r.type !== "exact"))) ? 14 : 0 }}>
                        {hasErr && <span style={{ color: "#c00", fontWeight: 700, fontSize: "0.9rem" }}>❌ {counts.error} row{counts.error !== 1 ? "s" : ""} with errors (will be skipped)</span>}
                        {hasWarn && <span style={{ color: "#b86000", fontWeight: 600, fontSize: "0.9rem" }}>⚠️ {counts.warn} row{counts.warn !== 1 ? "s" : ""} with fuzzy matches</span>}
                        {counts.ok > 0 && <span style={{ color: "#2a6", fontWeight: 600, fontSize: "0.9rem" }}>✅ {counts.ok} row{counts.ok !== 1 ? "s" : ""} ready</span>}
                      </div>

                      {/* Issue list — only non-ok rows */}
                      {rowIssues.length > 0 && (
                        <div style={{ maxHeight: 240, overflowY: "auto", marginBottom: 12 }}>
                          {rowIssues.map((ri, idx) => (
                            <div key={idx} style={{ marginBottom: 6, padding: "7px 10px", borderRadius: 6, background: ri.status === "error" ? "#ffe8e8" : "#fff7e0", borderLeft: "3px solid " + (ri.status === "error" ? "#c00" : "#d08000") }}>
                              <div style={{ fontWeight: 700, fontSize: "0.8rem", color: ri.status === "error" ? "#c00" : "#a06000", marginBottom: 3 }}>
                                Row {ri.rowNum}: {ri.englishHook}
                              </div>
                              {ri.issues.map((iss, j) => (
                                <div key={j} style={{ fontSize: "0.8rem", color: "#444" }}>• {iss}</div>
                              ))}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Resolution breakdown — only fields with non-exact matches */}
                      {(() => {
                        const fields = ["language", "course", "level", "theme", "module", "lesson"];
                        const nonTrivial = fields.filter(f => Object.values(resolutions[f] || {}).some(r => r.type !== "exact"));
                        if (!nonTrivial.length) return null;
                        return (
                          <div style={{ borderTop: "1px solid #ddd", paddingTop: 10 }}>
                            <div style={{ fontWeight: 700, fontSize: "0.75rem", color: "#666", letterSpacing: "0.06em", marginBottom: 8 }}>RESOLUTION DETAILS</div>
                            {nonTrivial.map(f => (
                              <div key={f} style={{ marginBottom: 10 }}>
                                <div style={{ fontWeight: 600, fontSize: "0.78rem", color: "#444", marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.04em" }}>{f}</div>
                                {Object.entries(resolutions[f]).map(([val, res]) => {
                                  if (res.type === "exact") return null;
                                  const badge =
                                    res.type === "fuzzy"   ? { bg: "#fff3cd", color: "#856404", text: "≈ fuzzy " + Math.round(res.score * 100) + "%" } :
                                    res.type === "create"  ? { bg: "#cfe2ff", color: "#084298", text: "✦ will create" } :
                                                             { bg: "#f8d7da", color: "#842029", text: "✕ not found" };
                                  return (
                                    <div key={val} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4, fontSize: "0.8rem" }}>
                                      <span style={{ fontFamily: "monospace", background: "#f0f0f0", padding: "2px 7px", borderRadius: 4, color: "#333" }}>{val}</span>
                                      {res.resolvedTo && <><span style={{ color: "var(--color-text-muted)" }}>→</span><span style={{ color: "#222" }}>{res.resolvedTo}</span></>}
                                      <span style={{ background: badge.bg, color: badge.color, padding: "2px 8px", borderRadius: 10, fontSize: "0.73rem", fontWeight: 700 }}>{badge.text}</span>
                                    </div>
                                  );
                                })}
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                    </div>
                  );
                })()}

                {/* ── Step 4: Import — only enabled after clean validation ── */}
                {validated && !importResults && (
                  <div style={{ marginBottom: 16 }}>
                    <button
                      className="btn-primary"
                      style={{ padding: "9px 28px", fontSize: "0.9rem" }}
                      onClick={handleImportAll}
                      disabled={importRunning}
                    >
                      {importRunning ? "Importing…" : (() => {
                        const rows = importSheets?.Snippets || [];
                        const s = rows.filter(r => String(r.english_hook || "").trim()).length;
                        const q = rows.filter(r => String(r.question_key || "").trim() && String(r.question || "").trim()).length;
                        const parts = [];
                        if (s) parts.push(s + " snippet" + (s !== 1 ? "s" : ""));
                        if (q) parts.push(q + " question" + (q !== 1 ? "s" : ""));
                        return "⬆ Import " + (parts.join(" + ") || "0 rows");
                      })()}
                    </button>

                  </div>
                )}

                {/* Results */}
                {importResults && (
                  <div style={{ marginTop: 8 }}>
                    <div className={"crud-msg " + (importResults.errors?.length ? "err" : "ok")} style={{ marginBottom: 14 }}>
                      {importMsg}
                    </div>
                    {(() => {
                      const r = importResults;
                      const statItems = [
                        { label: "Snippets created",        val: r.snippetsCreated },
                        { label: "Translations added",      val: r.translationsCreated },
                        { label: "Translations updated",    val: r.translationsUpdated },
                        { label: "Translations skipped",    val: r.translationsSkipped,  dim: true },
                        { label: "Images linked",           val: r.assetsCreated },
                        { label: "Fuzzy matches used",      val: r.fuzzyMatches,          dim: true },
                        { label: "Lessons created",         val: r.lessonsCreated },
                        { label: "Modules created",         val: r.modulesCreated },
                        { label: "Themes created",          val: r.themesCreated },
                        { label: "Levels created",          val: r.levelsCreated },
                        { label: "Courses created",         val: r.coursesCreated },
                        { label: "Mappings created",        val: r.mappingsCreated },
                        { label: "Questions created",       val: r.questionsCreated },
                        { label: "Questions updated",       val: r.questionsUpdated },
                        { label: "Questions skipped",       val: r.questionsSkipped,      dim: true },
                        { label: "Quiz sets created",       val: r.quizSetsCreated },
                        { label: "Quiz links created",      val: r.quizLinksCreated },
                      ].filter(s => s.val > 0 || !s.dim);
                      return (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 24px", marginBottom: 16 }}>
                          {statItems.map(s => (
                            <div key={s.label} style={{ fontSize: "0.875rem", color: s.dim ? "var(--color-text-muted)" : "var(--color-secondary)", minWidth: 170 }}>
                              <span style={{ fontWeight: 700 }}>{s.val ?? 0}</span>
                              <span style={{ color: "#555", marginLeft: 6 }}>{s.label}</span>
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                    {importResults.errors?.length > 0 && (
                      <div style={{ marginTop: 8 }}>
                        <div style={{ fontWeight: 700, color: "#c00", marginBottom: 6, fontSize: "0.875rem" }}>
                          Errors ({importResults.errors.length}):
                        </div>
                        <div style={{ maxHeight: 160, overflowY: "auto", background: "#fff8f8", border: "1px solid #fcc", borderRadius: 6, padding: "8px 12px" }}>
                          {importResults.errors.map((err, i) => (
                            <div key={i} style={{ fontSize: "0.8125rem", color: "#c00", marginBottom: 3 }}>• {err}</div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
    </>
  );
}
