import { useState, useEffect } from "react";
import { supabase, SAFFRON, HERITAGE, GREEN, DEFAULT_LANG_ID } from "../lib/supabase";
import { globalStyles } from "../styles/global";
import PageHeader from "../components/PageHeader";
import { SkeletonDiscoverResults } from "../components/Skeletons";
import { EMPTY } from "../config/appStrings";
import { useEntityPreview } from "../components/EntityPreview";
import styles from "./DiscoverPage.css?raw";

const TYPE_META = {
  snippet: { label: "Snippet", icon: "✦", color: SAFFRON,  border: "#FF8E0033" },
  lesson:  { label: "Lesson",  icon: "\u{1F4D6}", color: GREEN,   border: "#00924A33" },
  module:  { label: "Module",  icon: "\u{1F4E6}", color: SAFFRON, border: "#FF8E0033" },
  course:  { label: "Course",  icon: "\u{1F393}", color: HERITAGE, border: "#00509E33" },
};

const TYPE_FILTERS = [
  { key: "all",     label: "All" },
  { key: "snippet", label: "Snippets" },
  { key: "lesson",  label: "Lessons" },
  { key: "module",  label: "Modules" },
  { key: "course",  label: "Courses" },
];


export default function DiscoverPage({
  settings, 
  onNavigate, onPlaySnippet,
}) {
  const [terms, setTerms]               = useState([]);
  const [selectedTerm, setSelectedTerm] = useState(null);
  const [typeFilter, setTypeFilter]     = useState("all");
  const [loading, setLoading]           = useState(false);
  const [results, setResults]           = useState({ snippets: [], lessons: [], modules: [], courses: [] });
  const [panelOpen, setPanelOpen]       = useState(false);
  const { openPreview } = useEntityPreview();


  // ── Load taxonomy terms ───────────────────────────────────────────────────
  useEffect(() => {
    async function loadTerms() {
      const [termsData, translData, mapData] = await Promise.all([
        supabase("taxonomy_terms", "?select=term_id,name,type&order=type,name"),
        supabase("taxonomy_term_translations",
          "?select=term_id,name&language_id=eq." + (settings?.languageId || "LANG_03")),
        supabase("content_taxonomy_mapping", "?select=term_id"),
      ]);
      const base = Array.isArray(termsData) ? termsData : [];
      const nameMap = {};
      base.forEach(t => { nameMap[t.term_id] = t.name; });
      if (Array.isArray(translData)) {
        translData.forEach(t => { if (t.name) nameMap[t.term_id] = t.name; });
      }
      const counts = {};
      if (Array.isArray(mapData)) {
        mapData.forEach(m => { counts[m.term_id] = (counts[m.term_id] || 0) + 1; });
      }
      const enriched = base
        .map(t => ({ ...t, displayName: nameMap[t.term_id] || t.name, count: counts[t.term_id] || 0 }))
        .filter(t => t.count > 0)
        .sort((a, b) => b.count - a.count);
      setTerms(enriched);
    }
    loadTerms();
  }, [settings?.languageId]);

  // ── Fetch content when term selected ─────────────────────────────────────
  useEffect(() => {
    if (!selectedTerm) {
      setResults({ snippets: [], lessons: [], modules: [], courses: [] });
      setLoading(false);
      return;
    }
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const mappings = await supabase("content_taxonomy_mapping",
          "?term_id=eq." + selectedTerm + "&select=entity_id,entity_type");
        const rows = Array.isArray(mappings) ? mappings : [];
        function ids(type) {
          return rows.filter(m => m.entity_type === type).map(m => m.entity_id);
        }
        const snippetIds = ids("snippet");
        const lessonIds  = ids("lesson");
        const moduleIds  = ids("module");
        const courseIds  = ids("course");
        const langCode   = settings?.languageId || DEFAULT_LANG_ID;
        const [snips, lessons, modules, courses] = await Promise.all([
          snippetIds.length
            ? supabase("snippet_translations",
                "?language=eq." + langCode +
                "&snippet_id=in.(" + snippetIds.join(",") + ")&select=snippet_id,hook")
            : Promise.resolve([]),
          lessonIds.length
            ? supabase("lessons",
                "?lesson_id=in.(" + lessonIds.join(",") + ")&select=lesson_id,lesson_name,module_id")
            : Promise.resolve([]),
          moduleIds.length
            ? supabase("modules",
                "?module_id=in.(" + moduleIds.join(",") + ")&select=module_id,module_name,level_id,theme_id,course_id")
            : Promise.resolve([]),
          courseIds.length
            ? supabase("courses",
                "?course_id=in.(" + courseIds.join(",") + ")&select=course_id,course_name")
            : Promise.resolve([]),
        ]);
        if (!cancelled) {
          setResults({
            snippets: Array.isArray(snips)   ? snips   : [],
            lessons:  Array.isArray(lessons)  ? lessons : [],
            modules:  Array.isArray(modules)  ? modules : [],
            courses:  Array.isArray(courses)  ? courses : [],
          });
          setLoading(false);
        }
      } catch (e) {
        console.error("DiscoverPage load error:", e);
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [selectedTerm, settings?.languageId]);

  // ── Derived ───────────────────────────────────────────────────────────────
  const visible = {
    snippets: typeFilter === "all" || typeFilter === "snippet" ? results.snippets : [],
    lessons:  typeFilter === "all" || typeFilter === "lesson"  ? results.lessons  : [],
    modules:  typeFilter === "all" || typeFilter === "module"  ? results.modules  : [],
    courses:  typeFilter === "all" || typeFilter === "course"  ? results.courses  : [],
  };
  const totalVisible =
    visible.snippets.length + visible.lessons.length +
    visible.modules.length  + visible.courses.length;
  const totalAll =
    results.snippets.length + results.lessons.length +
    results.modules.length  + results.courses.length;

  const categories      = terms.filter(t => t.type === "category");
  const tags            = terms.filter(t => t.type === "tag");
  const selectedTermObj = terms.find(t => t.term_id === selectedTerm);

  function selectTerm(termId) {
    if (selectedTerm === termId) {
      closePanel();
    } else {
      setSelectedTerm(termId);
      setTypeFilter("all");
      setPanelOpen(true);
    }
  }

  function closePanel() {
    setPanelOpen(false);
    setSelectedTerm(null);
    setTypeFilter("all");
  }

  function handleSnippetClick(snippetId) {
    if (!onPlaySnippet) return;
    const ids = results.snippets.map(s => s.snippet_id);
    const idx = results.snippets.findIndex(s => s.snippet_id === snippetId);
    onPlaySnippet(ids, Math.max(0, idx), selectedTermObj?.displayName || "");
  }

  // ── Reusable panel content ────────────────────────────────────────────────
  function PanelContent() {
    if (loading) return <SkeletonDiscoverResults count={5} />;
    if (totalAll === 0) return (
      <div className="discover-empty">
        <div className="discover-empty-icon">&#x1F4AD;</div>
        <h3>{EMPTY.discoverTagged}</h3>
        <p>{EMPTY.discoverBody(selectedTermObj?.displayName)}</p>
      </div>
    );
    return (
      <>
        <div className="discover-type-filter">
          {TYPE_FILTERS.map(f => (
            <button
              key={f.key}
              className={"discover-type-pill" + (typeFilter === f.key ? " active" : "")}
              onClick={() => setTypeFilter(f.key)}
            >
              {f.label}
              {f.key !== "all" && results[f.key + "s"]?.length > 0 &&
                " (" + results[f.key + "s"].length + ")"}
              {f.key === "all" && " (" + totalAll + ")"}
            </button>
          ))}
        </div>

        <div className="discover-results-header">
          {totalVisible} item{totalVisible !== 1 ? "s" : ""} tagged with{" "}
          <strong>{selectedTermObj?.displayName}</strong>
        </div>

        {visible.snippets.length > 0 && (
          <div className="discover-group">
            <div className="discover-group-label">
              {TYPE_META.snippet.icon} Snippets &mdash; tap to play as a playlist
            </div>
            <div className="discover-snippet-grid">
              {visible.snippets.map((s, i) => (
                <div
                  key={s.snippet_id}
                  className="discover-snippet-card"
                  style={{ animationDelay: i * 0.04 + "s" }}
                  onClick={() => openPreview({
                    type: "snippet", id: s.snippet_id, title: s.hook || "Snippet",
                    onPlay: () => handleSnippetClick(s.snippet_id), playLabel: "Play snippet",
                  })}
                >
                  <div className="discover-snippet-hook">{s.hook || s.snippet_id}</div>
                  <div className="discover-snippet-badge">&#x2726; Snippet</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {visible.lessons.length > 0 && (
          <div className="discover-group">
            <div className="discover-group-label">{TYPE_META.lesson.icon} Lessons</div>
            {visible.lessons.map((l, i) => (
              <div key={l.lesson_id} className="discover-row-card"
                style={{ borderColor: TYPE_META.lesson.border, animationDelay: i * 0.04 + "s" }}
                onClick={() => openPreview({
                  type: "lesson", id: l.lesson_id, title: l.lesson_name,
                  onPlay: () => onNavigate && onNavigate({
                    content_type: "lesson", content_id: l.lesson_id,
                    lesson_name: l.lesson_name, module_id: l.module_id,
                  }),
                  playLabel: "Open lesson",
                })}
              >
                <div className="discover-row-left">
                  <span className="discover-row-icon">{TYPE_META.lesson.icon}</span>
                  <span className="discover-row-name">{l.lesson_name}</span>
                </div>
                <span className="discover-row-arrow">&#x203A;</span>
              </div>
            ))}
          </div>
        )}

        {visible.modules.length > 0 && (
          <div className="discover-group">
            <div className="discover-group-label">{TYPE_META.module.icon} Modules</div>
            {visible.modules.map((m, i) => (
              <div key={m.module_id} className="discover-row-card"
                style={{ borderColor: TYPE_META.module.border, animationDelay: i * 0.04 + "s" }}
                onClick={() => openPreview({
                  type: "module", id: m.module_id, title: m.module_name,
                  onPlay: () => onNavigate && onNavigate({
                    content_type: "module", content_id: m.module_id,
                    module_id: m.module_id, module_name: m.module_name,
                    theme_id: m.theme_id, course_id: m.course_id,
                  }),
                  playLabel: "Open module",
                })}
              >
                <div className="discover-row-left">
                  <span className="discover-row-icon">{TYPE_META.module.icon}</span>
                  <span className="discover-row-name">{m.module_name}</span>
                </div>
                <span className="discover-row-arrow">&#x203A;</span>
              </div>
            ))}
          </div>
        )}

        {visible.courses.length > 0 && (
          <div className="discover-group">
            <div className="discover-group-label">{TYPE_META.course.icon} Courses</div>
            {visible.courses.map((c, i) => (
              <div key={c.course_id} className="discover-row-card"
                style={{ borderColor: TYPE_META.course.border, animationDelay: i * 0.04 + "s" }}
                onClick={() => openPreview({
                  type: "course", id: c.course_id, title: c.course_name,
                  onPlay: () => onNavigate && onNavigate({
                    content_type: "course", content_id: c.course_id,
                    course_id: c.course_id, course_name: c.course_name,
                  }),
                  playLabel: "Open course",
                })}
              >
                <div className="discover-row-left">
                  <span className="discover-row-icon">{TYPE_META.course.icon}</span>
                  <span className="discover-row-name">{c.course_name}</span>
                </div>
                <span className="discover-row-arrow">&#x203A;</span>
              </div>
            ))}
          </div>
        )}
      </>
    );
  }

  return (
    <>
      <style>{globalStyles + styles}</style>
      <PageHeader />

      <div className="discover-hero">
        <h1>&#x1F9ED; Discover</h1>
        <p>Browse India&#x2019;s heritage by topic</p>
      </div>

      {/* ── Full-width term cloud ──────────────────────────────────────── */}
      <div className="discover-cloud-page">
        {categories.length > 0 && (
          <div className="discover-zone">
            <div className="discover-zone-label">Categories</div>
            <div className="discover-cat-row">
              {categories.map(t => (
                <button
                  key={t.term_id}
                  className={"discover-cat-chip" + (selectedTerm === t.term_id ? " active" : "")}
                  onClick={() => selectTerm(t.term_id)}
                >
                  {t.displayName}
                </button>
              ))}
            </div>
          </div>
        )}

        {tags.length > 0 && (
          <div className="discover-zone">
            <div className="discover-zone-label">Tags</div>
            <div className="discover-tag-cloud">
              {tags.map(t => {
                const c = t.count;
                const fontSize = c >= 40 ? "1.75rem"
                               : c >= 20 ? "1.375rem"
                               : c >= 10 ? "1.0625rem"
                               : c >=  5 ? "0.9375rem"
                               : "0.8125rem";
                const color = selectedTerm === t.term_id ? "white"
                            : c >= 20 ? SAFFRON
                            : c >=  6 ? HERITAGE
                            : GREEN;
                return (
                  <button
                    key={t.term_id}
                    className={"discover-tag-btn" + (selectedTerm === t.term_id ? " active" : "")}
                    style={{ fontSize, color }}
                    onClick={() => selectTerm(t.term_id)}
                  >
                    {t.displayName}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* ── Overlay panel (drawer on desktop, sheet on mobile) ─────────── */}
      {panelOpen && selectedTerm && (
        <>
          <div className="discover-backdrop" onClick={closePanel} />

          {/* Desktop drawer — slides in from right */}
          <div className="discover-drawer">
            <div className="discover-panel-header">
              <span className="discover-panel-title">{selectedTermObj?.displayName}</span>
              <button className="discover-panel-close" onClick={closePanel}>&#x2715;</button>
            </div>
            <div className="discover-panel-body">
              <PanelContent />
            </div>
          </div>

          {/* Mobile sheet — slides up from bottom */}
          <div className="discover-sheet">
            <div className="discover-sheet-handle">
              <div className="discover-sheet-handle-bar" />
            </div>
            <div className="discover-panel-header">
              <span className="discover-panel-title">{selectedTermObj?.displayName}</span>
              <button className="discover-panel-close" onClick={closePanel}>&#x2715;</button>
            </div>
            <div className="discover-panel-body">
              <PanelContent />
            </div>
          </div>
        </>
      )}
    </>
  );
}
