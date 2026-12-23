import { describe, it, expect } from "vitest";
import { t, STRINGS } from "./strings";

describe("series strings", () => {
  it("uses the learner's language, by the three-letter codes in the languages table", () => {
    expect(t({ languageCode: "ben" }, "introQuestions", { n: 15 })).toBe("15টি প্রশ্ন");
    expect(t({ languageCode: "hin" }, "introStart")).toBe("क्विज़ शुरू करें");
  });
  it("falls back to English for a missing language or key", () => {
    expect(t({ languageCode: "tel" }, "introStart")).toBe("Start quiz");
    expect(t({ languageCode: "ben" }, "tabToday")).toBe("Today");
    expect(t(undefined, "introStart")).toBe("Start quiz");
  });
  it("has no key that English lacks", () => {
    for (const block of Object.values(STRINGS)) for (const k of Object.keys(block)) expect(STRINGS.en).toHaveProperty(k);
  });
});
