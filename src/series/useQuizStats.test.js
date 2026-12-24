import { describe, it, expect, vi } from "vitest";
vi.mock("../lib/api/quiz", () => ({ getQuizStats: vi.fn() }));
import { averageOf } from "./useQuizStats";

describe("averageOf", () => {
  it("gives points with one decimal at most", () => {
    expect(averageOf({ avg: 0.7231 }, 13)).toBe("9.4");
    expect(averageOf({ avg: 0.5 }, 16)).toBe("8");
    expect(averageOf({ avg: 0 }, 13)).toBe("0");
  });
  it("is null when there is no average yet", () => {
    expect(averageOf(undefined, 13)).toBe(null);
    expect(averageOf({ n: 5 }, 13)).toBe(null);
    expect(averageOf({ avg: 0.5 }, undefined)).toBe(null);
  });
});
