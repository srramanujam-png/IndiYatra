import { useState, useEffect } from "react";
import { supabase, SAFFRON, HERITAGE, GREEN } from "../lib/supabase";
import { globalStyles } from "../styles/global";
import PageHeader from "../components/PageHeader";
import { supabaseClient } from "../lib/auth";
import { useAuthContext } from "../contexts/AuthContext";
import { APP_URL, PLAYER, DEFAULT_SHARE_MSG, DEFAULT_SHARE_MSG_WITH_SCORE, DEFAULT_SHARE_MSG_NO_SCORE, FOREST_TOKENS as FOREST_TOKEN_DEFS } from "../config/appStrings";
import RecommendationsRail from "../components/RecommendationsRail";
import DashboardMap from "../components/map/DashboardMap";
import styles from "./DashboardPage.css?raw";

// Off-brand colours removed — using brand constants only


// ─── Data helpers ─────────────────────────────────────────────────────────────
function pct(done, total) { return total > 0 ? Math.round((done / total) * 100) : 0; }

function streakColor(level) {
  if (level === 0) return "var(--color-border)";
  if (level === 1) return SAFFRON + "55";
  if (level === 2) return SAFFRON + "99";
  return SAFFRON;
}

/**
 * Builds a 60-element array (index 0 = 60 days ago, 59 = today)
 * of activity levels 0–3 from lesson_completions rows.
 */
function buildStreakFromCompletions(completions) {
  const counts = {};
  const now = new Date();
  completions.forEach(c => {
    if (!c.completed_at) return;
    const diffDays = Math.floor((now - new Date(c.completed_at)) / 86400000);
    if (diffDays >= 0 && diffDays < 60) {
      const i = 59 - diffDays;
      counts[i] = (counts[i] || 0) + 1;
    }
  });
  return Array.from({ length: 60 }, (_, i) => {
    const n = counts[i] || 0;
    if (n === 0) return 0;
    if (n <= 2)  return 1;
    if (n <= 5)  return 2;
    return 3;
  });
}

/** Returns last-7-days activity rows derived from lesson_completions, lesson_progress, and user_tokens. */
function buildActivityFromCompletions(completions, lessonProgress, rawTokensData) {
  const now = new Date();
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const dateStr = d.toISOString().slice(0, 10);
    const rows    = completions.filter(
      c => c.completed_at && c.completed_at.slice(0, 10) === dateStr
    );
    const progRows = (lessonProgress || []).filter(
      p => p.updated_at && p.updated_at.slice(0, 10) === dateStr
    );
    const plantRows = (rawTokensData || []).filter(
      t => t.token_type !== "dharma" && t.awarded_at && t.awarded_at.slice(0, 10) === dateStr
    );
    const label = i === 0 ? "Today"
      : ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][d.getDay()];
    // Exclude progress rows for lessons that were also completed today — prevents double-counting
    const completedTodayIds = new Set(rows.map(c => c.lesson_id));
    return {
      day:      label,
      date:     d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      lessons:  rows.length,
      dharma:   rows.reduce((s, c) => s + (c.points_earned || 0), 0),
      snippets: rows.reduce((s, c) => s + (c.snippet_count || 0), 0)
                + progRows
                    .filter(p => !completedTodayIds.has(p.lesson_id))
                    .reduce((s, p) => s + (p.snippet_index + 1), 0),
      plants:   plantRows.length,
      today:    i === 0,
    };
  });
}

// ─── Gauge chart helper ──────────────────────────────────────────────────────
function GaugeChart({ pct, label, sub, color }) {
  const cx = 50, cy = 56, r = 42, sw = 9;
  const p  = Math.max(0, Math.min(100, pct || 0));
  // Arc from (cx-r, cy) clockwise through top to end point
  const trackPath = `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`;
  let   fillPath  = null;
  if (p > 0 && p < 100) {
    const ang = Math.PI * (1 - p / 100);
    const ex  = (cx + r * Math.cos(ang)).toFixed(2);
    const ey  = (cy - r * Math.sin(ang)).toFixed(2);
    fillPath  = `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${ex} ${ey}`;
  } else if (p === 100) {
    fillPath = trackPath; // full arc
  }
  const fillColor  = p === 0 ? "var(--color-border)" : p === 100 ? GREEN : color;
  const textColor  = p === 0 ? "var(--color-text-muted)" : fillColor;
  return (
    <div style={{ textAlign: "center" }}>
      <svg viewBox="0 0 100 62" style={{ width: "100%", maxWidth: 140, display: "block", margin: "0 auto" }}>
        {/* CSS vars don't work in SVG presentation attributes — use style */}
        <path d={trackPath} fill="none" style={{ stroke: "var(--color-border-muted)" }} strokeWidth={sw} strokeLinecap="round" />
        {fillPath && <path d={fillPath} fill="none" style={{ stroke: fillColor }} strokeWidth={sw} strokeLinecap="round" />}
        <text x={cx} y={cy - 4} textAnchor="middle" style={{ fill: textColor }}
          fontSize="17" fontWeight="700" fontFamily="'Oswald','Arial Narrow',sans-serif">
          {p}%
        </text>
      </svg>
      <div style={{
        fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text-main)",
        fontFamily: "'Nunito Sans',system-ui,sans-serif",
        lineHeight: 1.3, marginTop: 2, padding: "0 4px",
        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
      }} title={label}>{label}</div>
      {sub && <div style={{ fontSize: "0.625rem", color: "var(--color-text-muted)", marginTop: 1 }}>{sub}</div>}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────
export default function DashboardPage({ onBack, onResume, onLikes, activePage }) {
  const auth    = useAuthContext();
  const user    = auth?.user;
  const profile = auth?.profile;

  const [completions,    setCompletions]    = useState([]);
  const [lessonProgress, setLessonProgress] = useState([]);
  const [totalLessons,   setTotalLessons]   = useState(0);
  const [activeDropdown, setActiveDropdown] = useState(null);
  const [rawLikes,       setRawLikes]       = useState([]);
  const [scope,          setScope]          = useState("all"); // "all" | course_id string
  const [rawThemes,      setRawThemes]      = useState([]);
  const [rawModules,     setRawModules]     = useState([]);
  const [rawLessons,     setRawLessons]     = useState([]);
  const [rawCourses,     setRawCourses]     = useState([]);
  const [rawMapping,     setRawMapping]     = useState([]); // {lesson_id, snippet_id}
  const [forestTokens,   setForestTokens]   = useState({});
  const [earnedBadgeIds, setEarnedBadgeIds] = useState(new Set());
  const [allBadges,      setAllBadges]      = useState([]);
  const [rawTokensData,  setRawTokensData]  = useState([]);
  // DEFAULT_SHARE_MSG imported from appStrings

  // ── Quiz performance ──────────────────────────────────────────────────────
  const [rawQuizSets,      setRawQuizSets]      = useState([]);
  const [rawQuizQuestions, setRawQuizQuestions] = useState([]);
  const [rawUserAttempts,  setRawUserAttempts]  = useState([]);
  const [quizRanks,        setQuizRanks]        = useState([]);

  const [includeScore,    setIncludeScore]   = useState(() => localStorage.getItem("indiyatra_share_include_score") !== "false");
  const [shareMessage,    setShareMessage]   = useState(() => localStorage.getItem("indiyatra_share_message") || DEFAULT_SHARE_MSG);
  const [shareMsgDraft,   setShareMsgDraft]  = useState(shareMessage);
  const [showShareSettings, setShowShareSettings] = useState(false);
  const [copyDone,        setCopyDone]        = useState(false);

  useEffect(() => {
    async function fetchData() {
      try {
        // Fetch this user's completions + in-progress lesson positions
        if (user && !user.is_anonymous) {
          const [{ data: compData }, { data: progData }, { data: likesData }, { data: tokenData }, { data: earnedData }, { data: attemptsData }] = await Promise.all([
            supabaseClient
              .from("lesson_completions")
              .select("lesson_id, course_id, points_earned, completed_at, snippet_count")
              .eq("profile_id", user.id),
            supabaseClient
              .from("lesson_progress")
              .select("lesson_id, snippet_index, updated_at")
              .eq("profile_id", user.id),
            supabaseClient
              .from("snippet_likes")
              .select("lesson_id")
              .eq("profile_id", user.id),
            supabaseClient
              .from("user_tokens")
              .select("token_type, quantity, awarded_at")
              .eq("profile_id", user.id),
            supabaseClient
              .from("user_badges")
              .select("badge_id")
              .eq("profile_id", user.id),
            supabaseClient
              .from("quiz_attempts")
              .select("quiz_id, score, max_score, answers, completed_at")
              .eq("profile_id", user.id)
              .not("completed_at", "is", null)
              .order("completed_at", { ascending: false }),
          ]);
          setCompletions(compData || []);
          setLessonProgress(progData || []);
          setRawLikes(likesData || []);
          const tmap = {};
          (tokenData || []).forEach(r => { tmap[r.token_type] = (tmap[r.token_type] || 0) + (r.quantity || 1); });
          setForestTokens(tmap);
          setRawTokensData(tokenData || []);
          setEarnedBadgeIds(new Set((earnedData || []).map(b => b.badge_id)));
          setRawUserAttempts(attemptsData || []);
          // Ranks fetched separately so a missing RPC never blocks the rest of the data
          supabaseClient.rpc("get_quiz_ranks", { p_profile_id: user.id })
            .then(({ data }) => setQuizRanks(data || []))
            .catch(() => setQuizRanks([]));
        }
        // Fetch all public structural data in parallel
        // Public structural data — use anon supabase() helper (matches CoursePage pattern)
        const [lessonCount, themesData, modulesData, lessonsData, coursesData, mappingData, badgesData, quizSetsData, quizQuestionsData] = await Promise.all([
          supabase("lessons", "?select=lesson_id"),
          supabase("themes",  "?select=*&order=theme_id"),
          supabase("modules",  "?select=module_id,theme_id,level_id,course_id"),
          supabase("lessons",  "?select=lesson_id,module_id"),
          supabase("courses",  "?select=course_id,course_name,snippet_count&order=course_id"),
          supabase("lesson_snippet_mapping", "?select=lesson_id"),
          supabase("badges", "?select=*&is_active=eq.true&order=sort_order"),
          supabase("quiz_sets", "?select=quiz_id,lesson_id&is_published=eq.true"),
          supabase("quiz_questions", "?select=quiz_id,question_key&question_key=not.is.null"),
        ]);
        // safeArray: supabase() returns error objects on failure (truthy but not arrays)
        const sa = v => Array.isArray(v) ? v : [];
        setTotalLessons(sa(lessonCount).length);
        setRawThemes(sa(themesData));
        setRawModules(sa(modulesData));
        setRawLessons(sa(lessonsData));
        setRawCourses(sa(coursesData));
        setRawMapping(sa(mappingData));
        setAllBadges(sa(badgesData));
        setRawQuizSets(sa(quizSetsData));
        setRawQuizQuestions(sa(quizQuestionsData));
      } catch (e) {
        console.warn("DashboardPage fetchData:", e);
      }
    }
    fetchData();
  }, [user?.id]);

  // Re-fetch quiz attempts + ranks every time the user returns to the dashboard
  // (the main fetchData only runs on mount, so stale data persists after a quiz)
  useEffect(() => {
    if (!user || user.is_anonymous || activePage !== "dashboard") return;
    supabaseClient
      .from("quiz_attempts")
      .select("quiz_id, score, max_score, answers, completed_at")
      .eq("profile_id", user.id)
      .not("completed_at", "is", null)
      .order("completed_at", { ascending: false })
      .then(({ data }) => setRawUserAttempts(data || []));
    supabaseClient.rpc("get_quiz_ranks", { p_profile_id: user.id })
      .then(({ data }) => setQuizRanks(data || []))
      .catch(() => {});
  }, [activePage, user?.id]);

  // ── Derived values ──────────────────────────────────────────────────────────
  const displayName = profile?.display_name
    || (user?.email
        ? (() => {
            const alpha = user.email.split("@")[0].split(/[^a-zA-Z]/)[0] || user.email.split("@")[0];
            const short = alpha.slice(0, 5);
            return short.charAt(0).toUpperCase() + short.slice(1).toLowerCase();
          })()
        : "Traveller");

  // ── Progress helpers ────────────────────────────────────────────────────────

  // Build lookup maps from raw structural data
  const snippetSet      = new Set(rawMapping.map(m => m.lesson_id)); // lessons that have snippets
  const moduleByLesson  = {};  // lesson_id → module_id
  rawLessons.forEach(l => { moduleByLesson[l.lesson_id] = l.module_id; });
  const themeByModule   = {};  // module_id → theme_id
  const courseByModule  = {};  // module_id → course_id  (direct — course_id now on modules)
  const themeTitleMap   = {};  // theme_id → theme_title (from rawThemes)
  rawModules.forEach(m => {
    themeByModule[m.module_id]  = m.theme_id;
    courseByModule[m.module_id] = m.course_id;
  });
  rawThemes.forEach(t => { if (t.theme_id && t.title) themeTitleMap[t.theme_id] = t.title; });

  // lesson_id → { themeId, courseId }  (only lessons with snippets)
  const lessonMeta = {};
  rawLessons.forEach(l => {
    if (!snippetSet.has(l.lesson_id)) return;
    const modId   = l.module_id;
    lessonMeta[l.lesson_id] = {
      themeId:  themeByModule[modId],
      courseId: courseByModule[modId],
    };
  });

  // snippets per lesson
  const snippetsPerLesson = {};
  rawMapping.forEach(m => {
    snippetsPerLesson[m.lesson_id] = (snippetsPerLesson[m.lesson_id] || 0) + 1;
  });

  // completed lesson set + completions by courseId
  const completedSet   = new Set(completions.map(c => c.lesson_id));
  // snippets viewed: completed lessons (snippet_count) + in-progress (snippet_index+1)
  const inProgSnippets = {};  // lesson_id → viewed count
  lessonProgress.forEach(p => { inProgSnippets[p.lesson_id] = p.snippet_index + 1; });

  // ── "This Course" view: Progress by Theme ────────────────────────────────
  // modules.course_id is now populated — filter directly.
  // Iterates lessonMeta (not rawThemes) so it works even if rawThemes fetch fails.
  function buildThemeProgress() {
    const courseId = _courseId; // set by scope selector; null means "all courses"
    // Seed tmap from rawModules — captures ALL themes in this course,
    // including those whose lessons have no snippets yet (will show 0% progress)
    const tmap = {};
    rawModules.forEach(m => {
      if (courseId && m.course_id !== courseId) return;
      if (!m.theme_id || tmap[m.theme_id]) return;
      tmap[m.theme_id] = {
        label: rawThemes.find(t => t.theme_id === m.theme_id)?.title || themeTitleMap[m.theme_id] || m.theme_id,
        modTotal: 0, modDone: 0,
        lesTotal: 0, lesDone: 0,
        snpTotal: 0, snpDone: 0,
      };
    });

    // Modules per theme — filtered to this course
    rawModules.forEach(m => {
      if (courseId && m.course_id !== courseId) return;
      const t = tmap[m.theme_id];
      if (!t) return;
      t.modTotal++;
      const modLessons = rawLessons.filter(l => l.module_id === m.module_id && snippetSet.has(l.lesson_id));
      const modComplete = modLessons.length > 0 && modLessons.every(l => completedSet.has(l.lesson_id));
      if (modComplete) t.modDone++;
    });

    // Lessons + snippets per theme
    Object.entries(lessonMeta).forEach(([lesId, meta]) => {
      if (courseId && meta.courseId !== courseId) return;
      const t = tmap[meta.themeId];
      if (!t) return;
      t.lesTotal++;
      t.snpTotal += snippetsPerLesson[lesId] || 0;
      if (completedSet.has(lesId)) {
        t.lesDone++;
        t.snpDone += completions.find(c => c.lesson_id === lesId)?.snippet_count || 0;
      } else if (inProgSnippets[lesId]) {
        t.snpDone += inProgSnippets[lesId];
      }
    });

    // Sort by theme_id order from rawThemes if available, else by theme_id string
    const order = rawThemes.length > 0 ? rawThemes.map(t => t.theme_id) : Object.keys(tmap).sort();
    return Object.entries(tmap)
      .map(([themeId, data]) => ({ id: themeId, ...data }))
      .filter(t => t.modTotal > 0)  // show all themes that have modules
      .sort((a, b) => {
        const ai = order.indexOf(a.id), bi = order.indexOf(b.id);
        if (ai === -1 && bi === -1) return a.label.localeCompare(b.label);
        if (ai === -1) return 1;
        if (bi === -1) return -1;
        return ai - bi;
      });
  }

  // ── "Courses" view: Progress by Course ────────────────────────────────
  // modules.course_id is now reliable — all totals and done counts use it directly.
  function buildCourseProgress() {
    if (rawCourses.length === 0) return [];
    const cmap = {};
    rawCourses.forEach(c => {
      cmap[c.course_id] = {
        label: c.course_name,
        themTotal: 0, themDone: 0,
        lesTotal: 0,  lesDone: 0,
        snpTotal: c.snippet_count || 0, snpDone: 0,
      };
    });
    // Total themes per course — themes that have at least one module in this course
    const themesByCourse = {};
    rawModules.forEach(m => {
      if (!m.course_id || !cmap[m.course_id]) return;
      if (!themesByCourse[m.course_id]) themesByCourse[m.course_id] = new Set();
      themesByCourse[m.course_id].add(m.theme_id);
    });
    Object.entries(themesByCourse).forEach(([cId, themes]) => {
      if (cmap[cId]) cmap[cId].themTotal = themes.size;
    });
    // Total + done lessons per course — via lessonMeta.courseId (now accurate)
    Object.entries(lessonMeta).forEach(([lesId, meta]) => {
      const row = cmap[meta.courseId];
      if (!row) return;
      row.lesTotal++;
      row.snpTotal += snippetsPerLesson[lesId] || 0;
      if (completedSet.has(lesId)) {
        row.lesDone++;
        row.snpDone += completions.find(c => c.lesson_id === lesId)?.snippet_count || 0;
      } else if (inProgSnippets[lesId]) {
        row.snpDone += inProgSnippets[lesId];
      }
    });
    // Explored themes per course
    const exploredThemesByCourse = {};
    Object.entries(lessonMeta).forEach(([lesId, meta]) => {
      if (!completedSet.has(lesId) || !meta.courseId || !meta.themeId) return;
      if (!exploredThemesByCourse[meta.courseId]) exploredThemesByCourse[meta.courseId] = new Set();
      exploredThemesByCourse[meta.courseId].add(meta.themeId);
    });
    Object.entries(exploredThemesByCourse).forEach(([cId, themes]) => {
      if (cmap[cId]) cmap[cId].themDone = themes.size;
    });
    return rawCourses
      .map(c => ({ id: c.course_id, ...cmap[c.course_id] }))
      .filter(c => c && c.lesTotal > 0);
  }

  // ── Scope-aware derived values ──────────────────────────────────────────────
  const _courseId = scope !== "all" ? scope : null; // null means show all courses

  // _courseLessonIds: built from rawModules + rawLessons. May be empty on initial
  // render because public data (rawModules) loads after user data (completions) —
  // two sequential awaits in fetchData. Guard all uses with _hasLessonIds.
  const _courseModuleIds = new Set(
    rawModules
      .filter(m => !_courseId || m.course_id === _courseId)
      .map(m => m.module_id)
  );
  const _courseLessonIds = new Set(
    rawLessons
      .filter(l => _courseModuleIds.has(l.module_id))
      .map(l => l.lesson_id)
  );
  const _hasLessonIds = _courseLessonIds.size > 0;

  // completions carry course_id on each row — filter directly.
  // Legacy rows with null course_id are attributed via lesson_id membership in _courseLessonIds
  // rather than being included in every course (the old !c.course_id catch-all caused 7/5 bugs).
  const scopedCompletions = scope !== "all" && _courseId
    ? completions.filter(c =>
        c.course_id === _courseId ||
        (!c.course_id && _hasLessonIds && _courseLessonIds.has(c.lesson_id)))
    : completions;

  // lesson_progress and likes have no course_id column — use _courseLessonIds.
  // Fall back to unfiltered until rawModules loads (_hasLessonIds guard).
  const scopedProgress = scope !== "all" && _courseId && _hasLessonIds
    ? lessonProgress.filter(p => _courseLessonIds.has(p.lesson_id))
    : lessonProgress;
  const scopedLikesCount = (user && !user.is_anonymous)
    ? (scope !== "all" && _courseId && _hasLessonIds
        ? rawLikes.filter(l => _courseLessonIds.has(l.lesson_id)).length
        : rawLikes.length)
    : null;
  const courseLessonTotal = scope !== "all" && _hasLessonIds
    ? _courseLessonIds.size : totalLessons;

  const totalDharma      = scopedCompletions.reduce((s, c) => s + (c.points_earned || 0), 0);
  const lessonsCompleted = scopedCompletions.length;
  // Only add progress rows for lessons that are NOT yet completed — prevents double-counting
  // (lesson_progress rows persist even after a lesson is completed).
  const scopedCompletedIds = new Set(scopedCompletions.map(c => c.lesson_id));
  const snippetsViewed   = scopedCompletions.reduce((s, c) => s + (c.snippet_count || 0), 0)
                         + scopedProgress
                             .filter(p => !scopedCompletedIds.has(p.lesson_id))
                             .reduce((s, p) => s + (p.snippet_index + 1), 0);
  const streakData       = buildStreakFromCompletions(scopedCompletions);
  const activityData     = buildActivityFromCompletions(scopedCompletions, scopedProgress, rawTokensData);

  // ── Quiz performance derived values ────────────────────────────────────────
  // Last attempt per quiz (rawUserAttempts is already ordered desc by completed_at)
  const lastAttemptByQuiz = {};
  rawUserAttempts.forEach(a => { if (!lastAttemptByQuiz[a.quiz_id]) lastAttemptByQuiz[a.quiz_id] = a; });

  // Unique question_keys per quiz (quiz_questions already has UNIQUE(quiz_id, question_key))
  const questionsPerQuiz = {};
  rawQuizQuestions.forEach(qq => { questionsPerQuiz[qq.quiz_id] = (questionsPerQuiz[qq.quiz_id] || 0) + 1; });

  // lesson_id → { courseId, themeId } for all lessons (not just snippet-mapped ones)
  const quizLessonMeta = {};
  rawLessons.forEach(l => {
    const modId = l.module_id;
    quizLessonMeta[l.lesson_id] = { courseId: courseByModule[modId], themeId: themeByModule[modId] };
  });

  // Rank lookup: "course:id" or "theme:id" → { user_rank, total_users }
  const rankMap = {};
  quizRanks.forEach(r => { rankMap[`${r.scope_type}:${r.scope_id}`] = r; });

  function ordinalSuffix(n) {
    const v = n % 100;
    return n + (["th","st","nd","rd"][(v - 20) % 10] || ["th","st","nd","rd"][v] || "th");
  }

  function buildQuizPerfByCourse() {
    const cmap = {};
    rawCourses.forEach(c => { cmap[c.course_id] = { id: c.course_id, name: c.course_name, totalQuizzes: 0, triedQuizzes: 0, totalQuestions: 0, triedQuestions: 0, totalScore: 0, totalMaxScore: 0 }; });
    rawQuizSets.forEach(qs => {
      const meta = quizLessonMeta[qs.lesson_id];
      const row  = meta?.courseId ? cmap[meta.courseId] : null;
      if (!row) return;
      row.totalQuizzes++;
      row.totalQuestions += questionsPerQuiz[qs.quiz_id] || 0;
      const att = lastAttemptByQuiz[qs.quiz_id];
      if (att) {
        row.triedQuizzes++;
        row.triedQuestions += (att.answers || []).filter(a => a.chosen_option !== null).length;
        row.totalScore    += att.score     || 0;
        row.totalMaxScore += att.max_score || 0;
      }
    });
    return rawCourses
      .map(c => {
        const row = cmap[c.course_id];
        if (!row || row.totalQuizzes === 0) return null;
        const scorePct  = row.totalMaxScore > 0 ? Math.round(row.totalScore / row.totalMaxScore * 100) : null;
        const rankEntry = rankMap[`course:${c.course_id}`];
        return { ...row, scorePct, rank: rankEntry?.user_rank ?? null, totalUsers: rankEntry?.total_users ?? null };
      }).filter(Boolean);
  }

  function buildQuizPerfByTheme() {
    const courseId = _courseId;
    const tmap = {};
    rawThemes.forEach(t => { tmap[t.theme_id] = { id: t.theme_id, name: t.title, totalQuizzes: 0, triedQuizzes: 0, totalQuestions: 0, triedQuestions: 0, totalScore: 0, totalMaxScore: 0 }; });
    rawQuizSets.forEach(qs => {
      const meta = quizLessonMeta[qs.lesson_id];
      if (!meta?.themeId || !tmap[meta.themeId]) return;
      if (courseId && meta.courseId !== courseId) return;
      const row = tmap[meta.themeId];
      row.totalQuizzes++;
      row.totalQuestions += questionsPerQuiz[qs.quiz_id] || 0;
      const att = lastAttemptByQuiz[qs.quiz_id];
      if (att) {
        row.triedQuizzes++;
        row.triedQuestions += (att.answers || []).filter(a => a.chosen_option !== null).length;
        row.totalScore    += att.score     || 0;
        row.totalMaxScore += att.max_score || 0;
      }
    });
    const order = rawThemes.map(t => t.theme_id);
    return Object.values(tmap)
      .filter(t => t.totalQuizzes > 0)
      .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
      .map(t => {
        const scorePct  = t.totalMaxScore > 0 ? Math.round(t.totalScore / t.totalMaxScore * 100) : null;
        const rankEntry = rankMap[`theme:${t.id}`];
        return { ...t, scorePct, rank: rankEntry?.user_rank ?? null, totalUsers: rankEntry?.total_users ?? null };
      });
  }

  const quizPerfRows = scope !== "all" ? buildQuizPerfByTheme() : buildQuizPerfByCourse();

  const activeDays = streakData.filter(l => l > 0).length;
  let bestStreak = 0, cur = 0;
  for (const l of streakData) {
    if (l > 0) { cur++; if (cur > bestStreak) bestStreak = cur; } else { cur = 0; }
  }
  let currentStreak = 0;
  const streakStart = streakData[59] > 0 ? 59 : 58;
  for (let i = streakStart; i >= 0; i--) {
    if (streakData[i] > 0) currentStreak++;
    else break;
  }
  const subtitleText = currentStreak >= 2
    ? `🔥 ${currentStreak}-day streak — keep it going!`
    : currentStreak === 1
    ? `🔥 Streak started — come back tomorrow!`
    : activeDays > 0
    ? `You've been active ${activeDays} day${activeDays === 1 ? '' : 's'} this month`
    : 'Continue your learning journey';

  const progressRows = scope !== "all" ? buildThemeProgress() : buildCourseProgress();
  const overallLesDone  = progressRows.reduce((s, r) => s + r.lesDone,  0);
  const overallLesTotal = progressRows.reduce((s, r) => s + r.lesTotal, 0);
  const overallPct      = pct(overallLesDone, overallLesTotal);

  // Dharma follows the course selector: summed from the (scoped) lesson completions, not the all-courses token ledger.
  const dharmaTokens = totalDharma;
  const STATS = [
    {
      key: "dharma",  icon: <i className="ti ti-diamond" />,  label: PLAYER.dharmaPoints,
      value: dharmaTokens.toLocaleString(), sub: null,
    },
    {
      key: "lessons", icon: <i className="ti ti-book-2" />, label: "Lessons Completed",
      value: courseLessonTotal ? `${lessonsCompleted}/${courseLessonTotal}` : String(lessonsCompleted),
      sub: null,
    },
    {
      key: "badges", icon: <i className="ti ti-trophy" />, label: "Badges Earned",
      value: allBadges.length > 0 ? `${earnedBadgeIds.size}/${allBadges.length}` : "—",
      sub: null,
    },
    { key: "snippets",  icon: <i className="ti ti-book-2" />, label: "Snippets Viewed", value: String(snippetsViewed), sub: null },
    { key: "bookmarks", icon: <i className="ti ti-heart" />, label: "Snippets Liked",  value: scopedLikesCount !== null ? scopedLikesCount.toLocaleString() : "—", sub: null, onClick: onLikes },
  ];

  const FOREST_TOKENS = FOREST_TOKEN_DEFS.filter(t => t.type !== "dharma");
  const totalPlants = FOREST_TOKENS.reduce((s, t) => s + (forestTokens[t.type] || 0), 0);

  const quizzesAttempted = Object.keys(lastAttemptByQuiz).length;
  const allLastAttempts  = Object.values(lastAttemptByQuiz);
  const _totalScore    = allLastAttempts.reduce((s, a) => s + (a.score || 0), 0);
  const _totalMaxScore = allLastAttempts.reduce((s, a) => s + (a.max_score || 0), 0);
  const avgScorePct    = _totalMaxScore > 0 ? Math.round(_totalScore / _totalMaxScore * 100) : null;
  const avgScoreText   = avgScorePct !== null ? `${avgScorePct}%` : "—";

  function renderShareText(tmpl) {
    return (tmpl || DEFAULT_SHARE_MSG)
      .replace("{name}",      displayName)
      .replace("{snippets}",  String(snippetsViewed))
      .replace("{lessons}",   String(lessonsCompleted))
      .replace("{quizzes}",   String(quizzesAttempted))
      .replace("{score}",     avgScoreText)
      .replace("{dharma}",    String(dharmaTokens))
      .replace("{trees}",     String(totalPlants));
  }
  function handleShareSave() {
    localStorage.setItem("indiyatra_share_message", shareMsgDraft);
    setShareMessage(shareMsgDraft);
    setShowShareSettings(false);
  }
  function handleShareReset() {
    setShareMsgDraft(includeScore ? DEFAULT_SHARE_MSG_WITH_SCORE : DEFAULT_SHARE_MSG_NO_SCORE);
  }
  function handleToggleScore(val) {
    setIncludeScore(val);
    localStorage.setItem("indiyatra_share_include_score", String(val));
    const newDefault = val ? DEFAULT_SHARE_MSG_WITH_SCORE : DEFAULT_SHARE_MSG_NO_SCORE;
    setShareMsgDraft(newDefault);
    setShareMessage(newDefault);
    localStorage.setItem("indiyatra_share_message", newDefault);
  }
  function handleCopyShare() {
    const text = renderShareText(shareMessage);
    navigator.clipboard.writeText(text + "\n\n" + APP_URL).then(() => {
      setCopyDone(true);
      setTimeout(() => setCopyDone(false), 2000);
    });
  }

  const shareText = renderShareText(shareMessage);
  const canShare  = !!(user && !user.is_anonymous);

  const welcomeEl = (
    <>
          <div className="dash-title">Welcome back, {displayName}</div>
          <div className="dash-subtitle">{subtitleText}</div>
          {activeDropdown && <div className="dash-dropdown-backdrop" onClick={() => setActiveDropdown(null)} />}
          <div className="dash-scope-wrap">
            <div className={`dash-scope-pill${activeDropdown === 'scope' ? ' open' : ''}`}
              onClick={() => setActiveDropdown(activeDropdown === 'scope' ? null : 'scope')}>
              <i className="ti ti-books dash-scope-pill-icon" />
              {scope === "all"
                ? "Courses"
                : (rawCourses.find(c => c.course_id === scope)?.course_name || "Courses")}
              <span className="dash-scope-pill-chevron">▾</span>
            </div>
            {activeDropdown === 'scope' && (
              <div className="dash-dropdown">
                <div
                  className={`dash-dropdown-item${scope === "all" ? " active" : ""}`}
                  onClick={() => { setScope("all"); setActiveDropdown(null); }}>
                  {scope === "all" ? "✓ " : ""}All Courses
                </div>
                {rawCourses.map(c => (
                  <div key={c.course_id}
                    className={`dash-dropdown-item${scope === c.course_id ? " active" : ""}`}
                    onClick={() => { setScope(c.course_id); setActiveDropdown(null); }}>
                    {scope === c.course_id ? "✓ " : ""}{c.course_name}
                  </div>
                ))}
              </div>
            )}
          <div className="dash-scope-hint">Filter your dashboard by a specific course</div>
          </div>
    </>
  );
  const jumpEl = (
    <>
            <div className="dash-nav-label">Jump to</div>
            <div className="dash-nav-grid">
              <a className="dash-nav-link" href="#sec-streak"><i className="ti ti-flame" style={{color:"var(--color-accent)"}} />Learning Streak</a>
              <a className="dash-nav-link" href="#sec-progress"><i className="ti ti-chart-line" style={{color:"var(--color-primary)"}} />Progress</a>
              <a className="dash-nav-link" href="#sec-activity"><i className="ti ti-activity" style={{color:"var(--color-primary)"}} />Recent Activity</a>
              <a className="dash-nav-link" href="#sec-map"><i className="ti ti-map-2" style={{color:"var(--color-primary)"}} />Yatra Map</a>
              <a className="dash-nav-link" href="#sec-forest"><i className="ti ti-trees" style={{color:"var(--color-secondary)"}} />Your Forest</a>
              <a className="dash-nav-link" href="#sec-quiz"><i className="ti ti-chart-bar" style={{color:"var(--color-primary)"}} />Quiz Performance</a>
              <a className="dash-nav-link" href="#sec-share"><i className="ti ti-share" style={{color:"var(--color-accent)"}} />Share Your Yatra</a>
            </div>
    </>
  );
  const statsEl = (
        <div className="dash-stats">
          {STATS.map(s => (
            <div
              className="stat-card"
              key={s.key}
              onClick={s.onClick}
              style={s.onClick ? { cursor: "pointer" } : undefined}
            >
              <div className="stat-icon">{s.icon}</div>
              <div className="stat-label">
                {s.label.split(" ").map(word => (
                  <span key={word} className="stat-label-word">{word}</span>
                ))}
              </div>
              <div className="stat-value">{s.value}</div>
              {s.sub && <div className="stat-sub">{s.sub}</div>}
              {s.onClick && <div className="stat-link">View all →</div>}
            </div>
          ))}
          {/* Ghost card — balances the 3-column grid on mobile (2 rows of 3) */}
          <div className="stat-card stat-ghost" aria-hidden="true" />
        </div>
  );

  return (
    <>
      <style>{globalStyles + styles}</style>
      <PageHeader />

      <div className="breadcrumb">
        <a onClick={onBack}>Home</a>
        <span className="sep">›</span>
        <span className="current">Dashboard</span>
      </div>

      <div className="page-wrap">

        {user && !user.is_anonymous ? (
          /* ── Yatra Map dashboard top: welcome + progress + jump on the left, the map in the centre, stats + legend on the right (stacks on phones) ── */
          <div id="sec-map" className="dash-top">
            <DashboardMap courseId={scope !== "all" ? scope : null} seenKey={user.id} refreshKey={`${user.id}:${activePage}:${scope}`}
              slots={{
                hero: <div className="dash-hero dash-hero-split"><div className="dash-hero-left">{welcomeEl}</div></div>,
                jump: <div className="dash-hero dash-hero-split dash-jump-card">{jumpEl}</div>,
                stats: statsEl,
              }} />
          </div>
        ) : (
          <>
            {/* ── Welcome Hero ── */}
            <div className="dash-hero">
              <div className="dash-hero-left">{welcomeEl}</div>
              <div className="dash-hero-right">{jumpEl}</div>
            </div>
            {statsEl}
          </>
        )}

        {/* ── Recommendations Rail ── */}
        <RecommendationsRail
          userId={user && !user.is_anonymous ? user.id : null}
          onOpenLesson={onResume}
        />

        {/* ── Streak Heatmap ── */}
        <div id="sec-streak" className="dash-section">
          <div className="dash-section-head">
            <div className="page-section-title"><i className="ti ti-flame" style={{color: "var(--color-accent)", marginRight: 6}} />Learning Streak</div>
            <div className="dash-section-meta">Last 60 days</div>
          </div>
          <div className="streak-grid">
            {streakData.map((level, i) => (
              <div
                key={i}
                className="streak-cell"
                style={{ background: streakColor(level) }}
                title={
                  level === 0 ? "No activity"
                  : level === 1 ? "Light activity"
                  : level === 2 ? "Moderate activity"
                  : "Heavy activity"
                }
              />
            ))}
          </div>
          <div className="streak-legend">
            <span>Less</span>
            {[0, 1, 2, 3].map(l => (
              <div key={l} className="streak-legend-cell" style={{ background: streakColor(l) }} />
            ))}
            <span>More</span>
          </div>
          <div className="streak-summary">
            <strong>{activeDays} active {activeDays === 1 ? "day" : "days"}</strong> in the last
            60 days · Best streak: <strong>{bestStreak} {bestStreak === 1 ? "day" : "days"}</strong>
          </div>
        </div>

        {/* ── Course Progress (scope-aware) ── */}
        <div id="sec-progress" className="dash-section">
          <div className="dash-section-head">
            <div className="page-section-title">
              {scope !== "all" ? "Course Progress by Theme" : "Progress by Course"}
            </div>
            <div className="dash-section-meta">{overallPct}% explored</div>
          </div>

          {progressRows.length === 0 ? (
            <div style={{ color: "#bbb", fontSize: "0.8125rem", padding: "8px 0", fontStyle: "italic" }}>
              No progress data yet — complete a lesson to see your stats here.
            </div>
          ) : (
            <div style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))",
              gap: "16px 8px",
            }}>
              {progressRows.map(row => {
                const lesPct = pct(row.lesDone, row.lesTotal);
                return (
                  <GaugeChart
                    key={row.id}
                    pct={lesPct}
                    color={SAFFRON}
                    label={row.label}
                    sub={`${row.lesDone}/${row.lesTotal} lessons`}
                  />
                );
              })}
            </div>
          )}
        </div>

        {/* ── Recent Activity ── */}
        <div id="sec-activity" className="dash-section">
          <div className="dash-section-head">
            <div className="page-section-title">Recent Activity</div>
            <div className="dash-section-meta">Last 7 days</div>
          </div>
          <div className="act-table-wrap"><table className="act-table">
            <thead>
              <tr>
                <th style={{ textAlign: "left" }}>Day</th>
                <th>Lessons</th>
                <th>Dharma</th>
                <th>Snippets Viewed</th>
                <th>Plants Sown 🌿</th>
              </tr>
            </thead>
            <tbody>
              {activityData.map(a => (
                <tr key={a.date}>
                  <td>
                    <span className={"act-day" + (a.today ? " act-today" : "")}>{a.day}</span>
                    <span className="act-date">{a.date}</span>
                  </td>
                  <td className={a.lessons  > 0 ? "act-nonzero" : ""}>{a.lessons}</td>
                  <td className={a.dharma   > 0 ? "act-nonzero" : ""}>{a.dharma}</td>
                  <td className={a.snippets > 0 ? "act-nonzero" : ""}>{a.snippets}</td>
                  <td className={a.plants   > 0 ? "act-nonzero" : ""}>{a.plants}</td>
                </tr>
              ))}
              <tr className="act-total">
                <td>7-day total</td>
                <td>{activityData.reduce((s, a) => s + a.lessons,  0)}</td>
                <td>{activityData.reduce((s, a) => s + a.dharma,   0)}</td>
                <td>{activityData.reduce((s, a) => s + a.snippets, 0)}</td>
                <td>{activityData.reduce((s, a) => s + a.plants,   0)}</td>
              </tr>
            </tbody>
          </table></div>
          {/* Bar charts — shown at ≤600px via CSS */}
          {(() => {
            const chartDays = [...activityData].reverse(); // oldest → newest left to right
            const METRICS = [
              { key: "lessons",  label: "Lessons",       color: HERITAGE },
              { key: "dharma",   label: "Dharma",        color: SAFFRON  },
              { key: "snippets", label: "Snippets",      color: GREEN    },
              { key: "plants",   label: "Plants 🌿",     color: "var(--color-secondary)"},
            ];
            return (
              <div className="act-charts">
                {METRICS.map(m => {
                  const vals   = chartDays.map(a => a[m.key]);
                  const maxVal = Math.max(...vals, 1);
                  const total  = vals.reduce((s, v) => s + v, 0);
                  return (
                    <div key={m.key}>
                      <div className="act-chart-head">
                        <span className="act-chart-label">{m.label}</span>
                        <span className="act-chart-total" style={{ color: m.color }}>{total}</span>
                      </div>
                      <div className="act-chart-bars">
                        {chartDays.map(a => (
                          <div className="act-bar-col" key={a.date}>
                            <div className="act-bar-track">
                              <div
                                className="act-bar-fill"
                                style={{
                                  height: `${Math.max((a[m.key] / maxVal) * 100, a[m.key] > 0 ? 8 : 0)}%`,
                                  background: a.today ? m.color : m.color + "66",
                                }}
                              />
                            </div>
                            <div className={"act-bar-day" + (a.today ? " today" : "")}>
                              {a.today ? "•" : a.date.split(" ")[1]}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>

        {/* ── Your Forest ── */}
        <div id="sec-forest" className="dash-section">
          <div className="dash-section-head">
            <div className="page-section-title"><i className="ti ti-trees" style={{color: "var(--color-secondary)", marginRight: 6}} />Your Forest</div>
            <div className="dash-section-meta">{totalPlants} plant{totalPlants !== 1 ? "s" : ""} grown</div>
          </div>
          {totalPlants === 0 && dharmaTokens === 0 ? (
            <div className="forest-empty">Complete your first lesson to start growing your forest.</div>
          ) : (
            <>
              <div className="forest-grid">
                {FOREST_TOKENS.map(t => {
                  const count = forestTokens[t.type] || 0;
                  return (
                    <div className="forest-token" key={t.type}>
                      <div className="forest-token-icon">{t.icon}</div>
                      <div className={`forest-token-count${count === 0 ? " zero" : ""}`}>{count}</div>
                      <div className="forest-token-label">{t.label}</div>
                      {t.sub && <div className="forest-token-sub">{t.sub}</div>}
                    </div>
                  );
                })}
              </div>
              {dharmaTokens > 0 && (
                <div className="forest-dharma">
                  <i className="ti ti-diamond" style={{marginRight:6}} />
                  {dharmaTokens.toLocaleString()} Dharma Seeds
                </div>
              )}
            </>
          )}
        </div>

        {/* ── Quiz Performance ── */}
        {quizPerfRows.length > 0 && (
          <div className="dash-section">
            <div className="dash-section-head" id="sec-quiz">
              <div className="page-section-title">
                <i className="ti ti-chart-bar" style={{color: HERITAGE, marginRight: 6}} />
                Quiz Performance
              </div>
              <div className="dash-section-meta">
                {quizPerfRows.reduce((s, r) => s + r.triedQuizzes, 0)} attempted
              </div>
            </div>
            <table className="qperf-table">
              <thead>
                <tr>
                  <th>{scope !== "all" ? "Theme" : "Course"}</th>
                  <th>Tried</th>
                  <th>Score</th>
                  <th>Rank</th>
                </tr>
              </thead>
              <tbody>
                {quizPerfRows.map(row => (
                  <tr key={row.id}>
                    <td>{row.name}</td>
                    <td>
                      <span className="qperf-num">{row.triedQuizzes}</span>
                      <span style={{color:"var(--color-text-muted)"}}> / {row.totalQuizzes}</span>
                    </td>
                    <td>
                      {row.scorePct !== null
                        ? <span className={`qperf-score ${row.scorePct >= 70 ? "good" : row.scorePct >= 40 ? "ok" : "low"}`}>{row.scorePct}%</span>
                        : <span className="qperf-score none">—</span>
                      }
                    </td>
                    <td>
                      {row.rank
                        ? <span className="qperf-rank"><strong>{ordinalSuffix(row.rank)}</strong>{row.totalUsers ? ` / ${row.totalUsers}` : ""}</span>
                        : <span className="qperf-num dim">—</span>
                      }
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="qperf-stack">
              {quizPerfRows.map(row => (
                <div className="qperf-stack-row" key={row.id}>
                  <div className="qperf-stack-name">{row.name}</div>
                  <div className="qperf-stack-stats">
                    <span className="qperf-stack-item">Tried: <span>{row.triedQuizzes}/{row.totalQuizzes}</span></span>
                    {row.scorePct !== null && (
                      <span className={`qperf-score ${row.scorePct >= 70 ? "good" : row.scorePct >= 40 ? "ok" : "low"}`}>{row.scorePct}%</span>
                    )}
                    {row.rank && (
                      <span className="qperf-stack-item">Rank: <span>{ordinalSuffix(row.rank)}</span></span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Share Your Yatra ── */}
        <div id="sec-share" className="dash-section">
          <div className="dash-section-head share-section-head">
            <div className="page-section-title">
              <i className="ti ti-share" style={{color: SAFFRON, marginRight: 6}} />
              Share Your Yatra
            </div>
            <div className="share-head-toolbar">
              <button
                className={"share-toolbar-btn share-edit" + (showShareSettings ? " open" : "")}
                onClick={() => setShowShareSettings(v => !v)}
                title="Edit message"
              >
                <i className="ti ti-pencil" />
              </button>
              <button
                className={"share-toolbar-btn" + (canShare ? " active" : "") + (copyDone ? " copied" : "")}
                onClick={canShare ? handleCopyShare : undefined}
                title={canShare ? (copyDone ? "Copied!" : "Copy message") : "Sign in to share"}
              >
                <i className={copyDone ? "ti ti-check" : "ti ti-copy"} />
              </button>
              {canShare && (
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(shareText + "\n\n" + APP_URL)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="share-toolbar-btn active"
                  style={{textDecoration:"none", display:"inline-flex", alignItems:"center", justifyContent:"center"}}
                  title="Share on WhatsApp"
                >
                  <i className="ti ti-brand-whatsapp" />
                </a>
              )}
            </div>
          </div>

          {showShareSettings && (
            <div className="share-settings">
              <div className="share-settings-label">Customise your message</div>
              <textarea
                className="share-textarea"
                value={shareMsgDraft}
                onChange={e => setShareMsgDraft(e.target.value)}
                rows={4}
              />
              <div className="share-tokens">
                {["{name}","{snippets}","{lessons}","{quizzes}","{score}","{dharma}","{trees}"].map(tok => (
                  <span key={tok} className="share-token" onClick={() => setShareMsgDraft(d => d + tok)}>{tok}</span>
                ))}
              </div>
              <div className="share-settings-row">
                <button className="share-reset-btn" onClick={handleShareReset}>Reset</button>
                <button className="share-save-btn" onClick={handleShareSave}>Save</button>
              </div>
            </div>
          )}

          <div className="share-inner">
            <div className="share-preview">
              <div className="share-preview-logo">🪷 IndiYatra</div>
              <label className="share-score-toggle">
                <input
                  type="checkbox"
                  checked={includeScore}
                  onChange={e => handleToggleScore(e.target.checked)}
                />
                <span className="share-toggle-track" />
                Include quiz score
              </label>
              <div className="share-stat-row">
                <div className="share-stat">
                  <div className="share-stat-val">{snippetsViewed}</div>
                  <div className="share-stat-lbl">Stories Read</div>
                </div>
                <div className="share-stat">
                  <div className="share-stat-val">{lessonsCompleted}</div>
                  <div className="share-stat-lbl">Lessons Done</div>
                </div>
                {quizzesAttempted > 0 && (
                  <div className="share-stat">
                    <div className="share-stat-val">{quizzesAttempted}</div>
                    <div className="share-stat-lbl">Quizzes Tried</div>
                  </div>
                )}
                {includeScore && avgScorePct !== null && (
                  <div className="share-stat">
                    <div className="share-stat-val">{avgScorePct}%</div>
                    <div className="share-stat-lbl">Avg Score</div>
                  </div>
                )}
                {dharmaTokens > 0 && (
                  <div className="share-stat">
                    <div className="share-stat-val">{dharmaTokens.toLocaleString()}</div>
                    <div className="share-stat-lbl">Dharma Seeds</div>
                  </div>
                )}
                {totalPlants > 0 && (
                  <div className="share-stat">
                    <div className="share-stat-val">{totalPlants}</div>
                    <div className="share-stat-lbl">Thriving Trees</div>
                  </div>
                )}
              </div>
              <div className="share-msg-text">{shareText}</div>
              <div className="share-footer-txt">{APP_URL}</div>
            </div>
          </div>
          {!canShare && (
            <div className="share-coming">Sign in to share your Yatra</div>
          )}
        </div>

      </div>{/* end .page-wrap */}
    </>
  );
}
