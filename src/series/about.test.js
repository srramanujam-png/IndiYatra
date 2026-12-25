import { describe, it, expect } from "vitest";
import { STRINGS } from "./strings";
import { bookBlocks, parseAbout, splitLinks, parseImageLine } from "./about";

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
  it("finds the book part for the Book tab, up to the next heading", () => {
    const src = "Intro\n\n## The book\nBased on it.\n[Buy](https://wa.me/1)\n\n## Sources\nMore";
    expect(bookBlocks(src)).toEqual([{ type: "p", text: "Based on it. [Buy](https://wa.me/1)" }]);
    expect(bookBlocks("## About\nText")).toEqual([]);
    expect(bookBlocks("")).toEqual([]);
    expect(bookBlocks(STRINGS.en.bookDraft).map((b) => b.type)).toEqual(["p", "img", "p"]);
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
  it("shows a line that is only ![description](https://…) as a picture, optionally as a link", () => {
    const cover = "https://pics.indiyatra.in/book.jpg", wa = "https://wa.me/917483128082";
    expect(parseAbout(`Intro\n![The book](${cover})\nAfter`)).toEqual([
      { type: "p", text: "Intro" }, { type: "img", alt: "The book", src: cover, href: "" }, { type: "p", text: "After" },
    ]);
    expect(parseImageLine(`[![Cover](${cover})](${wa})`)).toEqual({ alt: "Cover", src: cover, href: wa });
    expect(parseImageLine("![x](http://insecure.example/a.jpg)")).toBeNull();
    expect(parseImageLine("![x](javascript:alert(1))")).toBeNull();
    expect(parseImageLine(`See ![x](${cover})`)).toBeNull();
  });
});
