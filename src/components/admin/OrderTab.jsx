import { useState, useEffect } from "react";
import { supabase } from "../../lib/supabase";
import { supabaseClient } from "../../lib/auth";

// Admin > Order tab (moved out of AdminPage.jsx unchanged).
export default function OrderTab({ active, isAdmin }) {
  // ── Order tab ─────────────────────────────────────────────────────────────
  const [orderPanel,   setOrderPanel]   = useState("courses");
  const [orderCourses, setOrderCourses] = useState([]);
  const [orderThemes,  setOrderThemes]  = useState([]);
  const [orderModules, setOrderModules] = useState([]);
  const [orderLessons, setOrderLessons] = useState([]);
  const [orderFilter,  setOrderFilter]  = useState({ course:"", level:"", theme:"", module:"" });
  const [orderDragIdx, setOrderDragIdx] = useState(null);
  const [orderSaving,  setOrderSaving]  = useState(false);
  const [orderMsg,     setOrderMsg]     = useState("");
  const [orderLoading, setOrderLoading] = useState(false);

  // ── Order tab functions ──────────────────────────────────────────────────
  async function loadOrderPanel(panel, filter) {
    const f = filter || orderFilter;
    setOrderLoading(true); setOrderMsg("");
    if (panel === "courses") {
      const d = await supabase("courses", "?select=course_id,course_name,sort_order&order=sort_order");
      setOrderCourses(d || []);
    } else if (panel === "themes") {
      const d = await supabase("themes", "?select=theme_id,title,sort_order&order=sort_order");
      setOrderThemes(d || []);
    } else if (panel === "modules") {
      let q = "?select=module_id,module_name,sort_order&order=sort_order";
      if (f.course) q += "&course_id=eq." + f.course;
      if (f.level)  q += "&level_id=eq."  + f.level;
      if (f.theme)  q += "&theme_id=eq."  + f.theme;
      const d = await supabase("modules", q);
      setOrderModules(d || []);
    } else if (panel === "lessons") {
      let q = "?select=lesson_id,lesson_name,sort_order&order=sort_order";
      if (f.module) q += "&module_id=eq." + f.module;
      const d = await supabase("lessons", q);
      setOrderLessons(d || []);
    }
    setOrderLoading(false);
  }

  async function saveOrder(panel, items) {
    setOrderSaving(true); setOrderMsg("");
    const idField = { courses:"course_id", themes:"theme_id", modules:"module_id", lessons:"lesson_id" }[panel];
    let failed = 0;
    for (let i = 0; i < items.length; i++) {
      const { error } = await supabaseClient.from(panel).update({ sort_order: i + 1 }).eq(idField, items[i][idField]);
      if (error) failed++;
    }
    setOrderMsg(failed === 0 ? "Order saved." : failed + " update(s) failed.");
    setOrderSaving(false);
  }

  function orderMove(panel, idx, dir) {
    const lists = { courses:orderCourses, themes:orderThemes, modules:orderModules, lessons:orderLessons };
    const sets  = { courses:setOrderCourses, themes:setOrderThemes, modules:setOrderModules, lessons:setOrderLessons };
    const next = [...(lists[panel] || [])];
    const swap = idx + dir;
    if (swap < 0 || swap >= next.length) return;
    [next[idx], next[swap]] = [next[swap], next[idx]];
    sets[panel](next);
    saveOrder(panel, next);
  }

  function orderDrop(panel, toIdx) {
    if (orderDragIdx === null || orderDragIdx === toIdx) { setOrderDragIdx(null); return; }
    const lists = { courses:orderCourses, themes:orderThemes, modules:orderModules, lessons:orderLessons };
    const sets  = { courses:setOrderCourses, themes:setOrderThemes, modules:setOrderModules, lessons:setOrderLessons };
    const next = [...(lists[panel] || [])];
    const [moved] = next.splice(orderDragIdx, 1);
    next.splice(toIdx, 0, moved);
    sets[panel](next);
    setOrderDragIdx(null);
    saveOrder(panel, next);
  }

  // Load on first open; state is kept while the Admin page stays mounted.
  useEffect(() => {
    if (!active || !isAdmin) return;
    loadOrderPanel("courses"); loadOrderPanel("themes");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, isAdmin]);

  if (!active) return null;
  return (
    <>
              <div className="page-section">
                <div className="page-section-head">
                  <div className="page-section-title">Content Order</div>
                  <div className="page-section-meta" style={{ fontSize:"0.8125rem", color:"var(--color-text-body)" }}>Drag rows or use ↑↓ to reorder. Saves immediately.</div>
                </div>

                <div style={{ display:"flex", gap:8, marginBottom:20, flexWrap:"wrap" }}>
                  {["courses","themes","modules","lessons"].map(p => (
                    <button key={p} onClick={() => { setOrderPanel(p); loadOrderPanel(p); }}
                      style={{ padding:"6px 18px", borderRadius:8, border:"1.5px solid", cursor:"pointer",
                        fontFamily:"'Inter',sans-serif", fontSize:"0.8125rem", fontWeight:500,
                        borderColor: orderPanel===p ? "var(--color-primary)":"var(--color-border)",
                        background:  orderPanel===p ? "var(--color-primary)":"white",
                        color:       orderPanel===p ? "white":"var(--color-text-body)" }}>
                      {({courses:"Courses",themes:"Themes",modules:"Modules",lessons:"Lessons"})[p]}
                    </button>
                  ))}
                </div>

                {orderPanel === "modules" && (
                  <div style={{ display:"flex", gap:10, marginBottom:16, flexWrap:"wrap" }}>
                    <select value={orderFilter.course} onChange={e => { const f={...orderFilter,course:e.target.value}; setOrderFilter(f); loadOrderPanel("modules",f); }}
                      style={{ padding:"6px 10px", borderRadius:8, border:"1px solid var(--color-border)", fontSize:"0.8125rem" }}>
                      <option value="">All Courses</option>
                      {orderCourses.map(c => <option key={c.course_id} value={c.course_id}>{c.course_name}</option>)}
                    </select>
                    <select value={orderFilter.theme} onChange={e => { const f={...orderFilter,theme:e.target.value}; setOrderFilter(f); loadOrderPanel("modules",f); }}
                      style={{ padding:"6px 10px", borderRadius:8, border:"1px solid var(--color-border)", fontSize:"0.8125rem" }}>
                      <option value="">All Themes</option>
                      {orderThemes.map(t => <option key={t.theme_id} value={t.theme_id}>{t.title}</option>)}
                    </select>
                  </div>
                )}

                {orderPanel === "lessons" && (
                  <div style={{ display:"flex", gap:10, marginBottom:16, flexWrap:"wrap" }}>
                    <select value={orderFilter.course} onChange={async e => {
                        const f={...orderFilter,course:e.target.value,theme:"",module:""};
                        setOrderFilter(f); setOrderModules([]); setOrderLessons([]);
                        let q="?select=module_id,module_name,sort_order&order=sort_order";
                        if (f.course) q+="&course_id=eq."+f.course;
                        setOrderModules(await supabase("modules",q) || []);
                      }}
                      style={{ padding:"6px 10px", borderRadius:8, border:"1px solid var(--color-border)", fontSize:"0.8125rem" }}>
                      <option value="">All Courses</option>
                      {orderCourses.map(c => <option key={c.course_id} value={c.course_id}>{c.course_name}</option>)}
                    </select>
                    <select value={orderFilter.theme} onChange={async e => {
                        const f={...orderFilter,theme:e.target.value,module:""};
                        setOrderFilter(f); setOrderLessons([]);
                        let q="?select=module_id,module_name,sort_order&order=sort_order";
                        if (f.course) q+="&course_id=eq."+f.course;
                        if (f.theme)  q+="&theme_id=eq."+f.theme;
                        setOrderModules(await supabase("modules",q) || []);
                      }}
                      style={{ padding:"6px 10px", borderRadius:8, border:"1px solid var(--color-border)", fontSize:"0.8125rem" }}>
                      <option value="">All Themes</option>
                      {orderThemes.map(t => <option key={t.theme_id} value={t.theme_id}>{t.title}</option>)}
                    </select>
                    <select value={orderFilter.module} onChange={e => { const f={...orderFilter,module:e.target.value}; setOrderFilter(f); loadOrderPanel("lessons",f); }}
                      style={{ padding:"6px 10px", borderRadius:8, border:"1px solid var(--color-border)", fontSize:"0.8125rem" }}>
                      <option value="">Select Module</option>
                      {orderModules.map(m => <option key={m.module_id} value={m.module_id}>{m.module_name}</option>)}
                    </select>
                  </div>
                )}

                {orderMsg && <div className={"crud-msg "+(orderMsg.includes("failed")?"err":"ok")} style={{ marginBottom:12 }}>{orderMsg}</div>}

                {orderLoading && <div style={{ color:"var(--color-text-body)", fontSize:"0.9rem", padding:"12px 0" }}>Loading…</div>}

                {!orderLoading && (
                  <div className="admin-table-wrap">
                    <table className="admin-table">
                      <thead><tr>
                        <th style={{ width:32 }}></th>
                        <th>#</th>
                        <th>Name</th>
                        <th style={{ width:80 }}>Reorder</th>
                      </tr></thead>
                      <tbody>
                        {(({courses:orderCourses,themes:orderThemes,modules:orderModules,lessons:orderLessons})[orderPanel]||[]).length === 0 && (
                          <tr><td colSpan={4} style={{ color:"var(--color-text-body)", padding:"16px", textAlign:"center" }}>
                            {orderPanel==="modules"||orderPanel==="lessons" ? "Select filters above to load items." : "No items found."}
                          </td></tr>
                        )}
                        {(({courses:orderCourses,themes:orderThemes,modules:orderModules,lessons:orderLessons})[orderPanel]||[]).map((row, idx) => {
                          const idKey  ={courses:"course_id",themes:"theme_id",modules:"module_id",lessons:"lesson_id"}[orderPanel];
                          const nameKey={courses:"course_name",themes:"title",modules:"module_name",lessons:"lesson_name"}[orderPanel];
                          const allItems=({courses:orderCourses,themes:orderThemes,modules:orderModules,lessons:orderLessons})[orderPanel]||[];
                          return (
                            <tr key={row[idKey]} draggable
                              onDragStart={() => setOrderDragIdx(idx)}
                              onDragOver={e => e.preventDefault()}
                              onDrop={() => orderDrop(orderPanel, idx)}
                              style={{ background:orderDragIdx===idx?"#FFF8EE":"white", cursor:"grab" }}>
                              <td style={{ color:"#aaa", fontSize:"1rem", textAlign:"center", userSelect:"none" }}>⠿</td>
                              <td style={{ color:"var(--color-text-body)", fontSize:"0.8rem", width:36 }}>{idx+1}</td>
                              <td style={{ fontWeight:500 }}>{row[nameKey]}</td>
                              <td><div style={{ display:"flex", gap:4 }}>
                                <button onClick={() => orderMove(orderPanel,idx,-1)} disabled={idx===0||orderSaving}
                                  style={{ padding:"2px 8px", borderRadius:6, border:"1px solid var(--color-border)", background:"white", cursor:"pointer", fontSize:"0.8rem" }}>↑</button>
                                <button onClick={() => orderMove(orderPanel,idx,1)} disabled={idx===allItems.length-1||orderSaving}
                                  style={{ padding:"2px 8px", borderRadius:6, border:"1px solid var(--color-border)", background:"white", cursor:"pointer", fontSize:"0.8rem" }}>↓</button>
                              </div></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
    </>
  );
}
