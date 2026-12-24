// Import a Google Sheet: read it through /api/sheet, then (on Save) copy each picture through /api/image
// into the "live-quiz-images" storage bucket and save the quiz in the database.
import { supabase } from "./supabase";
import { parseCsv, toQuestions } from "./sheet";
import { saveCustomQuiz } from "./api";

export const BUCKET = "live-quiz-images";

async function authHeader() {
  const { data } = await supabase.auth.getSession();
  return { Authorization: `Bearer ${data.session?.access_token || ""}` };
}

async function apiError(res) {
  try { return (await res.json()).error || `Error ${res.status}`; } catch { return `Error ${res.status}`; }
}

/** Reads the sheet and returns { columns, questions } with problems marked per row. */
export async function readSheet(link) {
  const res = await fetch(`/api/sheet?url=${encodeURIComponent(link)}`, { headers: await authHeader() });
  if (!res.ok) throw new Error(await apiError(res));
  return toQuestions(parseCsv(await res.text()));
}

/** Shrinks big pictures to at most 1600 px wide/tall (JPEG), so 500 phones load them quickly. */
async function shrink(blob) {
  if (blob.type === "image/gif") return blob;
  try {
    const bmp = await createImageBitmap(blob);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    if (scale === 1 && blob.size < 400 * 1024) return blob;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return await new Promise(ok => canvas.toBlob(b => ok(b || blob), "image/jpeg", 0.85));
  } catch {
    return blob;
  }
}

const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };

/** Copies one picture into storage; returns its public address. */
async function copyPicture(link, folder, n) {
  const res = await fetch(`/api/image?url=${encodeURIComponent(link)}`, { headers: await authHeader() });
  if (!res.ok) throw new Error(await apiError(res));
  const blob = await shrink(await res.blob());
  const path = `${folder}/${String(n).padStart(3, "0")}.${EXT[blob.type] || "jpg"}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: blob.type || "image/jpeg", upsert: true, cacheControl: "31536000" });
  if (error) throw error;
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

/**
 * Saves the good questions (those without problems). Pictures that can't be copied are left out,
 * and reported. onProgress({ done, total }) is called while pictures are copied.
 * Returns { id, pictureErrors: [{ row, error }] }.
 */
export async function saveImport({ id, title, description, sheetUrl, questions, userId, onProgress }) {
  const good = questions.filter(q => q.problems.length === 0);
  const folder = `${userId}/${crypto.randomUUID()}`;
  const withPic = good.filter(q => q.picture);
  const pictureErrors = [];
  let done = 0;
  onProgress?.({ done, total: withPic.length });
  const urls = new Map();
  // Three at a time: quick, without flooding Google.
  const queue = [...withPic];
  async function worker() {
    while (queue.length) {
      const q = queue.shift();
      try { urls.set(q, await copyPicture(q.picture, folder, q.row)); }
      catch (e) { pictureErrors.push({ row: q.row, error: e.message || String(e) }); }
      done += 1; onProgress?.({ done, total: withPic.length });
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  const payload = good.map(q => ({
    row: q.row,
    question: q.question, correct: q.correct, wrong: q.wrong,
    image_url: urls.get(q) || null, explanation: q.explanation || null,
  }));
  const newId = await saveCustomQuiz(id || null, title, description, sheetUrl, payload);
  return { id: newId, pictureErrors };
}

export function hostLink(id) {
  return `${window.location.origin}/#/launch/c-${id}`;
}
