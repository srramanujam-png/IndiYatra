import { useState, useEffect } from "react";
import { supabase } from "../../lib/supabase";
import { supabaseClient } from "../../lib/auth";

// Admin > Featured tab (moved out of AdminPage.jsx unchanged).
export default function FeaturedTab({ active, isAdmin }) {
  // ── Featured Snippets ────────────────────────────────────────────────────────
  const [featLoading,   setFeatLoading]   = useState(false);
  const [featSlots,     setFeatSlots]     = useState(Array(10).fill(null));
  const [featSearch,    setFeatSearch]    = useState("");
  const [featResults,   setFeatResults]   = useState([]);
  const [featSearching, setFeatSearching] = useState(false);
  const [featMsg,       setFeatMsg]       = useState("");
  const [featTargetSlot,setFeatTargetSlot]= useState(null);

  // ── Featured Snippets functions ──────────────────────────────────────────────
  async function loadFeatured() {
    setFeatLoading(true);
    setFeatMsg("");
    try {
      const rows = await supabase(
        "featured_snippets",
        "?select=display_order,snippet_id,snippet_core(snippet_id,asset_id,difficulty_level,like_count)&order=display_order.asc&limit=10"
      );
      const slots = Array(10).fill(null);
      if (Array.isArray(rows)) {
        rows.forEach(r => { if (r.display_order >= 1 && r.display_order <= 10) slots[r.display_order - 1] = r; });
      } else {
        setFeatMsg("featured_snippets table not found — run supabase/sort_order.sql and supabase/featured_snippets.sql in the Supabase SQL editor first.");
      }
      setFeatSlots(slots);
    } catch (e) {
      setFeatMsg("Error loading featured snippets: " + e.message);
    }
    setFeatLoading(false);
  }

  async function searchFeatSnip() {
    if (!featSearch.trim()) return;
    setFeatSearching(true);
    const q = "?select=snippet_id,asset_id,like_count&asset_id=not.is.null&order=like_count.desc&limit=20";
    const results = await supabase("snippet_core", q);
    // Filter by search term against translations
    setFeatResults(results || []);
    setFeatSearching(false);
  }

  async function assignFeatSlot(slot, snippetId) {
    const { error } = await supabaseClient.from("featured_snippets").upsert(
      { display_order: slot, snippet_id: snippetId, set_by: (await supabaseClient.auth.getUser()).data?.user?.id },
      { onConflict: "display_order" }
    );
    if (error) { setFeatMsg("Failed: " + error.message); return; }
    setFeatMsg("Slot " + slot + " updated.");
    loadFeatured();
  }

  async function clearFeatSlot(slot) {
    const { error } = await supabaseClient.from("featured_snippets").delete().eq("display_order", slot);
    if (error) { setFeatMsg("Failed: " + error.message); return; }
    setFeatMsg("Slot " + slot + " cleared.");
    loadFeatured();
  }

  async function moveFeatSlot(slot, dir) {
    const targetSlot = slot + dir;
    if (targetSlot < 1 || targetSlot > 10) return;
    const a = featSlots[slot - 1];
    const b = featSlots[targetSlot - 1];
    if (!a) return;
    if (b) {
      await supabaseClient.from("featured_snippets").upsert(
        [{ display_order: slot, snippet_id: b.snippet_id }, { display_order: targetSlot, snippet_id: a.snippet_id }],
        { onConflict: "display_order" }
      );
    } else {
      await supabaseClient.from("featured_snippets").delete().eq("display_order", slot);
      await supabaseClient.from("featured_snippets").upsert(
        { display_order: targetSlot, snippet_id: a.snippet_id },
        { onConflict: "display_order" }
      );
    }
    loadFeatured();
  }

  // Load on first open; state is kept while the Admin page stays mounted.
  useEffect(() => {
    if (!active || !isAdmin) return;
    if (!featLoading && featSlots.every(s => s === null)) loadFeatured();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, isAdmin]);

  if (!active) return null;
  return (
    <>
              <div className="page-section">
                <div className="page-section-head">
                  <div className="page-section-title">Featured Snippets</div>
                  <div className="page-section-meta" style={{ fontSize:"0.8125rem", color:"var(--color-text-body)" }}>
                    Slot 1 = hero card on Gateway page. Slots 2–10 = swipe pool.
                  </div>
                </div>

                {featMsg && <div className={"crud-msg " + (featMsg.includes("Failed") ? "err" : "ok")} style={{ marginBottom:12 }}>{featMsg}</div>}

                <div style={{ display:"flex", gap:10, marginBottom:16 }}>
                  <input value={featSearch} onChange={e => setFeatSearch(e.target.value)}
                    onKeyDown={e => e.key === "Enter" && searchFeatSnip()}
                    placeholder="Search snippet by key or hook…"
                    style={{ flex:1, padding:"7px 12px", borderRadius:8, border:"1px solid var(--color-border)", fontSize:"0.875rem" }} />
                  <button onClick={searchFeatSnip} disabled={featSearching}
                    className="btn-primary" style={{ padding:"7px 16px", fontSize:"0.875rem" }}>
                    {featSearching ? "Searching…" : "Search"}
                  </button>
                </div>

                {featResults.length > 0 && featTargetSlot && (
                  <div style={{ marginBottom:16, padding:"10px 14px", background:"#F9F9F9", borderRadius:8, border:"1px solid var(--color-border)" }}>
                    <div style={{ fontSize:"0.8125rem", fontWeight:600, marginBottom:8, color:"var(--color-text-main)" }}>
                      Assign to Slot {featTargetSlot}:
                    </div>
                    <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
                      {featResults.slice(0, 10).map(r => (
                        <div key={r.snippet_id} style={{ display:"flex", alignItems:"center", gap:10 }}>
                          <span style={{ fontFamily:"'Inter',sans-serif", fontSize:"0.8125rem", flex:1, color:"var(--color-text-body)" }}>
                            {r.snippet_id.slice(0, 8)}… · ♥ {r.like_count || 0}
                          </span>
                          <button onClick={() => { assignFeatSlot(featTargetSlot, r.snippet_id); setFeatResults([]); setFeatTargetSlot(null); }}
                            style={{ padding:"3px 12px", borderRadius:6, border:"1px solid var(--color-primary)", color:"var(--color-primary)", background:"white", cursor:"pointer", fontSize:"0.8125rem" }}>
                            Fill
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {featLoading ? <div style={{ color:"var(--color-text-body)" }}>Loading…</div> : (
                  <div className="admin-table-wrap">
                    <table className="admin-table">
                      <thead><tr>
                        <th style={{ width:36 }}>Slot</th>
                        <th>Snippet ID</th>
                        <th style={{ width:60 }}>Likes</th>
                        <th style={{ width:120 }}>Actions</th>
                      </tr></thead>
                      <tbody>
                        {featSlots.map((slot, i) => (
                          <tr key={i} style={{ background: i === 0 ? "#FFFBF0" : "white" }}>
                            <td style={{ fontWeight:700, color: i===0 ? "var(--color-accent)" : "var(--color-text-body)" }}>{i + 1}{i===0?" ★":""}</td>
                            <td style={{ fontFamily:"'Inter',sans-serif", fontSize:"0.8125rem", color:"var(--color-text-body)" }}>
                              {slot ? slot.snippet_id.slice(0, 16) + "…" : <span style={{ color:"#ccc" }}>— empty —</span>}
                            </td>
                            <td style={{ color:"var(--color-text-body)", fontSize:"0.8125rem" }}>
                              {slot?.snippet_core?.like_count ?? "—"}
                            </td>
                            <td>
                              <div style={{ display:"flex", gap:4 }}>
                                <button onClick={() => { setFeatTargetSlot(i + 1); setFeatResults([]); setFeatSearch(""); }}
                                  style={{ padding:"2px 8px", borderRadius:6, border:"1px solid var(--color-primary)", color:"var(--color-primary)", background:"white", cursor:"pointer", fontSize:"0.75rem" }}>
                                  Fill
                                </button>
                                {slot && <>
                                  <button onClick={() => moveFeatSlot(i + 1, -1)} disabled={i === 0}
                                    style={{ padding:"2px 6px", borderRadius:6, border:"1px solid var(--color-border)", background:"white", cursor:"pointer", fontSize:"0.75rem" }}>↑</button>
                                  <button onClick={() => moveFeatSlot(i + 1, 1)} disabled={i === 9}
                                    style={{ padding:"2px 6px", borderRadius:6, border:"1px solid var(--color-border)", background:"white", cursor:"pointer", fontSize:"0.75rem" }}>↓</button>
                                  <button onClick={() => clearFeatSlot(i + 1)}
                                    style={{ padding:"2px 8px", borderRadius:6, border:"1px solid var(--color-border)", color:"#999", background:"white", cursor:"pointer", fontSize:"0.75rem" }}>✕</button>
                                </>}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
    </>
  );
}
