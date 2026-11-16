import { useState, useEffect } from "react";
import { supabaseClient, loadUserLikesByType } from "../lib/auth";
import { supabase } from "../lib/supabase";
import { globalStyles } from "../styles/global";
import { useAuthContext } from "../contexts/AuthContext";
import PageHeader from "../components/PageHeader";
import { SkeletonLikeGrid } from "../components/Skeletons";
import { SIGNIN, EMPTY } from "../config/appStrings";
import { useEntityPreview, SUPPORTS_LIKE } from "../components/EntityPreview";
import styles from "./LikesPage.css?raw";


const TYPE_TABS = [
  { key: "snippet", label: "Stories",  icon: "✦" },
  { key: "lesson",  label: "Lessons",  icon: "📖" },
  { key: "module",  label: "Modules",  icon: "🗂️" },
  { key: "quiz",    label: "Quizzes",  icon: "❓" },
  { key: "question", label: "Questions", icon: "💬" },
];

export default function LikesPage({ onPlaySnippet, onToggleLike }) {
  const { openPreview } = useEntityPreview();
  const { user, onSignIn } = useAuthContext();
  const [likes,    setLikes]    = useState([]);
  const [assets,   setAssets]   = useState({});
  const [loading,  setLoading]  = useState(true);
  const [typedLikes, setTypedLikes] = useState([]); // module/lesson/quiz/question rows

  const [filterCourse, setFilterCourse] = useState("all");
  const [filterTheme,  setFilterTheme]  = useState("all");
  const [filterModule, setFilterModule] = useState("all");
  const [typeFilter,   setTypeFilter]   = useState("snippet"); // Stories/Lessons/Modules/Quizzes/Questions

  const isGuest = !user || user.is_anonymous;

  useEffect(() => {
    if (isGuest) { setLoading(false); return; }
    async function load() {
      try {
        const [{ data }, { data: typedData }] = await Promise.all([
          supabaseClient.rpc("get_user_likes"),
          loadUserLikesByType(),
        ]);
        const rows = data || [];

        setLikes(rows);
        setTypedLikes((typedData || []).filter(r => r.content_type !== "snippet"));

        // Fetch assets for all snippet images
        const assetIds = [...new Set(rows.map(r => r.asset_id).filter(Boolean))];
        if (assetIds.length > 0) {
          const assetData = await supabase("asset_library", `?select=asset_id,file_path&asset_id=in.(${assetIds.join(",")})`);
          const map = {};
          (assetData || []).forEach(a => { map[a.asset_id] = a.file_path; });
          setAssets(map);
        }
      } catch (e) {
        console.error("Failed to load likes:", e.message);
      }
      setLoading(false);
    }
    load();
  }, [user]);

  function formatDate(ts) {
    if (!ts) return "";
    const d = new Date(ts);
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  }

  const totalLikeCount = likes.length + typedLikes.length;
  const typedForTab = typedLikes.filter(r => r.content_type === typeFilter);

  // Build filter options from loaded data
  const courses = [...new Map(likes.filter(l => l.course_id).map(l => [l.course_id, l.course_name])).entries()];
  const themes  = [...new Map(likes.filter(l => l.theme_id  && (filterCourse === "all" || l.course_id === filterCourse)).map(l => [l.theme_id, l.theme_title])).entries()];
  const modules = [...new Map(likes.filter(l => l.module_id && (filterCourse === "all" || l.course_id === filterCourse) && (filterTheme === "all" || l.theme_id === filterTheme)).map(l => [l.module_id, l.module_name])).entries()];

  const filtered = likes.filter(l =>
    (filterCourse === "all" || l.course_id === filterCourse) &&
    (filterTheme  === "all" || l.theme_id  === filterTheme)  &&
    (filterModule === "all" || l.module_id === filterModule)
  );

  function clearFilters() {
    setFilterCourse("all");
    setFilterTheme("all");
    setFilterModule("all");
  }

  return (
    <>
      <style>{globalStyles + styles}</style>
      <PageHeader />

      <div className="likes-hero">
        <h1>♥ My Likes</h1>
        <p>{isGuest ? SIGNIN.likes : loading ? "" : `${totalLikeCount} item${totalLikeCount !== 1 ? "s" : ""} liked`}</p>
      </div>

      {!isGuest && !loading && totalLikeCount > 0 && (
        <div className="likes-type-tabs">
          {TYPE_TABS.map(tab => {
            const count = tab.key === "snippet" ? likes.length : typedLikes.filter(r => r.content_type === tab.key).length;
            return (
              <button
                key={tab.key}
                className={"likes-type-tab" + (typeFilter === tab.key ? " active" : "")}
                onClick={() => setTypeFilter(tab.key)}
              >
                {tab.icon} {tab.label} ({count})
              </button>
            );
          })}
        </div>
      )}

      {isGuest ? (
        <div className="likes-signin">
          <div className="empty-icon">♡</div>
          <h3>Your likes live here</h3>
          <p>{SIGNIN.likesBody}</p>
          <button className="likes-signin-btn" onClick={onSignIn}>Sign in</button>
        </div>
      ) : loading ? (
        <SkeletonLikeGrid count={6} />
      ) : totalLikeCount === 0 ? (
        <div className="likes-empty">
          <div className="empty-icon">♡</div>
          <h3>{EMPTY.likes}</h3>
          <p>Tap the ♡ on any snippet, lesson, module or quiz while learning to save it here.</p>
        </div>
      ) : typeFilter !== "snippet" ? (
        <div className="likes-simple-list">
          {typedForTab.length === 0 ? (
            <div className="likes-empty">
              <div className="empty-icon">♡</div>
              <p>No liked {TYPE_TABS.find(t => t.key === typeFilter)?.label.toLowerCase()} yet.</p>
            </div>
          ) : typedForTab.map((item, i) => {
            const crumb = [item.course_name, item.theme_title, item.module_name, item.lesson_name].filter(Boolean).join(" › ");
            const openThisPreview = () => openPreview({
              type: item.content_type, id: item.content_id, title: item.item_name || "Untitled", crumb,
              liked: true,
              onToggleLike: SUPPORTS_LIKE[item.content_type] ? () => onToggleLike && onToggleLike(item.content_type, item.content_id, item.item_name) : undefined,
            });
            return (
            <div className="likes-simple-item unified-row-card" key={item.id || i} onClick={openThisPreview} style={{ cursor: "pointer" }}>
              <span className="likes-simple-icon">{TYPE_TABS.find(t => t.key === item.content_type)?.icon}</span>
              <div className="likes-simple-body">
                <div className="likes-simple-name">{item.item_name || "Untitled"}</div>
                <div className="likes-simple-sub">
                  {[item.theme_title, item.module_name, item.lesson_name].filter(Boolean).join(" › ")}
                </div>
              </div>
              <span className="likes-simple-date">{formatDate(item.liked_at)}</span>
            </div>
            );
          })}
        </div>
      ) : (
        <>
          {(courses.length > 1 || themes.length > 1 || modules.length > 1) && (
            <div className="likes-filters">
              <span className="likes-filter-label">Filter by</span>

              {courses.length > 1 && (
                <select className="likes-filter-select" value={filterCourse}
                  onChange={e => { setFilterCourse(e.target.value); setFilterTheme("all"); setFilterModule("all"); }}>
                  <option value="all">All courses</option>
                  {courses.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
              )}

              {themes.length > 1 && (
                <select className="likes-filter-select" value={filterTheme}
                  onChange={e => { setFilterTheme(e.target.value); setFilterModule("all"); }}>
                  <option value="all">All themes</option>
                  {themes.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
                </select>
              )}

              {modules.length > 1 && (
                <select className="likes-filter-select" value={filterModule}
                  onChange={e => setFilterModule(e.target.value)}>
                  <option value="all">All modules</option>
                  {modules.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
              )}

              {(filterCourse !== "all" || filterTheme !== "all" || filterModule !== "all") && (
                <span className="likes-clear" onClick={clearFilters}>✕ Clear</span>
              )}
              <span className="likes-count">{filtered.length} of {likes.length}</span>
            </div>
          )}

          <div className="likes-grid">
            {filtered.map((like, i) => (
              <div
                key={like.snippet_id}
                className="like-card unified-grid-card"
                style={{ animationDelay: `${i * 0.05}s` }}
                onClick={() => openPreview({
                  type: "snippet", id: like.snippet_id, title: like.hook || "Snippet",
                  crumb: [like.course_name, like.theme_title, like.module_name, like.lesson_name].filter(Boolean).join(" › "),
                  image: assets[like.asset_id],
                  liked: true,
                  onPlay: () => {
                    if (onPlaySnippet) {
                      const ids = filtered.map(l => l.snippet_id);
                      const idx = filtered.findIndex(l => l.snippet_id === like.snippet_id);
                      onPlaySnippet(ids, idx);
                    }
                  },
                  playLabel: "Play snippet",
                })}
              >
                <div className="like-card-img">
                  {assets[like.asset_id] && (
                    <img src={assets[like.asset_id]} alt="" />
                  )}
                  <div className="like-card-img-overlay" />
                </div>
                <div className="like-card-body">
                  <div className="like-card-hook">{like.hook || "Snippet content"}</div>
                  <div className="like-card-breadcrumb">
                    <span>{like.course_name}</span>
                    {like.theme_title  && <> › {like.theme_title}</>}
                    {like.module_name  && <> › {like.module_name}</>}
                    {like.lesson_name  && <> › {like.lesson_name}</>}
                  </div>
                  <div className="like-card-footer">
                    <span className="like-card-count">♥ {like.like_count || 0}</span>
                    <span className="like-card-date">{formatDate(like.liked_at)}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

    </>
  );
}
