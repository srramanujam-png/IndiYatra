// src/series/about.js — turns the About page text into blocks (pure, unit-tested).

/** Text → blocks: [{ type: "h"|"p"|"ul", text|items }]. */
export function parseAbout(src) {
  const blocks = [];
  let para = [];
  let list = null;
  const flushPara = () => { if (para.length) { blocks.push({ type: "p", text: para.join(" ") }); para = []; } };
  const flushList = () => { if (list) { blocks.push({ type: "ul", items: list }); list = null; } };
  for (const raw of String(src || "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) { flushPara(); flushList(); continue; }
    if (line.startsWith("## ")) { flushPara(); flushList(); blocks.push({ type: "h", text: line.slice(3).trim() }); continue; }
    if (/^[-•]\s+/.test(line)) { flushPara(); (list ||= []).push(line.replace(/^[-•]\s+/, "")); continue; }
    flushList(); para.push(line);
  }
  flushPara(); flushList();
  return blocks;
}

