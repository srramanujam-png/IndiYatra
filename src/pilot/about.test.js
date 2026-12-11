import { describe, it, expect } from "vitest";
import { parseAbout } from "./about";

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
});
