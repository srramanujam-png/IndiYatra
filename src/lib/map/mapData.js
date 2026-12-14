// src/lib/map/mapData.js
// Data access for the India progress map. Two kinds of data, kept apart on purpose:
//   • PERSONAL   — get_map_state() RPC (authenticated, RLS, derived from auth.uid()). One small request.
//   • SHARED ART — static, versioned files under /map/v1/ (cacheable on a CDN, identical for everyone).
// The quick dashboard loads: the state RPC + manifest + ONE plate + sprite atlas + placement slots.
// It never loads geo.json (vectors) or the other 20 plates.
import { supabaseClient } from "../auth";
import { plateFile, unlockedIds } from "./mapMath";

const BASE = `${import.meta.env?.BASE_URL ?? "/"}map/v1/`;
export const mapAssetUrl = (name) => `${BASE}${name}`;

// Bump when candidates.json / terrain / rudraksha change, so browsers and the CDN fetch the new copies after a deploy.
const DATA_V = "2026-12-14b";
const memo = new Map();
const once = (key, fn) => { if (!memo.has(key)) memo.set(key, fn().catch((e) => { memo.delete(key); throw e; })); return memo.get(key); };

/** Learner state for the whole platform (courseId omitted) or one course. */
export async function fetchMapState(courseId = null) {
  const { data, error } = await supabaseClient.rpc("get_map_state", { p_course_id: courseId });
  if (error) throw new Error(error.message || "Could not load your map");
  return data;
}

/** Progress-card data (last viewed, course %, next unlock in stories, next banyan). Never blocks the map: failures give null. */
export async function fetchMapCard(courseId = null) {
  try {
    const { data, error } = await supabaseClient.rpc("get_map_card", { p_course_id: courseId });
    return error ? null : data;
  } catch { return null; }
}

async function getJson(name, opts = {}) {
  const res = await fetch(mapAssetUrl(name), opts);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  return res.json();
}
function getImage(url) {
  return new Promise((resolve, reject) => { const img = new Image(); img.decoding = "async"; img.onload = () => resolve(img); img.onerror = () => reject(new Error(`image failed: ${url}`)); img.src = url; });
}

/** Manifest = which features each plate contains + hover/tap text + hit shapes. Revalidated (ETag/304) so a
 *  plate regeneration is picked up without a hard refresh. */
export const loadManifest = () => once("manifest", () => getJson("plates/manifest.json", { cache: "no-cache" }));
export const loadIndia = () => once("india", () => getJson("india.json"));
export const loadCandidates = () => once("candidates", () => getJson(`candidates.json?v=${DATA_V}`));
export const loadSprites = () => once("sprites", async () => {
  const [meta, atlas] = await Promise.all([getJson("sprites.json"), getImage(mapAssetUrl("sprites.webp"))]);
  return { ...meta, atlas };
});
/** The single plate for the learner's current milestone. `v` busts CDN caches when plates are regenerated. */
export const loadPlate = (index, version = "") => once(`plate:${index}:${version}`, () => getImage(`${BASE}plates/${plateFile(index)}${version ? `?v=${encodeURIComponent(version)}` : ""}`));
/** Detail view only. */
export const loadGeo = () => once("geo", () => getJson("geo.json"));

/** The real landscape of India that fills the grown area (terrain.json says where it sits, in map units). Optional: on any
 *  failure the map falls back to the flat turf green, so null is returned instead of an error. */
export const loadTerrain = () => once("terrain", async () => {
  try { const meta = await getJson(`terrain.json?v=${DATA_V}`); return { ...meta, img: await getImage(mapAssetUrl(`${meta.file}?v=${DATA_V}`)) }; } catch { return null; }
});
/** Rudraksha bead photo atlas (4 variants in a row) for the mala. Optional: null falls back to the drawn bead. */
export const loadBead = () => once("bead", () => getImage(mapAssetUrl(`rudraksha.webp?v=${DATA_V}`)).catch(() => null));
/** Official relief tile of one mountain range (painted onto the landscape once the range is unlocked). Optional. */
export const loadRelief = (file, version = "") => once(`relief:${file}:${version}`, () => getImage(`${BASE}${file}${version ? `?v=${encodeURIComponent(version)}` : ""}`).catch(() => null));
/** Relief tiles for every range unlocked at this milestone: { id: Image }. */
export async function loadReliefFor(manifest, milestoneIndex) {
  const v = `${manifest.configVersion}.${manifest.plateScale || 1}`, out = {};
  await Promise.all(unlockedIds(manifest, milestoneIndex).filter((id) => manifest.relief?.[id]).map(async (id) => { const im = await loadRelief(manifest.relief[id].file, v); if (im) out[id] = im; }));
  return out;
}

/** Everything the QUICK view needs, fetched in parallel. */
export async function loadQuickMap(state) {
  const manifest = await loadManifest();
  const [plate, sprites, candidates, india, terrain, bead, reliefImgs] = await Promise.all([loadPlate(state.milestoneIndex, `${manifest.configVersion}.${manifest.plateScale || 1}`), loadSprites(), loadCandidates(), loadIndia(),
    loadTerrain(), loadBead(), loadReliefFor(manifest, state.milestoneIndex)]);
  return { manifest, plate, sprites, candidates, india, terrain, bead, reliefImgs };
}
