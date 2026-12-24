// GET /api/sheet?url=<Google Sheets link>  →  the sheet's first (or linked) tab as CSV text.
// The sheet must be shared as "Anyone with the link can view" (or published to the web).
import { requireQuizHost, json } from "../../server/auth.js";
import { sheetLinkInfo, sheetCsvUrl } from "../../src/lib/sheet.js";

const NOT_SHARED = "Can't read this sheet. In Google Sheets, click Share, set General access to \"Anyone with the link\" (Viewer), then try again.";

export async function onRequestGet({ request, env }) {
  if (!(await requireQuizHost(request, env))) return json(403, { error: "Sign in as a QuizHost to import quizzes." });
  const link = new URL(request.url).searchParams.get("url");
  const info = sheetLinkInfo(link);
  if (!info) return json(400, { error: "That doesn't look like a Google Sheets link." });

  let res;
  try {
    res = await fetch(sheetCsvUrl(info), { redirect: "follow" });
  } catch {
    return json(502, { error: "Couldn't reach Google Sheets. Try again in a moment." });
  }
  const type = res.headers.get("Content-Type") || "";
  if (!res.ok || type.includes("text/html")) return json(400, { error: NOT_SHARED });
  const text = await res.text();
  if (text.length > 2_000_000) return json(400, { error: "This sheet is too big. Keep one quiz per sheet." });
  return new Response(text, { headers: { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store" } });
}
