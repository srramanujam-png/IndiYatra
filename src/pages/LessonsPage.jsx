import { useState, useEffect } from "react";
import { getQuizzesForLessons } from "../lib/auth";
import { supabase, SAFFRON, logoUrl, LEVEL_LABELS } from "../lib/supabase";
import { globalStyles } from "../styles/global";
import PageHeader from "../components/PageHeader";
import { SkeletonLessonList } from "../components/Skeletons";
import { useEntityPreview } from "../components/EntityPreview";
import styles from "./LessonsPage.css?raw";


export default function LessonsPage({ course, theme, module, levelId, completedLessons = new Set(), onLessonClick, onQuizClick, onBack, onBackToCourse, onBackToModules, onLessonsLoaded, bookmarks = new Set(), onToggleBookmark, likes = new Set(), onToggleLike }) {
  const [lessons, setLessons] = useState([]);
  const [assets, setAssets] = useState({});
  const [loading, setLoading] = useState(true);
  const [quizMap,  setQuizMap]  = useState({});   // lesson_id → quiz_sets row
  const levelMeta = LEVEL_LABELS[levelId] || { label: "All Levels", color: SAFFRON };
  const { openPreview } = useEntityPreview();

  useEffect(() => {
    async function load() {
      const [data, assetData] = await Promise.all([
        supabase("lessons", `?select=*&module_id=eq.${module.module_id}&order=sort_order`),
        supabase("asset_library", "?select=*"),
      ]);
      const loaded = data || [];
      setLessons(loaded);
      const assetMap = {};
      (assetData || []).forEach(a => { assetMap[a.asset_id] = a; });
      setAssets(assetMap);
      if (onLessonsLoaded) onLessonsLoaded(loaded);
      if (loaded.length > 0) {
        const ids = loaded.map(l => l.lesson_id);
        const { data: qmap } = await getQuizzesForLessons(ids);
        setQuizMap(qmap || {});
      }
      setLoading(false);
    }
    load();
  }, [module.module_id]);

  return (
    <>
      <style>{globalStyles + styles}</style>
      <PageHeader />

      <div className="breadcrumb">
        <a onClick={onBack}>Home</a><span className="sep">›</span>
        <a onClick={onBackToCourse}>{course?.course_name || "Bharat Heritage"}</a><span className="sep">›</span>
        <span style={{ color: levelMeta.color, fontWeight: 700, cursor: "pointer" }} onClick={onBackToCourse}>
          {levelMeta.label}
        </span>
        <span className="sep">›</span>
        <a onClick={onBackToModules}>{theme?.title}</a><span className="sep">›</span>
        <span className="current">{module.module_name}</span>
      </div>

      <div className="page-hero">
        <div className="page-title">{module.module_name}</div>
        <div className="page-subtitle">{module.description || "Work through each lesson in order to complete this module."}</div>
      </div>

      <div className="module-banner">
        <div className="module-banner-inner">
          <div className="module-banner-accent" />
          <div className="module-banner-body">
            <div className="module-banner-number">{module.module_number}</div>
            <div className="module-banner-title">{module.module_name}</div>
          </div>
          {!loading && lessons.length > 0 && (
            <div className="module-banner-count">{lessons.length} lesson{lessons.length !== 1 ? "s" : ""}</div>
          )}
        </div>
      </div>

      <div className="lessons-content">
        {loading ? <SkeletonLessonList count={5} />
        : lessons.length === 0 ? <div className="empty">No lessons found for this module yet.</div>
        : lessons.map((lesson, i) => {
          const isComplete = completedLessons.has(lesson.lesson_id);
          const isLocked = course?.sequential_unlock && i > 0 && !completedLessons.has(lessons[i - 1].lesson_id);
          const asset = assets[lesson.asset_id];
          const quiz = quizMap[lesson.lesson_id];
          const openThisPreview = () => openPreview({
            type: "lesson",
            id: lesson.lesson_id,
            title: lesson.lesson_name,
            crumb: `${theme?.title || ""}${theme?.title ? " › " : ""}${module.module_name}`,
            desc: lesson.lesson_description || "",
            image: asset?.file_path,
            pct: null,
            liked: likes.has("lesson:" + lesson.lesson_id),
            bookmarked: bookmarks.has("lesson:" + lesson.lesson_id),
            onToggleLike: () => onToggleLike && onToggleLike("lesson", lesson.lesson_id, lesson.lesson_name),
            onToggleBookmark: () => onToggleBookmark && onToggleBookmark("lesson", lesson.lesson_id, lesson.lesson_name),
            onPlay: () => onLessonClick(lesson),
            playLabel: isComplete ? "Review" : "Learn",
            // Lessons get a second, distinct CTA for their quiz (only when one exists)
            onQuiz: quiz ? () => onQuizClick(lesson, quiz) : null,
            quizLabel: "Quiz",
          });
          return (
          <div className={`lesson-row ${isComplete ? "completed" : ""} ${isLocked ? "locked" : ""}`}
            key={lesson.lesson_id} style={{ animationDelay: `${i * 0.05}s` }}
            onClick={isLocked ? undefined : openThisPreview}>
            <div className={`lesson-num${isComplete ? " done" : ""}`}>
              {isComplete ? "✓" : i + 1}
            </div>
            <div className="lesson-divider" />
            <div className="lesson-thumb">
              {asset
                ? <img src={asset.file_path} alt={asset.alt_text || lesson.lesson_name} onError={e => { e.target.src = logoUrl; }} />
                : <span style={{ fontSize: 20 }}>📖</span>
              }
            </div>
            <div className="lesson-info">
              <div className="lesson-title">{lesson.lesson_name}</div>
              {lesson.lesson_description && (
                <div className="lesson-meta">{lesson.lesson_description}</div>
              )}
            </div>
            {isLocked
              ? <span className="lesson-lock">🔒</span>
              : (
                <div className="lesson-row-right">
                  <div className="lesson-row-actions">
                    <button
                      className={"like-btn" + (likes.has("lesson:" + lesson.lesson_id) ? " liked" : "")}
                      title={likes.has("lesson:" + lesson.lesson_id) ? "Unlike" : "Like lesson"}
                      onClick={e => { e.stopPropagation(); onToggleLike && onToggleLike("lesson", lesson.lesson_id, lesson.lesson_name); }}
                    ><svg width="19" height="19" viewBox="0 0 24 24" fill={likes.has("lesson:" + lesson.lesson_id) ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M20.8 4.6c-1.7-1.6-4.4-1.6-6 .1L12 7.5 9.2 4.7c-1.6-1.7-4.3-1.7-6 0-1.7 1.7-1.7 4.4 0 6.1L12 19l8.8-8.2c1.7-1.7 1.7-4.4 0-6.1z"/></svg></button>
                    <button
                      className={"bm-btn" + (bookmarks.has("lesson:" + lesson.lesson_id) ? " saved" : "")}
                      title={bookmarks.has("lesson:" + lesson.lesson_id) ? "Remove bookmark" : "Bookmark lesson"}
                      onClick={e => { e.stopPropagation(); onToggleBookmark && onToggleBookmark("lesson", lesson.lesson_id, lesson.lesson_name); }}
                    ><svg width="19" height="19" viewBox="0 0 24 24" fill={bookmarks.has("lesson:" + lesson.lesson_id) ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg></button>
                  </div>
                  <div className="lesson-cta-group">
                    <button className={`lesson-cta${isComplete ? " done" : ""}`}
                      onClick={e => { e.stopPropagation(); onLessonClick(lesson); }}>
                      {isComplete ? "Review" : "Learn"}
                    </button>
                    <button
                      className="lesson-cta-quiz"
                      disabled={!quizMap[lesson.lesson_id]}
                      title={quizMap[lesson.lesson_id] ? "Take quiz for this lesson" : "No quiz available yet"}
                      onClick={e => { e.stopPropagation(); if (quizMap[lesson.lesson_id] && onQuizClick) onQuizClick(lesson, quizMap[lesson.lesson_id]); }}>
                      Quiz
                    </button>
                  </div>
                </div>
              )
            }
          </div>
        );})}
      </div>
    </>
  );
}
