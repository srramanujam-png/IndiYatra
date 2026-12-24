// Reading a QuizHost's Google Sheet: link → sheet id, CSV → rows → questions (with problems flagged per row).
// Used by the Import page and by the Cloudflare function in functions/api/sheet.js.

/** Pulls the sheet id (and tab gid) out of any Google Sheets link. null if it isn't one. */
export function sheetLinkInfo(link) {
  const s = String(link || "").trim();
  let m = s.match(/docs\.google\.com\/spreadsheets\/d\/e\/([a-zA-Z0-9_-]+)/);    // "Publish to web" link
  if (m) return { published: true, id: m[1], gid: (s.match(/[#&?]gid=(\d+)/) || [])[1] || null };
  m = s.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/);
  if (m) return { published: false, id: m[1], gid: (s.match(/[#&?]gid=(\d+)/) || [])[1] || null };
  return null;
}

/** The CSV download address for a sheet link. */
export function sheetCsvUrl(info) {
  if (info.published) return `https://docs.google.com/spreadsheets/d/e/${info.id}/pub?output=csv${info.gid ? `&gid=${info.gid}` : ""}`;
  return `https://docs.google.com/spreadsheets/d/${info.id}/export?format=csv${info.gid ? `&gid=${info.gid}` : ""}`;
}

/** RFC 4180 CSV → array of rows (quoted fields, "" escapes, line breaks inside quotes). */
export function parseCsv(text) {
  const rows = [];
  let row = [], field = "", inQuotes = false;
  const s = String(text || "").replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQuotes) {
      if (ch === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.some(c => String(c).trim() !== ""));
}

const HEADS = {
  question:    /^(question|questions|q)$|question/i,
  correct:     /correct|right answer|^answer$/i,
  wrong:       /wrong|incorrect|other option|^option|distractor/i,
  picture:     /picture|image|photo|pic/i,
  explanation: /explanation|explain|why|note|reason/i,
};

/** Works out which column is which, from a header row if there is one, else the template order. */
export function mapColumns(rows) {
  const head = (rows[0] || []).map(h => String(h).trim());
  const cols = { question: -1, correct: -1, wrong: [], picture: -1, explanation: -1 };
  head.forEach((h, i) => {
    if (!h) return;
    if (cols.correct < 0 && HEADS.correct.test(h) && !HEADS.wrong.test(h)) cols.correct = i;
    else if (HEADS.wrong.test(h)) cols.wrong.push(i);
    else if (cols.picture < 0 && HEADS.picture.test(h)) cols.picture = i;
    else if (cols.explanation < 0 && HEADS.explanation.test(h)) cols.explanation = i;
    else if (cols.question < 0 && HEADS.question.test(h)) cols.question = i;
  });
  const hasHeader = cols.question >= 0 && cols.correct >= 0;
  if (!hasHeader) {
    // No header: Question, Correct, Wrong 1–3, Picture, Explanation
    return { hasHeader: false, question: 0, correct: 1, wrong: [2, 3, 4], picture: 5, explanation: 6 };
  }
  return { hasHeader: true, ...cols };
}

const MAX = { question: 300, answer: 120, explanation: 2000 };

/** Rows → questions, each with `problems` (stop it being saved) and `notes` (saved anyway). */
export function toQuestions(rows) {
  const cols = mapColumns(rows);
  const body = cols.hasHeader ? rows.slice(1) : rows;
  const cell = (r, i) => (i >= 0 && r[i] != null ? String(r[i]).replace(/\r\n?/g, "\n").trim() : "");
  const out = body.map((r, n) => {
    const q = {
      row: n + (cols.hasHeader ? 2 : 1),                      // the row number people see in Google Sheets
      question: cell(r, cols.question),
      correct: cell(r, cols.correct),
      wrong: cols.wrong.map(i => cell(r, i)).filter(Boolean),
      picture: cell(r, cols.picture),
      explanation: cell(r, cols.explanation),
      problems: [], notes: [],
    };
    if (!q.question) q.problems.push("No question");
    if (!q.correct) q.problems.push("No correct answer");
    if (q.wrong.length === 0) q.problems.push("Needs at least one wrong answer");
    if (q.wrong.length > 3) q.problems.push("At most 3 wrong answers");
    if (q.correct && q.wrong.some(w => w.toLowerCase() === q.correct.toLowerCase())) q.problems.push("A wrong answer is the same as the correct one");
    if (new Set(q.wrong.map(w => w.toLowerCase())).size < q.wrong.length) q.problems.push("Two wrong answers are the same");
    if (q.question.length > MAX.question) q.problems.push(`Question longer than ${MAX.question} characters`);
    if ([q.correct, ...q.wrong].some(a => a.length > MAX.answer)) q.problems.push(`An answer is longer than ${MAX.answer} characters`);
    if (q.explanation.length > MAX.explanation) q.problems.push(`Explanation longer than ${MAX.explanation} characters`);
    if (q.picture && !/^https?:\/\//i.test(q.picture)) q.problems.push("Picture link must start with https://");
    return q;
  });
  return { columns: cols, questions: out };
}

/** Google Drive share links → a direct download address (plus a thumbnail fallback). */
export function pictureSources(link) {
  const s = String(link || "").trim();
  const m = s.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=|thumbnail\?(?:[^#]*&)?id=)([a-zA-Z0-9_-]{20,})/)
         || s.match(/docs\.google\.com\/uc\?(?:[^#]*&)?id=([a-zA-Z0-9_-]{20,})/);
  if (m) return [`https://drive.google.com/uc?export=download&id=${m[1]}`, `https://drive.google.com/thumbnail?id=${m[1]}&sz=w1600`];
  return [s];
}
