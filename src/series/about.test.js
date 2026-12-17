import { describe, it, expect } from "vitest";
import { parseAbout, splitLinks } from "./about";

describe("About page text", () => {
  it("reads headings, paragraphs and bullets", () => {
    const b = parseAbout("## Title\nLine one\nline two\n\n- a\n- b\n\nEnd");
    expect(b).toEqual([
      { type: "h", text: "Title" },
      { type: "p", text: "Line one line two" },
      { type: "ul", items: ["a", "b"] },
      { type: "p", text: "End" },
    ]);
  });
  it("copes with empty text", () => { expect(parseAbout("")).toEqual([]); });
  it("shows [label](link) as the label and bare addresses without https://", () => {
    const wa = "https://wa.me/917483128082?text=I%20would%20like%20to%20buy";
    expect(splitLinks(`Buy: [Buy the book on WhatsApp](${wa}) today`)).toEqual([
      { text: "Buy: " }, { text: "Buy the book on WhatsApp", href: wa }, { text: " today" },
    ]);
    expect(splitLinks("More: https://indiyatra.in")).toEqual([{ text: "More: " }, { text: "indiyatra.in", href: "https://indiyatra.in" }]);
    expect(splitLinks("[x](javascript:alert(1))")).toEqual([{ text: "[x](javascript:alert(1))" }]);
    expect(splitLinks("plain")).toEqual([{ text: "plain" }]);
    expect(splitLinks("")).toEqual([]);
  });
});
