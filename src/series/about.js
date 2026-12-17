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


// Splits a line into text and links. "[label](https://…)" shows the label; a bare https://… shows the address
// without "https://". Only http(s) addresses become links, so "javascript:" and the like stay plain text.
const LINK_RE = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s)]+)/g;

export function splitLinks(text) {
  const parts = [];
  let last = 0;
  for (const m of String(text || "").matchAll(LINK_RE)) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index) });
    parts.push(m[2] ? { text: m[1].trim(), href: m[2] } : { text: m[3].replace(/^https?:\/\//, ""), href: m[3] });
    last = m.index + m[0].length;
  }
  if (last < String(text || "").length) parts.push({ text: text.slice(last) });
  return parts;
}
