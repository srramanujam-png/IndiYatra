import { useState, useEffect } from "react";
import { supabase, SAFFRON, GREEN, logoUrl, LEVEL_LABELS } from "../lib/supabase";
import { globalStyles } from "../styles/global";
import PageHeader from "../components/PageHeader";
import { SkeletonCourseThemes } from "../components/Skeletons";
import { useEntityPreview } from "../components/EntityPreview";
import styles from "./CoursePage.css?raw";


function getState(done, total) {
  if (total === 0) return "none";
  if (done >= total) return "complete";
  if (done > 0) return "progress";
  return "none";
}

export default function CoursePage({ course, completedLessons = new Set(), onThemeClick, onBack, bookmarks = new Set(), onToggleBookmark }) {
  const [levels, setLevels]       = useState([]);
  const [themes, setThemes]       = useState([]);
  const [modules, setModules]     = useState([]);
  const [assets, setAssets]       = useState({});
  const [lessonsByModule, setLessonsByModule] = useState({});
  const [selectedLevel, setSelectedLevel] = useState(null);
  const [loading, setLoading]     = useState(true);
  const { openPreview } = useEntityPreview();

  useEffect(() => {
    async function load() {
      const courseFilter = course?.course_id ? `&course_id=eq.${course.course_id}` : "";
      const [lvls, thms, mods, assetData] = await Promise.all([
        supabase("levels", "?select=*&order=level_number"),
        supabase("themes", "?select=*&order=sort_order"),
        supabase("modules", `?select=*&order=sort_order${courseFilter}`),
        supabase("asset_library", "?select=*"),
      ]);
      const assetMap = {};
      (assetData || []).forEach(a => { assetMap[a.asset_id] = a; });
      setLevels(lvls || []);
      setThemes(thms || []);
      setModules(mods || []);
      setAssets(assetMap);
      if (lvls && lvls.length > 0) setSelectedLevel(lvls[0].level_id);

      // Fetch all lessons grouped by module — only those with snippets
      if (mods && mods.length > 0) {
        const modIds = mods.map(m => m.module_id).join(",");
        const [lessons, mappings] = await Promise.all([
          supabase("lessons", `?select=lesson_id,module_id&module_id=in.(${modIds})`),
          supabase("lesson_snippet_mapping", `?select=lesson_id`),
        ]);
        const lessonsWithSnippets = new Set((mappings || []).map(m => m.lesson_id));
        const grouped = {};
        (lessons || []).forEach(l => {
          if (!lessonsWithSnippets.has(l.lesson_id)) return; // skip empty lessons
          if (!grouped[l.module_id]) grouped[l.module_id] = [];
          grouped[l.module_id].push(l.lesson_id);
        });
        setLessonsByModule(grouped);
      }
      setLoading(false);
    }
    load();
  }, []);

  // Compute completion for a theme (given level)
  function themeStats(themeId, levelId) {
    const themeMods = modules.filter(m => m.level_id === levelId && m.theme_id === themeId);
    const total = themeMods.reduce((s, m) => s + (lessonsByModule[m.module_id]?.length || 0), 0);
    const done  = themeMods.reduce((s, m) => s + (lessonsByModule[m.module_id] || []).filter(id => completedLessons.has(id)).length, 0);
    return { total, done };
  }

  // Compute completion for a level
  function levelStats(levelId) {
    const levelMods = modules.filter(m => m.level_id === levelId);
    const total = levelMods.reduce((s, m) => s + (lessonsByModule[m.module_id]?.length || 0), 0);
    const done  = levelMods.reduce((s, m) => s + (lessonsByModule[m.module_id] || []).filter(id => completedLessons.has(id)).length, 0);
    return { total, done };
  }

  const activeThemes = themes.filter(t =>
    modules.some(m => m.level_id === selectedLevel && m.theme_id === t.theme_id)
  );
  const levelMeta = LEVEL_LABELS[selectedLevel] || { label: "", color: SAFFRON };

  return (
    <>
      <style>{globalStyles + styles}</style>
      <PageHeader />

      <div className="breadcrumb">
        <a onClick={onBack}>Home</a>
        <span className="sep">›</span>
        <span className="current">{course?.course_name || "Bharat Heritage"}</span>
        {selectedLevel && (
          <>
            <span className="sep">›</span>
            <span style={{ color: levelMeta.color, fontWeight: 700 }}>{levelMeta.label}</span>
          </>
        )}
      </div>

      <div className="page-hero">
        <div className="page-title">{course?.course_name || "Bharat Heritage"}</div>
        <div className="page-subtitle">Pick a level, then choose a theme to explore</div>
      </div>

      {loading ? <SkeletonCourseThemes /> : (
        <>
          {/* Level Tabs */}
          <div className="level-tabs">
            {levels.map((level, li) => {
              const meta     = LEVEL_LABELS[level.level_id] || { label: level.title, classes: "", color: SAFFRON };
              const modCount = modules.filter(m => m.level_id === level.level_id).length;
              const { total, done } = levelStats(level.level_id);
              const lState   = getState(done, total);
              const isActive = selectedLevel === level.level_id;
              const prevLevel = li > 0 ? levelStats(levels[li - 1].level_id) : null;
              const isLocked = course?.sequential_unlock && li > 0
                && prevLevel.total > 0 && prevLevel.done < prevLevel.total;
              return (
                <div
                  key={level.level_id}
                  className={`level-tab ${isActive ? "active" : ""} ${lState === "complete" ? "complete" : ""} ${isLocked ? "locked" : ""}`}
                  style={{
                    borderColor: lState === "complete" ? GREEN : isActive ? meta.color : "rgba(0,0,0,0.08)",
                    boxShadow: isActive && !isLocked ? `inset 4px 0 0 ${meta.color}, 0 4px 16px ${meta.color}22` : "none",
                  }}
                  onClick={isLocked ? undefined : () => setSelectedLevel(level.level_id)}
                >
                  <div className="level-tab-name" style={{ color: isLocked ? "#bbb" : lState === "complete" ? GREEN : meta.color }}>
                    {isLocked ? "🔒 " : lState === "complete" ? "✓ " : ""}{meta.label}
                  </div>
                  <div className="level-tab-classes">{meta.classes}</div>
                  <div className="level-tab-count" style={isActive && !isLocked ? { background: lState === "complete" ? GREEN : meta.color } : {}}>
                    {isLocked ? "Complete previous level" : lState === "complete" ? `${modCount} modules ✓` : lState === "progress" ? `${done}/${total} lessons` : `${modCount} modules`}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Theme Section Label */}
          {selectedLevel && (
            <div className="theme-section-label" style={{ color: levelMeta.color }}>
              {activeThemes.length} Theme{activeThemes.length !== 1 ? "s" : ""} · {levelMeta.label}
            </div>
          )}

          {/* Theme List */}
          <div className="content">
            {activeThemes.length === 0
              ? <div className="empty">No themes found for this level.</div>
              : (
                <div>
                  {activeThemes.map((theme, ti) => {
                    const asset    = assets[theme.asset_id];
                    const modCount = modules.filter(m => m.level_id === selectedLevel && m.theme_id === theme.theme_id).length;
                    const { total, done } = themeStats(theme.theme_id, selectedLevel);
                    const state    = getState(done, total);
                    const pct      = total > 0 ? Math.round((done / total) * 100) : 0;
                    const ctaClass = state === "complete" ? "review" : state === "progress" ? "resume" : "explore";
                    const ctaLabel = state === "complete" ? "Review ✓" : state === "progress" ? "Resume →" : "Explore →";
                    const prevTheme = ti > 0 ? themeStats(activeThemes[ti - 1].theme_id, selectedLevel) : null;
                    const isLocked = course?.sequential_unlock && ti > 0
                      && prevTheme.total > 0 && prevTheme.done < prevTheme.total;

                    const openThisPreview = () => openPreview({
                      type: "theme",
                      id: theme.theme_id,
                      title: theme.title,
                      crumb: course?.course_name || "",
                      desc: theme.description || "",
                      image: asset?.file_path,
                      pct,
                      bookmarked: bookmarks.has("theme:" + theme.theme_id),
                      onToggleBookmark: () => onToggleBookmark && onToggleBookmark("theme", theme.theme_id, theme.title),
                      onPlay: () => onThemeClick({ theme, levelId: selectedLevel }),
                      playLabel: ctaLabel.replace(" →", "").replace(" ✓", ""),
                    });

                    return (
                      <div
                        className={`theme-row ${state} ${isLocked ? "locked" : ""}`}
                        key={theme.theme_id}
                        style={{ animationDelay: `${ti * 0.06}s` }}
                        onClick={isLocked ? undefined : openThisPreview}
                      >
                        {/* Thumbnail */}
                        <div className="theme-row-thumb">
                          {asset
                            ? <img src={asset.file_path} alt={asset.alt_text || theme.title} onError={e => { e.target.src = logoUrl; }} />
                            : <span style={{ fontSize: 28 }}>🪔</span>
                          }
                        </div>

                        {/* Info */}
                        <div className="theme-row-info">
                          <div className="theme-row-title">
                            {state === "complete" ? "✓ " : ""}{theme.title}
                          </div>
                          <div className="theme-row-desc">{theme.description || "Explore modules in this theme"}</div>
                          {state !== "none" && total > 0 && (
                            <div className="theme-row-progress">
                              <div className="theme-row-progress-fill"
                                style={{ width: `${pct}%`, background: state === "complete" ? GREEN : SAFFRON }} />
                            </div>
                          )}
                          <div className="theme-row-count">
                            {total > 0
                              ? state === "complete" ? `${total} lessons ✓` : `${done}/${total} lessons`
                              : `${modCount} module${modCount !== 1 ? "s" : ""}`}
                          </div>
                        </div>

                        {/* CTA */}
                        {isLocked
                          ? <span className="theme-lock-badge">🔒 Locked</span>
                          : (
                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                              <button
                                className={"bm-btn" + (bookmarks.has("theme:" + theme.theme_id) ? " saved" : "")}
                                title={bookmarks.has("theme:" + theme.theme_id) ? "Remove bookmark" : "Bookmark theme"}
                                onClick={e => { e.stopPropagation(); onToggleBookmark && onToggleBookmark("theme", theme.theme_id, theme.title); }}
                              ><svg width="20" height="20" viewBox="0 0 24 24" fill={bookmarks.has("theme:" + theme.theme_id) ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg></button>
                              <button
                                className={`theme-row-cta theme-cta-${ctaClass}`}
                                onClick={e => { e.stopPropagation(); onThemeClick({ theme, levelId: selectedLevel }); }}
                              >
                                {ctaLabel}
                              </button>
                            </div>
                          )
                        }
                      </div>
                    );
                  })}
                </div>
              )
            }
          </div>
        </>
      )}
    </>
  );
}
