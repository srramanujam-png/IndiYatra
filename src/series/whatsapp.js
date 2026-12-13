// src/series/whatsapp.js — WhatsApp links for the series.
// Lucky book draw: a finished quiz (fully or partly) shows a button that opens WhatsApp with a typed message
// to IndiYatra's number. The quiz number goes at the end so each entry shows which day's quiz was played.

export const LUCKY_DRAW_NUMBER = "919867508821";   // +91 98675 08821, country code first, no + or spaces

/** wa.me link that opens a chat with `number` and `text` already typed. */
export function whatsappMessageUrl(number, text) {
  const digits = String(number || "").replace(/\D/g, "");
  if (!digits) return "";
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

/** The lucky-draw message, with " (Quiz n)" added when the quiz's day number is known. */
export function luckyDrawText(base, quizNumber) {
  const n = Number(quizNumber);
  return Number.isInteger(n) && n > 0 ? `${base} (Quiz ${n})` : base;
}
