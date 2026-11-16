import { useState, useEffect, useRef } from "react";
import { SAFFRON, HERITAGE, GREEN, LEVEL_LABELS } from "../lib/supabase";
import { getCourseTree, getQuizzesForLessons } from "../lib/auth";
import { globalStyles } from "../styles/global";
import PageHeader from "../components/PageHeader";
import styles from "./CourseNavigatorPage.css?raw";

// ─── Tree grouping ────────────────────────────────────────────────────────────

function groupTree(rows) {
  const levels = {};
  for (const row of rows) {
    if (!levels[row.level_id]) {
      const meta = LEVEL_LABELS[row.level_id] || { label: row.level_id, classes: "" };
      levels[row.level_id] = { label: meta.label, classes: meta.classes, color: meta.color || HERITAGE, themes: {} };
    }
    const lvl = levels[row.level_id];
    if (!lvl.themes[row.theme_id]) {
      lvl.themes[row.theme_id] = { title: row.theme_title, sort: row.theme_sort, modules: {} };
    }
    const thm = lvl.themes[row.theme_id];
    if (!thm.modules[row.module_id]) {
      thm.modules[row.module_id] = { name: row.module_name, sort: row.module_sort, lessons: [] };
    }
    thm.modules[row.module_id].lessons.push({
      lesson_id: row.lesson_id,
      lesson_name: row.lesson_name,
      sort: row.lesson_sort,
    });
  }
  for (const lvl of Object.values(levels)) {
    for (const thm of Object.values(lvl.themes)) {
      for (const mod of Object.values(thm.modules)) {
        mod.lessons.sort((a, b) => a.sort - b.sort);
      }
    }
  }
  return levels;
}

// ─── Progress helpers ─────────────────────────────────────────────────────────

function lessonStatus(id, completedLessons, lessonProgress) {
  if (completedLessons.has(id)) return "done";
  if (lessonProgress.has(id) && lessonProgress.get(id) > 0) return "resume";
  return "none";
}

function rollupModule(lessons, completedLessons) {
  if (!lessons.length) return "none";
  const done = lessons.filter(l => completedLessons.has(l.lesson_id)).length;
  if (done === lessons.length) return "done";
  if (done > 0) return "partial";
  return "none";
}

function rollupTheme(modules, completedLessons) {
  const all = Object.values(modules).flatMap(m => m.lessons);
  if (!all.length) return "none";
  const done = all.filter(l => completedLessons.has(l.lesson_id)).length;
  if (done === all.length) return "done";
  if (done > 0) return "partial";
  return "none";
}

function progressFraction(lessons, completedLessons) {
  if (!lessons.length) return { done: 0, total: 0, pct: 0 };
  const done = lessons.filter(l => completedLessons.has(l.lesson_id)).length;
  return { done, total: lessons.length, pct: Math.round((done / lessons.length) * 100) };
}

// ─── Shared dot components ────────────────────────────────────────────────────

function StatusDot({ status, size = 8, baseColor = GREEN }) {
  const s = { width: size, height: size, borderRadius: "50%", flexShrink: 0, display: "inline-block" };
  if (status === "done")    return <span style={{ ...s, background: baseColor }} />;
  if (status === "partial") return <span style={{ ...s, border: `1.5px solid ${baseColor}`,
    backgroundImage: `linear-gradient(135deg,${baseColor} 50%,transparent 50%)` }} />;
  return <span style={{ ...s, border: "1.5px solid var(--color-text-muted)" }} />;
}

// ─── Styles ───────────────────────────────────────────────────────────────────


// ─── Main component ───────────────────────────────────────────────────────────

export default function CourseNavigatorPage({
  course,
  completedLessons = new Set(),
  lessonProgress   = new Map(),
  initialSelection = null,
  onLessonSelect,
  onQuizClick,
  onBack,
}) {
  const [tree,    setTree]    = useState({});
  const [loading, setLoading] = useState(true);

  // Desktop selection state
  const [selLevelId,  setSelLevelId]  = useState(null);
  const [selThemeId,  setSelThemeId]  = useState(null);
  const [selModuleId, setSelModuleId] = useState(null);
  const [selLessonId, setSelLessonId] = useState(null);
  const [quizMap, setQuizMap] = useState({});  // lesson_id → quiz_sets row

  // Mobile drill-down: 'levels' | 'themes' | 'modules' | 'lessons'
  const [mobileDepth, setMobileDepth] = useState("levels");
  const detailRef = useRef(null);

  useEffect(() => {
    if (!course?.course_id) return;
    setLoading(true);
    getCourseTree(course.course_id).then(({ data, error }) => {
      if (error) { console.warn("Navigator tree error:", error); setLoading(false); return; }
      const grouped = groupTree(data || []);
      setTree(grouped);
      if (initialSelection?.levelId) {
        // Restore the selection from Resume Yatra / back-from-player
        setSelLevelId(initialSelection.levelId);
        if (initialSelection.themeId)  setSelThemeId(initialSelection.themeId);
        if (initialSelection.moduleId) setSelModuleId(initialSelection.moduleId);
        if (initialSelection.lessonId) setSelLessonId(initialSelection.lessonId);
        // Mobile: drop straight to lessons depth if we have a module
        if (initialSelection.moduleId) setMobileDepth("lessons");
        else if (initialSelection.themeId) setMobileDepth("modules");
        else setMobileDepth("themes");
      } else {
        // Default: auto-select first level
        const firstLevel = Object.keys(grouped).sort()[0];
        if (firstLevel) setSelLevelId(firstLevel);
      }
      // Fetch quizzes for all lessons in the tree
      const allLessonIds = (data || []).map(r => r.lesson_id).filter(Boolean);
      if (allLessonIds.length > 0) {
        getQuizzesForLessons([...new Set(allLessonIds)]).then(({ data: qmap }) => {
          setQuizMap(qmap || {});
        });
      }
      setLoading(false);
    });
  }, [course?.course_id]);

  // Mobile: scroll to detail when depth changes
  useEffect(() => {
    if (mobileDepth !== "levels" && detailRef.current) {
      setTimeout(() => detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
    }
  }, [mobileDepth, selLevelId, selThemeId, selModuleId]);

  const levelIds = Object.keys(tree).sort();

  // ── Desktop: tree clicks ──
  function desktopClickLevel(id) {
    setSelLevelId(id); setSelThemeId(null); setSelModuleId(null); setSelLessonId(null);
  }
  function desktopClickTheme(tid, lid) {
    setSelLevelId(lid); setSelThemeId(tid); setSelModuleId(null); setSelLessonId(null);
  }
  function desktopClickModule(mid, tid, lid) {
    setSelLevelId(lid); setSelThemeId(tid); setSelModuleId(mid); setSelLessonId(null);
  }
  function desktopClickLesson(lesson, mid, tid, lid) {
    setSelLessonId(lesson.lesson_id);
    const mod = tree[lid]?.themes[tid]?.modules[mid];
    const thm = tree[lid]?.themes[tid];
    onLessonSelect && onLessonSelect(lesson, { module_id: mid, theme_id: tid, module_name: mod?.name }, { theme_id: tid, title: thm?.title }, lid);
  }

  // ── Mobile: drill-down clicks ──
  function mobileClickLevel(id) {
    setSelLevelId(id); setSelThemeId(null); setSelModuleId(null);
    setMobileDepth("themes");
  }
  function mobileClickTheme(tid) {
    setSelThemeId(tid); setSelModuleId(null);
    setMobileDepth("modules");
  }
  function mobileClickModule(mid) {
    setSelModuleId(mid);
    setMobileDepth("lessons");
  }
  function mobileClickLesson(lesson) {
    const lid = selLevelId, tid = selThemeId, mid = selModuleId;
    const mod = tree[lid]?.themes[tid]?.modules[mid];
    const thm = tree[lid]?.themes[tid];
    onLessonSelect && onLessonSelect(lesson, { module_id: mid, theme_id: tid, module_name: mod?.name }, { theme_id: tid, title: thm?.title }, lid);
  }
  function mobileDrillBack() {
    if (mobileDepth === "lessons")  { setMobileDepth("modules");  return; }
    if (mobileDepth === "modules")  { setMobileDepth("themes");   return; }
    if (mobileDepth === "themes")   { setMobileDepth("levels");   return; }
  }

  // ── Detail panel content (desktop) ──
  function renderDetail() {
    if (loading) return <div className="nav-empty">Loading…</div>;
    if (!selLevelId) return <div className="nav-empty">Select a level to begin</div>;

    const lvl = tree[selLevelId];
    if (!lvl) return null;
    const levelMeta = LEVEL_LABELS[selLevelId] || { label: selLevelId, classes: "" };

    // Level selected — show themes
    if (!selThemeId) {
      const themeIds = Object.keys(lvl.themes).sort((a, b) => lvl.themes[a].sort - lvl.themes[b].sort);
      const allLessons = themeIds.flatMap(tid => Object.values(lvl.themes[tid].modules).flatMap(m => m.lessons));
      const { done, total, pct } = progressFraction(allLessons, completedLessons);
      return (
        <>
          <div className="nd-eyebrow">{course?.course_name}</div>
          <div className="nd-title">{levelMeta.label}</div>
          <div className="nd-sub">{levelMeta.classes} · {themeIds.length} theme{themeIds.length !== 1 ? "s" : ""}</div>
          {total > 0 && (
            <>
              <div className="nd-stat-row">
                <div className="nd-stat"><div className="nd-stat-val">{done}/{total}</div><div className="nd-stat-lbl">Lessons done</div></div>
                <div className="nd-stat"><div className="nd-stat-val">{pct}%</div><div className="nd-stat-lbl">Progress</div></div>
              </div>
              <div className="nd-prog-wrap"><div className="nd-prog-fill" style={{ width: `${pct}%` }} /></div>
            </>
          )}
          <div className="nd-section-title">Themes in this level</div>
          {themeIds.map((tid, i) => {
            const thm = lvl.themes[tid];
            const tLessons = Object.values(thm.modules).flatMap(m => m.lessons);
            const { total: tt, pct: tp } = progressFraction(tLessons, completedLessons);
            const tStatus = rollupTheme(thm.modules, completedLessons);
            return (
              <div key={tid} className="nd-card" style={{ animationDelay: `${i * 0.04}s` }}
                onClick={() => desktopClickTheme(tid, selLevelId)}>
                <StatusDot status={tStatus} size={10} />
                <div className="nd-card-info">
                  <div className="nd-card-name">{thm.title}</div>
                  <div className="nd-card-meta">{Object.keys(thm.modules).length} modules</div>
                  {tt > 0 && <div className="nd-card-prog"><div className="nd-card-prog-fill" style={{ width: `${tp}%`, background: tStatus === "done" ? GREEN : HERITAGE }} /></div>}
                </div>
                <div className="nd-card-right">
                  {tt > 0 && <span className="nd-card-pct">{tp}%</span>}
                  <i className="ti ti-chevron-right" aria-hidden="true" style={{ fontSize: 14, color: "var(--color-text-muted)" }} />
                </div>
              </div>
            );
          })}
        </>
      );
    }

    const thm = lvl.themes[selThemeId];
    if (!thm) return null;

    // Theme selected — show modules
    if (!selModuleId) {
      const moduleIds = Object.keys(thm.modules).sort((a, b) => thm.modules[a].sort - thm.modules[b].sort);
      const tLessons = moduleIds.flatMap(mid => thm.modules[mid].lessons);
      const { done, total, pct } = progressFraction(tLessons, completedLessons);
      return (
        <>
          <div className="nd-eyebrow">{levelMeta.label} · {course?.course_name}</div>
          <div className="nd-title">{thm.title}</div>
          <div className="nd-sub">{moduleIds.length} module{moduleIds.length !== 1 ? "s" : ""}</div>
          {total > 0 && (
            <>
              <div className="nd-stat-row">
                <div className="nd-stat"><div className="nd-stat-val">{done}/{total}</div><div className="nd-stat-lbl">Lessons done</div></div>
                <div className="nd-stat"><div className="nd-stat-val">{pct}%</div><div className="nd-stat-lbl">Progress</div></div>
              </div>
              <div className="nd-prog-wrap"><div className="nd-prog-fill" style={{ width: `${pct}%` }} /></div>
            </>
          )}
          <div className="nd-section-title">Modules</div>
          {moduleIds.map((mid, i) => {
            const mod = thm.modules[mid];
            const { total: mt, pct: mp } = progressFraction(mod.lessons, completedLessons);
            const mStatus = rollupModule(mod.lessons, completedLessons);
            return (
              <div key={mid} className="nd-card" style={{ animationDelay: `${i * 0.04}s` }}
                onClick={() => desktopClickModule(mid, selThemeId, selLevelId)}>
                <StatusDot status={mStatus} size={10} baseColor={HERITAGE} />
                <div className="nd-card-info">
                  <div className="nd-card-name">{mod.name}</div>
                  <div className="nd-card-meta">{mod.lessons.length} lesson{mod.lessons.length !== 1 ? "s" : ""}</div>
                  {mt > 0 && <div className="nd-card-prog"><div className="nd-card-prog-fill" style={{ width: `${mp}%`, background: mStatus === "done" ? GREEN : HERITAGE }} /></div>}
                </div>
                <div className="nd-card-right">
                  {mt > 0 && <span className="nd-card-pct">{mp}%</span>}
                  <i className="ti ti-chevron-right" aria-hidden="true" style={{ fontSize: 14, color: "var(--color-text-muted)" }} />
                </div>
              </div>
            );
          })}
        </>
      );
    }

    const mod = thm.modules[selModuleId];
    if (!mod) return null;

    // Module selected — show lessons + CTA
    const { done, total, pct } = progressFraction(mod.lessons, completedLessons);
    const firstIncomplete = mod.lessons.find(l => !completedLessons.has(l.lesson_id));
    const resumeLesson = firstIncomplete || mod.lessons[0];
    const ctaLabel = done === total && total > 0 ? "Review module" : done > 0 ? "Resume" : "Start module";

    return (
      <>
        <div className="nd-eyebrow">{thm.title} · {levelMeta.label}</div>
        <div className="nd-title">{mod.name}</div>
        <div className="nd-sub">{mod.lessons.length} lesson{mod.lessons.length !== 1 ? "s" : ""}</div>
        {total > 0 && (
          <>
            <div className="nd-stat-row">
              <div className="nd-stat"><div className="nd-stat-val">{done}/{total}</div><div className="nd-stat-lbl">Lessons done</div></div>
              <div className="nd-stat"><div className="nd-stat-val">{pct}%</div><div className="nd-stat-lbl">Progress</div></div>
            </div>
            <div className="nd-prog-wrap"><div className="nd-prog-fill" style={{ width: `${pct}%` }} /></div>
          </>
        )}
        {resumeLesson && (
          <button className="nd-cta" onClick={() => desktopClickLesson(resumeLesson, selModuleId, selThemeId, selLevelId)}>
            <i className="ti ti-player-play" aria-hidden="true" style={{ fontSize: 15 }} />
            {ctaLabel}
          </button>
        )}
        <div className="nd-section-title">Lessons</div>
        {mod.lessons.map((lesson, i) => {
          const lStatus = lessonStatus(lesson.lesson_id, completedLessons, lessonProgress);
          const isActive = lesson.lesson_id === selLessonId;
          return (
            <div key={lesson.lesson_id} className="nd-card" style={{ animationDelay: `${i * 0.04}s`,
              borderColor: isActive ? `${HERITAGE}44` : undefined }}
              onClick={() => desktopClickLesson(lesson, selModuleId, selThemeId, selLevelId)}>
              <div style={{ width: 28, height: 28, borderRadius: "50%", flexShrink: 0,
                background: lStatus === "done" ? `${GREEN}15` : lStatus === "resume" ? `${SAFFRON}15` : "rgba(0,0,0,0.05)",
                display: "flex", alignItems: "center", justifyContent: "center" }}>
                {lStatus === "done"   && <i className="ti ti-circle-check" aria-hidden="true" style={{ fontSize: 15, color: GREEN }} />}
                {lStatus === "resume" && <i className="ti ti-player-play"  aria-hidden="true" style={{ fontSize: 14, color: SAFFRON }} />}
                {lStatus === "none"   && <span style={{ fontSize: 11, fontWeight: 700, color: "var(--color-text-muted)" }}>{i + 1}</span>}
              </div>
              <div className="nd-card-info">
                <div className="nd-card-name">{lesson.lesson_name}</div>
              </div>
              <div className="nd-card-cta-group">
                <button className={`nd-card-cta${lStatus === "done" ? " done" : ""}`}
                  onClick={e => { e.stopPropagation(); desktopClickLesson(lesson, selModuleId, selThemeId, selLevelId); }}>
                  {lStatus === "done" ? "Review" : lStatus === "resume" ? "Resume →" : "Start →"}
                </button>
                <button
                  className="nd-card-cta-quiz"
                  disabled={!quizMap[lesson.lesson_id]}
                  title={quizMap[lesson.lesson_id] ? "Take quiz" : "No quiz available"}
                  onClick={e => { e.stopPropagation(); if (quizMap[lesson.lesson_id] && onQuizClick) onQuizClick(lesson, quizMap[lesson.lesson_id], { module_id: selModuleId, theme_id: selThemeId }, { theme_id: selThemeId }, selLevelId); }}>
                  Quiz
                </button>
              </div>
            </div>
          );
        })}
      </>
    );
  }

  // ── Mobile detail section ──
  function renderMobileDetail() {
    if (loading || mobileDepth === "levels") return null;

    const lvl = tree[selLevelId];
    if (!lvl) return null;
    const levelMeta = LEVEL_LABELS[selLevelId] || { label: selLevelId, classes: "" };

    // Back pill + breadcrumb
    const backLabel =
      mobileDepth === "themes"  ? "All levels" :
      mobileDepth === "modules" ? levelMeta.label :
      mobileDepth === "lessons" ? (lvl.themes[selThemeId]?.title || "") : "";

    let items = [];

    if (mobileDepth === "themes") {
      const themeIds = Object.keys(lvl.themes).sort((a, b) => lvl.themes[a].sort - lvl.themes[b].sort);
      items = themeIds.map(tid => {
        const thm = lvl.themes[tid];
        const tLessons = Object.values(thm.modules).flatMap(m => m.lessons);
        const { pct } = progressFraction(tLessons, completedLessons);
        const tStatus = rollupTheme(thm.modules, completedLessons);
        return (
          <div key={tid} className="nd-card" onClick={() => mobileClickTheme(tid)}>
            <StatusDot status={tStatus} size={9} />
            <div className="nd-card-info">
              <div className="nd-card-name">{thm.title}</div>
              <div className="nd-card-meta">{Object.keys(thm.modules).length} modules</div>
            </div>
            <div className="nd-card-right">
              {tLessons.length > 0 && <span className="nd-card-pct">{pct}%</span>}
              <i className="ti ti-chevron-right" aria-hidden="true" style={{ fontSize: 14, color: "var(--color-text-muted)" }} />
            </div>
          </div>
        );
      });
    }

    if (mobileDepth === "modules" && selThemeId) {
      const thm = lvl.themes[selThemeId];
      const moduleIds = Object.keys(thm.modules).sort((a, b) => thm.modules[a].sort - thm.modules[b].sort);
      items = moduleIds.map(mid => {
        const mod = thm.modules[mid];
        const { pct } = progressFraction(mod.lessons, completedLessons);
        const mStatus = rollupModule(mod.lessons, completedLessons);
        return (
          <div key={mid} className="nd-card" onClick={() => mobileClickModule(mid)}>
            <StatusDot status={mStatus} size={9} baseColor={HERITAGE} />
            <div className="nd-card-info">
              <div className="nd-card-name">{mod.name}</div>
              <div className="nd-card-meta">{mod.lessons.length} lessons</div>
            </div>
            <div className="nd-card-right">
              {mod.lessons.length > 0 && <span className="nd-card-pct">{pct}%</span>}
              <i className="ti ti-chevron-right" aria-hidden="true" style={{ fontSize: 14, color: "var(--color-text-muted)" }} />
            </div>
          </div>
        );
      });
    }

    if (mobileDepth === "lessons" && selThemeId && selModuleId) {
      const mod = lvl.themes[selThemeId]?.modules[selModuleId];
      if (mod) {
        items = mod.lessons.map((lesson, i) => {
          const lStatus = lessonStatus(lesson.lesson_id, completedLessons, lessonProgress);
          return (
            <div key={lesson.lesson_id} className="nd-card" onClick={() => mobileClickLesson(lesson)}>
              <div style={{ width: 26, height: 26, borderRadius: "50%", flexShrink: 0,
                background: lStatus === "done" ? `${GREEN}15` : lStatus === "resume" ? `${SAFFRON}15` : "rgba(0,0,0,0.05)",
                display: "flex", alignItems: "center", justifyContent: "center" }}>
                {lStatus === "done"   && <i className="ti ti-circle-check" aria-hidden="true" style={{ fontSize: 14, color: GREEN }} />}
                {lStatus === "resume" && <i className="ti ti-player-play"  aria-hidden="true" style={{ fontSize: 13, color: SAFFRON }} />}
                {lStatus === "none"   && <span style={{ fontSize: 11, fontWeight: 700, color: "var(--color-text-muted)" }}>{i + 1}</span>}
              </div>
              <div className="nd-card-info">
                <div className="nd-card-name">{lesson.lesson_name}</div>
              </div>
              <div className="nd-card-cta-group">
                <button className={`nd-card-cta${lStatus === "done" ? " done" : ""}`} onClick={e => { e.stopPropagation(); mobileClickLesson(lesson); }}>
                  {lStatus === "done" ? "Review" : lStatus === "resume" ? "Resume →" : "Start →"}
                </button>
                <button
                  className="nd-card-cta-quiz"
                  disabled={!quizMap[lesson.lesson_id]}
                  title={quizMap[lesson.lesson_id] ? "Take quiz" : "No quiz available"}
                  onClick={e => { e.stopPropagation(); if (quizMap[lesson.lesson_id] && onQuizClick) onQuizClick(lesson, quizMap[lesson.lesson_id], { module_id: selModuleId, theme_id: selThemeId }, { theme_id: selThemeId }, selLevelId); }}>
                  Quiz
                </button>
              </div>
            </div>
          );
        });
      }
    }

    return (
      <div ref={detailRef} className="nav-detail-col">
        <button onClick={mobileDrillBack}
          style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none",
            cursor: "pointer", fontSize: 13, color: HERITAGE, fontWeight: 600, marginBottom: 16, padding: 0 }}>
          <i className="ti ti-arrow-left" aria-hidden="true" style={{ fontSize: 15 }} />
          {backLabel}
        </button>
        {items}
      </div>
    );
  }

  // ── Desktop tree ──
  function renderDesktopTree() {
    return levelIds.map(lid => {
      const lvl = tree[lid];
      const isLevelActive = selLevelId === lid;
      const meta = LEVEL_LABELS[lid] || { label: lid, classes: "" };
      const chipBg   = lid === "LEVEL_001" ? "#E6F1FB" : lid === "LEVEL_002" ? "#EAF3DE" : "#FAEEDA";
      const chipColor = lid === "LEVEL_001" ? "#185FA5" : lid === "LEVEL_002" ? "#3B6D11" : "#854F0B";
      const themeIds = Object.keys(lvl.themes).sort((a, b) => lvl.themes[a].sort - lvl.themes[b].sort);

      return (
        <div key={lid}>
          <div className={`nav-level-row${isLevelActive ? " active" : ""}`}
            onClick={() => desktopClickLevel(lid)}>
            <span className="nav-level-chip" style={{ background: chipBg, color: chipColor }}>
              {meta.label}{meta.classes ? ` · ${meta.classes}` : ""}
            </span>
            <i className={`ti ti-chevron-down nav-ch${isLevelActive ? " open" : ""}`} aria-hidden="true" />
          </div>
          {isLevelActive && themeIds.map(tid => {
            const thm = lvl.themes[tid];
            const isThemeActive = selThemeId === tid;
            const tStatus = rollupTheme(thm.modules, completedLessons);
            const moduleIds = Object.keys(thm.modules).sort((a, b) => thm.modules[a].sort - thm.modules[b].sort);
            return (
              <div key={tid}>
                <div className={`nav-theme-row${isThemeActive ? " active" : ""}`}
                  onClick={() => desktopClickTheme(tid, lid)}>
                  <StatusDot status={tStatus} />
                  <span className="nav-theme-name">{thm.title}</span>
                  <i className={`ti ti-chevron-down nav-ch${isThemeActive ? " open" : ""}`} aria-hidden="true" />
                </div>
                {isThemeActive && moduleIds.map(mid => {
                  const mod = thm.modules[mid];
                  const isModActive = selModuleId === mid;
                  const mStatus = rollupModule(mod.lessons, completedLessons);
                  return (
                    <div key={mid}>
                      <div className={`nav-mod-row${isModActive ? " active" : ""}`}
                        onClick={() => desktopClickModule(mid, tid, lid)}>
                        <StatusDot status={mStatus} size={7} baseColor={HERITAGE} />
                        <span className="nav-mod-name">{mod.name}</span>
                        <i className={`ti ti-chevron-down nav-ch${isModActive ? " open" : ""}`} style={{ fontSize: 11 }} aria-hidden="true" />
                      </div>
                      {isModActive && mod.lessons.map(lesson => {
                        const lStatus = lessonStatus(lesson.lesson_id, completedLessons, lessonProgress);
                        const isActive = selLessonId === lesson.lesson_id;
                        return (
                          <div key={lesson.lesson_id}
                            className={`nav-les-row${isActive ? " active" : ""}`}
                            onClick={() => desktopClickLesson(lesson, mid, tid, lid)}>
                            {lStatus === "done"   && <i className="ti ti-circle-check" aria-hidden="true" style={{ fontSize: 13, color: GREEN, flexShrink: 0 }} />}
                            {lStatus === "resume" && <i className="ti ti-player-play"  aria-hidden="true" style={{ fontSize: 13, color: SAFFRON, flexShrink: 0 }} />}
                            {lStatus === "none"   && <i className="ti ti-circle"        aria-hidden="true" style={{ fontSize: 13, color: "var(--color-text-muted)", flexShrink: 0 }} />}
                            <span className="nav-les-name">{lesson.lesson_name}</span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      );
    });
  }

  // ── Mobile tree (compressed drill-down) ──
  function renderMobileTree() {
    if (mobileDepth !== "levels") {
      // Compressed: show selected path as back-navigable pills
      const lvl = tree[selLevelId];
      const meta = LEVEL_LABELS[selLevelId] || { label: selLevelId, classes: "" };
      const chipBg    = selLevelId === "LEVEL_001" ? "#E6F1FB" : selLevelId === "LEVEL_002" ? "#EAF3DE" : "#FAEEDA";
      const chipColor = selLevelId === "LEVEL_001" ? "#185FA5" : selLevelId === "LEVEL_002" ? "#3B6D11" : "#854F0B";
      return (
        <div style={{ padding: "10px 14px", display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <span onClick={() => { setMobileDepth("levels"); setSelThemeId(null); setSelModuleId(null); }}
            style={{ fontSize: 11, fontWeight: 600, padding: "3px 10px", borderRadius: 999,
              background: chipBg, color: chipColor, cursor: "pointer" }}>
            {meta.label}
          </span>
          {selThemeId && lvl?.themes[selThemeId] && (
            <>
              <i className="ti ti-chevron-right" aria-hidden="true" style={{ fontSize: 11, color: "var(--color-text-muted)" }} />
              <span onClick={() => { setMobileDepth("themes"); setSelModuleId(null); }}
                style={{ fontSize: 11, fontWeight: 600, padding: "3px 10px", borderRadius: 999,
                  background: "rgba(0,0,0,0.06)", color: "var(--color-text-main)", cursor: "pointer" }}>
                {lvl.themes[selThemeId].title}
              </span>
            </>
          )}
          {selModuleId && lvl?.themes[selThemeId]?.modules[selModuleId] && (
            <>
              <i className="ti ti-chevron-right" aria-hidden="true" style={{ fontSize: 11, color: "var(--color-text-muted)" }} />
              <span style={{ fontSize: 11, fontWeight: 600, padding: "3px 10px", borderRadius: 999,
                background: "rgba(0,0,0,0.06)", color: "var(--color-text-main)" }}>
                {lvl.themes[selThemeId].modules[selModuleId].name}
              </span>
            </>
          )}
        </div>
      );
    }

    // Level list
    return levelIds.map(lid => {
      const meta = LEVEL_LABELS[lid] || { label: lid, classes: "" };
      const chipBg    = lid === "LEVEL_001" ? "#E6F1FB" : lid === "LEVEL_002" ? "#EAF3DE" : "#FAEEDA";
      const chipColor = lid === "LEVEL_001" ? "#185FA5" : lid === "LEVEL_002" ? "#3B6D11" : "#854F0B";
      return (
        <div key={lid} onClick={() => mobileClickLevel(lid)}
          style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px",
            borderBottom: "0.5px solid rgba(0,0,0,0.07)", cursor: "pointer" }}>
          <span style={{ fontSize: 12, fontWeight: 600, padding: "3px 10px", borderRadius: 999,
            background: chipBg, color: chipColor }}>
            {meta.label}{meta.classes ? ` · ${meta.classes}` : ""}
          </span>
          <span style={{ flex: 1 }} />
          <i className="ti ti-chevron-right" aria-hidden="true" style={{ fontSize: 14, color: "var(--color-text-muted)" }} />
        </div>
      );
    });
  }

  return (
    <>
      <style>{globalStyles + styles}</style>
      <PageHeader />
      <div className="breadcrumb">
        <a onClick={onBack}>Home</a>
        <span className="sep">›</span>
        <span className="current">{course?.course_name || "Course Navigator"}</span>
      </div>

      <div className="nav-page">
        {/* Tree column */}
        <div className="nav-tree-col">
          <div className="nav-course-hdr">
            <div className="nav-course-name">{course?.course_name}</div>
            {!loading && (
              <div className="nav-course-meta">
                {Object.keys(tree).length} level{Object.keys(tree).length !== 1 ? "s" : ""}
              </div>
            )}
          </div>
          {loading
            ? <div style={{ padding: "20px 16px", fontSize: 13, color: "var(--color-text-muted)" }}>Loading…</div>
            : (
              <>
                {/* Desktop tree */}
                <div style={{ display: "none" }} className="desktop-only-tree">
                  {renderDesktopTree()}
                </div>
                {/* Mobile tree / breadcrumb pills */}
                <div className="mobile-only-tree">
                  {renderMobileTree()}
                </div>
                {/* Desktop tree (shown via CSS) */}
                <style>{`
                  @media (min-width: 769px) {
                    .desktop-only-tree { display: block !important; }
                    .mobile-only-tree  { display: none   !important; }
                  }
                  @media (max-width: 768px) {
                    .desktop-only-tree { display: none   !important; }
                    .mobile-only-tree  { display: block  !important; }
                  }
                `}</style>
              </>
            )
          }
        </div>

        {/* Detail panel — desktop only via CSS */}
        <div className="nav-detail-col desktop-detail">
          <style>{`.desktop-detail { display: none; } @media (min-width: 769px) { .desktop-detail { display: block !important; } }`}</style>
          {renderDetail()}
        </div>

        {/* Mobile detail below tree */}
        <div className="mobile-detail" style={{ display: "none" }}>
          <style>{`@media (max-width: 768px) { .mobile-detail { display: block !important; } }`}</style>
          {renderMobileDetail()}
        </div>
      </div>
    </>
  );
}
