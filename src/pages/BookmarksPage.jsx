import { useState, useEffect } from "react";
import { supabaseClient } from "../lib/auth";
import { SAFFRON, HERITAGE, GREEN } from "../lib/supabase";
import { globalStyles } from "../styles/global";
import { useAuthContext } from "../contexts/AuthContext";
import PageHeader from "../components/PageHeader";
import { SkeletonBookmarkList } from "../components/Skeletons";
import { SIGNIN, EMPTY } from "../config/appStrings";
import { useEntityPreview, SUPPORTS_BOOKMARK } from "../components/EntityPreview";
import styles from "./BookmarksPage.css?raw";

const BM_ICON = (size = 28, color = "var(--color-accent)") => (
  <svg width={size} height={size} viewBox="0 0 24 24" style={{ fill: color, stroke: color }}
    strokeWidth="0" strokeLinecap="round" strokeLinejoin="round">
    <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>
  </svg>
);

const TYPE_META = {
  course:   { label: "Course",   icon: "🎓", color: HERITAGE  },
  theme:    { label: "Theme",    icon: "🗺",  color: HERITAGE  },
  module:   { label: "Module",   icon: "📦", color: SAFFRON   },
  lesson:   { label: "Lesson",   icon: "📖", color: GREEN     },
  snippet:  { label: "Snippet",  icon: "✦",  color: SAFFRON   },
  quiz:     { label: "Quiz",     icon: "❓", color: "var(--color-primary)" },
  question: { label: "Question", icon: "💬", color: "var(--color-primary)" },
};


export default function BookmarksPage({
  onToggleBookmark,
  onNavigate,
}) {
  const { user, onSignIn } = useAuthContext();
  const [items,   setItems]   = useState([]);
  const [loading, setLoading] = useState(true);

  const [filterType,   setFilterType]   = useState("all");
  const [filterCourse, setFilterCourse] = useState("all");
  const [filterTheme,  setFilterTheme]  = useState("all");
  const [filterModule, setFilterModule] = useState("all");

  const isGuest = !user || user.is_anonymous;
  const { openPreview } = useEntityPreview();

  useEffect(() => {
    if (isGuest) { setLoading(false); return; }
    async function load() {
      try {
        const { data } = await supabaseClient.rpc("get_user_bookmarks");
        setItems(data || []);
      } catch (e) {
        console.error("BookmarksPage load failed:", e.message);
      }
      setLoading(false);
    }
    load();
  }, [user]);

  function formatDate(ts) {
    if (!ts) return "";
    return new Date(ts).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  }

  // ── Filter option lists ──────────────────────────────────────────────────
  const typeFiltered = filterType === "all" ? items : items.filter(i => i.content_type === filterType);

  const courses = [...new Map(
    typeFiltered.filter(i => i.course_id).map(i => [i.course_id, i.course_name])
  ).entries()];

  const themes = [...new Map(
    typeFiltered
      .filter(i => i.theme_id && (filterCourse === "all" || i.course_id === filterCourse))
      .map(i => [i.theme_id, i.theme_title])
  ).entries()];

  const modules = [...new Map(
    typeFiltered
      .filter(i => i.module_id
        && (filterCourse === "all" || i.course_id === filterCourse)
        && (filterTheme  === "all" || i.theme_id  === filterTheme))
      .map(i => [i.module_id, i.module_name])
  ).entries()];

  const filtered = typeFiltered.filter(i =>
    (filterCourse === "all" || i.course_id === filterCourse) &&
    (filterTheme  === "all" || i.theme_id  === filterTheme)  &&
    (filterModule === "all" || i.module_id === filterModule)
  );

  const hasFilters = filterType !== "all" || filterCourse !== "all" || filterTheme !== "all" || filterModule !== "all";
  const showFilters = items.length > 1 && (
    courses.length > 1 || themes.length > 1 || modules.length > 1 || true /* always show type if >0 */
  );

  function clearFilters() {
    setFilterType("all");
    setFilterCourse("all");
    setFilterTheme("all");
    setFilterModule("all");
  }

  function handleRemove(item) {
    // Optimistically remove from local list immediately
    setItems(prev => prev.filter(i => !(i.content_type === item.content_type && i.content_id === item.content_id)));
    if (onToggleBookmark) onToggleBookmark(item.content_type, item.content_id, item.item_name);
  }

  return (
    <>
      <style>{globalStyles + styles}</style>
      <PageHeader />

      <div className="bmp-hero">
        <h1><span style={{verticalAlign:"middle",marginRight:8,display:"inline-flex"}}>{BM_ICON(26)}</span>My Bookmarks</h1>
        <p>
          {isGuest
            ? SIGNIN.bookmarks
            : loading
              ? ""
              : `${items.length} item${items.length !== 1 ? "s" : ""} saved`}
        </p>
      </div>

      {isGuest ? (
        <div className="bmp-signin">
          <div className="empty-icon">{BM_ICON(44)}</div>
          <h3>Your bookmarks live here</h3>
          <p>{SIGNIN.bookmarksBody}</p>
          <button className="bmp-signin-btn" onClick={onSignIn}>Sign in</button>
        </div>
      ) : loading ? (
        <SkeletonBookmarkList count={4} />
      ) : items.length === 0 ? (
        <div className="bmp-empty">
          <div className="empty-icon">{BM_ICON(44)}</div>
          <h3>{EMPTY.bookmarks}</h3>
          <p>Tap the bookmark icon on any lesson, module, theme or snippet while browsing to save it here.</p>
        </div>
      ) : (
        <>
          {showFilters && (
            <div className="bmp-filters">
              <span className="bmp-filter-label">Filter by</span>

              <select className="bmp-filter-select" value={filterType}
                onChange={e => { setFilterType(e.target.value); setFilterCourse("all"); setFilterTheme("all"); setFilterModule("all"); }}>
                <option value="all">All types</option>
                <option value="course">Courses</option>
                <option value="theme">Themes</option>
                <option value="module">Modules</option>
                <option value="lesson">Lessons</option>
                <option value="quiz">Quizzes</option>
                <option value="snippet">Stories</option>
                <option value="question">Questions</option>
              </select>

              {courses.length > 1 && (
                <select className="bmp-filter-select" value={filterCourse}
                  onChange={e => { setFilterCourse(e.target.value); setFilterTheme("all"); setFilterModule("all"); }}>
                  <option value="all">All courses</option>
                  {courses.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
              )}

              {themes.length > 1 && (
                <select className="bmp-filter-select" value={filterTheme}
                  onChange={e => { setFilterTheme(e.target.value); setFilterModule("all"); }}>
                  <option value="all">All themes</option>
                  {themes.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
                </select>
              )}

              {modules.length > 1 && (filterType === "all" || filterType === "lesson") && (
                <select className="bmp-filter-select" value={filterModule}
                  onChange={e => setFilterModule(e.target.value)}>
                  <option value="all">All modules</option>
                  {modules.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
              )}

              {hasFilters && (
                <span className="bmp-clear" onClick={clearFilters}>✕ Clear</span>
              )}
              <span className="bmp-count">{filtered.length} of {items.length}</span>
            </div>
          )}

          <div className="bmp-list">
            {filtered.map((item, i) => {
              const meta = TYPE_META[item.content_type] || TYPE_META.lesson;
              const crumb = [item.course_name, item.content_type !== "theme" ? item.theme_title : null,
                (item.content_type === "lesson" || item.content_type === "quiz") ? item.module_name : null]
                .filter(Boolean).join(" › ");
              const canPreview = SUPPORTS_BOOKMARK[item.content_type] != null; // course/theme/module/lesson/quiz/snippet
              const rowClick = canPreview
                ? () => openPreview({
                    type: item.content_type, id: item.content_id, title: item.item_name, crumb,
                    bookmarked: true,
                    onToggleBookmark: () => onToggleBookmark && onToggleBookmark(item.content_type, item.content_id, item.item_name),
                    onPlay: () => onNavigate && onNavigate(item),
                    playLabel: "Open",
                  })
                : () => onNavigate && onNavigate(item);
              return (
                <div key={item.id} className="bmp-card unified-row-card" style={{ animationDelay: `${i * 0.04}s` }} onClick={rowClick}>
                  {/* Colour bar */}
                  <div className="bmp-card-bar" style={{ background: meta.color }} />

                  {/* Type icon */}
                  <div className="bmp-card-icon">{meta.icon}</div>

                  {/* Body */}
                  <div className="bmp-card-body">
                    <div className="bmp-card-name">{item.item_name}</div>
                    <div className="bmp-card-breadcrumb">
                      {item.course_name && <><span>{item.course_name}</span></>}
                      {item.theme_title && item.content_type !== "theme" && <> › {item.theme_title}</>}
                      {item.module_name && (item.content_type === "lesson" || item.content_type === "quiz") && <> › {item.module_name}</>}
                    </div>
                    <div className="bmp-card-meta">Saved {formatDate(item.saved_at)}</div>
                  </div>

                  {/* Right: type badge + remove */}
                  <div className="bmp-card-right">
                    <span className="bmp-type-badge"
                      style={{ background: meta.color + "18", color: meta.color }}>
                      {meta.label}
                    </span>
                    <button
                      className="bmp-remove-btn"
                      title="Remove bookmark"
                      onClick={e => { e.stopPropagation(); handleRemove(item); }}
                    >✕</button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

    </>
  );
}
