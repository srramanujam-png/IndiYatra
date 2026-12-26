// The quiz screen's edit box (Admin / Creator): what it loads, checks and shows after saving.

export const OPTION_FIELDS = ["correct_option", "wrong_option_1", "wrong_option_2", "wrong_option_3"];
const NOTE_FIELDS = ["hook", "explanation", "key_term", "key_term_meaning", "life_connection", "quiz_recap", "source_citation"];
const FIELDS = ["question", ...OPTION_FIELDS, ...NOTE_FIELDS];

export const draftFromRow = (row) => Object.fromEntries(FIELDS.map(k => [k, row?.[k] || ""]));

// Why a draft can't be saved, or "" when it is fine. An empty or repeated option breaks the question for players.
export function draftProblem(draft) {
  if (!draft.question?.trim()) return "The question is empty.";
  const opts = OPTION_FIELDS.map(k => (draft[k] || "").trim());
  if (opts.some(o => !o)) return "All four options need text.";
  if (new Set(opts).size < opts.length) return "Two options are the same.";
  return "";
}

// Put a saved edit into the question on screen. `before` is the row as it was loaded into the box.
// Changes `q` in place and returns a function giving the new text of an option (for an answer already chosen).
export function applyEdit(q, before, draft) {
  const renamed = new Map(OPTION_FIELDS.map(k => [before[k], draft[k]]));
  const newLabel = (label) => (renamed.has(label) ? renamed.get(label) : label);
  const shown = q._options || [];
  q._options = shown.length === 4 && shown.every(o => renamed.has(o.label))
    ? shown.map(o => ({ ...o, label: newLabel(o.label) }))
    : OPTION_FIELDS.map(k => ({ label: draft[k] }));   // someone else changed the options after this quiz was opened
  if (q.correct_option != null) q.correct_option = draft.correct_option;   // still hidden from an unanswered question
  q.question = draft.question;
  NOTE_FIELDS.forEach(k => { q[k] = draft[k]; });
  return newLabel;
}
