import { useState, useEffect } from "react";
import { GREEN } from "../../lib/supabase";
import { adminAddTokenType, adminAwardToken, adminDeleteTokenType, adminGetTokenCatalogue, adminGetTokensRaw, adminUpdateTokenType } from "../../lib/auth";

// Admin > Tokens tab (moved out of AdminPage.jsx unchanged).
export default function TokensTab({ active, isAdmin, users }) {
  // ── Grant Token ──────────────────────────────────────────────────────────────
  const [grantUser,    setGrantUser]    = useState("");
  const [grantType,    setGrantType]    = useState("tulsi");
  const [grantQty,     setGrantQty]     = useState(1);
  const [grantMsg,     setGrantMsg]     = useState("");

  // ── Tokens ───────────────────────────────────────────────────────────────────

  // ── Token rows (raw) ────────────��────────────────────────────────────────────
  const [tokenRowsRaw,    setTokenRowsRaw]    = useState(null);

  // ── Token Catalogue ──────────────────────────────────────────────────────────
  const [tokenCatalogue,      setTokenCatalogue]      = useState([]);
  const [catLoading,          setCatLoading]          = useState(false);
  const [editCatType,         setEditCatType]         = useState(null);
  const [editCatData,         setEditCatData]         = useState({});
  const [showAddCat,          setShowAddCat]          = useState(false);
  const [addCatData,          setAddCatData]          = useState({});
  const [catMsg,              setCatMsg]              = useState("");

  async function loadTokens() {
    const { data } = await adminGetTokensRaw();
    setTokenRowsRaw(data || []);
  }

  async function loadTokenCatalogue() {
    setCatLoading(true);
    const { data } = await adminGetTokenCatalogue();
    setTokenCatalogue(data || []);
    setCatLoading(false);
  }

  async function handleSaveCatEdit(tokenType) {
    const { error } = await adminUpdateTokenType(tokenType, editCatData);
    if (error) { setCatMsg("Update failed: " + error.message); return; }
    setCatMsg("Saved ✓");
    setEditCatType(null);
    setEditCatData({});
    loadTokenCatalogue();
    setTimeout(() => setCatMsg(""), 3000);
  }

  async function handleDeleteCatToken(tokenType) {
    if (!confirm(`Delete token type "${tokenType}"? This cannot be undone.`)) return;
    const { error } = await adminDeleteTokenType(tokenType);
    if (error) { setCatMsg("Delete failed: " + error.message); return; }
    setCatMsg("Deleted ✓");
    loadTokenCatalogue();
    setTimeout(() => setCatMsg(""), 3000);
  }

  async function handleAddCatToken() {
    if (!addCatData.token_type || !addCatData.token_name) { setCatMsg("token_type and token_name are required"); return; }
    const row = { sort_order: 0, is_active: true, ...addCatData };
    const { error } = await adminAddTokenType(row);
    if (error) { setCatMsg("Add failed: " + error.message); return; }
    setCatMsg("Added ✓");
    setShowAddCat(false);
    setAddCatData({});
    loadTokenCatalogue();
    setTimeout(() => setCatMsg(""), 3000);
  }

  async function handleAwardToken() {
    if (!grantUser) { setGrantMsg("Select a user."); return; }
    const { error } = await adminAwardToken(grantUser, grantType, grantQty);
    if (error) { setGrantMsg("Award failed: " + error.message); return; }
    setGrantMsg(`Awarded ${grantQty} × ${grantType} token(s) ✓`);
    setTimeout(() => setGrantMsg(""), 3000);
    loadTokens();
  }

  // Load on first open; state is kept while the Admin page stays mounted.
  useEffect(() => {
    if (!active || !isAdmin) return;
    if (tokenRowsRaw === null)  loadTokens();
    if (tokenCatalogue.length === 0) loadTokenCatalogue();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, isAdmin]);

  if (!active) return null;
  return (
    <>
              <div className="page-section">

                {/* ── Token Catalogue ─────────────────────────────────────── */}
                <div style={{ marginBottom: 32 }}>
                  <div className="page-section-head" style={{ marginBottom: 10 }}>
                    <div className="page-section-title">Token Catalogue</div>
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      {tokenCatalogue.length > 0 && <div className="page-section-meta">{tokenCatalogue.length} types</div>}
                      <button className="btn-secondary" style={{ fontSize: "0.8rem", padding: "4px 12px" }}
                        onClick={() => { setShowAddCat(v => !v); setAddCatData({}); setCatMsg(""); }}>
                        {showAddCat ? "Cancel" : "+ Add Type"}
                      </button>
                    </div>
                  </div>
                  {catMsg && <div className={"crud-msg " + (catMsg.includes("fail") ? "err" : "ok")} style={{ marginBottom: 10 }}>{catMsg}</div>}
                  {catLoading ? <p style={{ color: "#aaa" }}>Loading catalogue…</p> : (
                    <div className="admin-table-wrap">
                      <table className="admin-table">
                        <thead>
                          <tr>
                            <th>Icon</th><th>Token Type</th><th>Name</th><th>Earn Trigger</th>
                            <th>Description</th><th>Order</th><th>Active</th><th>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {tokenCatalogue.map(row => (
                            editCatType === row.token_type ? (
                              <tr key={row.token_type} style={{ background: "#fffbf0" }}>
                                <td>
                                  <input value={editCatData.token_icon || ""} onChange={e => setEditCatData(p => ({ ...p, token_icon: e.target.value }))}
                                    style={{ width: 48, padding: "4px 6px", border: "1px solid var(--color-border)", borderRadius: 6, fontSize: "1.1rem", textAlign: "center" }} />
                                </td>
                                <td style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>{row.token_type}</td>
                                <td>
                                  <input value={editCatData.token_name || ""} onChange={e => setEditCatData(p => ({ ...p, token_name: e.target.value }))}
                                    style={{ width: 120, padding: "4px 8px", border: "1px solid var(--color-border)", borderRadius: 6, fontSize: "0.875rem" }} />
                                </td>
                                <td>
                                  <input value={editCatData.earn_trigger || ""} onChange={e => setEditCatData(p => ({ ...p, earn_trigger: e.target.value }))}
                                    style={{ width: 100, padding: "4px 8px", border: "1px solid var(--color-border)", borderRadius: 6, fontSize: "0.875rem" }} />
                                </td>
                                <td>
                                  <input value={editCatData.description || ""} onChange={e => setEditCatData(p => ({ ...p, description: e.target.value }))}
                                    style={{ width: 200, padding: "4px 8px", border: "1px solid var(--color-border)", borderRadius: 6, fontSize: "0.875rem" }} />
                                </td>
                                <td>
                                  <input type="number" value={editCatData.sort_order ?? 0} onChange={e => setEditCatData(p => ({ ...p, sort_order: +e.target.value }))}
                                    style={{ width: 60, padding: "4px 8px", border: "1px solid var(--color-border)", borderRadius: 6, fontSize: "0.875rem" }} />
                                </td>
                                <td>
                                  <input type="checkbox" checked={!!editCatData.is_active} onChange={e => setEditCatData(p => ({ ...p, is_active: e.target.checked }))} />
                                </td>
                                <td style={{ whiteSpace: "nowrap" }}>
                                  <button className="icon-btn" title="Save" onClick={() => handleSaveCatEdit(row.token_type)}>✓</button>
                                  <button className="icon-btn" title="Cancel" onClick={() => { setEditCatType(null); setEditCatData({}); }}>✕</button>
                                </td>
                              </tr>
                            ) : (
                              <tr key={row.token_type}>
                                <td style={{ fontSize: "1.3rem", textAlign: "center" }}>{row.token_icon || "🪙"}</td>
                                <td>
                                  <span style={{ display: "inline-block", padding: "2px 10px", borderRadius: 999, background: "#f5f0e8", fontSize: "0.8rem", fontWeight: 700, color: "#7a5a2a" }}>
                                    {row.token_type}
                                  </span>
                                </td>
                                <td style={{ fontWeight: 600 }}>{row.token_name}</td>
                                <td style={{ color: "var(--color-text-muted)", fontSize: "0.8rem" }}>{row.earn_trigger || "—"}</td>
                                <td style={{ color: "var(--color-text-muted)", fontSize: "0.8rem", maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{row.description || "—"}</td>
                                <td style={{ color: "#aaa", fontSize: "0.8rem" }}>{row.sort_order}</td>
                                <td>{row.is_active ? <span style={{ color: GREEN, fontWeight: 700 }}>✓</span> : <span style={{ color: "#ccc" }}>–</span>}</td>
                                <td style={{ whiteSpace: "nowrap" }}>
                                  <button className="icon-btn" title="Edit" onClick={() => {
                                    setEditCatType(row.token_type);
                                    setEditCatData({ token_icon: row.token_icon, token_name: row.token_name, earn_trigger: row.earn_trigger || "", description: row.description || "", sort_order: row.sort_order, is_active: row.is_active });
                                  }}>✏</button>
                                  <button className="icon-btn danger" title="Delete" onClick={() => handleDeleteCatToken(row.token_type)}>🗑</button>
                                </td>
                              </tr>
                            )
                          ))}
                          {tokenCatalogue.length === 0 && !catLoading && (
                            <tr><td colSpan={8} style={{ textAlign: "center", color: "#aaa", padding: "24px" }}>No token types defined</td></tr>
                          )}
                          {showAddCat && (
                            <tr style={{ background: "#f0faf5" }}>
                              <td>
                                <input value={addCatData.token_icon || ""} onChange={e => setAddCatData(p => ({ ...p, token_icon: e.target.value }))}
                                  placeholder="🪙" style={{ width: 48, padding: "4px 6px", border: "1px solid var(--color-border)", borderRadius: 6, fontSize: "1.1rem", textAlign: "center" }} />
                              </td>
                              <td>
                                <input value={addCatData.token_type || ""} onChange={e => setAddCatData(p => ({ ...p, token_type: e.target.value }))}
                                  placeholder="e.g. pearl" style={{ width: 100, padding: "4px 8px", border: "1px solid var(--color-border)", borderRadius: 6, fontSize: "0.875rem" }} />
                              </td>
                              <td>
                                <input value={addCatData.token_name || ""} onChange={e => setAddCatData(p => ({ ...p, token_name: e.target.value }))}
                                  placeholder="Name" style={{ width: 120, padding: "4px 8px", border: "1px solid var(--color-border)", borderRadius: 6, fontSize: "0.875rem" }} />
                              </td>
                              <td>
                                <input value={addCatData.earn_trigger || ""} onChange={e => setAddCatData(p => ({ ...p, earn_trigger: e.target.value }))}
                                  placeholder="lesson/module/…" style={{ width: 100, padding: "4px 8px", border: "1px solid var(--color-border)", borderRadius: 6, fontSize: "0.875rem" }} />
                              </td>
                              <td>
                                <input value={addCatData.description || ""} onChange={e => setAddCatData(p => ({ ...p, description: e.target.value }))}
                                  placeholder="Description" style={{ width: 200, padding: "4px 8px", border: "1px solid var(--color-border)", borderRadius: 6, fontSize: "0.875rem" }} />
                              </td>
                              <td>
                                <input type="number" value={addCatData.sort_order ?? 0} onChange={e => setAddCatData(p => ({ ...p, sort_order: +e.target.value }))}
                                  style={{ width: 60, padding: "4px 8px", border: "1px solid var(--color-border)", borderRadius: 6, fontSize: "0.875rem" }} />
                              </td>
                              <td>
                                <input type="checkbox" defaultChecked onChange={e => setAddCatData(p => ({ ...p, is_active: e.target.checked }))} />
                              </td>
                              <td style={{ whiteSpace: "nowrap" }}>
                                <button className="icon-btn" title="Add" onClick={handleAddCatToken}>✓</button>
                                <button className="icon-btn" title="Cancel" onClick={() => { setShowAddCat(false); setAddCatData({}); }}>✕</button>
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Grant New Token panel */}
                <div style={{ marginTop: 24, background: "white", border: "1px solid rgba(0,0,0,0.07)", borderRadius: 14, padding: "18px 20px" }}>
                  <div style={{ fontFamily: "'Alumni Sans', sans-serif", fontWeight: 700, fontSize: "1rem", color: "var(--color-text-main)", marginBottom: 12 }}>Grant New Token</div>
                  {grantMsg && <div className={"crud-msg " + (grantMsg.includes("failed") ? "err" : "ok")} style={{ marginBottom: 10 }}>{grantMsg}</div>}
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      <label style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--color-text-muted)" }}>User</label>
                      <select className="crud-select" value={grantUser} onChange={e => setGrantUser(e.target.value)} style={{ minWidth: 160 }}>
                        <option value="">Select user…</option>
                        {(users || []).map(u => <option key={u.id} value={u.id}>{u.display_name || u.id.slice(0,8)}</option>)}
                      </select>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      <label style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--color-text-muted)" }}>Token type</label>
                      <select className="crud-select" value={grantType} onChange={e => setGrantType(e.target.value)}>
                        {tokenCatalogue.length > 0
                          ? tokenCatalogue.map(t => <option key={t.token_type} value={t.token_type}>{t.token_icon} {t.token_name}</option>)
                          : ["tulsi","jasmine","lotus","ashoka","banyan","dharma"].map(t => <option key={t} value={t}>{t}</option>)
                        }
                      </select>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      <label style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--color-text-muted)" }}>Qty</label>
                      <input type="number" min={1} max={999} value={grantQty} onChange={e => setGrantQty(e.target.value)}
                        style={{ width: 70, padding: "7px 10px", border: "1px solid var(--color-border)", borderRadius: 8, fontSize: "0.9rem" }} />
                    </div>
                    <button className="btn-primary" style={{ padding: "8px 20px", minHeight: 38, alignSelf: "flex-end" }} onClick={handleAwardToken}>Award</button>
                  </div>
                </div>
              </div>
    </>
  );
}
