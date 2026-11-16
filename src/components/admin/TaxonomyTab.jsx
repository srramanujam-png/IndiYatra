import { useState, useEffect } from "react";
import { supabase } from "../../lib/supabase";
import { adminAddTerm, adminDeleteTerm, adminUpdateTerm } from "../../lib/auth";

// Admin > Taxonomy tab (moved out of AdminPage.jsx unchanged).
export default function TaxonomyTab({ active, isAdmin }) {
  // ── Taxonomy ─────────────────────────────────────────────────────────────────
  const [taxLoading,  setTaxLoading]  = useState(false);
  const [terms,       setTerms]       = useState([]);
  const [termCounts,  setTermCounts]  = useState({});
  const [editTermId,  setEditTermId]  = useState(null);
  const [editName,    setEditName]    = useState("");
  const [newTermName, setNewTermName] = useState("");
  const [newTermType, setNewTermType] = useState("category");
  const [taxMsg,      setTaxMsg]      = useState("");

  async function loadTaxonomy() {
    setTaxLoading(true);
    const [termData, mapData] = await Promise.all([
      supabase("taxonomy_terms", "?select=term_id,name,type&order=type,name"),
      supabase("content_taxonomy_mapping", "?select=term_id"),
    ]);
    const counts = {};
    (mapData || []).forEach(m => { counts[m.term_id] = (counts[m.term_id] || 0) + 1; });
    setTerms(termData || []);
    setTermCounts(counts);
    setTaxLoading(false);
  }

  // ── Taxonomy handlers ────────────────────────────────────────────────────────
  async function saveTaxEdit(termId) {
    if (!editName.trim()) return;
    const { error } = await adminUpdateTerm(termId, editName.trim());
    if (error) { setTaxMsg("Save failed: " + error.message); return; }
    setTerms(prev => prev.map(t => t.term_id === termId ? { ...t, name: editName.trim() } : t));
    setEditTermId(null);
    setTaxMsg("Updated."); setTimeout(() => setTaxMsg(""), 2000);
  }

  async function deleteTerm(term) {
    const cnt = termCounts[term.term_id] || 0;
    if (!window.confirm(cnt > 0 ? `"${term.name}" has ${cnt} mapping(s). Delete anyway?` : `Delete "${term.name}"?`)) return;
    const { error } = await adminDeleteTerm(term.term_id);
    if (error) { setTaxMsg("Delete failed: " + error.message); return; }
    setTerms(prev => prev.filter(t => t.term_id !== term.term_id));
    setTaxMsg("Deleted."); setTimeout(() => setTaxMsg(""), 2000);
  }

  async function addTerm(e) {
    e.preventDefault();
    if (!newTermName.trim()) return;
    const termId = "TERM_" + String(Date.now()).slice(-6);
    const { error } = await adminAddTerm(termId, newTermName.trim(), newTermType);
    if (error) { setTaxMsg("Add failed: " + error.message); return; }
    setTerms(prev => [...prev, { term_id: termId, name: newTermName.trim(), type: newTermType }]);
    setNewTermName("");
    setTaxMsg("Added."); setTimeout(() => setTaxMsg(""), 2000);
  }

  // Load on first open; state is kept while the Admin page stays mounted.
  useEffect(() => {
    if (!active || !isAdmin) return;
    if (terms.length === 0) loadTaxonomy();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, isAdmin]);

  if (!active) return null;
  const categories = terms.filter(t => t.type === "category");
  const tags = terms.filter(t => t.type === "tag");
  return (
    <>
              <div className="page-section">
                <div className="page-section-head">
                  <div className="page-section-title">Taxonomy Terms</div>
                  {terms.length > 0 && <div className="page-section-meta">{terms.length} terms</div>}
                </div>
                {taxMsg && <div className={"crud-msg " + (taxMsg.startsWith("Save") || taxMsg.startsWith("Delete") || taxMsg.startsWith("Add failed") ? "err" : "ok")}>{taxMsg}</div>}
                {taxLoading ? <p style={{ color: "#aaa" }}>Loading…</p> : (
                  <>
                    {[["category", "Categories", categories], ["tag", "Tags", tags]].map(([type, label, list]) => (
                      <div key={type}>
                        <div className="tax-type-label">{label}</div>
                        {list.map(term => (
                          <div className="tax-term-row" key={term.term_id}>
                            <span className="tax-term-id">{term.term_id}</span>
                            {editTermId === term.term_id ? (
                              <>
                                <input className="tax-edit-input" value={editName} onChange={e => setEditName(e.target.value)} onKeyDown={e => { if (e.key === "Enter") saveTaxEdit(term.term_id); if (e.key === "Escape") setEditTermId(null); }} autoFocus />
                                <button className="icon-btn" onClick={() => saveTaxEdit(term.term_id)}>✓</button>
                                <button className="icon-btn" onClick={() => setEditTermId(null)}>✕</button>
                              </>
                            ) : (
                              <>
                                <span className="tax-term-name">{term.name}</span>
                                <span className="tax-term-count">{termCounts[term.term_id] || 0} mapped</span>
                                <button className="icon-btn" onClick={() => { setEditTermId(term.term_id); setEditName(term.name); }}>✏</button>
                                <button className="icon-btn danger" onClick={() => deleteTerm(term)}>🗑</button>
                              </>
                            )}
                          </div>
                        ))}
                      </div>
                    ))}
                    <form className="tax-add-form" onSubmit={addTerm}>
                      <span style={{ fontSize: "0.8125rem", fontWeight: 700, color: "var(--color-text-muted)", whiteSpace: "nowrap" }}>Add term</span>
                      <input className="tax-add-input" placeholder="Term name" value={newTermName} onChange={e => setNewTermName(e.target.value)} style={{ flex: 1, minWidth: 140 }} />
                      <select className="tax-type-select" value={newTermType} onChange={e => setNewTermType(e.target.value)}>
                        <option value="category">Category</option>
                        <option value="tag">Tag</option>
                      </select>
                      <button type="submit" className="btn-primary" style={{ padding: "8px 18px", minHeight: 38 }}>Add</button>
                    </form>
                  </>
                )}
              </div>
    </>
  );
}
