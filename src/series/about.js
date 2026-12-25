// src/series/about.js — turns the About page text into blocks (pure, unit-tested).

// A line that is only a picture: ![description](https://…) — or, to make the picture a link,
// [![description](https://…)](https://…). Only https pictures and http(s) links are accepted.
const IMG_RE = /^!\[([^\]\n]*)\]\((https:\/\/[^\s)]+)\)$/;
const LINKED_IMG_RE = /^\[!\[([^\]\n]*)\]\((https:\/\/[^\s)]+)\)\]\((https?:\/\/[^\s)]+)\)$/;
export function parseImageLine(line) {
  let m = LINKED_IMG_RE.exec(line);
  if (m) return { alt: m[1].trim(), src: m[2], href: m[3] };
  m = IMG_RE.exec(line);
  return m ? { alt: m[1].trim(), src: m[2], href: "" } : null;
}

/** Text → blocks: [{ type: "h"|"p"|"ul"|"img", text|items|alt,src,href }]. */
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
    const img = parseImageLine(line);
    if (img) { flushPara(); flushList(); blocks.push({ type: "img", ...img }); continue; }
    if (/^[-•]\s+/.test(line)) { flushPara(); (list ||= []).push(line.replace(/^[-•]\s+/, "")); continue; }
    flushList(); para.push(line);
  }
  flushPara(); flushList();
  return blocks;
}

/** The part of the About text under the heading that names the book ("## The book"), without the heading; [] if none. */
export function bookBlocks(src) {
  const all = parseAbout(src);
  const start = all.findIndex((b) => b.type === "h" && /\bbook\b/i.test(b.text));
  if (start < 0) return [];
  const rest = all.slice(start + 1);
  const end = rest.findIndex((b) => b.type === "h");
  return end < 0 ? rest : rest.slice(0, end);
}

/** Team text ("## Name", then the profile) → [{ name, profile: [paragraphs] }], alphabetical by name (titles such as
    Dr or Smt don't count). A name without a profile is kept. */
const TITLE_RE = /^((dr|prof|shri|sri|smt|mr|mrs|ms)\.?\s+)+/i;
export function parseTeam(src) {
  const team = [];
  for (const b of parseAbout(src)) {
    if (b.type === "h") { if (b.text) team.push({ name: b.text, profile: [] }); }
    else if (team.length && b.type !== "img") team.at(-1).profile.push(...(b.items || [b.text]));
  }
  const key = (m) => m.name.replace(TITLE_RE, "");
  return team.sort((a, b) => key(a).localeCompare(key(b), "en", { sensitivity: "base" }));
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
