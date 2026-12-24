// GET /api/image?url=<picture link>  →  the picture itself, so the browser can copy it into Supabase storage.
// Accepts ordinary image links and Google Drive share links (shared as "Anyone with the link").
import { requireQuizHost, json } from "../../server/auth.js";
import { pictureSources } from "../../src/lib/sheet.js";

const MAX_BYTES = 8 * 1024 * 1024;

export async function onRequestGet({ request, env }) {
  if (!(await requireQuizHost(request, env))) return json(403, { error: "Sign in as a QuizHost to import quizzes." });
  const link = new URL(request.url).searchParams.get("url") || "";
  if (!/^https?:\/\//i.test(link)) return json(400, { error: "Picture link must start with https://" });

  for (const src of pictureSources(link)) {
    let res;
    try { res = await fetch(src, { redirect: "follow", headers: { "User-Agent": "IndiYatraLive/1.0" } }); } catch { continue; }
    const type = (res.headers.get("Content-Type") || "").split(";")[0].trim();
    if (!res.ok || !type.startsWith("image/")) continue;
    const len = Number(res.headers.get("Content-Length") || 0);
    if (len > MAX_BYTES) return json(400, { error: "Picture is bigger than 8 MB." });
    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_BYTES) return json(400, { error: "Picture is bigger than 8 MB." });
    return new Response(buf, { headers: { "Content-Type": type, "Cache-Control": "no-store" } });
  }
  return json(400, { error: "Couldn't open this picture. If it's on Google Drive, share it as \"Anyone with the link\"." });
}
