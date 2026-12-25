import { describe, it, expect } from "vitest";
import { answerOrder, isUpToDateText } from "./scorePage";

describe("score and answers page", () => {
  it("puts wrong and skipped answers first, in question order", () => {
    expect(answerOrder([{ is_correct: true }, { is_correct: false }, { is_correct: null }, { is_correct: true }])).toEqual({ again: [1, 2], right: [0, 3] });
    expect(answerOrder([])).toEqual({ again: [], right: [] });
    expect(answerOrder(undefined)).toEqual({ again: [], right: [] });
  });
  it("names the next quiz to open, or nothing after the last one", () => {
    expect(isUpToDateText({}, { day: 7, releaseAt: "2026-12-26T00:30:00Z" })).toMatch(/^You're up to date! Quiz 7 opens .*26 Dec/);
    expect(isUpToDateText({}, null)).toBe("");
  });
});
