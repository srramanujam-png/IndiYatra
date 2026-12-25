// src/series/schedule.js — pure day / streak logic for the one-course series.
//
// Input: the `days` array from get_course_schedule (one entry per lesson, in course order) plus
// local progress the app already keeps for guests (completedLessons, lessonProgress).
// Decisions (Gopal, 25 Nov 2026):
//   • lessons open on the same date for everyone (release_at, set by schedule_course_daily)
//   • flat list of days, no week grouping
//   • a missed day can be caught up, and catching up keeps the streak going
// A day is DONE when its quiz has been submitted (the quiz opens after the lesson). A lesson with no
// quiz is done when the lesson is completed.

/** Merge server progress with what the app knows locally (guests keep progress only in memory). */
export function withLocalProgress(days, completedLessons, lessonProgress) {
  return (days || []).map((d) => {
    const localDone = !!completedLessons?.has?.(d.lessonId);
    const localIdx = lessonProgress?.get?.(d.lessonId);
    return {
      ...d,
      lessonDone: !!d.lessonDone || localDone,
      snippetIndex: Number.isInteger(localIdx) ? localIdx : (d.snippetIndex ?? null),
    };
  });
}

export const isReleased = (day, nowMs) => !day.releaseAt || Date.parse(day.releaseAt) <= nowMs;
/** Editorial staff (Admin / Creator) may open a day before it opens, to preview it. The database allows it too. */
export const canOpenDay = (day, nowMs, isStaff = false) => !!isStaff || isReleased(day, nowMs);
export const hasQuiz = (day) => !!day.quizId && day.quizPublished !== false;
/** A day that is just a quiz: it has a quiz and no snippets to read first (the quiz-only series). */
export const isQuizOnly = (day) => hasQuiz(day) && day.snippetCount === 0;
/** True when every day of the course is quiz-only. */
export const allQuizOnly = (days) => !!days?.length && days.every(isQuizOnly);
export const isDone = (day) => (hasQuiz(day) ? !!day.quizDoneAt : !!day.lessonDone);

/** The latest released day ("today's lesson"), or null before day 1 opens. */
export function todayDay(days, nowMs) {
  let t = null;
  for (const d of days || []) if (isReleased(d, nowMs)) t = d;
  return t;
}

/** The first day that has not opened yet, or null when every day is open. */
export function nextLockedDay(days, nowMs) {
  return (days || []).find((d) => !isReleased(d, nowMs)) || null;
}

/** 'done' | 'today' | 'missed' | 'locked' — what the Journey list shows for one day. */
export function dayState(day, today, nowMs) {
  if (!isReleased(day, nowMs)) return "locked";
  if (isDone(day)) return "done";
  if (today && day.day === today.day) return "today";
  return "missed";
}

/** Where today's card stands: 'start' | 'continue' | 'quiz' | 'done'. */
export function todayStep(day) {
  if (!day) return null;
  if (isDone(day)) return "done";
  if (isQuizOnly(day)) return "quiz";          // nothing to read: straight to the quiz
  if (day.lessonDone) return hasQuiz(day) ? "quiz" : "done";
  if (Number.isInteger(day.snippetIndex) && day.snippetIndex > 0) return "continue";
  return "start";
}

/**
 * Streak with catch-up: the run of DONE days ending at today's day — or at yesterday's while today's is
 * still open. When does not matter, so catching up a missed day joins the runs on either side of it.
 */
export function streak(days, nowMs) {
  const open = (days || []).filter((d) => isReleased(d, nowMs));
  if (!open.length) return 0;
  let i = open.length - 1;
  if (!isDone(open[i])) i -= 1;           // today's lesson not done yet: the streak is not broken
  let n = 0;
  for (; i >= 0 && isDone(open[i]); i -= 1) n += 1;
  return n;
}

/** Days done / days in the course. */
export function doneCount(days) { return (days || []).filter(isDone).length; }

/** Released days before today's that are not done yet, oldest first. */
export function missedDays(days, nowMs) {
  const t = todayDay(days, nowMs);
  return (days || []).filter((d) => isReleased(d, nowMs) && !isDone(d) && t && d.day < t.day);
}

/** The quiz to offer after finishing `quizId`: the next open one not finished yet, else the oldest one missed; null when
 *  there is none. Only quizzes open to everyone (no staff previews). */
export function nextQuizDay(days, nowMs, quizId) {
  const list = days || [];
  const cur = list.find((d) => String(d.quizId) === String(quizId));
  const open = list.filter((d) => d !== cur && hasQuiz(d) && isReleased(d, nowMs) && !isDone(d));
  return (cur && open.find((d) => d.day > cur.day)) || open[0] || null;
}

/** "3 h 20 min", "45 min", "less than a minute" — time left until `targetMs`. */
export function formatCountdown(targetMs, nowMs) {
  const ms = Math.max(0, targetMs - nowMs);
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return { key: "lessThanMinute" };
  const h = Math.floor(mins / 60), m = mins % 60;
  if (h >= 48) return { key: "days", vars: { n: Math.round(h / 24) } };
  if (h === 0) return { key: "minutes", vars: { m } };
  return { key: "hoursMinutes", vars: { h, m } };
}

/** Rough minutes to read a day's snippets (about 40 seconds a snippet), at least 1. */
export const minutesFor = (snippetCount) => Math.max(1, Math.round(((snippetCount || 0) * 40) / 60));

/** Journey status line: quizzes done, % right of the questions tried, questions still untried in opened quizzes.
 *  `progress` is course_quiz_progress's result (null for visitors without a session); its per-quiz rows carry
 *  total / answered / correct. pct is null until something has been tried or when 'correct' isn't available. */
export function journeyStats(days, progress, nowMs) {
  const list = days || [];
  const byQuiz = new Map((progress?.quizzes || []).map((q) => [String(q.quizId), q]));
  let answered = 0, correct = 0, untried = 0, hasCorrect = false;
  for (const d of list) {
    const q = d.quizId != null ? byQuiz.get(String(d.quizId)) : null;
    if (!q) continue;
    answered += q.answered || 0;
    if (q.correct != null) { hasCorrect = true; correct += q.correct; }
    if (isReleased(d, nowMs)) untried += Math.max(0, (q.total || 0) - (q.answered || 0));
  }
  return {
    done: doneCount(list), total: list.length,
    pct: hasCorrect && answered > 0 ? Math.round((correct / answered) * 100) : null,
    untried: progress ? untried : null,
  };
}

/** A day's colour on Journey: 'tried' (any answer or done), 'open' (opened, untried) or 'locked'. */
export function journeyTone(day, progress, nowMs) {
  // Tried wins over the release date: staff who previewed a quiz before it opens see it as tried.
  const q = (progress?.quizzes || []).find((r) => String(r.quizId) === String(day.quizId));
  if (isDone(day) || (q?.answered || 0) > 0) return "tried";
  return isReleased(day, nowMs) ? "open" : "locked";
}

/** True when every question of the day's quiz has been answered (Journey's green tick). Without per-quiz
 *  numbers, falls back to "quiz finished". */
export function allTried(day, progress) {
  const q = (progress?.quizzes || []).find((r) => String(r.quizId) === String(day.quizId));
  if (q && q.total > 0) return (q.answered || 0) >= q.total;
  return !progress && isDone(day);
}

/** Me page numbers. A quiz counts once it has opened, or once the learner has tried it (staff previews).
 *  untried: opened quizzes with no answer yet, oldest first (the Me page shows the first three). */
export function meStats(days, progress, nowMs) {
  const byQuiz = new Map((progress?.quizzes || []).map((q) => [String(q.quizId), q]));
  let taken = 0, released = 0, tried = 0, total = 0, answered = 0, correct = 0, hasCorrect = false;
  const untried = [];
  for (const d of days || []) {
    if (d.quizId == null) continue;
    const q = byQuiz.get(String(d.quizId));
    const a = q?.answered || 0;
    const isTried = a > 0 || isDone(d);
    if (!isReleased(d, nowMs) && !isTried) continue;
    released += 1;
    if (isTried) taken += 1; else untried.push(d);
    tried += a; total += q?.total || 0; answered += a;
    if (q?.correct != null) { hasCorrect = true; correct += q.correct; }
  }
  untried.sort((x, y) => x.day - y.day);
  return { taken, released, tried, total, pct: hasCorrect && answered > 0 ? Math.round((correct / answered) * 100) : null, untried,
    upToDate: enduranceUpToDate(days, nowMs) };
}

/** Endurance is lit only while the learner is up to date: every released quiz finished, once at least 4 have
 *  been released (the same rule the database uses to award it the first time). */
export function enduranceUpToDate(days, nowMs) {
  const rel = (days || []).filter((d) => d.quizId != null && isReleased(d, nowMs));
  return rel.length >= 4 && rel.every(isDone);
}
