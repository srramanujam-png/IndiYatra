import { describe, it, expect } from "vitest";
import { seriesScoreShareText, quizShareLink } from "./shareLink";

describe("quizShareLink", () => {
  const site = "https://path.indiyatra.in";
  it("sends a series day to its share page", () => {
    expect(quizShareLink("MB-01", site)).toBe("https://path.indiyatra.in/mahabharata/01/");
    expect(quizShareLink("MB-18", site)).toBe("https://path.indiyatra.in/mahabharata/18/");
  });
  it("links other quizzes straight into the app", () => {
    expect(quizShareLink("Q 7", site)).toBe("https://path.indiyatra.in/#/quiz/Q%207");
    expect(quizShareLink(42, site)).toBe("https://path.indiyatra.in/#/quiz/42");
  });
  it("gives the site itself when there is no quiz", () => {
    expect(quizShareLink(null, site)).toBe(site);
    expect(quizShareLink("", site)).toBe(site);
  });
  it("never uses indiyatra.in and tolerates a trailing slash or no origin", () => {
    expect(quizShareLink("MB-03", "https://path.indiyatra.in/")).toBe("https://path.indiyatra.in/mahabharata/03/");
    expect(quizShareLink("MB-03", "")).toBe("https://path.indiyatra.in/mahabharata/03/");
  });
  it("does not treat lookalike ids as series days", () => {
    expect(quizShareLink("MB-1", site)).toBe("https://path.indiyatra.in/#/quiz/MB-1");
    expect(quizShareLink("XMB-01", site)).toBe("https://path.indiyatra.in/#/quiz/XMB-01");
  });
});

describe("seriesScoreShareText", () => {
  const url = "https://path.indiyatra.in/mahabharata/03/";
  it("puts the score and the day's link in the message", () => {
    expect(seriesScoreShareText("MB-03", 9, 13, url)).toBe(
      "I got 9/13 in IndiYatra's Mahabharata Quiz Series. It is an 18 part daily quiz series and is awesome. You can also try these at https://path.indiyatra.in/mahabharata/03/");
    expect(seriesScoreShareText("MB-03", 0, 13, url)).toMatch(/^I got 0\/13 /);
  });
  it("none for other quizzes or without a score", () => {
    expect(seriesScoreShareText("Q-7", 9, 13, url)).toBeNull();
    expect(seriesScoreShareText("MB-03", 9, 0, url)).toBeNull();
    expect(seriesScoreShareText("MB-03", undefined, 13, url)).toBeNull();
  });
});
