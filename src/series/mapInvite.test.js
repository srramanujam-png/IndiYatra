import { describe, it, expect } from "vitest";
import { inviteCount, inviteDay, inviteSeen, markInviteSeen, rememberGoToMap, takeGoToMap } from "./mapInvite";

const now = Date.parse("2026-12-22T02:00:00Z");
const day = (n, done) => ({ day: n, lessonId: `l${n}`, quizId: `MB-0${n}`, snippetCount: 0,
  releaseAt: `2026-12-${19 + n}T00:30:00Z`, quizDoneAt: done ? "2026-12-22T01:00:00Z" : null });
const days = (...done) => [1, 2, 3, 4].map((n) => day(n, done.includes(n)));
const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const broken = { getItem() { throw new Error("no"); }, setItem() { throw new Error("no"); }, removeItem() { throw new Error("no"); } };

describe("map invitation", () => {
  const base = { isGuest: true, now, page: "today" };
  it("only for guests who finished at least two quizzes", () => {
    expect(inviteCount({ ...base, days: days(1, 2, 3) })).toBe(3);
    expect(inviteCount({ ...base, days: days(2, 3) })).toBe(2);
    expect(inviteCount({ ...base, days: days(3) })).toBe(0);
    expect(inviteCount({ ...base, isGuest: false, days: days(1, 2, 3) })).toBe(0);
    expect(inviteCount({ ...base, days: [] })).toBe(0);
  });
  it("never before the day's quiz has been taken", () => {
    expect(inviteCount({ ...base, days: days(1, 2) })).toBe(0);
    expect(inviteCount({ ...base, page: "journey", days: days(1, 2) })).toBe(0);
  });
  it("during a quiz only once the score is on screen", () => {
    expect(inviteCount({ ...base, page: "quiz", days: days(1, 2) })).toBe(0);
    expect(inviteCount({ ...base, page: "quiz", scoreShown: true, days: days(1, 2) })).toBe(2);
  });
  it("not on other pages", () => expect(inviteCount({ ...base, page: "me", days: days(1, 2, 3) })).toBe(0));
  it("once per quiz day", () => {
    const s = store(), d = inviteDay(days(1), now);
    expect(d).toBe("3");
    expect(inviteSeen(s, d)).toBe(false);
    markInviteSeen(s, d);
    expect(inviteSeen(s, d)).toBe(true);
    expect(inviteSeen(s, "4")).toBe(false);
  });
  it("opens the map after signing in, once, and not hours later", () => {
    const s = store();
    expect(takeGoToMap(s, 1000)).toBe(false);
    rememberGoToMap(s, 1000);
    expect(takeGoToMap(s, 2000)).toBe(true);
    expect(takeGoToMap(s, 2000)).toBe(false);
    rememberGoToMap(s, 1000);
    expect(takeGoToMap(s, 1000 + 31 * 60 * 1000)).toBe(false);
  });
  it("a phone that refuses storage does not break anything", () => {
    markInviteSeen(broken, "3"); rememberGoToMap(broken);
    expect(inviteSeen(broken, "3")).toBe(false);
    expect(takeGoToMap(broken)).toBe(false);
  });
});
