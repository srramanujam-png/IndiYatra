import { useState, useEffect } from "react";
import { supabase, SAFFRON } from "../lib/supabase";
import {
  supabaseClient,
  adminGetUsers, 
  adminSaveOrder,
  uploadContentImage,
  getTeamMembers, adminSetEditorialRole } from "../lib/auth";
import { globalStyles } from "../styles/global";
import PageHeader from "../components/PageHeader";
import MapAdminTab from "../components/map/MapAdminTab";
import ImportTab from "../components/admin/ImportTab";
import TokensTab from "../components/admin/TokensTab";
import CommentsTab from "../components/admin/CommentsTab";
import OrderTab from "../components/admin/OrderTab";
import FeaturedTab from "../components/admin/FeaturedTab";
import BadgesTab from "../components/admin/BadgesTab";
import ResultsTab from "../components/admin/ResultsTab";
import SeriesUsersTab from "../components/admin/SeriesUsersTab";
import ErrorsTab from "../components/admin/ErrorsTab";
import { IS_SERIES, SERIES_COURSE_ID } from "../series/config";
import TaxonomyTab from "../components/admin/TaxonomyTab";
import styles from "./AdminPage.css?raw";

const TABS = ["Overview", "Results", "Users", "Errors", "Team", "Comments", "Tokens", "Content", "Taxonomy", "Badges", "Map", "Featured", "Order", "Import"];

// 2.9 (ED-A): global editorial roles grantable from the Team tab
const EDITORIAL_ROLE_OPTIONS = [
  { value: "",           label: "— none —" },
  { value: "editor",     label: "Editor" },
  { value: "verifier",   label: "Verifier" },
  { value: "supervisor", label: "Supervisor" },
  { value: "creator",    label: "Creator" },
];
const CONTENT_SUBS = ["Levels", "Courses", "Themes", "Modules", "Lessons", "Snippets"];


export default function AdminPage({
  isAdmin, defaultTab = "Overview",
}) {
  const [activeTab,    setActiveTab]    = useState(defaultTab);
  const [contentSub,   setContentSub]   = useState("Levels");

  // ── Overview ────────────────────────────────────────────────────────────────
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [courses,   setCourses]   = useState([]);
  const [modCount,  setModCount]  = useState(0);
  const [lesCount,  setLesCount]  = useState(0);
  const [snipCount, setSnipCount] = useState(0);
  const [courseStats, setCourseStats] = useState([]);

  // ── Users ────────────────────────────────────────────────────────────────────
  const [usersLoading, setUsersLoading] = useState(false);

  // ── Team (2.9 / ED-A) ────────────────────────────────────────────────────────
  const [team,        setTeam]        = useState(null);   // null = not loaded
  const [teamLoading, setTeamLoading] = useState(false);
  const [teamMsg,     setTeamMsg]     = useState("");
  const [teamSaving,  setTeamSaving]  = useState(null);   // profile_id being saved
  const [users,      setUsers]      = useState(null);
  const [userSearch, setUserSearch] = useState("");

  // ── Content ──────────────────────────────────────────────────────────────────
  const [contentData,    setContentData]    = useState({});
  const [contentLoading, setContentLoading] = useState(false);
  const [contentMsg,     setContentMsg]     = useState({ text: "", ok: true });
  const [editId,         setEditId]         = useState(null);
  const [editData,       setEditData]       = useState({});
  const [showAdd,        setShowAdd]        = useState(false);
  const [addData,        setAddData]        = useState({});
  const [editImgUploading, setEditImgUploading] = useState(false); // cover_image_url upload — edit form
  const [addImgUploading,  setAddImgUploading]  = useState(false); // cover_image_url upload — add form
  const [langs,          setLangs]          = useState([]);
  const [snipLang,       setSnipLang]       = useState("en");

  // ── Content filters + drag ───────��─────────────────────────────────────────────
  const [refData,        setRefData]        = useState({ levels: [], themes: [], modules: [], lessons: [] });
  const [moduleFilter,   setModuleFilter]   = useState({ course: "", level: "", theme: "" });
  const [lessonFilter,   setLessonFilter]   = useState({ module: "" });
  const [snippetFilter,  setSnippetFilter]  = useState({ lesson: "" });
  const [dragId,         setDragId]         = useState(null);
  const [dragOverId,     setDragOverId]     = useState(null);
  const [dragSaving,     setDragSaving]     = useState(false);

  // ── Load overview on mount ───────────────────────────────────────────────────
  useEffect(() => {
    if (!isAdmin) return;
    async function load() {
      const [courseData, modData, lesData, snipData, langData] = await Promise.all([
        supabase("courses",      "?select=course_id,course_name,course_number&order=course_number"),
        supabase("modules",      "?select=module_id,course_id"),
        supabase("lessons",      "?select=lesson_id,module_id"),
        supabase("snippet_core", "?select=snippet_id"),
        supabase("languages",    "?select=language_id,language&order=language"),
      ]);
      const mods = modData || [];
      const lesArr = lesData || [];
      const modsByCourse = {};
      mods.forEach(m => { modsByCourse[m.course_id] = (modsByCourse[m.course_id] || 0) + 1; });
      const modToCourse = {};
      mods.forEach(m => { modToCourse[m.module_id] = m.course_id; });
      const lesByCourse = {};
      lesArr.forEach(l => {
        const cid = modToCourse[l.module_id];
        if (cid) lesByCourse[cid] = (lesByCourse[cid] || 0) + 1;
      });
      const cs = (courseData || []).map(c => ({ ...c, modules: modsByCourse[c.course_id] || 0, lessons: lesByCourse[c.course_id] || 0 }));
      setCourses(courseData || []);
      setModCount(mods.length);
      setLesCount(lesArr.length);
      setSnipCount((snipData || []).length);
      setCourseStats(cs);
      setLangs(langData || []);
      setOverviewLoading(false);
    }
    load();
  }, [isAdmin]);

  // ── Tab switch loader ────────────────────────────────────────────────────────
  useEffect(() => {
    if (!isAdmin) return;
    if (activeTab === "Users"    && users === null && !IS_SERIES) loadUsers();
    if (activeTab === "Team"     && team === null)    loadTeam();
    if (activeTab === "Team"     && users === null)   loadUsers();  // for the add-member picker
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, isAdmin]);

  // Load filter reference data once when Content tab is first opened
  useEffect(() => {
    if (!isAdmin || activeTab !== "Content" || refData.levels.length) return;
    Promise.all([
      supabase("levels",  "?select=level_id,title&order=title"),
      supabase("themes",  "?select=theme_id,title&order=title"),
      supabase("modules", "?select=module_id,module_name&order=module_name"),
      supabase("lessons", "?select=lesson_id,lesson_name&order=lesson_name"),
    ]).then(([l, t, m, les]) =>
      setRefData({ levels: l || [], themes: t || [], modules: m || [], lessons: les || [] })
    );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, isAdmin]);

  useEffect(() => {
    if (!isAdmin || activeTab !== "Content") return;
    loadContent(contentSub);
    setEditId(null); setShowAdd(false); setAddData({}); setEditData({});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contentSub, activeTab, isAdmin]);

  // ── Load helpers ─────────────────────────────────────────────────────────────
  async function loadUsers() {
    setUsersLoading(true);
    const { data } = await adminGetUsers();
    setUsers(data || []);
    setUsersLoading(false);
  }

  async function loadTeam() {
    setTeamLoading(true);
    setTeamMsg("");
    const { data, error } = await getTeamMembers();
    if (error) setTeamMsg("Couldn't load team — run supabase/phase2_editorial_roles.sql first. (" + (error.message || "") + ")");
    setTeam(data || []);
    setTeamLoading(false);
  }

  async function handleSetRole(profileId, role) {
    setTeamSaving(profileId);
    setTeamMsg("");
    const { error } = await adminSetEditorialRole(profileId, role || null);
    if (error) setTeamMsg("Role change failed: " + (error.message || "unknown error"));
    else await loadTeam();
    setTeamSaving(null);
  }

  async function handleAddTeamMember(profileId, role) {
    if (!profileId || !role) return;
    await handleSetRole(profileId, role);
  }

  async function loadContent(sub, fMod, fLes, fSnip) {
    // Use passed-in filters, falling back to current state (for programmatic calls)
    const mf = fMod  !== undefined ? fMod  : moduleFilter;
    const lf = fLes  !== undefined ? fLes  : lessonFilter;
    const sf = fSnip !== undefined ? fSnip : snippetFilter;
    setContentLoading(true);

    if (sub === "Levels") {
      setContentData(prev => ({ ...prev, Levels: [] }));
      const d = await supabase("levels", "?select=*&order=level_number");
      setContentData(prev => ({ ...prev, Levels: d || [] }));
    } else if (sub === "Courses") {
      const d = await supabase("courses", "?select=*&order=course_number");
      setContentData(prev => ({ ...prev, Courses: d || [] }));
    } else if (sub === "Themes") {
      const d = await supabase("themes", "?select=*&order=theme_id");
      setContentData(prev => ({ ...prev, Themes: d || [] }));
    } else if (sub === "Modules") {
      let q = "?select=*&order=module_number";
      if (mf.course) q += "&course_id=eq." + mf.course;
      if (mf.level)  q += "&level_id=eq."  + mf.level;
      if (mf.theme)  q += "&theme_id=eq."  + mf.theme;
      const d = await supabase("modules", q);
      setContentData(prev => ({ ...prev, Modules: d || [] }));
    } else if (sub === "Lessons") {
      let q = "?select=*&order=lesson_number";
      if (lf.module) q += "&module_id=eq." + lf.module;
      const d = await supabase("lessons", q);
      setContentData(prev => ({ ...prev, Lessons: d || [] }));
    } else if (sub === "Snippets") {
      if (sf.lesson) {
        // Load snippets ordered by lesson_snippet_mapping.order_index for this lesson
        const mapping = await supabase("lesson_snippet_mapping",
          "?select=snippet_id,order_index&lesson_id=eq." + sf.lesson + "&order=order_index");
        const ids = (mapping || []).map(m => m.snippet_id);
        if (ids.length) {
          const snipData = await supabase("snippet_core", "?select=*&snippet_id=in.(" + ids.join(",") + ")");
          const trans    = await supabase("snippet_translations",
            "?snippet_id=in.(" + ids.join(",") + ")&language=eq." + snipLang + "&select=snippet_id,hook,explanation,key_term");
          const transMap = {}, orderMap = {};
          (trans   || []).forEach(t => { transMap[t.snippet_id] = t; });
          (mapping || []).forEach(m => { orderMap[m.snippet_id] = m.order_index ?? 999; });
          const rows = (snipData || [])
            .map(s => ({ ...s, _trans: transMap[s.snippet_id] || {}, _order_index: orderMap[s.snippet_id] }))
            .sort((a, b) => a._order_index - b._order_index);
          setContentData(prev => ({ ...prev, Snippets: rows }));
        } else {
          setContentData(prev => ({ ...prev, Snippets: [] }));
        }
      } else {
        const data = await supabase("snippet_core", "?select=*&order=snippet_id&limit=200");
        const ids  = (data || []).map(s => s.snippet_id).join(",");
        const trans = ids ? await supabase("snippet_translations",
          "?snippet_id=in.(" + ids + ")&language=eq." + snipLang + "&select=snippet_id,hook,explanation,key_term") : [];
        const transMap = {};
        (trans || []).forEach(t => { transMap[t.snippet_id] = t; });
        setContentData(prev => ({ ...prev, Snippets: (data || []).map(s => ({ ...s, _trans: transMap[s.snippet_id] || {} })) }));
      }
    }
    setContentLoading(false);
  }


  // ── Content CRUD helpers ─────────────────────────────────────────────────────
  function showMsg(text, ok = true) {
    setContentMsg({ text, ok });
    setTimeout(() => setContentMsg({ text: "", ok: true }), 3000);
  }

  function getTable(sub) {
    return { Levels: "levels", Courses: "courses", Themes: "themes", Modules: "modules", Lessons: "lessons", Snippets: "snippet_core" }[sub];
  }

  function getPK(sub) {
    return { Levels: "level_id", Courses: "course_id", Themes: "theme_id", Modules: "module_id", Lessons: "lesson_id", Snippets: "snippet_id" }[sub];
  }

  async function handleSaveEdit() {
    const table = getTable(contentSub);
    const pk = getPK(contentSub);
    const { [pk]: _, _trans, ...fields } = editData;
    const { error } = await supabaseClient.from(table).update(fields).eq(pk, editId);
    if (error) { showMsg("Save failed: " + error.message, false); return; }
    if (contentSub === "Snippets" && editData._trans) {
      const tFields = { hook: editData._trans.hook, explanation: editData._trans.explanation, key_term: editData._trans.key_term };
      await supabaseClient.from("snippet_translations").upsert({ snippet_id: editId, language: snipLang, ...tFields }, { onConflict: "snippet_id,language" });
    }
    setContentData(prev => {
      const list = (prev[contentSub] || []).map(r => r[pk] === editId ? { ...r, ...fields, ...(contentSub === "Snippets" ? { _trans: { ...(r._trans || {}), ...(editData._trans || {}) } } : {}) } : r);
      return { ...prev, [contentSub]: list };
    });
    setEditId(null); setEditData({});
    showMsg("Saved.");
  }

  async function handleAdd() {
    const table = getTable(contentSub);
    const pk = getPK(contentSub);
    if (!addData[pk]?.trim()) { showMsg("ID is required.", false); return; }
    const { _trans, ...coreData } = addData;
    const { error } = await supabaseClient.from(table).insert(coreData);
    if (error) { showMsg("Add failed: " + error.message, false); return; }
    if (contentSub === "Snippets" && _trans) {
      await supabaseClient.from("snippet_translations").insert({ snippet_id: addData[pk], language: snipLang, ..._trans });
    }
    showMsg("Added.");
    setShowAdd(false); setAddData({});
    loadContent(contentSub);
  }

  async function handleDelete(id) {
    const table = getTable(contentSub);
    const pk = getPK(contentSub);
    if (!window.confirm(`Delete "${id}"? This cannot be undone.`)) return;
    const { error } = await supabaseClient.from(table).delete().eq(pk, id);
    if (error) { showMsg("Delete failed: " + error.message, false); return; }
    setContentData(prev => ({ ...prev, [contentSub]: (prev[contentSub] || []).filter(r => r[pk] !== id) }));
    showMsg("Deleted.");
  }

  // ── Drag-and-drop reorder handler ───────────────────────────────────────────
  async function handleDrop(targetId) {
    if (!dragId || dragId === targetId) { setDragId(null); setDragOverId(null); return; }
    const pk = getPK(contentSub);
    const rows = (contentData[contentSub] || []).slice();
    const fromIdx = rows.findIndex(r => r[pk] === dragId);
    const toIdx   = rows.findIndex(r => r[pk] === targetId);
    if (fromIdx === -1 || toIdx === -1) { setDragId(null); setDragOverId(null); return; }
    const [moved] = rows.splice(fromIdx, 1);
    rows.splice(toIdx, 0, moved);
    setContentData(prev => ({ ...prev, [contentSub]: rows }));
    setDragId(null); setDragOverId(null);
    setDragSaving(true);
    let type, items;
    if (contentSub === "Modules") {
      type = "modules"; items = rows.map((r, i) => ({ module_id: r.module_id, module_number: i + 1 }));
    } else if (contentSub === "Lessons") {
      type = "lessons"; items = rows.map((r, i) => ({ lesson_id: r.lesson_id, lesson_number: i + 1 }));
    } else {
      type = "snippets"; items = rows.map((r, i) => ({ snippet_id: r.snippet_id, order_index: i + 1 }));
    }
    const { errors } = await adminSaveOrder(type, items, snippetFilter.lesson);
    setDragSaving(false);
    showMsg(errors.length ? "Reorder failed: " + errors[0] : "Order saved ✓");
  }

  // ── Cover image upload (Courses / Themes / Modules / Lessons — Content tab) ──
  // Resizes client-side to a 400px-tall JPEG before upload, same treatment
  // EditorPage uses for snippet images, so file sizes stay small and
  // consistent across the app's image pipeline.
  function resizeCoverImage(file) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const objUrl = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(objUrl);
        const targetH = 400;
        const ratio   = targetH / img.naturalHeight;
        const targetW = Math.round(img.naturalWidth * ratio);
        const canvas  = document.createElement("canvas");
        canvas.width  = targetW;
        canvas.height = targetH;
        canvas.getContext("2d").drawImage(img, 0, 0, targetW, targetH);
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("toBlob failed")),
          "image/jpeg", 0.88);
      };
      img.onerror = reject;
      img.src = objUrl;
    });
  }

  async function handleCoverImageSelect(file, isAdd) {
    if (!file) return;
    const pk = getPK(contentSub);
    const entityType = getTable(contentSub); // "courses" | "themes" | "modules" | "lessons"
    const entityId = isAdd ? (addData[pk]?.trim() || "unsaved") : editId;
    const setUploading = isAdd ? setAddImgUploading : setEditImgUploading;
    const setData      = isAdd ? setAddData         : setEditData;
    setUploading(true);
    try {
      const resized = await resizeCoverImage(file);
      const { url, error } = await uploadContentImage(resized, entityType, entityId);
      if (error) { showMsg("Image upload failed: " + error.message, false); return; }
      setData(d => ({ ...d, cover_image_url: url }));
      showMsg("Image uploaded ✓");
    } catch (err) {
      showMsg("Image resize failed: " + err.message, false);
    } finally {
      setUploading(false);
    }
  }

  // Compact preview + upload/replace/remove control shared by the edit and
  // add forms for the cover_image_url field.
  function renderCoverImageField(url, uploading, onSelect, onRemove) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        {url ? (
          <img src={url} alt="" style={{ width: 56, height: 56, borderRadius: 10, objectFit: "cover", border: "1px solid var(--color-border)" }} />
        ) : (
          <div style={{ width: 56, height: 56, borderRadius: 10, background: "var(--color-border-muted)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "0.625rem", color: "#aaa", textAlign: "center" }}>
            No image
          </div>
        )}
        <label className="btn-outline" style={{ padding: "6px 14px", minHeight: 32, fontSize: "0.8125rem", cursor: uploading ? "default" : "pointer", opacity: uploading ? 0.6 : 1 }}>
          {uploading ? "Uploading…" : url ? "Replace" : "Upload"}
          <input type="file" accept="image/*" style={{ display: "none" }} disabled={uploading}
            onChange={e => onSelect(e.target.files?.[0])} />
        </label>
        {url && !uploading && (
          <button type="button" className="btn-outline" style={{ padding: "6px 12px", minHeight: 32, fontSize: "0.8125rem" }} onClick={onRemove}>
            Remove
          </button>
        )}
      </div>
    );
  }

  // ── Helpers ──────────────────────────────────────────────────────────────────
  const fmtDate = ts => ts ? new Date(ts).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—";
  const filteredUsers = (users || []).filter(u => !userSearch || (u.display_name || "").toLowerCase().includes(userSearch.toLowerCase()));

  // ── Content sub-tab columns config ───────────────────────────────────────────
  function getColumns(sub) {
    if (sub === "Levels")   return ["level_id","title","level_number"];
    if (sub === "Courses")  return ["course_id","course_name","course_number","description","sequential_unlock","cover_image_url"];
    if (sub === "Themes")   return ["theme_id","title","description","cover_image_url"];
    if (sub === "Modules")  return ["module_id","module_name","module_number","course_id","level_id","theme_id","visibility","description","cover_image_url"];
    if (sub === "Lessons")  return ["lesson_id","lesson_name","lesson_number","module_id","lesson_description","cover_image_url"];
    if (sub === "Snippets") return ["snippet_id","difficulty_level","snippet_value","_hook"];
    return [];
  }

  function getDisplayCols(sub) {
    if (sub === "Levels")   return ["level_id","title","level_number"];
    if (sub === "Courses")  return ["course_id","course_name","course_number","sequential_unlock"];
    if (sub === "Themes")   return ["theme_id","title"];
    if (sub === "Modules")  return ["module_id","module_name","course_id","level_id","visibility"];
    if (sub === "Lessons")  return ["lesson_id","lesson_name","module_id"];
    if (sub === "Snippets") return ["snippet_id","difficulty_level","snippet_value","hook"];
    return [];
  }

  function cellVal(row, col, sub) {
    if (sub === "Snippets" && col === "hook") return row._trans?.hook || "—";
    if (typeof row[col] === "boolean") return row[col] ? "Yes" : "No";
    const v = row[col];
    if (v === null || v === undefined) return "—";
    return String(v).slice(0, 60) + (String(v).length > 60 ? "…" : "");
  }

  function colLabel(col) {
    return col.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());
  }

  function renderEditForm(sub, row, pk, extraCols = 0) {
    const cols = getColumns(sub);
    return (
      <tr className="crud-form-row" key={"edit-" + row[pk]}>
        <td colSpan={getDisplayCols(sub).length + 1 + extraCols}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 10, marginBottom: 10 }}>
            {cols.map(col => {
              if (col === "_hook") return null;
              const isId = col === pk;
              const val = editData[col] !== undefined ? editData[col] : (row[col] ?? "");
              if (col === "cover_image_url") {
                return (
                  <div key={col} style={{ gridColumn: "span 2" }}>
                    <label style={{ fontSize: "0.75rem", color: "#aaa", fontWeight: 700, display: "block", marginBottom: 3 }}>Cover Image</label>
                    {renderCoverImageField(
                      val,
                      editImgUploading,
                      file => handleCoverImageSelect(file, false),
                      () => setEditData(d => ({ ...d, cover_image_url: "" })),
                    )}
                  </div>
                );
              }
              return (
                <div key={col}>
                  <label style={{ fontSize: "0.75rem", color: "#aaa", fontWeight: 700, display: "block", marginBottom: 3 }}>{colLabel(col)}</label>
                  {typeof row[col] === "boolean" ? (
                    <select className="crud-select" value={String(editData[col] !== undefined ? editData[col] : row[col])} onChange={e => setEditData(d => ({ ...d, [col]: e.target.value === "true" }))}>
                      <option value="true">Yes</option>
                      <option value="false">No</option>
                    </select>
                  ) : col.includes("description") || col.includes("explanation") || col === "snippet_value" ? (
                    <textarea className="crud-textarea" value={val} readOnly={isId} onChange={e => !isId && setEditData(d => ({ ...d, [col]: e.target.value }))} />
                  ) : (
                    <input className="crud-input" value={val} readOnly={isId} style={isId ? { background: "#f5f0e8", color: "#aaa" } : {}} onChange={e => !isId && setEditData(d => ({ ...d, [col]: e.target.value }))} />
                  )}
                </div>
              );
            })}
            {sub === "Snippets" && (
              <>
                <div>
                  <label style={{ fontSize: "0.75rem", color: "#aaa", fontWeight: 700, display: "block", marginBottom: 3 }}>Hook ({snipLang})</label>
                  <textarea className="crud-textarea" value={editData._trans?.hook ?? (row._trans?.hook || "")} onChange={e => setEditData(d => ({ ...d, _trans: { ...(d._trans || {}), hook: e.target.value } }))} />
                </div>
                <div>
                  <label style={{ fontSize: "0.75rem", color: "#aaa", fontWeight: 700, display: "block", marginBottom: 3 }}>Explanation ({snipLang})</label>
                  <textarea className="crud-textarea" value={editData._trans?.explanation ?? (row._trans?.explanation || "")} onChange={e => setEditData(d => ({ ...d, _trans: { ...(d._trans || {}), explanation: e.target.value } }))} />
                </div>
                <div>
                  <label style={{ fontSize: "0.75rem", color: "#aaa", fontWeight: 700, display: "block", marginBottom: 3 }}>Key Term ({snipLang})</label>
                  <input className="crud-input" value={editData._trans?.key_term ?? (row._trans?.key_term || "")} onChange={e => setEditData(d => ({ ...d, _trans: { ...(d._trans || {}), key_term: e.target.value } }))} />
                </div>
              </>
            )}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn-primary" style={{ padding: "7px 18px", minHeight: 36, fontSize: "0.875rem" }} onClick={handleSaveEdit}>Save</button>
            <button className="btn-outline" style={{ padding: "7px 18px", minHeight: 36, fontSize: "0.875rem" }} onClick={() => { setEditId(null); setEditData({}); }}>Cancel</button>
          </div>
        </td>
      </tr>
    );
  }

  function renderAddForm(sub, pk, extraCols = 0) {
    const cols = getColumns(sub);
    return (
      <tr className="crud-form-row">
        <td colSpan={getDisplayCols(sub).length + 1 + extraCols}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 10, marginBottom: 10 }}>
            {cols.map(col => {
              if (col === "_hook") return null;
              const val = addData[col] ?? "";
              const isBoolean = col === "sequential_unlock";
              if (col === "cover_image_url") {
                return (
                  <div key={col} style={{ gridColumn: "span 2" }}>
                    <label style={{ fontSize: "0.75rem", color: "#aaa", fontWeight: 700, display: "block", marginBottom: 3 }}>Cover Image</label>
                    {renderCoverImageField(
                      val,
                      addImgUploading,
                      file => handleCoverImageSelect(file, true),
                      () => setAddData(d => ({ ...d, cover_image_url: "" })),
                    )}
                    <div style={{ fontSize: "0.6875rem", color: "#bbb", marginTop: 4 }}>
                      Tip: fill in {colLabel(pk)} above first so the upload is filed under the right ID.
                    </div>
                  </div>
                );
              }
              return (
                <div key={col}>
                  <label style={{ fontSize: "0.75rem", color: "#aaa", fontWeight: 700, display: "block", marginBottom: 3 }}>{colLabel(col)}{col === pk ? " *" : ""}</label>
                  {isBoolean ? (
                    <select className="crud-select" value={String(val || "false")} onChange={e => setAddData(d => ({ ...d, [col]: e.target.value === "true" }))}>
                      <option value="false">No</option>
                      <option value="true">Yes</option>
                    </select>
                  ) : col.includes("description") || col.includes("explanation") || col === "snippet_value" ? (
                    <textarea className="crud-textarea" placeholder={col} value={val} onChange={e => setAddData(d => ({ ...d, [col]: e.target.value }))} />
                  ) : (
                    <input className="crud-input" placeholder={col === pk ? "Required" : col} value={val} onChange={e => setAddData(d => ({ ...d, [col]: e.target.value }))} />
                  )}
                </div>
              );
            })}
            {sub === "Snippets" && (
              <>
                <div>
                  <label style={{ fontSize: "0.75rem", color: "#aaa", fontWeight: 700, display: "block", marginBottom: 3 }}>Hook ({snipLang})</label>
                  <textarea className="crud-textarea" value={addData._trans?.hook || ""} onChange={e => setAddData(d => ({ ...d, _trans: { ...(d._trans || {}), hook: e.target.value } }))} />
                </div>
                <div>
                  <label style={{ fontSize: "0.75rem", color: "#aaa", fontWeight: 700, display: "block", marginBottom: 3 }}>Explanation ({snipLang})</label>
                  <textarea className="crud-textarea" value={addData._trans?.explanation || ""} onChange={e => setAddData(d => ({ ...d, _trans: { ...(d._trans || {}), explanation: e.target.value } }))} />
                </div>
              </>
            )}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn-primary" style={{ padding: "7px 18px", minHeight: 36, fontSize: "0.875rem" }} onClick={handleAdd}>Add</button>
            <button className="btn-outline" style={{ padding: "7px 18px", minHeight: 36, fontSize: "0.875rem" }} onClick={() => { setShowAdd(false); setAddData({}); }}>Cancel</button>
          </div>
        </td>
      </tr>
    );
  }

  // ── RENDER ───────────────────────────────────────────────────────────────────
  return (
    <>
      <style>{globalStyles + styles}</style>
      <PageHeader />

      {!isAdmin ? (
        <div className="admin-denied"><h2>Access Denied</h2><p>You need an admin role to view this page.</p></div>
      ) : (
        <>
          <div style={{ padding:'32px 2rem 0', maxWidth:1440, margin:'0 auto' }}>
            <h1 style={{ fontFamily:"'Oswald',sans-serif", fontWeight:700, fontSize:'2rem', color:'var(--color-text-main)', margin:'0 0 6px' }}>Admin Dashboard</h1>
            <p style={{ fontFamily:"'Nunito Sans',sans-serif", fontSize:'0.9375rem', color:'var(--color-text-body)', margin:0 }}>Manage content, users, tokens, and platform settings.</p>
          </div>

          <div className="admin-tabs">
            {TABS.map(t => <button key={t} className={"admin-tab-btn" + (activeTab === t ? " active" : "")} onClick={() => setActiveTab(t)}>{t}</button>)}
          </div>

          <div className="page-wrap">

            {/* ── OVERVIEW ─────────────────────────────────────────────── */}
            {activeTab === "Overview" && (
              overviewLoading ? <p style={{ color: "#aaa", padding: "40px 0" }}>Loading…</p> : <>
                <div className="admin-stat-grid">
                  {[["Courses", courses.length], ["Modules", modCount], ["Lessons", lesCount], ["Snippets", snipCount]].map(([l, v]) => (
                    <div key={l} className="admin-stat-card">
                      <div className="admin-stat-val">{v}</div>
                      <div className="admin-stat-lbl">{l}</div>
                    </div>
                  ))}
                </div>
                <div className="page-section">
                  <div className="page-section-head"><div className="page-section-title">Per-Course Breakdown</div></div>
                  <div className="admin-table-wrap">
                    <table className="admin-table">
                      <thead><tr><th>Course</th><th>Modules</th><th>Lessons</th></tr></thead>
                      <tbody>{courseStats.map(c => <tr key={c.course_id}><td style={{ fontWeight: 600 }}>{c.course_name}</td><td>{c.modules}</td><td>{c.lessons}</td></tr>)}</tbody>
                    </table>
                  </div>
                </div>
              </>
            )}

            {/* ── USERS ────────────────────────────────────────────────── */}
            {activeTab === "Users" && IS_SERIES && <SeriesUsersTab active courseId={SERIES_COURSE_ID} />}
            {activeTab === "Errors" && <ErrorsTab active />}
            {activeTab === "Users" && !IS_SERIES && (
              <div className="page-section">
                <div className="page-section-head">
                  <div className="page-section-title">Registered Users</div>
                  {users && <div className="page-section-meta">{users.length} total</div>}
                </div>
                <div style={{ marginBottom: 16 }}>
                  <input className="admin-search" placeholder="Search by name…" value={userSearch} onChange={e => setUserSearch(e.target.value)} />
                </div>
                {usersLoading ? <p style={{ color: "#aaa" }}>Loading…</p> : (
                  <div className="admin-table-wrap">
                    <table className="admin-table">
                      <thead><tr><th>Name</th><th>Role</th><th>Joined</th><th>Lessons</th><th>Dharma</th></tr></thead>
                      <tbody>
                        {filteredUsers.map(u => (
                          <tr key={u.profile_id}>
                            <td style={{ fontWeight: 600 }}>{u.display_name || <span style={{ color: "#bbb" }}>—</span>}</td>
                            <td><span className={"role-pill " + (u.role_id !== "ROLE_04" ? "admin" : "learner")}>{u.role_name}</span></td>
                            <td style={{ color: "var(--color-text-muted)" }}>{fmtDate(u.created_at)}</td>
                            <td>{u.lessons_completed}</td>
                            <td>{u.dharma_points.toLocaleString()}</td>
                          </tr>
                        ))}
                        {filteredUsers.length === 0 && <tr><td colSpan={5} style={{ textAlign: "center", color: "#aaa", padding: "32px" }}>No users found</td></tr>}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ── TEAM (2.9 / ED-A — editorial roles without SQL) ───────── */}
            {activeTab === "Team" && (
              <div className="page-section">
                <div className="page-section-head">
                  <div className="page-section-title">Editorial Team</div>
                  {team && <div className="page-section-meta">{team.length} member{team.length === 1 ? "" : "s"}</div>}
                </div>
                <p style={{ color: "var(--color-text-muted)", fontSize: "0.85rem", margin: "0 0 16px" }}>
                  Grant or change global editorial roles here — no SQL needed. Per-content task
                  assignment stays in the Editorial Workspace (Supervise → Assign Tasks).
                </p>
                {teamMsg && <p style={{ color: "var(--color-danger)", fontSize: "0.85rem" }}>{teamMsg}</p>}

                {/* Add member */}
                <TeamAddRow users={users || []} team={team || []} onAdd={handleAddTeamMember} busy={!!teamSaving} />

                {teamLoading ? <p style={{ color: "#aaa" }}>Loading…</p> : (
                  <div className="admin-table-wrap">
                    <table className="admin-table">
                      <thead><tr><th>Name</th><th>Global roles</th><th>Open assignments</th><th>Set role</th></tr></thead>
                      <tbody>
                        {(team || []).map(m => {
                          const editorialRole = ["supervisor", "verifier", "editor", "creator"]
                            .find(r => (m.global_roles || []).includes(r)) || "";
                          return (
                            <tr key={m.profile_id}>
                              <td style={{ fontWeight: 600 }}>{m.display_name}</td>
                              <td>
                                {(m.global_roles || []).length === 0
                                  ? <span style={{ color: "#bbb" }}>assignments only</span>
                                  : m.global_roles.map(r => (
                                      <span key={r} className={"role-pill " + (r === "admin" ? "admin" : "learner")} style={{ marginRight: 4 }}>{r}</span>
                                    ))}
                              </td>
                              <td>{m.assignment_count}</td>
                              <td>
                                <select
                                  value={editorialRole}
                                  disabled={teamSaving === m.profile_id}
                                  onChange={e => handleSetRole(m.profile_id, e.target.value || null)}
                                  style={{ padding: "6px 8px", borderRadius: 8, border: "1px solid var(--color-border)" }}
                                >
                                  {EDITORIAL_ROLE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                                </select>
                                {teamSaving === m.profile_id && <span style={{ marginLeft: 8, color: "var(--color-text-muted)" }}>Saving…</span>}
                              </td>
                            </tr>
                          );
                        })}
                        {(team || []).length === 0 && !teamLoading && (
                          <tr><td colSpan={4} style={{ textAlign: "center", color: "#aaa", padding: "32px" }}>
                            No editorial team yet — add your first member above.
                          </td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ── COMMENTS (moderation queue — roadmap 1.5) ─────────────── */}
            <CommentsTab active={activeTab === "Comments"} isAdmin={isAdmin} />

            {/* ── TOKENS ───────────────────────────────────────────────── */}
            <TokensTab active={activeTab === "Tokens"} isAdmin={isAdmin} users={users} />

            {/* ── CONTENT ──────────────────────────────────────────────── */}
            {activeTab === "Content" && (
              <div className="page-section">
                <div className="page-section-head">
                  <div className="page-section-title">Content Management</div>
                  {contentSub === "Snippets" && langs.length > 0 && (
                    <select className="crud-select" value={snipLang} onChange={e => { setSnipLang(e.target.value); loadContent("Snippets"); }}>
                      {langs.map(l => <option key={l.language_id} value={l.language_id}>{l.language}</option>)}
                    </select>
                  )}
                </div>
                <div className="admin-sub-tabs">
                  {CONTENT_SUBS.map(s => <button key={s} className={"admin-sub-btn" + (contentSub === s ? " active" : "")} onClick={() => setContentSub(s)}>{s}</button>)}
                </div>

                {contentMsg.text && <div className={"crud-msg " + (contentMsg.ok ? "ok" : "err")}>{contentMsg.text}</div>}

                {/* ── Filter bars ── */}
                {contentSub === "Modules" && (
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14, alignItems: "center" }}>
                    <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--color-text-muted)" }}>Filter:</span>
                    <select className="crud-select" value={moduleFilter.course} onChange={e => { const f={...moduleFilter,course:e.target.value}; setModuleFilter(f); loadContent("Modules",f,lessonFilter,snippetFilter); }}>
                      <option value="">All Courses</option>
                      {courses.map(c => <option key={c.course_id} value={c.course_id}>{c.course_name}</option>)}
                    </select>
                    <select className="crud-select" value={moduleFilter.level} onChange={e => { const f={...moduleFilter,level:e.target.value}; setModuleFilter(f); loadContent("Modules",f,lessonFilter,snippetFilter); }}>
                      <option value="">All Levels</option>
                      {refData.levels.map(l => <option key={l.level_id} value={l.level_id}>{l.title}</option>)}
                    </select>
                    <select className="crud-select" value={moduleFilter.theme} onChange={e => { const f={...moduleFilter,theme:e.target.value}; setModuleFilter(f); loadContent("Modules",f,lessonFilter,snippetFilter); }}>
                      <option value="">All Themes</option>
                      {refData.themes.map(t => <option key={t.theme_id} value={t.theme_id}>{t.title}</option>)}
                    </select>
                    {(moduleFilter.course||moduleFilter.level||moduleFilter.theme) && (
                      <button style={{ fontSize:"0.78rem",padding:"3px 10px",background:"none",border:"1px solid #ccc",borderRadius:6,cursor:"pointer",color:"#666" }}
                        onClick={() => { const f={course:"",level:"",theme:""}; setModuleFilter(f); loadContent("Modules",f,lessonFilter,snippetFilter); }}>Clear</button>
                    )}
                  </div>
                )}
                {contentSub === "Lessons" && (
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14, alignItems: "center" }}>
                    <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--color-text-muted)" }}>Filter:</span>
                    <select className="crud-select" value={lessonFilter.module} onChange={e => { const f={module:e.target.value}; setLessonFilter(f); loadContent("Lessons",moduleFilter,f,snippetFilter); }}>
                      <option value="">All Modules</option>
                      {refData.modules.map(m => <option key={m.module_id} value={m.module_id}>{m.module_name}</option>)}
                    </select>
                    {lessonFilter.module && (
                      <button style={{ fontSize:"0.78rem",padding:"3px 10px",background:"none",border:"1px solid #ccc",borderRadius:6,cursor:"pointer",color:"#666" }}
                        onClick={() => { const f={module:""}; setLessonFilter(f); loadContent("Lessons",moduleFilter,f,snippetFilter); }}>Clear</button>
                    )}
                  </div>
                )}
                {contentSub === "Snippets" && (
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14, alignItems: "center" }}>
                    <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--color-text-muted)" }}>Filter:</span>
                    <select className="crud-select" value={snippetFilter.lesson} onChange={e => { const f={lesson:e.target.value}; setSnippetFilter(f); loadContent("Snippets",moduleFilter,lessonFilter,f); }}>
                      <option value="">All Snippets (by ID)</option>
                      {refData.lessons.map(l => <option key={l.lesson_id} value={l.lesson_id}>{l.lesson_name}</option>)}
                    </select>
                    {snippetFilter.lesson
                      ? <button style={{ fontSize:"0.78rem",padding:"3px 10px",background:"none",border:"1px solid #ccc",borderRadius:6,cursor:"pointer",color:"#666" }}
                          onClick={() => { const f={lesson:""}; setSnippetFilter(f); loadContent("Snippets",moduleFilter,lessonFilter,f); }}>Clear</button>
                      : <span style={{ fontSize:"0.75rem",color:"#bbb" }}>← select a lesson to enable drag-and-drop reordering</span>
                    }
                  </div>
                )}

                {contentLoading ? <p style={{ color: "#aaa", padding: "20px 0" }}>Loading…</p> : (() => {
                  const rows = contentData[contentSub] || [];
                  const pk = getPK(contentSub);
                  const displayCols = getDisplayCols(contentSub);
                  const canReorder = ["Modules","Lessons"].includes(contentSub)
                    || (contentSub === "Snippets" && !!snippetFilter.lesson);
                  return (
                    <>
                      <div style={{ marginBottom: 14, display: "flex", alignItems: "center", gap: 10 }}>
                        <button className="btn-primary" style={{ padding: "7px 18px", minHeight: 36, fontSize: "0.875rem" }} onClick={() => { setShowAdd(s => !s); setAddData({}); setEditId(null); }}>
                          {showAdd ? "Cancel" : "+ Add New"}
                        </button>
                        {dragSaving && <span style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>Saving order…</span>}
                        {canReorder && !dragSaving && <span style={{ fontSize: "0.75rem", color: "#bbb" }}>⠿ Drag rows to reorder</span>}
                      </div>
                      <div className="admin-table-wrap">
                        <table className="admin-table">
                          <thead>
                            <tr>
                              {canReorder && <th style={{ width: 28 }}></th>}
                              {displayCols.map(c => <th key={c}>{colLabel(c === "hook" ? "Hook (preview)" : c)}</th>)}
                              <th>Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {showAdd && renderAddForm(contentSub, pk, canReorder ? 1 : 0)}
                            {rows.map(row => (
                              editId === row[pk] ? renderEditForm(contentSub, row, pk, canReorder ? 1 : 0) : (
                                <tr key={row[pk]}
                                  draggable={canReorder}
                                  onDragStart={canReorder ? () => setDragId(row[pk]) : undefined}
                                  onDragEnd={canReorder ? () => { setDragId(null); setDragOverId(null); } : undefined}
                                  onDragOver={canReorder ? e => { e.preventDefault(); setDragOverId(row[pk]); } : undefined}
                                  onDrop={canReorder ? () => handleDrop(row[pk]) : undefined}
                                  style={{
                                    opacity: dragId === row[pk] ? 0.4 : 1,
                                    borderTop: dragOverId === row[pk] && dragId !== row[pk] ? "2px solid " + SAFFRON : undefined,
                                    background: dragOverId === row[pk] && dragId !== row[pk] ? SAFFRON + "18" : undefined,
                                  }}
                                >
                                  {canReorder && (
                                    <td style={{ width: 28, textAlign: "center", color: "#ccc", cursor: "grab", userSelect: "none", fontSize: "1.1rem", paddingLeft: 6 }}>⠿</td>
                                  )}
                                  {displayCols.map(c => <td key={c} style={c === pk ? { fontWeight: 600, color: "#555", fontSize: "0.8125rem" } : {}}>{cellVal(row, c, contentSub)}</td>)}
                                  <td style={{ whiteSpace: "nowrap" }}>
                                    <button className="icon-btn" title="Edit" onClick={() => { setEditId(row[pk]); setEditData({ ...row }); setShowAdd(false); }}>✏</button>
                                    <button className="icon-btn danger" title="Delete" onClick={() => handleDelete(row[pk])}>🗑</button>
                                  </td>
                                </tr>
                              )
                            ))}
                            {rows.length === 0 && !showAdd && (
                              <tr><td colSpan={displayCols.length + (canReorder ? 2 : 1)} style={{ textAlign: "center", color: "#aaa", padding: "32px" }}>No records</td></tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </>
                  );
                })()}
              </div>
            )}

            {/* ── TAXONOMY ─────────────────────────────────────────────── */}
            <TaxonomyTab active={activeTab === "Taxonomy"} isAdmin={isAdmin} />

            {/* ── MAP (milestones, labels, temples, plant rules) ─────────── */}
            {activeTab === "Map" && <MapAdminTab />}

            {/* ── BADGES ───────────────────────────────────────────────── */}
            <BadgesTab active={activeTab === "Badges"} isAdmin={isAdmin} />
            <ResultsTab active={activeTab === "Results"} />


            {/* ── FEATURED ────────────────────────────────────────────────── */}
            <FeaturedTab active={activeTab === "Featured"} isAdmin={isAdmin} />

            {/* ── ORDER ──────────────────────────────────────────────────── */}
            <OrderTab active={activeTab === "Order"} isAdmin={isAdmin} />

            {/* ── IMPORT ──────────────────────────────────────────────────── */}
            <ImportTab active={activeTab === "Import"} isAdmin={isAdmin} />


          </div>
        </>
      )}
    </>
  );
}

// ── TeamAddRow (2.9 / ED-A) — pick a user by name, grant a first role ────────
function TeamAddRow({ users, team, onAdd, busy }) {
  const [name, setName] = useState("");
  const [role, setRole] = useState("editor");
  const teamIds = new Set(team.map(m => m.profile_id));
  const candidates = users.filter(u => !teamIds.has(u.profile_id) && u.display_name);
  const match = candidates.find(u => (u.display_name || "").toLowerCase() === name.trim().toLowerCase());

  return (
    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 16 }}>
      <input
        className="admin-search"
        style={{ maxWidth: 260 }}
        list="team-add-users"
        placeholder="Add member — type a name…"
        value={name}
        onChange={e => setName(e.target.value)}
      />
      <datalist id="team-add-users">
        {candidates.map(u => <option key={u.profile_id} value={u.display_name} />)}
      </datalist>
      <select value={role} onChange={e => setRole(e.target.value)}
        style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid var(--color-border)" }}>
        {EDITORIAL_ROLE_OPTIONS.filter(o => o.value).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <button
        className="btn-primary"
        disabled={!match || busy}
        onClick={() => { onAdd(match.profile_id, role); setName(""); }}
        style={{ opacity: !match || busy ? 0.5 : 1 }}
      >
        Add to team
      </button>
      {name.trim() && !match && (
        <span style={{ fontSize: "0.8rem", color: "var(--color-text-muted)" }}>pick an exact name from the list</span>
      )}
    </div>
  );
}
