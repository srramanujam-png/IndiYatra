import { describe, it, expect } from "vitest";
import { enduranceUpToDate, meStats, allTried, journeyStats, journeyTone, withLocalProgress, todayDay, nextLockedDay, dayState, todayStep, streak, doneCount, missedDays, formatCountdown, minutesFor, isQuizOnly, allQuizOnly, canOpenDay, nextQuizDay } from "./schedule";

const NOW = Date.parse("2026-12-07T10:00:00Z");
const DAY = 86400000;
// 18 days, day 1 opened 6 days ago → days 1..7 are open, 8..18 locked
const mk = (n, extra = {}) => ({ day: n, lessonId: `L${n}`, quizId: `Q${n}`, quizPublished: true, releaseAt: new Date(NOW - (7 - n) * DAY + 60000 * (n === 7 ? -1 : 0)).toISOString(), ...extra });
const course = (done = []) => Array.from({ length: 18 }, (_, i) => mk(i + 1, done.includes(i + 1) ? { lessonDone: true, quizDoneAt: "2026-12-01T00:00:00Z" } : {}));

describe("series schedule", () => {
  it("today is the latest open day; the next locked day follows it", () => {
    const days = course();
    expect(todayDay(days, NOW).day).toBe(7);
    expect(nextLockedDay(days, NOW).day).toBe(8);
    expect(todayDay(days, NOW - 30 * DAY)).toBe(null);           // before the course starts
    expect(nextLockedDay(days, NOW + 30 * DAY)).toBe(null);      // after the last day
  });

  it("after a quiz: the next open one not done, else the oldest missed, else none", () => {
    expect(nextQuizDay(course([1]), NOW, "Q1").day).toBe(2);
    expect(nextQuizDay(course([2, 3]), NOW, "Q1").day).toBe(4);      // skips the ones already done
    expect(nextQuizDay(course([]), NOW, "Q7").day).toBe(1);          // started with today's: back to the first
    expect(nextQuizDay(course([1, 2, 3, 4, 5, 6]), NOW, "Q7")).toBe(null);   // up to date; day 8 is locked
    expect(nextQuizDay(course([]), NOW, "other").day).toBe(1);
  });

  it("labels each day done / today / missed / locked", () => {
    const days = course([1, 2, 3, 5, 6]);
    const t = todayDay(days, NOW);
    expect(days.slice(0, 9).map((d) => dayState(d, t, NOW))).toEqual(["done", "done", "done", "missed", "done", "done", "today", "locked", "locked"]);
    expect(missedDays(days, NOW).map((d) => d.day)).toEqual([4]);
    expect(doneCount(days)).toBe(5);
  });

  it("a day is done when its quiz is submitted; without a quiz, when the lesson is complete", () => {
    const t = mk(7);
    expect(dayState({ ...mk(7), lessonDone: true }, t, NOW)).toBe("today");
    expect(dayState({ ...mk(7), lessonDone: true, quizDoneAt: "x" }, t, NOW)).toBe("done");
    expect(dayState({ ...mk(7), quizId: null, lessonDone: true }, t, NOW)).toBe("done");
    expect(dayState({ ...mk(7), quizPublished: false, lessonDone: true }, t, NOW)).toBe("done");
  });

  it("today's card moves start → continue → quiz → done", () => {
    expect(todayStep(mk(7))).toBe("start");
    expect(todayStep({ ...mk(7), snippetIndex: 4 })).toBe("continue");
    expect(todayStep({ ...mk(7), lessonDone: true })).toBe("quiz");
    expect(todayStep({ ...mk(7), lessonDone: true, quizDoneAt: "x" })).toBe("done");
    expect(todayStep(null)).toBe(null);
  });

  it("streak: today not done yet does not break it; a missed day does until it is caught up", () => {
    expect(streak(course([1, 2, 3, 4, 5, 6]), NOW)).toBe(6);         // today still open
    expect(streak(course([1, 2, 3, 4, 5, 6, 7]), NOW)).toBe(7);
    expect(streak(course([1, 2, 3, 5, 6]), NOW)).toBe(2);            // day 4 missed
    expect(streak(course([1, 2, 3, 4, 5, 6]), NOW)).toBe(6);         // …caught up: the runs join again
    expect(streak(course([1, 2, 3, 4, 5]), NOW)).toBe(0);            // yesterday (6) missed
    expect(streak(course([]), NOW - 30 * DAY)).toBe(0);
  });

  it("guests: local completions and positions count", () => {
    const days = withLocalProgress(course(), new Set(["L7"]), new Map([["L6", 3]]));
    expect(days[6].lessonDone).toBe(true);
    expect(days[5].snippetIndex).toBe(3);
    expect(withLocalProgress([{ lessonId: "x", snippetIndex: 5 }], null, null)[0].snippetIndex).toBe(5);
  });

  it("countdowns and reading time", () => {
    expect(formatCountdown(NOW + 30000, NOW)).toEqual({ key: "lessThanMinute" });
    expect(formatCountdown(NOW + 45 * 60000, NOW)).toEqual({ key: "minutes", vars: { m: 45 } });
    expect(formatCountdown(NOW + (14 * 60 + 5) * 60000, NOW)).toEqual({ key: "hoursMinutes", vars: { h: 14, m: 5 } });
    expect(formatCountdown(NOW + 5 * DAY, NOW)).toEqual({ key: "days", vars: { n: 5 } });
    expect(formatCountdown(NOW - 1000, NOW)).toEqual({ key: "lessThanMinute" });
    expect(minutesFor(14)).toBe(9);
    expect(minutesFor(0)).toBe(1);
  });
});

describe("quiz-only course (a day with a quiz and no snippets)", () => {
  const q = (n, extra = {}) => mk(n, { snippetCount: 0, ...extra });
  const quizCourse = (done = []) => Array.from({ length: 18 }, (_, i) => q(i + 1, done.includes(i + 1) ? { quizDoneAt: "2026-12-01T00:00:00Z" } : {}));

  it("recognises quiz-only days and courses", () => {
    expect(isQuizOnly(q(1))).toBe(true);
    expect(isQuizOnly(mk(1, { snippetCount: 14 }))).toBe(false);          // a normal lesson day
    expect(isQuizOnly({ day: 1, snippetCount: 0 })).toBe(false);           // no quiz at all
    expect(isQuizOnly(q(1, { quizPublished: false }))).toBe(false);       // unpublished quiz
    expect(allQuizOnly(quizCourse())).toBe(true);
    expect(allQuizOnly([q(1), mk(2, { snippetCount: 14 })])).toBe(false);
    expect(allQuizOnly([])).toBe(false);
  });

  it("today's step is the quiz straight away, then done once it is submitted", () => {
    expect(todayStep(q(7))).toBe("quiz");
    expect(todayStep(q(7, { snippetIndex: 3 }))).toBe("quiz");
    expect(todayStep(q(7, { quizDoneAt: "x" }))).toBe("done");
    expect(todayStep(mk(7, { snippetCount: 14 }))).toBe("start");          // lesson days unchanged
  });

  it("days, streak and catch-up work on quizzes alone", () => {
    const days = quizCourse([1, 2, 3, 5, 6]);
    expect(doneCount(days)).toBe(5);
    expect(missedDays(days, NOW).map((d) => d.day)).toEqual([4]);
    expect(streak(days, NOW)).toBe(2);                                     // 5, 6 done; today (7) still open
    expect(streak(quizCourse([1, 2, 3, 4, 5, 6, 7]), NOW)).toBe(7);
  });
});

describe("staff preview", () => {
  it("staff may open a day before it opens; learners may not", () => {
    const locked = mk(12);                                  // day 12 opens after NOW
    expect(canOpenDay(locked, NOW, false)).toBe(false);
    expect(canOpenDay(locked, NOW)).toBe(false);
    expect(canOpenDay(locked, NOW, true)).toBe(true);
    expect(canOpenDay(mk(3), NOW, false)).toBe(true);        // an open day is open to everyone
  });
});

describe("journey stats", () => {
  const NOW2 = Date.parse("2026-12-22T10:00:00Z");
  const ds = [
    { day: 1, quizId: "q1", releaseAt: "2026-12-20T00:30:00Z", quizDoneAt: "x" },
    { day: 2, quizId: "q2", releaseAt: "2026-12-21T00:30:00Z" },
    { day: 3, quizId: "q3", releaseAt: "2026-12-22T00:30:00Z" },
    { day: 4, quizId: "q4", releaseAt: "2026-12-23T00:30:00Z" },
  ];
  const prog = { quizzes: [
    { quizId: "q1", total: 10, answered: 10, correct: 8 },
    { quizId: "q2", total: 10, answered: 5, correct: 3 },
    { quizId: "q3", total: 10, answered: 0, correct: 0 },
    { quizId: "q4", total: 10, answered: 0, correct: 0 },
  ] };
  it("counts % right of tried and untried questions in opened quizzes", () => {
    const s = journeyStats(ds, prog, NOW2);
    expect(s.pct).toBe(73);          // 11 of 15
    expect(s.untried).toBe(15);      // q2: 5 + q3: 10; q4 not open yet
    expect(s.total).toBe(4);
  });
  it("has no numbers without a session or before anything is tried", () => {
    expect(journeyStats(ds, null, NOW2)).toMatchObject({ pct: null, untried: null });
    expect(journeyStats(ds, { quizzes: [] }, NOW2).pct).toBe(null);
  });
  it("colours days by tried / open / locked", () => {
    expect(ds.map((d) => journeyTone(d, prog, NOW2))).toEqual(["tried", "tried", "open", "locked"]);
  });
  it("a quiz tried before it opens (staff preview) is still tried", () => {
    const early = Date.parse("2026-12-11T03:00:00Z");
    expect(ds.map((d) => journeyTone(d, prog, early))).toEqual(["tried", "tried", "locked", "locked"]);
  });
});

describe("journey tick", () => {
  it("only when every question was tried", () => {
    const prog = { quizzes: [{ quizId: "a", total: 10, answered: 10 }, { quizId: "b", total: 10, answered: 7 }] };
    expect(allTried({ quizId: "a" }, prog)).toBe(true);
    expect(allTried({ quizId: "b", quizDoneAt: "x" }, prog)).toBe(false);
    expect(allTried({ quizId: "c", quizDoneAt: "x" }, null)).toBe(true);
  });
});

describe("me stats", () => {
  const NOW3 = Date.parse("2026-12-23T10:00:00Z");
  const ds = [1, 2, 3, 4, 5].map((n) => ({ day: n, quizId: "q" + n, releaseAt: `2026-12-${19 + n}T00:30:00Z` }));
  const prog = { quizzes: [
    { quizId: "q1", total: 10, answered: 10, correct: 7 },
    { quizId: "q2", total: 10, answered: 0, correct: 0 },
    { quizId: "q3", total: 12, answered: 4, correct: 4 },
    { quizId: "q4", total: 10, answered: 0, correct: 0 },
    { quizId: "q5", total: 10, answered: 2, correct: 1 },   // not open yet, but previewed by staff
  ] };
  it("counts opened or tried quizzes, questions and % right", () => {
    const s = meStats(ds, prog, NOW3);
    expect(s).toMatchObject({ taken: 3, released: 5, tried: 16, total: 52, pct: 75 });
    expect(s.untried.map((d) => d.day)).toEqual([2, 4]);
  });
});

describe("endurance up to date", () => {
  const mk = (n, done) => ({ day: n, quizId: "q" + n, releaseAt: `2026-12-${19 + n}T00:30:00Z`, quizDoneAt: done ? "x" : null });
  const at = (iso) => Date.parse(iso);
  it("needs four released quizzes, all finished", () => {
    const ds = [mk(1, true), mk(2, true), mk(3, true), mk(4, true), mk(5, false)];
    expect(enduranceUpToDate(ds, at("2026-12-23T10:00:00Z"))).toBe(true);    // 4 released, all done
    expect(enduranceUpToDate(ds, at("2026-12-24T10:00:00Z"))).toBe(false);   // quiz 5 opened, not done
    expect(enduranceUpToDate(ds, at("2026-12-22T10:00:00Z"))).toBe(false);   // only 3 released
  });
});
