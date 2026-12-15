import { describe, it, expect } from "vitest";
import { newSeriesBadges, isBadgePicture } from "./badgeAward";

const st = (earned) => ({ status: "ok", badges: ["BADGE_X", "BADGE_P02", "BADGE_S02", "BADGE_P05"].map((id) => ({ badgeId: id, name: id, earned: earned.includes(id) })) });

describe("newSeriesBadges", () => {
  it("finds a badge earned by this quiz", () => {
    expect(newSeriesBadges(st([]), st(["BADGE_P02"])).map((b) => b.badgeId)).toEqual(["BADGE_P02"]);
  });
  it("ignores badges held before and non-series badges", () => {
    expect(newSeriesBadges(st(["BADGE_P02"]), st(["BADGE_P02", "BADGE_X"]))).toEqual([]);
  });
  it("returns several in series order", () => {
    expect(newSeriesBadges(st(["BADGE_P02"]), st(["BADGE_P05", "BADGE_P02", "BADGE_S02"])).map((b) => b.badgeId)).toEqual(["BADGE_S02", "BADGE_P05"]);
  });
  it("is empty without both states", () => {
    expect(newSeriesBadges(null, st(["BADGE_P02"]))).toEqual([]);
    expect(newSeriesBadges(st([]), null)).toEqual([]);
  });
});

describe("isBadgePicture", () => {
  it("tells pictures from letters", () => {
    expect(isBadgePicture("/badges/gargi.webp")).toBe(true);
    expect(isBadgePicture("https://pics.indiyatra.in/x.jpg")).toBe(true);
    expect(isBadgePicture("G")).toBe(false);
    expect(isBadgePicture(null)).toBe(false);
  });
});
