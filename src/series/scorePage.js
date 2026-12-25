// src/series/scorePage.js — small rules of the score and answers page (pure, unit-tested).
import { t, formatDay, formatTime } from "./strings";

/** Question numbers (from 0) in the order shown: { again: wrong or skipped, right }. */
export function answerOrder(answers) {
  const again = [], right = [];
  (answers || []).forEach((a, i) => (a?.is_correct === true ? right : again).push(i));
  return { again, right };
}

/** "You're up to date! Quiz 7 opens Sat, 26 Dec, 6:00 am", or "" when no quiz is still to open. */
export function isUpToDateText(settings, day) {
  if (!day?.releaseAt) return "";
  return t(settings, "scoreUpToDate", { n: day.day, date: formatDay(day.releaseAt, settings), time: formatTime(day.releaseAt, settings) });
}
