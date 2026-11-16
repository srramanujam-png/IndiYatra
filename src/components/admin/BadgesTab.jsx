import { useState, useEffect } from "react";
import { adminAddBadge, adminDeleteBadge, adminGetBadgeCounts, adminToggleBadge, adminUpdateBadge, supabaseClient } from "../../lib/auth";

// Admin > Badges tab (moved out of AdminPage.jsx unchanged).
export default function BadgesTab({ active, isAdmin }) {
  // ── Badges ───────────────────────────────────────────────────────────────────
  const [badgesLoading, setBadgesLoading] = useState(false);
  const [badges,       setBadges]       = useState([]);
  const [badgeCounts,  setBadgeCounts]  = useState({});
  const [badgeMsg,     setBadgeMsg]     = useState("");
  const [editBadgeId,  setEditBadgeId]  = useState(null);
  const [editBadgeData,setEditBadgeData]= useState({});
  const [showAddBadge, setShowAddBadge] = useState(false);
  const [addBadgeData, setAddBadgeData] = useState({});

  async function loadBadges() {
    setBadgesLoading(true);
    const [{ data: bd }, { data: cd }] = await Promise.all([
      supabaseClient.from("badges").select("*").order("sort_order"),
      adminGetBadgeCounts(),
    ]);
    const counts = {};
    (cd || []).forEach(r => { counts[r.badge_id] = r.earned_count; });
    setBadges(bd || []);
    setBadgeCounts(counts);
    setBadgesLoading(false);
  }

  // ── Badge handlers ──────────────────────────────────────────────────────────
  async function toggleBadge(badge) {
    const newVal = !badge.is_active;
    setBadges(prev => prev.map(b => b.badge_id === badge.badge_id ? { ...b, is_active: newVal } : b));
    const { error } = await adminToggleBadge(badge.badge_id, newVal);
    if (error) {
      setBadges(prev => prev.map(b => b.badge_id === badge.badge_id ? { ...b, is_active: badge.is_active } : b));
      setBadgeMsg("Toggle failed: " + error.message); setTimeout(() => setBadgeMsg(""), 3000);
    }
  }

  async function saveBadge() {
    const { badge_id, earned_count, ...fields } = editBadgeData;
    fields.criteria_value = parseInt(fields.criteria_value, 10) || 0;
    fields.sort_order      = parseInt(fields.sort_order, 10)     || 0;
    const { error } = await adminUpdateBadge(editBadgeId, fields);
    if (error) { setBadgeMsg("Save failed: " + error.message); return; }
    setBadges(prev => prev.map(b => b.badge_id === editBadgeId ? { ...b, ...fields } : b));
    setEditBadgeId(null); setEditBadgeData({});
    setBadgeMsg("Saved."); setTimeout(() => setBadgeMsg(""), 2500);
  }

  async function addBadge() {
    if (!addBadgeData.badge_id?.trim()) { setBadgeMsg("Badge ID required."); return; }
    const row = {
      ...addBadgeData,
      criteria_value: parseInt(addBadgeData.criteria_value, 10) || 0,
      sort_order:      parseInt(addBadgeData.sort_order, 10)     || 99,
      is_active:       addBadgeData.is_active !== false,
    };
    const { error } = await adminAddBadge(row);
    if (error) { setBadgeMsg("Add failed: " + error.message); return; }
    setBadges(prev => [...prev, row]);
    setShowAddBadge(false); setAddBadgeData({});
    setBadgeMsg("Added."); setTimeout(() => setBadgeMsg(""), 2500);
  }

  async function deleteBadge(badge) {
    if (!window.confirm(`Delete badge "${badge.badge_name}"? This cannot be undone.`)) return;
    const { error } = await adminDeleteBadge(badge.badge_id);
    if (error) { setBadgeMsg("Delete failed: " + error.message); return; }
    setBadges(prev => prev.filter(b => b.badge_id !== badge.badge_id));
    setBadgeMsg("Deleted."); setTimeout(() => setBadgeMsg(""), 2500);
  }

  // Load on first open; state is kept while the Admin page stays mounted.
  useEffect(() => {
    if (!active || !isAdmin) return;
    if (badges.length === 0) loadBadges();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, isAdmin]);

  if (!active) return null;
  return (
    <>
              <div className="page-section">
                <div className="page-section-head">
                  <div className="page-section-title">Badge Catalogue</div>
                  {badges.length > 0 && <div className="page-section-meta">{badges.filter(b => b.is_active).length} active / {badges.length} total</div>}
                </div>
                {badgeMsg && <div className={"crud-msg " + (badgeMsg.startsWith("Save") || badgeMsg.startsWith("Add failed") || badgeMsg.startsWith("Delete failed") ? "err" : "ok")}>{badgeMsg}</div>}
                <div style={{ marginBottom: 14 }}>
                  <button className="btn-primary" style={{ padding: "7px 18px", minHeight: 36, fontSize: "0.875rem" }}
                    onClick={() => { setShowAddBadge(s => !s); setAddBadgeData({}); setEditBadgeId(null); }}>
                    {showAddBadge ? "Cancel" : "+ Add Badge"}
                  </button>
                </div>
                {badgesLoading ? <p style={{ color: "#aaa" }}>Loading…</p> : (
                  <div className="admin-table-wrap">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Icon</th><th>Badge ID</th><th>Name</th><th>Category</th>
                          <th>Criteria type</th><th style={{ textAlign: "center" }}>Value</th>
                          <th>Description</th><th style={{ textAlign: "center" }}>Sort</th>
                          <th style={{ textAlign: "center" }}>Active</th><th>Earned</th><th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {/* Add row */}
                        {showAddBadge && (() => {
                          const ab = addBadgeData;
                          const setAb = patch => setAddBadgeData(p => ({ ...p, ...patch }));
                          return (
                            <tr style={{ background: "white" }}>
                              <td><input style={{ width: 48, textAlign: "center" }} value={ab.badge_icon || ""} onChange={e => setAb({ badge_icon: e.target.value })} placeholder="🏆" /></td>
                              <td><input style={{ width: 110, fontFamily: "monospace", fontSize: "0.8rem" }} value={ab.badge_id || ""} onChange={e => setAb({ badge_id: e.target.value })} placeholder="BADGE_XX" /></td>
                              <td><input style={{ width: 130 }} value={ab.badge_name || ""} onChange={e => setAb({ badge_name: e.target.value })} placeholder="Name…" /></td>
                              <td>
                                <select value={ab.badge_category || "progression"} onChange={e => setAb({ badge_category: e.target.value })}>
                                  {["progression","volume","streak","daily"].map(c => <option key={c} value={c}>{c}</option>)}
                                </select>
                              </td>
                              <td><input style={{ width: 110 }} value={ab.criteria_type || ""} onChange={e => setAb({ criteria_type: e.target.value })} placeholder="e.g. lessons_completed" /></td>
                              <td><input type="number" style={{ width: 60, textAlign: "center" }} value={ab.criteria_value || ""} onChange={e => setAb({ criteria_value: e.target.value })} placeholder="0" /></td>
                              <td><input style={{ width: 160 }} value={ab.description || ""} onChange={e => setAb({ description: e.target.value })} placeholder="Description…" /></td>
                              <td><input type="number" style={{ width: 50, textAlign: "center" }} value={ab.sort_order || ""} onChange={e => setAb({ sort_order: e.target.value })} placeholder="99" /></td>
                              <td style={{ textAlign: "center" }}>
                                <label className="toggle-switch" style={{ margin: "0 auto" }}>
                                  <input type="checkbox" checked={ab.is_active !== false} onChange={e => setAb({ is_active: e.target.checked })} />
                                  <span className="toggle-track" /><span className="toggle-thumb" />
                                </label>
                              </td>
                              <td>—</td>
                              <td style={{ whiteSpace: "nowrap" }}>
                                <button className="icon-btn" title="Save" onClick={addBadge}>✓</button>
                                <button className="icon-btn" title="Cancel" onClick={() => { setShowAddBadge(false); setAddBadgeData({}); }}>✕</button>
                              </td>
                            </tr>
                          );
                        })()}
                        {/* Existing rows */}
                        {badges.map(badge => editBadgeId === badge.badge_id ? (() => {
                          const eb = editBadgeData;
                          const setEb = patch => setEditBadgeData(p => ({ ...p, ...patch }));
                          return (
                            <tr key={badge.badge_id} style={{ background: "#F0F7FF" }}>
                              <td><input style={{ width: 48, textAlign: "center" }} value={eb.badge_icon || ""} onChange={e => setEb({ badge_icon: e.target.value })} /></td>
                              <td style={{ fontFamily: "monospace", fontSize: "0.8rem", color: "var(--color-text-muted)" }}>{badge.badge_id}</td>
                              <td><input style={{ width: 130 }} value={eb.badge_name || ""} onChange={e => setEb({ badge_name: e.target.value })} /></td>
                              <td>
                                <select value={eb.badge_category || ""} onChange={e => setEb({ badge_category: e.target.value })}>
                                  {["progression","volume","streak","daily"].map(c => <option key={c} value={c}>{c}</option>)}
                                </select>
                              </td>
                              <td><input style={{ width: 110 }} value={eb.criteria_type || ""} onChange={e => setEb({ criteria_type: e.target.value })} /></td>
                              <td><input type="number" style={{ width: 60, textAlign: "center" }} value={eb.criteria_value ?? ""} onChange={e => setEb({ criteria_value: e.target.value })} /></td>
                              <td><input style={{ width: 200 }} value={eb.description || ""} onChange={e => setEb({ description: e.target.value })} /></td>
                              <td><input type="number" style={{ width: 50, textAlign: "center" }} value={eb.sort_order ?? ""} onChange={e => setEb({ sort_order: e.target.value })} /></td>
                              <td style={{ textAlign: "center" }}>
                                <label className="toggle-switch" style={{ margin: "0 auto" }}>
                                  <input type="checkbox" checked={!!eb.is_active} onChange={e => setEb({ is_active: e.target.checked })} />
                                  <span className="toggle-track" /><span className="toggle-thumb" />
                                </label>
                              </td>
                              <td style={{ color: "#aaa", fontSize: "0.8rem" }}>{badgeCounts[badge.badge_id] || 0}</td>
                              <td style={{ whiteSpace: "nowrap" }}>
                                <button className="icon-btn" title="Save" onClick={saveBadge}>✓</button>
                                <button className="icon-btn" title="Cancel" onClick={() => { setEditBadgeId(null); setEditBadgeData({}); }}>✕</button>
                              </td>
                            </tr>
                          );
                        })() : (
                          <tr key={badge.badge_id} style={{ opacity: badge.is_active ? 1 : 0.5 }}>
                            <td style={{ fontSize: "1.25rem", textAlign: "center" }}>{badge.badge_icon}</td>
                            <td style={{ fontFamily: "monospace", fontSize: "0.8rem", color: "var(--color-text-muted)" }}>{badge.badge_id}</td>
                            <td style={{ fontWeight: 600 }}>{badge.badge_name}</td>
                            <td><span className={"badge-cat-pill " + badge.badge_category}>{badge.badge_category}</span></td>
                            <td style={{ fontSize: "0.8125rem", color: "#666" }}>{badge.criteria_type}</td>
                            <td style={{ textAlign: "center", fontWeight: 600 }}>{badge.criteria_value}</td>
                            <td style={{ fontSize: "0.8125rem", color: "#666", maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{badge.description}</td>
                            <td style={{ textAlign: "center", color: "var(--color-text-muted)" }}>{badge.sort_order}</td>
                            <td style={{ textAlign: "center" }}>
                              <label className="toggle-switch" style={{ margin: "0 auto" }}>
                                <input type="checkbox" checked={badge.is_active} onChange={() => toggleBadge(badge)} />
                                <span className="toggle-track" /><span className="toggle-thumb" />
                              </label>
                            </td>
                            <td style={{ fontSize: "0.8125rem", color: "#aaa" }}>{badgeCounts[badge.badge_id] || 0}</td>
                            <td style={{ whiteSpace: "nowrap" }}>
                              <button className="icon-btn" title="Edit" onClick={() => { setEditBadgeId(badge.badge_id); setEditBadgeData({ ...badge }); setShowAddBadge(false); }}>✏</button>
                              <button className="icon-btn danger" title="Delete" onClick={() => deleteBadge(badge)}>🗑</button>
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
