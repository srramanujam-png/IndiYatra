// src/lib/map/drawMap.js
// Canvas renderer for the India progress map. One coordinate system everywhere: MAP UNITS
// (0..frame.W × 0..frame.H, 1000 wide). The same transform serves the pre-rendered plate, the
// dynamic layer, hit regions and labels, so nothing drifts on resize.
//
// quick view : plate <img> (terrain + 3-D mountains) + THIS canvas draws the live layers, bottom → top:
//                 land (cached, spreads south → north: the real landscape image when loaded, else turf green) ·
//                 cloud shadows (animated) · rivers (animated) · temples · plants (animated) · rudraksha mala (108 beads, framing the border)
// detail    : same live layers on top of the vector geography (lazy-loaded geo.json) with pan/zoom
import { growthCount, hash01, malaEarned } from "./mapMath";

export const SPRITE_UNITS = { seed: 9, grass: 21, plant: 52 };   // drawn width in map units (× rule scale for plants)

/** Prepare the canvas for a CSS size + devicePixelRatio; returns the CSS→canvas scale. */
export function sizeCanvas(canvas, cssW, cssH, dpr = 1) {
  const w = Math.max(1, Math.round(cssW * dpr)), h = Math.max(1, Math.round(cssH * dpr));
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  return dpr;
}

const TAU = Math.PI * 2;
const easeOutBack = (x) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3);

// ─── turf lawn ─────────────────────────────────────────────────────────────────────────────────────
// One uniform green that spreads south → north with progress. Built ONCE per (progress, size, unlocked features) into an
// offscreen canvas; the live loop only blits it. It leaves clear gaps around rivers and unlocked mountain ranges.
export const LAWN_GREEN = "#6BAE45";
const bladeTiles = new Map();
// Blade texture tile drawn at DEVICE resolution (s = canvas px per map unit) so the fine blades stay crisp instead of being up-scaled.
function blades(s = 1) {
  const key = Math.max(1, Math.min(4, Math.round(s * 2) / 2)), hit = bladeTiles.get(key); if (hit) return { tile: hit, s: key };
  const px = Math.round(72 * key);
  const t = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(px, px) : Object.assign(document.createElement("canvas"), { width: px, height: px });
  const x = t.getContext("2d"); x.scale(px / 72, px / 72);
  for (let i = 0; i < 520; i++) {                          // fine, single-hue blade flecks: texture without banding or patches
    x.strokeStyle = hash01(i, 5) > 0.5 ? "rgba(70,140,50,.34)" : "rgba(140,200,100,.34)"; x.lineWidth = 0.6;
    const bx = hash01(i, 11) * 72, by = hash01(i, 12) * 72, h = 2.5 + hash01(i, 13) * 3.5, lean = (hash01(i, 14) - 0.5) * 2;
    x.beginPath(); x.moveTo(bx, by); x.lineTo(bx + lean, by - h); x.stroke();
  }
  bladeTiles.set(key, t); return { tile: t, s: key };
}
const ringPath = (ctx, f, close) => { ctx.beginPath(); for (let i = 0; i < f.length; i += 2) (i ? ctx.lineTo(f[i], f[i + 1]) : ctx.moveTo(f[i], f[i + 1])); if (close) ctx.closePath(); };

/** Metaball-style edge: blur the blob coverage, then re-threshold its alpha so the lawn boundary is one smooth curve
 *  (no scalloped round lobes) while the interior stays fully opaque. `s` = canvas px per map unit. */
function smoothEdge(c, s) {
  const mk = (w, h) => (typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h }));
  const t = mk(c.width, c.height), tx = t.getContext("2d");
  if (!("filter" in tx)) return;                                  // very old browser: keep the feathered edge
  tx.filter = `blur(${(5 * s).toFixed(1)}px)`; tx.drawImage(c, 0, 0);
  const img = tx.getImageData(0, 0, t.width, t.height), d = img.data, lo = 0.42 * 255, hi = 0.58 * 255;
  for (let i = 3; i < d.length; i += 4) { const a = d[i]; d[i] = a <= lo ? 0 : a >= hi ? 255 : Math.round(((a - lo) / (hi - lo)) * 255); }
  tx.putImageData(img, 0, 0);
  const x = c.getContext("2d"); x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = "copy"; x.drawImage(t, 0, 0); x.restore();
}

/** `terrain` (optional) = { img, x, y, w, h }: a real landscape image of India already aligned to map units (see
 *  tools/map/terrain/README). When given, the growing area shows that image instead of the flat turf green. */
export function buildLawn({ growth, unit = 0.1, progress, indiaD, hotspots, unlocked, relief, W, H, widthPx, terrain = null, reliefImgs = null }) {
  const total = growth.length / 2, n = growthCount(progress, total);
  const c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(widthPx, Math.round((widthPx * H) / W)) : Object.assign(document.createElement("canvas"), { width: widthPx, height: Math.round((widthPx * H) / W) });
  const x = c.getContext("2d"); x.setTransform(widthPx / W, 0, 0, widthPx / W, 0, 0);
  if (n <= 0) return c;
  const R = 26;
  for (let i = 0; i < n; i++) {                            // soft blobs: interior saturates to a uniform colour, edge feathers
    const cx = growth[i * 2] * unit, cy = growth[i * 2 + 1] * unit;
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, R);
    g.addColorStop(0, LAWN_GREEN); g.addColorStop(0.8, LAWN_GREEN); g.addColorStop(1, "rgba(107,174,69,0)");
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, R, 0, TAU); x.fill();
  }
  smoothEdge(c, widthPx / W);
  if (terrain?.img) {                                       // real landscape: keep the footprint's alpha, take the colour from the image
    x.globalCompositeOperation = "source-in"; x.imageSmoothingQuality = "high"; x.drawImage(terrain.img, terrain.x, terrain.y, terrain.w, terrain.h);
    x.globalCompositeOperation = "source-atop"; x.fillStyle = "rgba(255,236,200,.06)"; x.fillRect(0, 0, W, H);   // a touch of warmth to sit on the cream map
  } else { x.globalCompositeOperation = "source-atop"; x.globalAlpha = 0.55; const bt = blades(widthPx / W), pat = x.createPattern(bt.tile, "repeat"); pat.setTransform(new DOMMatrix().scale(1 / bt.s)); x.fillStyle = pat; x.fillRect(0, 0, W, H); x.globalAlpha = 1; }
  if (indiaD) { x.globalCompositeOperation = "destination-in"; x.fillStyle = "#000"; x.fill(new Path2D(indiaD), "evenodd"); }
  if (terrain?.img) {
    // Real landscape: no clearings (no halos). Unlocked ranges are painted ON the landscape from their official relief tiles,
    // which are cut exactly to the official range outlines; rivers are drawn on top by drawRivers.
    x.globalCompositeOperation = "source-atop";
    for (const id of unlocked || []) {
      const r = relief?.[id], im = reliefImgs?.[id]; if (!r || !im) continue;
      x.drawImage(im, r.x, r.y, r.w, r.h);
    }
    x.globalCompositeOperation = "source-over"; c.terrain = true;
    return c;
  }
  x.globalCompositeOperation = "destination-out"; x.fillStyle = "#000"; x.strokeStyle = "#000"; x.lineCap = x.lineJoin = "round";
  for (const id of unlocked || []) {
    const h = hotspots?.[id]; if (!h?.parts) continue;
    if (h.type === "river") for (const [w, a] of [[17, 0.35], [11, 1]]) { x.lineWidth = w; x.globalAlpha = a; for (const f of h.parts) { ringPath(x, f, false); x.stroke(); } }
    else if (h.type === "mountain") {                       // clear the SAME (grown) footprint the relief tile was drawn on
      const g = relief?.[id]?.grow || 0;
      x.lineWidth = 7 + 2 * g; x.globalAlpha = 0.45; for (const f of h.parts) { ringPath(x, f, true); x.stroke(); }
      x.globalAlpha = 1; x.lineWidth = 1 + 2 * g; for (const f of h.parts) { ringPath(x, f, true); if (g) x.stroke(); x.fill(); }
    }
  }
  x.globalAlpha = 1; x.globalCompositeOperation = "source-over";
  return c;
}

// ─── cloud shadows drifting over the land (live layer, only where the landscape has grown) ─────────────
// A soft, tileable cloud-shadow texture is drawn once; each frame it slides slowly east-north-east and is cut to the
// grown area, like shadows of passing clouds seen from a plane. Two full-canvas blits per frame, nothing else.
let cloudTile = null, cloudScratch = null;
function clouds() {
  if (cloudTile) return cloudTile;
  const S = 512, c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(S, S) : Object.assign(document.createElement("canvas"), { width: S, height: S });
  const x = c.getContext("2d");
  for (let i = 0; i < 46; i++) {                              // overlapping soft puffs, wrapped so the tile repeats seamlessly
    const cx = hash01(i, 31) * S, cy = hash01(i, 32) * S, r = 26 + hash01(i, 33) * 70, a = 0.05 + hash01(i, 34) * 0.08;
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      const g = x.createRadialGradient(cx + ox, cy + oy, 0, cx + ox, cy + oy, r);
      g.addColorStop(0, `rgba(18,28,22,${a})`); g.addColorStop(1, "rgba(18,28,22,0)");
      x.fillStyle = g; x.fillRect(cx + ox - r, cy + oy - r, 2 * r, 2 * r);
    }
  }
  return (cloudTile = c);
}
export function drawCloudShadows(ctx, lawn, frame, { t = 0, alpha = 1 } = {}) {
  if (!lawn || alpha <= 0) return;
  const w = lawn.width, h = lawn.height;
  if (!cloudScratch || cloudScratch.width !== w || cloudScratch.height !== h) cloudScratch = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
  const sx = cloudScratch.getContext("2d"), tile = clouds(), size = w * 0.42;   // one tile ≈ 420 map units: big, slow clouds
  sx.globalCompositeOperation = "source-over"; sx.clearRect(0, 0, w, h);
  const ox = ((t * w * 0.011) % size) - size, oy = ((t * w * 0.004) % size) - size;
  for (let px = ox; px < w; px += size) for (let py = oy; py < h; py += size) sx.drawImage(tile, px, py, size, size);
  sx.globalCompositeOperation = "destination-in"; sx.drawImage(lawn, 0, 0);
  ctx.save(); ctx.globalAlpha = alpha; ctx.drawImage(cloudScratch, 0, 0, frame.W, frame.H); ctx.restore();
}

/** Intro animation: reveal the finished lawn with a growing mask so the green sweeps in from the south. The mask is the same growth
 *  points (south first) drawn incrementally, so the sweep front is exactly the front the lawn grows along. Cheap: no re-blur per frame. */
export function createLawnReveal({ lawn, growth, unit = 0.1, progress, W }) {
  const total = growth.length / 2, count = growthCount(progress, total);
  const mk = () => (typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(lawn.width, lawn.height) : Object.assign(document.createElement("canvas"), { width: lawn.width, height: lawn.height }));
  const mask = mk(), scratch = mk(), mx = mask.getContext("2d"), sx = scratch.getContext("2d"), sc = lawn.width / W;
  mx.setTransform(sc, 0, 0, sc, 0, 0);
  let drawn = 0;
  return {
    draw(ctx, frac, frame) {
      const f = Math.max(0, Math.min(1, frac));
      if (f >= 1) { ctx.drawImage(lawn, 0, 0, frame.W, frame.H); return; }
      const upto = Math.floor(count * f), R = 34;
      for (; drawn < upto; drawn++) {
        const cx = growth[drawn * 2] * unit, cy = growth[drawn * 2 + 1] * unit;
        const g = mx.createRadialGradient(cx, cy, 0, cx, cy, R);
        g.addColorStop(0, "#000"); g.addColorStop(0.6, "#000"); g.addColorStop(1, "rgba(0,0,0,0)");
        mx.fillStyle = g; mx.beginPath(); mx.arc(cx, cy, R, 0, TAU); mx.fill();
      }
      sx.globalCompositeOperation = "source-over"; sx.clearRect(0, 0, scratch.width, scratch.height); sx.drawImage(lawn, 0, 0);
      sx.globalCompositeOperation = "destination-in"; sx.drawImage(mask, 0, 0);
      ctx.drawImage(scratch, 0, 0, frame.W, frame.H);
    },
  };
}

// ─── rivers (bank + water + moving shimmer; optional draw-in from source to mouth) ───────────────────
const lenCache = new WeakMap();
function partLen(f) { let L = lenCache.get(f); if (L == null) { L = 0; for (let i = 2; i < f.length; i += 2) L += Math.hypot(f[i] - f[i - 2], f[i + 1] - f[i - 1]); lenCache.set(f, L); } return L; }
export function drawRivers(ctx, { hotspots, unlocked, t = 0, reveal = {}, k = 1, still = false, onTerrain = false }) {
  ctx.lineCap = ctx.lineJoin = "round";
  const s = 1 / Math.sqrt(k);
  for (const id of unlocked || []) {
    const h = hotspots?.[id]; if (!h || h.type !== "river" || !h.parts) continue;
    const p = reveal[id] == null ? 1 : reveal[id]; if (p <= 0) continue;
    const stroke = (w, style, dash, off) => {
      ctx.lineWidth = w * s; ctx.strokeStyle = style;
      for (const f of h.parts) {
        const L = partLen(f);
        ctx.setLineDash(dash ? dash : p < 1 ? [L * p, L + 1] : []); ctx.lineDashOffset = off || 0;
        ringPath(ctx, f, false); ctx.stroke();
      }
    };
    if (onTerrain) {                                         // on the landscape: a thin dark bank instead of a white halo
      stroke(4.6, "rgba(8,30,45,.55)"); stroke(2.8, "#4FA3E3");
      if (p >= 1 && !still) stroke(1.3, "rgba(225,244,255,.95)", [5 * s, 24 * s], -t * 22 * s);
    } else {
      stroke(6.5, "rgba(255,255,255,.75)"); stroke(2.6, "#2F7DBE");
      if (p >= 1 && !still) stroke(1.4, "rgba(214,238,252,.95)", [5 * s, 24 * s], -t * 22 * s);
    }   // shimmer travels downstream
    ctx.setLineDash([]);
  }
}

// ─── temples ─────────────────────────────────────────────────────────────────────────────────────────
export function drawTemples(ctx, { hotspots, unlocked, t = 0, k = 1, still = false, grow = 1 }) {
  const s = 1 / Math.sqrt(k); if (grow <= 0) return;
  for (const id of unlocked || []) {
    const h = hotspots?.[id]; if (!h || h.type !== "temple") continue;
    ctx.save(); ctx.translate(h.anchor[0], h.anchor[1]); const gs = grow >= 1 ? 1 : Math.max(0.001, easeOutBack(grow)); ctx.scale(1.5 * s * gs, 1.5 * s * gs);
    ctx.shadowColor = "rgba(255,142,0,.7)"; ctx.shadowBlur = still ? 8 : 8 + 5 * Math.sin(t * 2 + h.anchor[0]);
    ctx.beginPath(); ctx.moveTo(-6, 6); ctx.lineTo(6, 6); ctx.lineTo(6, 2); ctx.lineTo(4, 2); ctx.lineTo(0, -6); ctx.lineTo(-4, 2); ctx.lineTo(-6, 2); ctx.closePath();
    ctx.fillStyle = "#FF8E00"; ctx.fill(); ctx.shadowBlur = 0; ctx.lineWidth = 1.4; ctx.strokeStyle = "#fff"; ctx.stroke(); ctx.restore();
  }
}

// ─── plants: pale pad so they read on the lawn; pop-in when newly earned; gentle sway ────────────────
export function drawPlants(ctx, { atlas, sprites, plants, t = 0, born = {}, still = false }) {
  const cell = sprites.cell; let drawn = 0;
  for (const p of plants || []) {
    const at = sprites.keys[p.key]; if (!at) continue;
    let sc = 1;
    const b0 = born[`${p.key}:${p.n}`];
    if (b0 != null) { const a = (t - b0) / 0.7; if (a < 0) continue; sc = a >= 1 ? 1 : Math.max(0.001, easeOutBack(a)); }
    const size = SPRITE_UNITS.plant * p.scale * sc;
    ctx.fillStyle = "rgba(255,255,255,.42)"; ctx.beginPath(); ctx.ellipse(p.x, p.y - size * 0.02, size * 0.34, size * 0.13, 0, 0, TAU); ctx.fill();
    const lotus = p.key === "lotus";
    const sway = still || lotus ? 0 : Math.sin(t * 1.4 + p.n * 1.7) * 0.035;
    const bob = still || !lotus ? 0 : Math.sin(t * 1.6 + p.n) * 0.6;
    ctx.save(); ctx.translate(p.x, p.y + bob); if (sway) ctx.rotate(sway);
    if (hash01(p.n, 21) > 0.5) ctx.scale(-1, 1);
    ctx.drawImage(atlas, at[0], at[1], cell, cell, -size / 2, -size * 0.9, size, size); ctx.restore(); drawn++;
  }
  return drawn;
}

// ─── rudraksha mala on the boundary: earned (brown) beads only, growing Kashmir → clockwise to the exact progress % ─
export const MALA_BEAD_UNITS = 6.8;         // bead length in map units
const beadCache = new Map();
function beadSprite(earned) {
  const key = earned ? "on" : "off";
  if (beadCache.has(key)) return beadCache.get(key);
  const S = 40, c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(S, S) : Object.assign(document.createElement("canvas"), { width: S, height: S });
  const x = c.getContext("2d"), r = 14;
  const tone = earned ? ["#CDA67E", "#98724E", "#6C4A2F"] : ["#EFEFEC", "#D3D3CE", "#B6B6B1"];
  const shape = () => { x.beginPath(); for (let i = 0; i <= 30; i++) { const a = (i / 30) * TAU, rr = r * (1 + 0.09 * Math.sin(5 * a + 1.3)); const px = S / 2 + rr * Math.cos(a) * 1.12, py = S / 2 + rr * Math.sin(a) * 0.96; i ? x.lineTo(px, py) : x.moveTo(px, py); } x.closePath(); };
  const g = x.createRadialGradient(S / 2 - r * 0.3, S / 2 - r * 0.3, r * 0.1, S / 2, S / 2, r * 1.15);
  g.addColorStop(0, tone[0]); g.addColorStop(0.6, tone[1]); g.addColorStop(1, tone[2]);
  shape(); x.fillStyle = g; x.fill();
  x.save(); shape(); x.clip(); x.strokeStyle = earned ? "rgba(70,40,20,.55)" : "rgba(110,110,105,.4)"; x.lineWidth = 1;   // mukhi ridges, bead-end to bead-end
  for (let j = -1; j <= 1; j++) { x.beginPath(); x.moveTo(S / 2 - r * 1.2, S / 2 + j * r * 0.42); x.quadraticCurveTo(S / 2, S / 2 + j * r * 0.85, S / 2 + r * 1.2, S / 2 + j * r * 0.42); x.stroke(); }
  x.restore(); beadCache.set(key, c); return c;
}

export const MALA_BEADS = 108;               // a japa mala: 108 beads + the meru (guru) bead with its tassel
/** Rudraksha mala along the border, Kashmir → clockwise → Kashmir. Beads are spaced evenly along mala.string, so the count
 *  is free (108 by default). progress 0..100: bead b is earned when b+1 <= progress·n/100; the next bead fills partially.
 *  `bead` = photo sprite atlas (4 cells in a row, thread axis horizontal); falls back to the drawn bead when absent. */
// Bead centres: the border path is smoothed a little, then beads are placed by STRAIGHT-LINE spacing (not distance along the
// path), so they sit evenly instead of bunching where the border zig-zags (Gujarat, Bengal, the North-East). Cached per count.
const malaCache = new WeakMap();
function malaLayout(mala, unit, n) {
  let byN = malaCache.get(mala); if (!byN) { byN = new Map(); malaCache.set(mala, byN); }
  if (byN.has(n)) return byN.get(n);
  // mala.frame: a path just outside the official border, so the mala frames the land
  const sp = mala.frame, raw = []; for (let i = 0; i < sp.length; i += 2) raw.push([sp[i] * unit, sp[i + 1] * unit]);
  if (raw.length > 2 && raw[0][0] === raw[raw.length - 1][0] && raw[0][1] === raw[raw.length - 1][1]) raw.pop();
  const R = raw.length, w = 3, pts = raw.map((_, i) => { let x = 0, y = 0; for (let j = -w; j <= w; j++) { const q = raw[(i + j + R) % R]; x += q[0]; y += q[1]; } return [x / (2 * w + 1), y / (2 * w + 1)]; });
  pts.push(pts[0]);
  const dense = []; for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], m = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.5)); for (let j = 0; j < m; j++) dense.push([x0 + (x1 - x0) * (j / m), y0 + (y1 - y0) * (j / m)]); }
  const place = (step) => { const out = [dense[0]]; let last = dense[0]; for (const q of dense) if (Math.hypot(q[0] - last[0], q[1] - last[1]) >= step) { out.push(q); last = q; } return out; };
  let lo = 1, hi = 200;                                            // largest spacing that fits n beads + the meru, with a gap before the meru
  for (let it = 0; it < 40; it++) { const mid = (lo + hi) / 2; if (place(mid).length >= n + 2) lo = mid; else hi = mid; }
  const best = { step: lo, pos: place(lo).slice(0, n + 1) };
  const P = best.pos, out = P.map((q, i) => { const a = P[(i - 1 + P.length) % P.length], c = P[(i + 1) % P.length]; return [q[0], q[1], Math.atan2(c[1] - a[1], c[0] - a[0])]; });
  let cx = 0, cy = 0; for (const q of pts) { cx += q[0]; cy += q[1]; } cx /= pts.length; cy /= pts.length;
  const L = { step: best.step, beads: out, centre: [cx, cy] }; byN.set(n, L); return L;
}
export function drawMala(ctx, { mala, unit = 0.1, progress, k = 1, count = MALA_BEADS, bead = null }) {
  if (!mala?.frame?.length) return 0;                                // only the outer path (outside the official border); no fallback
  const n = count, earned = malaEarned(progress, n), s = 1 / Math.sqrt(k);
  if (earned <= 0) return 0;
  const { step, beads, centre } = malaLayout(mala, unit, n);
  const D = Math.min(step * 0.62, 30) * Math.min(1, 0.55 + 0.45 * s), M = D * 1.35;   // beads ~⅔ of the spacing: the thread shows between them
  // thread (red cotton) under the beads: meru → … → the bead being earned
  const lastB = Math.min(n, Math.ceil(earned));
  ctx.save(); ctx.lineCap = ctx.lineJoin = "round"; ctx.strokeStyle = "#B5574A"; ctx.lineWidth = Math.max(0.6, D * 0.07);
  ctx.beginPath(); ctx.moveTo(beads[0][0], beads[0][1]); for (let i = 1; i <= lastB; i++) ctx.lineTo(beads[i][0], beads[i][1]); ctx.stroke(); ctx.restore();
  const cell = bead ? bead.height : 0, fallback = beadSprite(true);
  const put = (cx, cy, ang, d, v, frac = 1) => {
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang);
    if (frac < 1) { ctx.beginPath(); ctx.rect(-d / 2, -d / 2, d * frac, d); ctx.clip(); }
    ctx.shadowColor = "rgba(60,40,20,.18)"; ctx.shadowBlur = d * 0.1; ctx.shadowOffsetY = d * 0.04;
    if (bead) ctx.drawImage(bead, (v % 4) * cell, 0, cell, cell, -d / 2, -d / 2, d, d); else ctx.drawImage(fallback, -d * 0.67, -d * 0.67, d * 1.35, d * 1.35);
    ctx.restore();
  };
  for (let b = 0; b < n; b++) {
    const f = Math.max(0, Math.min(1, earned - b)); if (f <= 0) break;
    const [x, y, a] = beads[b + 1]; put(x, y, a, D, (b * 7 + (b >> 2)) % 4, f);
  }
  // meru (guru) bead + tassel, pointing away from India
  const [mx, my, ma] = beads[0];
  let nx = -Math.sin(ma), ny = Math.cos(ma); if ((mx - centre[0]) * nx + (my - centre[1]) * ny < 0) { nx = -nx; ny = -ny; }
  ctx.save(); ctx.strokeStyle = "#B5574A"; ctx.lineCap = "round";
  const tx = mx + nx * M * 0.45, ty = my + ny * M * 0.45, tl = M * 1.0;
  ctx.lineWidth = Math.max(1, M * 0.18); ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx + nx * M * 0.3, ty + ny * M * 0.3); ctx.stroke();
  ctx.lineWidth = Math.max(0.45, M * 0.04);
  for (let i = -7; i <= 7; i++) { const r = i * 0.05, ex = nx * Math.cos(r) - ny * Math.sin(r), ey = nx * Math.sin(r) + ny * Math.cos(r);
    ctx.beginPath(); ctx.moveTo(tx + nx * M * 0.28, ty + ny * M * 0.28); ctx.lineTo(tx + ex * tl, ty + ey * tl); ctx.stroke(); }
  ctx.restore();
  put(mx, my, ma + Math.PI / 2, M, 0);
  return n;
}

/** Whole live layer in the right order. `lawn` is the cached offscreen canvas from buildLawn (or null). */
export function paintScene(ctx, { malaCount = MALA_BEADS, malaBead = null, lawn, lawnReveal, frame, hotspots, unlocked, sprites, plants, mala, unit, progress, t = 0, reveal = {}, born = {}, k = 1, still = false, intro = null }) {
  // `intro` (first sight / new milestone): { lawn: 0..1, temples: 0..1, mala: 0..1 } — each layer's own progress through its stage
  if (lawn) { if (intro && lawnReveal) lawnReveal.draw(ctx, intro.lawn, frame); else ctx.drawImage(lawn, 0, 0, frame.W, frame.H); }
  if (lawn?.terrain && !still) drawCloudShadows(ctx, lawn, frame, { t, alpha: intro ? Math.max(0, (intro.lawn - 0.8) / 0.2) : 1 });
  drawRivers(ctx, { hotspots, unlocked, t, reveal, k, still, onTerrain: !!lawn?.terrain });
  drawTemples(ctx, { hotspots, unlocked, t, k, still, grow: intro ? intro.temples : 1 });
  const p = drawPlants(ctx, { atlas: sprites.atlas, sprites, plants, t, born, still });
  const b = drawMala(ctx, { mala, unit, progress: intro ? progress * intro.mala : progress, k, count: malaCount, bead: malaBead });
  return p + b;
}
export { easeOutCubic };

// ─── vector geography (detail view only) ─────────────────────────────────────────────────────────────
const PALETTE = {
  sea: "#E7ECEE", land: "#F8F7F2", coast: "#D6D3C6", relief: "#ECE7D8", india: "#F0EDE3", indiaLine: "#00509E",
  river: "#3F86C3", riverSoft: "#8DBBE0", temple: "#FF8E00",
  snow: ["#DCE7EF", "#8FA9BF"], grassy: ["#BFD0A0", "#8AA06A"], dry: ["#E5D0A6", "#B9A06A"], mixed: ["#D2D3A8", "#9DA070"],
};

const pathCache = new WeakMap();
function pathsFor(geo) {
  let c = pathCache.get(geo);
  if (!c) {
    c = { land: new Path2D(geo.land), relief: new Path2D(geo.relief), outline: new Path2D(geo.outline.d), features: {} };
    for (const [id, f] of Object.entries(geo.features)) c.features[id] = new Path2D(f.d);
    pathCache.set(geo, c);
  }
  return c;
}

const PEAK = {
  snow: { lit: "#B7C6D3", dark: "#7F93A6", cap: "#FFFFFF", capDark: "#D5E1EB", ink: "#6C8093" },
  grassy: { lit: "#A9BE86", dark: "#71875A", ink: "#5F7449" }, dry: { lit: "#E0C994", dark: "#AD9358", ink: "#8F7841" }, mixed: { lit: "#C5C994", dark: "#8D935F", ink: "#767B4E" },
};
const tri = (ctx, ...p) => { ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]); ctx.closePath(); };
/** 3-D peak: lit left face, shaded right face, cast shadow, snow cap (same recipe as tools/map/render-plates.mjs). */
export function drawPeaks(ctx, f) {
  const a = f.peaks; if (!a) return;
  const c = PEAK[f.style] || PEAK.mixed, snow = f.style === "snow";
  for (let i = 0; i < a.length; i += 3) {
    const x = a[i] / 10, y = a[i + 1] / 10, w = (snow ? 21 : 17) * (a[i + 2] / 100), h = w * (snow ? 1.18 : 0.9);
    const A = [x + 0.06 * w, y - h], L = [x - 0.5 * w, y], R = [x + 0.5 * w, y], M = [x + 0.1 * w, y + 0.07 * h];
    ctx.globalAlpha = 0.16; ctx.fillStyle = "#3b4a3a"; tri(ctx, R, [x + 0.5 * w + h * 0.55, y - 0.02 * h], [A[0] + h * 0.42, A[1] + h * 0.18]); ctx.fill(); ctx.globalAlpha = 1;
    ctx.fillStyle = c.lit; tri(ctx, L, A, M); ctx.fill(); ctx.fillStyle = c.dark; tri(ctx, A, R, M); ctx.fill();
    if (snow) {
      const t = 0.34, cl = [A[0] + (L[0] - A[0]) * t, A[1] + (L[1] - A[1]) * t], cr = [A[0] + (R[0] - A[0]) * t, A[1] + (R[1] - A[1]) * t], cm = [(cl[0] + cr[0]) / 2 + 0.03 * w, cl[1] + 0.09 * h];
      ctx.fillStyle = c.cap; tri(ctx, A, cl, cm, cr); ctx.fill(); ctx.fillStyle = c.capDark; tri(ctx, A, cm, cr); ctx.fill();
    }
  }
}

export function drawGeography(ctx, { geo, unlocked, k = 1 }) {
  const P = pathsFor(geo);
  ctx.fillStyle = PALETTE.sea; ctx.fillRect(0, 0, geo.frame.W, geo.frame.H);
  ctx.fillStyle = PALETTE.land; ctx.fill(P.land, "evenodd");
  ctx.lineWidth = 0.8 / k; ctx.strokeStyle = PALETTE.coast; ctx.stroke(P.land);
  ctx.globalAlpha = 0.5; ctx.fillStyle = PALETTE.relief; ctx.fill(P.relief, "evenodd"); ctx.globalAlpha = 1;
  const open = new Set(unlocked);
  for (const id of open) {
    const f = geo.features[id]; if (!f || f.type !== "mountain") continue;
    const [fill, line] = PALETTE[f.style] || PALETTE.mixed;
    ctx.globalAlpha = 0.55; ctx.fillStyle = fill; ctx.fill(P.features[id], "evenodd"); ctx.globalAlpha = 1;
    ctx.lineWidth = 1 / k; ctx.strokeStyle = line; ctx.lineJoin = "round"; ctx.stroke(P.features[id]);
    drawPeaks(ctx, f);
  }
  ctx.globalAlpha = 0.6; ctx.fillStyle = PALETTE.india; ctx.fill(P.outline, "evenodd"); ctx.globalAlpha = 1;
  ctx.lineWidth = 1 / k; ctx.strokeStyle = PALETTE.indiaLine; ctx.globalAlpha = 0.45; ctx.lineJoin = "round"; ctx.stroke(P.outline); ctx.globalAlpha = 1;
}

/** Zoom-dependent labels for revealed features (detail view). */
export function drawLabels(ctx, { hotspots, unlocked, k = 1, hover = null }) {
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const size = 11 / Math.sqrt(k);
  ctx.font = `600 ${size}px 'Nunito Sans', system-ui, sans-serif`;
  for (const id of unlocked) {
    const h = hotspots[id]; if (!h) continue;
    const show = k >= 1.6 || id === hover;
    if (!show) continue;
    const [x, y] = h.anchor;
    ctx.lineWidth = 3 / Math.sqrt(k); ctx.strokeStyle = "rgba(255,255,255,.92)"; ctx.strokeText(h.name, x, y);
    ctx.fillStyle = h.type === "river" ? "#1F5F99" : h.type === "temple" ? "#B35F00" : "#4A5A2A"; ctx.fillText(h.name, x, y);
  }
}
