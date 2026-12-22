// Link used by the quiz player's Share button.
// A day of the Mahabharata series (MB-01 … MB-18) goes to that day's share page
// (public/mahabharata/NN/), which gives WhatsApp its own preview card and then
// opens the quiz. Any other quiz gets a direct link into the app.
// The address is the site the app is running on (path.indiyatra.in), not the
// WordPress site at indiyatra.in, which cannot open quizzes.
const SERIES_DAY = /^MB-(\d{2})$/;

export function quizShareLink(quizId, origin = currentOrigin()) {
  const base = String(origin || "https://path.indiyatra.in").replace(/\/+$/, "");
  if (quizId == null || quizId === "") return base;
  const day = SERIES_DAY.exec(String(quizId));
  if (day) return `${base}/mahabharata/${day[1]}/`;
  return `${base}/#/quiz/${encodeURIComponent(quizId)}`;
}

function currentOrigin() {
  try { return typeof window !== "undefined" ? window.location.origin : ""; }
  catch { return ""; }
}

// The score screen's Share message for a day of the Mahabharata series, with the sharer's score (Gopal, 22 Dec).
// Other quizzes, or no score yet: null (the player keeps its plain message).
export function seriesScoreShareText(quizId, correct, total, url) {
  if (!SERIES_DAY.test(String(quizId ?? "")) || !(total > 0) || !(correct >= 0)) return null;
  return `I got ${correct}/${total} in IndiYatra's Mahabharata Quiz Series. It is an 18 part daily quiz series and is awesome. You can also try these at ${url}`;
}
