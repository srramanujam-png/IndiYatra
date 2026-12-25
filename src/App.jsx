import { useState, useEffect, useRef, useCallback, lazy, Suspense } from "react";
import { useAuth } from "./hooks/useAuth";
import { friendlyAuthError, isRateLimitError } from "./lib/authErrors";
import { supabaseClient, signOut, loadCompletions, saveCompletion, updateLastVisited, loadLessonProgress, upsertLessonProgress, deleteLessonProgress, loadUserBookmarks, insertBookmark, deleteBookmark, loadUserGenericLikes, insertGenericLike, deleteGenericLike, insertLike, deleteLike, getPairedContent, getEditorialRole, getWorkspaceAccess, getQuizQuestions, attachOpenAnswers, attachQuizHistory, getQuizForLesson, signInAnonymously, signInWithProviderPlain, claimGuestQuizzes, pendingResetEmail, resetStorage, SAVED_SIGN_IN_UNREACHABLE, AUTH_CALLBACK_ERROR } from "./lib/auth";
import { AuthContext } from "./contexts/AuthContext";
import { NavContext } from "./contexts/NavContext";
import AuthModal     from "./components/AuthModal";
import ProfileModal  from "./components/ProfileModal";
import { supabase, LEVEL_LABELS, DEFAULT_LANG_ID } from "./lib/supabase";
import { pageToHash, parseHash, isDeepHash } from "./lib/router";
import { loadSettings, saveSettings } from "./hooks/useSettings";
import { onFetchError } from "./lib/fetchStatus";
import { DEFAULT_SNIPPET_SHARE_MSG, PLAYLIST } from "./config/appStrings";
import { track } from "./lib/track";
import { fetchMapState } from "./lib/map/mapData";
import { shouldShowMapPopup } from "./lib/map/mapMath";
import { newSeriesBadges } from "./series/badgeAward";
import BadgeAward from "./series/BadgeAward";
import MapInvite from "./series/MapInvite.jsx";
import { inviteCount, inviteDay, inviteSeen, markInviteSeen, rememberGoToMap, takeGoToMap } from "./series/mapInvite";
const MilestoneModal = lazy(() => import("./components/map/MilestoneModal"));
// Yatra map: pop the map up when a just-finished lesson reaches a new 5% milestone or completes a module / theme / level / course.
// Progress is credited by the DB trigger when the completion is saved, so this can only happen at lesson completion. Set false to disable.
const MAP_LESSON_POPUP = true;
import SettingsPage from "./pages/SettingsPage";
import HomePage      from "./pages/HomePage";
import CoursePage    from "./pages/CoursePage";
import ModulesPage   from "./pages/ModulesPage";
import LessonsPage   from "./pages/LessonsPage";
import SnippetPlayer  from "./pages/SnippetPlayer";
import DashboardPage  from "./pages/DashboardPage";
import LikesPage      from "./pages/LikesPage";
import BookmarksPage  from "./pages/BookmarksPage";
import DiscoverPage   from "./pages/DiscoverPage";
import GatewayPage    from "./pages/GatewayPage";
import CourseNavigatorPage from "./pages/CourseNavigatorPage";
import AllCoursesPage from "./pages/AllCoursesPage";
import QuizPlayer from "./pages/QuizPlayer";
import ForYouPage from "./pages/ForYouPage";
import AppFooter from "./components/AppFooter";
// One-course series (VITE_PILOT_COURSE_ID): Welcome / Today / Journey / Explore / Me. Unset = full app, unchanged.
import { IS_SERIES, SERIES_COURSE_ID, SERIES_REDIRECT } from "./series/config";
import { useSeriesSchedule } from "./series/useSeriesSchedule";
import { useSeriesSettings } from "./series/useSeriesSettings";
import { seriesNavLinks, seriesActiveTab } from "./series/tabs";
import { t as pt, formatDay } from "./series/strings";
import { LUCKY_DRAW_NUMBER, whatsappMessageUrl, luckyDrawText } from "./series/whatsapp";
import { isReleased, canOpenDay, allQuizOnly, nextQuizDay, nextLockedDay } from "./series/schedule";
import SeriesWelcomePage from "./series/SeriesWelcomePage";
import SeriesTodayPage from "./series/SeriesTodayPage";
import SeriesJourneyPage from "./series/SeriesJourneyPage";
import QuizAverage from "./series/QuizAverage";
import SeriesExplorePage from "./series/SeriesExplorePage";
import SeriesMePage from "./series/SeriesMePage";
import SeriesAboutPage from "./series/SeriesAboutPage";
import SeriesBookPage from "./series/SeriesBookPage";
import LeaveGuest from "./series/LeaveGuest";
import "./series/series.css";
import { EntityPreviewProvider } from "./components/EntityPreview";
const AdminPage  = lazy(() => import("./pages/AdminPage"));
const EditorPage = lazy(() => import("./pages/EditorPage"));

const transitionStyles = `
  @keyframes pageSlideInRight {
    from { opacity: 0; transform: translateX(28px); }
    to   { opacity: 1; }
  }
  @keyframes pageSlideInLeft {
    from { opacity: 0; transform: translateX(-28px); }
    to   { opacity: 1; }
  }
  .page-enter-forward { animation: pageSlideInRight 0.28s cubic-bezier(0.25,0.46,0.45,0.94) backwards; }
  .page-enter-back    { animation: pageSlideInLeft  0.28s cubic-bezier(0.25,0.46,0.45,0.94) backwards; }
  .page-enter-none    { animation: none; }
  .page-enter-forward, .page-enter-back, .page-enter-none {
    display: block; width: 100%; overflow-x: hidden;
  }
`;

export default function App() {
  const [settings, setSettings]         = useState(loadSettings);
  const [languages, setLanguages]       = useState([]);
  const [seriesLangIds, setSeriesLangIds] = useState(null);   // series: languages that actually have questions
  const [completedLessons, setCompletedLessons] = useState(new Set());
  const [lessonProgress,   setLessonProgress]   = useState(new Map());
  const [moduleLessons, setModuleLessons]       = useState([]);
  const [earnedBadges, setEarnedBadges]         = useState([]);
  const [mapPopup, setMapPopup]                 = useState(null);   // { before, after } map states around the lesson just completed
  const [badgeAward, setBadgeAward]             = useState(null);   // series: { list: badges just earned, then: map pop-up to show after them }
  const [navDirection, setNavDirection]         = useState("none");
  const snippetAdvanceTimer = useRef(null);
  const toastTimer = useRef(null);
  const lastVisitedRouteRef = useRef(null);
  const hasRedirectedOnLoginRef = useRef(false); // stays in sync; profile state is stale after login
  const redirectResetTimer = useRef(null);        // debounces guard reset on transient SIGNED_OUT

  const [bookmarks,    setBookmarks]    = useState(new Set());
  const [likes,        setLikes]        = useState(new Set()); // module/lesson/quiz/question likes (generic `likes` table; snippet likes stay local to SnippetPlayer)
  const [toastMsg,     setToastMsg]     = useState("");
  const [fetchErr,     setFetchErr]     = useState(null); // 2.8: surfaced fetch failure {status, table}
  const fetchErrMuteRef = useRef(0);                      // don't re-show within 30s of dismiss
  const [isAdmin,      setIsAdmin]      = useState(false);
  const [isCreator,    setIsCreator]    = useState(false);
  const [userEditorialRole, setUserEditorialRole] = useState(null);

  const { user, profile, authLoading, refreshProfile } = useAuth();
  const [showAuthModal,    setShowAuthModal]    = useState(() => (pendingResetEmail(resetStorage()) ? "code" : false));   // false | "signup" | "signin" | "code" (where the box opens)
  const [showProfileModal, setShowProfileModal] = useState(false);

  const [page, setPage]                         = useState(IS_SERIES ? "today" : "home");
  const [selectedCourse, setSelectedCourse]     = useState(null);
  const [playlistSnippetIds, setPlaylistSnippetIds] = useState(null);
  const [playlistStartIndex, setPlaylistStartIndex] = useState(0);
  const [playlistSource,     setPlaylistSource]     = useState("likes");
  const [playerReturnPage, setPlayerReturnPage]   = useState("lessons");
  // Where a "likes"-sourced playlist should return to when "Back to Likes" is
  // pressed: the standalone LikesPage ("likes") or ForYouPage ("for-you") —
  // and, for the latter, which rail tab to reopen on (My Likes vs Most Liked).
  const [likesPlaylistReturnPage, setLikesPlaylistReturnPage] = useState("likes");
  const [forYouInitialSection,    setForYouInitialSection]    = useState("resume");
  // Where a "surprise"-sourced playlist should return to when "Back to
  // Surprise" is pressed: the home/Gateway page ("home") or ForYouPage
  // ("for-you") — mirrors likesPlaylistReturnPage above.
  const [surpriseReturnPage, setSurpriseReturnPage] = useState("home");
  const [selectedQuiz,     setSelectedQuiz]       = useState(null);   // quiz_sets row
  const [quizQuestions,    setQuizQuestions]       = useState([]);     // resolved question objects
  const [quizReturnPage,   setQuizReturnPage]      = useState("lessons");
  const [lessonQuiz,       setLessonQuiz]         = useState(null);    // quiz for current lesson (completion modal CTA)
  // True only when the current lesson session was opened via a snippet click
  // from Most Bookmarked (community-wide) — that reading-through shouldn't
  // count as the viewer's own completion, so points/badges/tokens are
  // suppressed. Reset to false at every other lesson-entry point.
  const [suppressLessonRewards, setSuppressLessonRewards] = useState(false);
  const [quizKey,          setQuizKey]            = useState(0);       // increment to force QuizPlayer remount
  const [quizIntro,        setQuizIntro]          = useState(null);    // { image, text } for the quiz intro card
  const [quizIsRetake,     setQuizIsRetake]       = useState(false);   // finished before: no intro, open at the first question never answered
  const [navigatorSelection, setNavigatorSelection] = useState(null); // pre-seeds Navigator when returning from Resume/player
  const [allCoursesSeed, setAllCoursesSeed] = useState(null); // { course_id, level_id, theme_id, module_id } — pre-opens All Courses on a specific module (Module click from ForYouPage)
  const [playlistLabel,      setPlaylistLabel]      = useState("");
  const [selectedTheme, setSelectedTheme]       = useState(null);
  const [selectedLevelId, setSelectedLevelId]   = useState(null);
  const [selectedModule, setSelectedModule]     = useState(null);
  const [selectedLesson, setSelectedLesson]     = useState(null);

  // ── Series: one course, one shared day list for every tab ──
  const [seriesRefresh, setSeriesRefresh] = useState(0);
  const [openingDayId, setOpeningDayId] = useState(null);   // series: the day whose quiz is being opened (spinner; extra taps ignored)
  const openingQuizRef = useRef(false);
  const [seriesMap, setSeriesMap]         = useState({ userId: null, pct: null });
  const seriesSite = useSeriesSettings(IS_SERIES);              // guests-may-play switch and the sign-in nudge text
  const guestsCanPlay = IS_SERIES && seriesSite.guestsCanPlay;
  const [seriesStaff, setSeriesStaff]   = useState(false);   // Admin / Creator: may preview days before they open
  // series build: light gold page background on every screen (series.css, html.series-site)
  useEffect(() => {
    if (!IS_SERIES) return undefined;
    document.documentElement.classList.add("series-site");
    return () => document.documentElement.classList.remove("series-site");
  }, []);
  const seriesQuizBeforeRef = useRef(null);   // map state when the quiz opened (to pop the map up after it)
  const seriesRankBeforeRef = useRef(null);   // leaderboard place when the quiz opened (null = not on the board)
  const celebratingRef = useRef(false);       // the after-quiz moment is on screen: hold the map pop-up until it closes
  const heldMapPopupRef = useRef(null);
  const [quizScoreUp, setQuizScoreUp] = useState(false);   // the score screen of the quiz just finished is on screen
  const [mapInvite, setMapInvite] = useState(0);           // guests: "your map is ready, sign in" pop-up (quizzes finished; 0 = closed)
  const series = useSeriesSchedule({
    courseId: IS_SERIES ? SERIES_COURSE_ID : null,
    languageId: settings.languageId,
    userId: user?.id,
    completedLessons, lessonProgress,
    refreshKey: seriesRefresh,
  });
  // Series language menu: offer only languages that have questions. Day 1's quiz stands for the course (every
  // day is imported in the same languages). Until that answer arrives — or before Day 1 opens — only the
  // default language shows, so the menu stays hidden instead of listing all 14.
  const seriesFirstQuizId = IS_SERIES ? (series.days || []).find(d => d.quizId)?.quizId || null : null;
  useEffect(() => {
    if (!seriesFirstQuizId) return undefined;
    let live = true;
    supabaseClient.rpc("get_quiz_questions_secure", { p_quiz_id: seriesFirstQuizId }).then(({ data, error }) => {
      if (!live || error) return;
      setSeriesLangIds(new Set((data || []).map(r => r.language).filter(Boolean)));
    });
    return () => { live = false; };
  }, [seriesFirstQuizId]);
  const shownLanguages = !IS_SERIES ? languages
    : languages.filter(l => l.language_id === DEFAULT_LANG_ID || seriesLangIds?.has(l.language_id));
  useEffect(() => {
    if (!IS_SERIES || !user || user.is_anonymous) { setSeriesStaff(false); return undefined; }
    let live = true;
    supabaseClient.rpc("is_editorial_staff").then(({ data }) => { if (live) setSeriesStaff(data === true); });   // the same rule the database enforces
    return () => { live = false; };
  }, [user?.id, user?.is_anonymous]);
  // The full app's pages that the series doesn't have are shown as their series counterpart.
  const shownPage = IS_SERIES ? (SERIES_REDIRECT[page] || page) : page;

  // Navigate forward/back helpers
  function goForward(newPage, fn) {
    setNavDirection("forward");
    if (fn) fn();
    setPage(newPage);
  }
  function goBack(newPage, fn) {
    setNavDirection("back");
    if (fn) fn();
    setPage(newPage);
  }

  // Apply font size on mount and whenever it changes
  useEffect(() => {
    const sizes = { sm: '13px', md: '16px', lg: '19px' };
    document.body.dataset.fs = settings.fontSize;
    document.documentElement.style.fontSize = sizes[settings.fontSize] || '16px';
  }, [settings.fontSize]);

  // Scroll to top on every page change
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page]);

  // Auto-close AuthModal when sign-in succeeds (any provider). By id, and not for guests: Supabase announces the same
  // session again each time the learner comes back to the page, which closed the box while they fetched their code.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (user?.id && !user.is_anonymous) setShowAuthModal(false);
  }, [user?.id, user?.is_anonymous]);

  // Load saved completions from Supabase when a real (non-anonymous) user signs in.
  // Clears local state on sign-out so a new user starts fresh.
  // Also loads/resets per-user settings so language preference is user-scoped.
  useEffect(() => {
    if (!user) {
      setCompletedLessons(new Set());
      setLessonProgress(new Map());
      setBookmarks(new Set());
      setIsAdmin(false);
      setIsCreator(false);
      setUserEditorialRole(null);
      setSettings(loadSettings());   // the language chosen on this device
      return;
    }
    setSettings(loadSettings(user.id));
    if (user.is_anonymous) return; // guests keep local-only state
    loadCompletions(user.id).then(({ data }) => {
      if (data && data.length > 0) {
        setCompletedLessons(new Set(data.map(c => c.lesson_id)));
      }
    });
    loadLessonProgress(user.id).then(({ data }) => {
      if (data && data.length > 0) {
        setLessonProgress(new Map(data.map(p => [p.lesson_id, p.snippet_index])));
      }
    });
    loadUserBookmarks(user.id).then(({ data }) => {
      if (data && data.length > 0) {
        setBookmarks(new Set(data.map(b => b.content_type + ":" + b.content_id)));
      }
    });
    loadUserGenericLikes(user.id).then(({ data }) => {
      if (data && data.length > 0) {
        setLikes(new Set(data.map(l => l.content_type + ":" + l.content_id)));
      }
    });
    // 2.9 (ED-A): ONE consolidated RPC answers admin flag, creator flag,
    // editorial role, and workspace entry — replacing the three parallel
    // mechanisms (is_admin RPC + ROLE_07 table read + get_editorial_role with
    // a drift-prone client-side fallback).
    getWorkspaceAccess().then(({ data, error }) => {
      if (data && !error) {
        setIsAdmin(data.is_admin === true);
        setIsCreator(data.is_creator === true || data.has_assignments === true);
        setUserEditorialRole(data.default_view || null);
      } else {
        // get_workspace_access not deployed yet — degrade to the old RPCs
        // (no direct-table fallback; that drift path is deliberately gone).
        supabaseClient.rpc("is_admin").then(({ data: adm }) => setIsAdmin(adm === true));
        getEditorialRole().then(({ data: role }) => { if (role) setUserEditorialRole(role); });
      }
    });
  }, [user?.id, user?.is_anonymous]);   // also when a guest's account becomes a Google account (same id)

  // Quizzes played as a guest on this phone, before signing in to an account that already existed (or with email),
  // are moved into the account; then the scores, map and leaderboard are read again.
  useEffect(() => {
    if (!user?.id || user.is_anonymous) return;
    try { sessionStorage.removeItem("indiyatra_google_fallback"); } catch { /* ignore */ }
    claimGuestQuizzes(user.id).then((res) => {
      if (res?.status !== "moved") return;
      setSeriesRefresh((x) => x + 1);
      showToast(pt(settings, "guestScoresMoved"), 5000);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.is_anonymous]);

  // Redirect returning users (those with a saved route) to Dashboard on login.
  // Guard with a ref so token-refresh events (which briefly null+restore profile)
  // don't re-trigger the redirect while the user is actively using the app.
  useEffect(() => {
    if (!profile?.id) {
      // Profile cleared -- could be a genuine sign-out OR a transient SIGNED_OUT
      // event that immediately resolves with SIGNED_IN (e.g. after a network
      // blip or Supabase reconnect). Debounce the guard reset by 3 s: if the
      // profile comes back within that window, the guard stays set and no
      // unwanted redirect fires.
      redirectResetTimer.current = setTimeout(() => {
        hasRedirectedOnLoginRef.current = false;
      }, 3000);
      return;
    }
    // Profile is present -- cancel any pending guard reset.
    clearTimeout(redirectResetTimer.current);
    if (hasRedirectedOnLoginRef.current) return; // already redirected this session
    hasRedirectedOnLoginRef.current = true;
    if (IS_SERIES) {
      if (page === "gateway") goForward("today");   // signed in from Welcome: straight to today's lesson
    } else if (profile?.last_visited_route && (page === "home" || page === "gateway")) {
      setForYouInitialSection("resume");
      goForward("for-you");
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  // Show gateway to first-time visitors only — fires once auth finishes loading.
  // Skipped when the URL carries a deep link (roadmap 2.3): the link wins.
  useEffect(() => {
    if (authLoading) return;
    if (isDeepHash(window.location.hash)) return;
    const visitedKey = IS_SERIES ? "indiyatra_pilot_visited" : "indiyatra_visited";
    if (!user && !localStorage.getItem(visitedKey)) {
      localStorage.setItem(visitedKey, "1");
      setPage("gateway");
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading]);

  // ── Hash routing (roadmap 2.3 / manual B2) ─────────────────────────────────
  // State → URL: reflect the current page in location.hash (creates history
  // entries, enabling browser Back/Forward). URL → state: on hashchange (Back/
  // Forward or hand-typed link) or initial load, navigate using the existing
  // reconstruction helpers. navigateFromHashRef avoids stale closures.
  const navigateFromHashRef = useRef(null);

  // Latest page + hash-relevant context, for the stable hashchange listener.
  const pageRef = useRef({ page: "home", ctx: {} });
  pageRef.current = {
    page: shownPage,
    ctx: {
      courseId:   selectedCourse?.course_id,
      lessonId:   selectedLesson?.lesson_id,
      quizId:     selectedQuiz?.quiz_id,
      isPlaylist: !!playlistSnippetIds,
    },
  };

  // Series: the "x% of the map" line on Today (signed-in learners only; guests have no map).
  const seriesMapUser = IS_SERIES && user && !user.is_anonymous ? user.id : null;
  useEffect(() => {
    if (!seriesMapUser) return undefined;
    let live = true;
    fetchMapState(SERIES_COURSE_ID)
      .then(st => { if (live) setSeriesMap({ userId: seriesMapUser, pct: st?.status === "ok" ? Math.round(Number(st.progressPercent) * 10) / 10 : null }); })
      .catch(() => { if (live) setSeriesMap({ userId: seriesMapUser, pct: null }); });
    return () => { live = false; };
  }, [seriesMapUser, seriesRefresh]);
  const seriesMapPct = seriesMapUser && seriesMap.userId === seriesMapUser ? seriesMap.pct : null;

  useEffect(() => {
    const target = pageToHash(shownPage, {
      courseId:   selectedCourse?.course_id,
      lessonId:   selectedLesson?.lesson_id,
      quizId:     selectedQuiz?.quiz_id,
      isPlaylist: !!playlistSnippetIds,
    });
    // Never overwrite a sign-in callback (#access_token=… / #error=…) before Supabase has read it.
    if (/(^|[#&])(access_token|error|error_description)=/.test(window.location.hash)) return;
    if (window.location.hash !== target) window.location.hash = target;
  }, [shownPage, selectedCourse, selectedLesson, selectedQuiz, playlistSnippetIds]);

  useEffect(() => {
    function onHashChange() {
      const current = window.location.hash;
      // If the hash already matches the rendered page, this event is the echo
      // of our own programmatic assignment above — ignore it.
      const rendered = pageToHash(pageRef.current.page, pageRef.current.ctx);
      if (current === rendered) return;
      navigateFromHashRef.current?.(current);
    }
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  // Deep link / refresh restore — run once after auth settles so that
  // progress-dependent pages load with the user's data available.
  const didRestoreRef = useRef(false);
  useEffect(() => {
    if (authLoading || didRestoreRef.current) return;
    didRestoreRef.current = true;
    if (isDeepHash(window.location.hash)) {
      navigateFromHashRef.current?.(window.location.hash);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading]);

  // Load language list once
  useEffect(() => {
    supabase("languages", "?select=*&order=language").then(data => setLanguages(data || []));
  }, []);

  // 2.8 (A8/B3): surface data-fetch failures — a 401/403 here usually means an
  // RLS regression and must NOT look like "no content".
  useEffect(() => {
    return onFetchError(report => {
      if (Date.now() - fetchErrMuteRef.current < 30000) return; // recently dismissed
      setFetchErr(prev => prev || { status: report.status, table: report.table });
    });
  }, []);

  function handleSnippetAdvance(lessonId, index) {
    if (!user || user.is_anonymous) return;
    // Update local Map immediately so dashboard stat is accurate
    setLessonProgress(prev => new Map(prev).set(lessonId, index));
    // Debounced write — collapses rapid taps into a single DB round-trip
    clearTimeout(snippetAdvanceTimer.current);
    snippetAdvanceTimer.current = setTimeout(() => {
      upsertLessonProgress(user.id, lessonId, index)
        .catch(e => console.warn("upsertLessonProgress:", e));
    }, 400);
  }

  async function handleLessonComplete(lessonId, points, snippetCount) {
    const newCompleted = new Set([...completedLessons, lessonId]);
    setCompletedLessons(newCompleted);
    track("complete", { contentType: "lesson", contentId: lessonId, meta: { points: points || 0 } });

    // Persist to Supabase for authenticated (non-anonymous) users — fire-and-forget
    if (user && !user.is_anonymous) {
      // Snapshot the map BEFORE saving (the DB trigger credits dharma on this upsert), save, then re-read and compare.
      // Every map step is best-effort: a slow or failing map call must never delay or break saving the completion.
      (async () => {
        const timeout = (ms) => new Promise(r => setTimeout(() => r(null), ms));
        const popup = MAP_LESSON_POPUP && !IS_SERIES;   // series map moves with quiz answers, not lessons
        const before = popup ? await Promise.race([fetchMapState(null).catch(() => null), timeout(1500)]) : null;
        const { error } = await saveCompletion(
          user.id,
          lessonId,
          selectedCourse?.course_id || null,
          points || 0,
          snippetCount || null
        );
        if (IS_SERIES) setSeriesRefresh(k => k + 1);
        if (error || !before) return;
        const after = await Promise.race([fetchMapState(null).catch(() => null), timeout(3000)]);
        if (shouldShowMapPopup(before, after)) setMapPopup({ before, after });
      })().catch(e => console.warn("saveCompletion:", e));
      // Lesson complete — remove in-progress resume record
      deleteLessonProgress(user.id, lessonId)
        .catch(e => console.warn("deleteLessonProgress:", e));
      setLessonProgress(prev => { const m = new Map(prev); m.delete(lessonId); return m; });
    }

    const badges = [{ type: "lesson", name: selectedLesson.lesson_name, id: lessonId }];

    // Tier badges for the completion screen. Each tier is only checked when the
    // one below it is complete: module -> theme (within level) -> level -> course.
    // Audit fix L3: level and course use the same scope as the server award rule.
    const courseScope = selectedCourse?.course_id ? `&course_id=eq.${selectedCourse.course_id}` : "";
    const allLessonsDone = async (moduleFilter) => {
      const mods = await supabase("modules", `?select=module_id${moduleFilter}`);
      const modIds = (mods || []).map(m => m.module_id);
      if (modIds.length === 0) return false;
      const lessons = await supabase("lessons", `?select=lesson_id&module_id=in.(${modIds.join(",")})`);
      return (lessons || []).length > 0 && lessons.every(l => newCompleted.has(l.lesson_id));
    };
    const tiers = [
      { done: async () => moduleLessons.length > 0 && moduleLessons.every(l => newCompleted.has(l.lesson_id)),
        badge: () => ({ type: "module", name: selectedModule.module_name, id: selectedModule?.module_id }) },
      { done: () => allLessonsDone(`&level_id=eq.${selectedLevelId}&theme_id=eq.${selectedTheme.theme_id}`),
        badge: () => ({ type: "theme", name: selectedTheme.title, id: selectedTheme?.theme_id }) },
      { done: () => allLessonsDone(`&level_id=eq.${selectedLevelId}${courseScope}`),
        badge: () => ({ type: "level", name: LEVEL_LABELS[selectedLevelId]?.label || selectedLevelId, id: selectedLevelId }) },
      { done: () => allLessonsDone(courseScope),
        badge: () => ({ type: "course", name: selectedCourse.course_name, id: selectedCourse?.course_id }) },
    ];
    for (const tier of tiers) {
      if (!(await tier.done())) break;
      badges.push(tier.badge());
    }

    setEarnedBadges(badges);

    // 2.4: tokens + badges are now awarded SERVER-SIDE by a DB trigger on the
    // lesson_completions INSERT (supabase/phase2_server_awarding.sql). The
    // saveCompletion() call above is what fires it — nothing to do here.
    // `badges` (the tier list) is still computed locally for the completion UI.
  }

  function saveLastVisited(routeObj) {
    lastVisitedRouteRef.current = routeObj;
    if (user?.id) {
      updateLastVisited(user.id, routeObj ? JSON.stringify(routeObj) : null)
        .catch(e => console.warn("updateLastVisited:", e));
    }
  }

  async function handleResume() {
    // Use the in-memory ref first (updated on every lesson open this session),
    // fall back to the persisted profile value loaded at login.
    const rawRoute = lastVisitedRouteRef.current
      ?? profile?.last_visited_route;
    if (!rawRoute) { goForward("navigator"); return; }
    const clearStaleRoute = () => saveLastVisited(null);
    try {
      const route = typeof rawRoute === "string" ? JSON.parse(rawRoute) : rawRoute;
      if (!route.module_id) { clearStaleRoute(); goForward("navigator"); return; }
      // Fetch module (always needed for setSelectedModule)
      const mods = await supabase("modules", `?module_id=eq.${route.module_id}&select=*`);
      if (!Array.isArray(mods) || mods.length === 0) { clearStaleRoute(); goForward("navigator"); return; }
      setSelectedModule(mods[0]);
      if (route.level_id)    setSelectedLevelId(route.level_id);
      if (route.course_id)   setSelectedCourse(c => c?.course_id ? c : { course_id: route.course_id, course_name: route.course_name });
      else if (route.course_name) setSelectedCourse(c => c ?? { course_name: route.course_name });
      if (route.theme_id)    setSelectedTheme(t => t?.theme_id ? t : { theme_id: route.theme_id, title: route.theme_title });
      else if (route.theme_title) setSelectedTheme(t => t ?? { title: route.theme_title });
      // If we have a lesson_id, go straight to the player at the saved snippet position
      if (route.lesson_id) {
        const lessons = await supabase("lessons", `?lesson_id=eq.${route.lesson_id}&select=*`);
        if (Array.isArray(lessons) && lessons.length > 0) {
          setNavigatorSelection({ levelId: route.level_id, themeId: route.theme_id, moduleId: route.module_id, lessonId: route.lesson_id });
          openLesson(lessons[0], { returnPage: "navigator", remember: false });
          return;
        }
      }
      // Fallback: no lesson_id saved — go to lessons list
      goForward("lessons");
    } catch (e) {
      console.warn("handleResume:", e);
      clearStaleRoute();
      goForward("navigator");
    }
  }

  function showToast(msg, ms = 2000) {
    setToastMsg(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(""), ms);
  }

  // Bookmarks and likes behave the same way: flip local state at once, write in
  // the background, then mirror the change onto the paired item
  // (Lesson <-> Quiz, Question <-> Snippet; Module never pairs).
  const SAVED_KINDS = {
    bookmark: { has: key => bookmarks.has(key), setKeys: setBookmarks, add: insertBookmark, remove: deleteBookmark,
                onMsg: label => label + " bookmarked ✓", offMsg: "Bookmark removed", onEvent: "bookmark", offEvent: "unbookmark" },
    like:     { has: key => likes.has(key), setKeys: setLikes, add: insertGenericLike, remove: deleteGenericLike,
                onMsg: label => label + " liked ♥", offMsg: "Like removed", onEvent: "like", offEvent: "unlike" },
  };

  function toggleSaved(kind, contentType, contentId, label) {
    if (!user || user.is_anonymous) { setShowAuthModal("signin"); return; }
    const k = SAVED_KINDS[kind];
    const wasOn = k.has(contentType + ":" + contentId);
    const flip = (type, id) => {
      k.setKeys(prev => {
        const next = new Set(prev);
        if (wasOn) next.delete(type + ":" + id); else next.add(type + ":" + id);
        return next;
      });
      (wasOn ? k.remove : k.add)(user.id, type, id).catch(e => console.warn(kind + " toggle:", e));
    };
    flip(contentType, contentId);
    showToast(wasOn ? k.offMsg : k.onMsg(label));
    track(wasOn ? k.offEvent : k.onEvent, { contentType, contentId });

    getPairedContent(contentType, contentId).then(pair => {
      if (!pair) return;
      // A snippet's own like lives in snippet_likes (kept local to SnippetPlayer),
      // not in the generic `likes` table.
      if (kind === "like" && pair.type === "snippet") {
        (wasOn ? deleteLike : insertLike)(user.id, pair.id).catch(e => console.warn("paired snippet like:", e));
        return;
      }
      flip(pair.type, pair.id);
    }).catch(e => console.warn("getPairedContent:", e));
  }
  const handleToggleBookmark = (contentType, contentId, label) => toggleSaved("bookmark", contentType, contentId, label);
  const handleToggleLike     = (contentType, contentId, label) => toggleSaved("like", contentType, contentId, label);

  // ── One way to open a lesson, one way to open a quiz ─────────────────────────
  // `ctx` may carry course / theme / mod / levelId; any that are left out keep
  // their current selection. remember:false skips the Resume bookmark.
  function openLesson(lesson, { returnPage, remember = true, ...ctx } = {}) {
    const pick = (key, current) => (key in ctx ? ctx[key] : current);
    const course = pick("course", selectedCourse);
    const theme  = pick("theme", selectedTheme);
    const mod    = pick("mod", selectedModule);
    const levelId = pick("levelId", selectedLevelId);
    if ("course" in ctx)  setSelectedCourse(course);
    if ("theme" in ctx)   setSelectedTheme(theme);
    if ("mod" in ctx)     setSelectedModule(mod);
    if ("levelId" in ctx) setSelectedLevelId(levelId);
    setSelectedLesson(lesson);
    setEarnedBadges([]);
    setPlaylistSnippetIds(null);
    setPlayerReturnPage(returnPage);
    setSuppressLessonRewards(false);
    setLessonQuiz(null);
    getQuizForLesson(lesson.lesson_id).then(({ data }) => setLessonQuiz(data || null));
    if (remember && user && !user.is_anonymous) {
      saveLastVisited({
        lesson_id:   lesson.lesson_id,
        module_id:   mod?.module_id      ?? null,
        level_id:    levelId             ?? null,
        course_id:   course?.course_id   ?? null,
        course_name: course?.course_name ?? null,
        theme_id:    mod?.theme_id ?? theme?.theme_id ?? null,
        theme_title: theme?.title        ?? null,
      });
    }
    goForward("player");
  }

  async function openQuiz(quiz, { returnPage, intro, ...ctx } = {}) {
    if (!quiz) return;
    if (IS_SERIES) {
      seriesQuizBeforeRef.current = user && !user.is_anonymous ? fetchMapState(SERIES_COURSE_ID).catch(() => null) : null;
      seriesRankBeforeRef.current = user && !user.is_anonymous ? fetchMyRank() : Promise.resolve(null);
      celebratingRef.current = false; heldMapPopupRef.current = null;
      setQuizScoreUp(false);
    }
    const { data } = await getQuizQuestions(quiz.quiz_id, settings.languageId || "LANG_03");
    // a run left half-way: its answers come back so the player can open at the first unanswered question
    // a retake (finished before) opens at the first question never answered, without the intro card
    const [withOpen, history] = await Promise.all([attachOpenAnswers(quiz.quiz_id, data || []), attachQuizHistory(quiz.quiz_id, data || [])]);
    const triedIds = new Set(history.questions.filter(q => q._tried).map(q => q.question_id));
    const qs = withOpen.map(q => (triedIds.has(q.question_id) ? { ...q, _tried: true } : q));
    setQuizIsRetake(history.finishedBefore > 0);
    // intro card: given by the caller, kept on a retake of the same quiz, else the quiz text and lesson picture
    const lesson = "lesson" in ctx ? ctx.lesson : selectedLesson;
    setQuizIntro(intro !== undefined ? intro
      : selectedQuiz?.quiz_id === quiz.quiz_id && quizIntro ? quizIntro
      : { image: lesson?.cover_image_url || null, text: quiz.description || null });
    if ("course" in ctx) setSelectedCourse(ctx.course);
    if ("lesson" in ctx) setSelectedLesson(ctx.lesson);
    setSelectedQuiz(quiz);
    setQuizQuestions(qs);
    if (returnPage) setQuizReturnPage(returnPage);
    setQuizKey(k => k + 1);
    goForward("quiz");
  }


  // ── Series: open a day's lesson / quiz / one snippet ──────────────────────────
  const seriesRowCache = useRef(new Map());
  async function seriesRows(day) {
    const hit = seriesRowCache.current.get(day.lessonId);
    if (hit) return hit;
    const [lessons, mods] = await Promise.all([
      supabase("lessons", `?lesson_id=eq.${day.lessonId}&select=*`),
      day.moduleId ? supabase("modules", `?module_id=eq.${day.moduleId}&select=*`) : Promise.resolve(null),
    ]);
    if (!lessons?.length) return null;
    const rows = { lesson: lessons[0], mod: mods?.[0] || { module_id: day.moduleId, theme_id: day.themeId, level_id: day.levelId } };
    seriesRowCache.current.set(day.lessonId, rows);
    return rows;
  }
  const seriesCourseObj = () => ({ course_id: SERIES_COURSE_ID, course_name: series.course?.name || "" });

  async function openSeriesDay(day, { returnPage = "today", fromStart = false } = {}) {
    if (!day) return;
    if (!canOpenDay(day, series.now, seriesStaff)) { showToast(pt(settings, "notOpenYet", { date: formatDay(day.releaseAt, settings) })); return; }
    const rows = await seriesRows(day);
    if (!rows) return;
    if (fromStart) setLessonProgress(prev => { const m = new Map(prev); m.delete(day.lessonId); return m; });
    else if (Number.isInteger(day.snippetIndex) && !lessonProgress.has(day.lessonId)) {
      setLessonProgress(prev => new Map(prev).set(day.lessonId, day.snippetIndex));   // resume where the server says
    }
    // every day's lesson, for the completion screen's "whole course done" check (the series shows no "Next lesson" button)
    setModuleLessons(series.days.map(d => ({ lesson_id: d.lessonId, lesson_name: d.name })));
    openLesson({ ...rows.lesson, lesson_name: day.name, lesson_description: day.description }, {
      course: seriesCourseObj(), mod: rows.mod, theme: { theme_id: rows.mod.theme_id }, levelId: rows.mod.level_id || null, returnPage,
    });
  }

  // A quiz needs a session. Signed-in learners and guests already have one; a first-time visitor gets a guest
  // session on the spot when guests may play, otherwise the sign-in box opens.
  async function ensureQuizSession() {
    if (user) return true;
    if (!guestsCanPlay) { setShowAuthModal("signin"); return false; }
    const { error } = await signInAnonymously();
    if (error?.code === SAVED_SIGN_IN_UNREACHABLE) { showToast(error.message, 4000); return false; }
    if (error) { showToast(friendlyAuthError(error), isRateLimitError(error) ? 6000 : 3000); setShowAuthModal("signin"); return false; }
    return true;
  }

  // One at a time: at 6 AM a slow network tempts people to tap again, and each extra tap by a first-time
  // visitor would create another guest account.
  async function openSeriesQuiz(day, returnPage = "today") {
    if (!day?.quizId || openingQuizRef.current) return;
    if (!canOpenDay(day, series.now, seriesStaff)) { showToast(pt(settings, "notOpenYet", { date: formatDay(day.releaseAt, settings) })); return; }
    openingQuizRef.current = true;
    setOpeningDayId(day.lessonId);
    try {
      if (!(await ensureQuizSession())) return;
      const [quizzes, rows] = await Promise.all([supabase("quiz_sets", `?quiz_id=eq.${encodeURIComponent(day.quizId)}&select=*`), seriesRows(day)]);
      if (!quizzes?.length) { showToast(pt(settings, "quizLoadFailed"), 4000); return; }
      // display_title: the day's name in the learner's language, for the screen only. quiz.title stays English for likes and sharing.
      await openQuiz({ ...quizzes[0], display_title: day.name || null }, { course: seriesCourseObj(), lesson: rows ? { ...rows.lesson, lesson_name: day.name } : null, returnPage,
        intro: { image: day.coverImageUrl || rows?.lesson?.cover_image_url || null, text: quizzes[0].description || day.description || null } });
    } catch (e) {
      console.warn("openSeriesQuiz:", e);
      showToast(pt(settings, "quizLoadFailed"), 4000);
    } finally {
      openingQuizRef.current = false;
      setOpeningDayId(null);
    }
  }

  async function openSeriesSnippet(snip) {
    const day = series.days.find(d => d.lessonId === snip.lessonId);
    if (!day) return;
    const maps = await supabase("lesson_snippet_mapping", `?lesson_id=eq.${day.lessonId}&select=snippet_id,order_index&order=order_index`);
    const idx = Math.max(0, (maps || []).findIndex(m => String(m.snippet_id) === String(snip.snippetId)));
    setLessonProgress(prev => new Map(prev).set(day.lessonId, idx));
    openSeriesDay(day, { returnPage: "explore" });
  }

  // ── Series: the after-quiz moment ─────────────────────────────────────────────
  // My place on the course leaderboard (course_quiz_leaderboard ranks by questions answered correctly; staff and
  // guests are not on it). Answers are recorded as they are given, so the place after a quiz can be read at once.
  function fetchMyRank() {
    return supabaseClient.rpc("course_quiz_leaderboard", { p_course_id: SERIES_COURSE_ID, p_limit: 1 })
      .then(({ data }) => (data || []).find(r => r.is_me)?.rank ?? null, () => null);
  }
  // Moved up (or joined the board) -> the leaderboard version; otherwise the plain one.
  // To preview while testing, add ?celebrate=top | up | joined | finish to the address.
  async function seriesCelebration() {
    celebratingRef.current = true;
    const course = series.course?.name || "";
    const preview = new URLSearchParams(window.location.search).get("celebrate");
    if (preview === "top") return { kind: "rank", rank: 1, course };
    if (preview === "up") return { kind: "rank", rank: 14, course };
    if (preview === "joined") return { kind: "rank", rank: 23, first: true, course };
    if (preview === "finish") return { kind: "finish" };
    if (!user || user.is_anonymous) return { kind: "finish", guest: !!user?.is_anonymous };
    const [before, after] = await Promise.all([seriesRankBeforeRef.current, fetchMyRank()]);
    if (after != null && (before == null || after < before)) return { kind: "rank", rank: after, first: before == null, course };
    return { kind: "finish" };
  }

  function handleCelebrationEnd() {
    celebratingRef.current = false;
    setQuizScoreUp(true);
    if (heldMapPopupRef.current) { showAfterQuiz(heldMapPopupRef.current); heldMapPopupRef.current = null; }
  }

  // Guests who keep playing: "Your map of Bharat is ready, sign in" (rules in series/mapInvite.js; once per quiz day).
  // To preview while testing, add ?invite=1 to the address.
  const inviteN = !IS_SERIES || series.loading || badgeAward || mapPopup ? 0
    : inviteCount({ isGuest: !!user?.is_anonymous, days: series.days, now: series.now, page: shownPage, scoreShown: quizScoreUp });
  const inviteKey = IS_SERIES ? inviteDay(series.days, series.now) : "";
  useEffect(() => {
    if (!inviteN) return undefined;
    if (showAuthModal) { markInviteSeen(localStorage, inviteKey); return undefined; }   // already looking at the sign-in box
    if (inviteSeen(localStorage, inviteKey)) return undefined;
    const tm = setTimeout(() => { markInviteSeen(localStorage, inviteKey); setMapInvite(inviteN); }, 1200);
    return () => clearTimeout(tm);
  }, [inviteN, inviteKey, showAuthModal]);
  useEffect(() => {
    if (IS_SERIES && new URLSearchParams(window.location.search).get("invite")) setMapInvite(3);
  }, []);
  const closeMapInvite = useCallback(() => setMapInvite(0), []);
  // Signed in from that pop-up: open the map.
  useEffect(() => {
    if (!IS_SERIES || !user?.id || user.is_anonymous) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMapInvite(0);
    if (takeGoToMap(sessionStorage)) goForward("me");
  }, [user?.id, user?.is_anonymous]);

  // Back from Google with an error. "identity_already_exists": a guest tried to keep their answers by turning the guest
  // account into their Google account, but that Google account already has an IndiYatra account. Sign them in to it.
  useEffect(() => {
    const err = AUTH_CALLBACK_ERROR;
    if (!err) return;
    try {
      const clean = window.location.origin + window.location.pathname + (window.location.hash.includes("error") ? "" : window.location.hash);
      window.history.replaceState(null, "", clean);
    } catch { /* keep going */ }
    if (/identity_already_exists|already linked/i.test(`${err.code} ${err.description}`)
        && !sessionStorage.getItem("indiyatra_google_fallback")) {
      sessionStorage.setItem("indiyatra_google_fallback", "1");
      signInWithProviderPlain("google");
      return;
    }
    sessionStorage.removeItem("indiyatra_google_fallback");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    showToast(pt(settings, "signInFailed"), 5000);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // To preview the "Badge earned" moment, add ?badge=gargi | nachiketa | dhruva | all to the address.
  useEffect(() => {
    if (!IS_SERIES) return;
    const want = new URLSearchParams(window.location.search).get("badge");
    const all = [["gargi", "BADGE_P02", "Gargi · Curiosity"], ["nachiketa", "BADGE_S02", "Nachiketa · Persistence"], ["dhruva", "BADGE_P05", "Dhruva · Endurance"]];
    const list = all.filter(([k]) => want === "all" || want === k).map(([k, badgeId, name]) => ({ badgeId, name, icon: `/badges/${k}.webp`, earned: true }));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (list.length) setBadgeAward({ list, then: null });
  }, []);

  // After a series quiz: badges just earned first (one after another), then the map pop-up.
  function showAfterQuiz({ badges, map }) {
    if (badges.length) setBadgeAward({ list: badges, then: map });
    else if (map) setMapPopup(map);
  }
  function nextBadge() {
    const cur = badgeAward;
    if (!cur) return;
    if (cur.list.length > 1) { setBadgeAward({ ...cur, list: cur.list.slice(1) }); return; }
    setBadgeAward(null);
    if (cur.then) setMapPopup(cur.then);
  }

  // "Next: Quiz n" after a quiz (Gopal, 25 Dec). A badge just earned is still shown; the map pop-up is skipped, so
  // nothing but the badge comes between the learner and the next quiz.
  const movedOnRef = useRef(-1);              // the quizKey of the run the learner left with "Next"
  const seriesNext = IS_SERIES && shownPage === "quiz" ? nextQuizDay(series.days, series.now, selectedQuiz?.quiz_id) : null;
  async function handleNextQuiz() {
    if (!seriesNext) return;
    movedOnRef.current = quizKey;
    const badges = heldMapPopupRef.current?.badges || [];
    await openSeriesQuiz(seriesNext, quizReturnPage);
    window.scrollTo(0, 0);
    if (badges.length) setBadgeAward({ list: badges, then: null });
  }

  function handleSeriesQuizSubmitted(run) {
    setSeriesRefresh(k => k + 1);
    if (movedOnRef.current === run) return;   // saved late, and the next quiz is already open
    const beforeP = seriesQuizBeforeRef.current;
    seriesQuizBeforeRef.current = null;
    if (!beforeP) return;
    (async () => {
      const before = await beforeP;
      const after = await fetchMapState(SERIES_COURSE_ID).catch(() => null);
      const next = { badges: newSeriesBadges(before, after), map: shouldShowMapPopup(before, after) ? { before, after } : null };
      if (movedOnRef.current === run) next.map = null;
      if (!next.badges.length && !next.map) return;
      if (celebratingRef.current) heldMapPopupRef.current = next;   // shown when the after-quiz moment closes
      else showAfterQuiz(next);
    })().catch(e => console.warn("series map popup:", e));
  }

  async function handleBookmarkNavigate(item, fromSection) {
    try {
      const {
        content_type, content_id,
        course_id, course_name,
        theme_id, theme_title,
        module_id, module_name,
        lesson_name,
      } = item;

      const courseObj = course_id ? { course_id, course_name } : null;

      switch (content_type) {

        case "course": {
          const rows = await supabase("courses", `?course_id=eq.${content_id}&select=*`);
          if (!rows?.length) return;
          setSelectedCourse(rows[0]);
          goForward("navigator");
          break;
        }

        case "theme": {
          const [themes, mods] = await Promise.all([
            supabase("themes",  `?theme_id=eq.${content_id}&select=*`),
            supabase("modules", `?theme_id=eq.${content_id}&select=level_id&limit=1`),
          ]);
          if (!themes?.length) return;
          const levelId = mods?.[0]?.level_id || "foundation";
          setSelectedCourse(courseObj);
          setSelectedTheme(themes[0]);
          setSelectedLevelId(levelId);
          goForward("modules");
          break;
        }

        case "module": {
          // From a ForYouPage panel (Most Liked/Most Bookmarked/My Likes/My
          // Bookmarks): open All Courses at this module and stay there —
          // subsequent navigation (lesson/quiz clicks, back) follows All
          // Courses' own model, never returning to ForYouPage. Every other
          // caller (BookmarksPage, DiscoverPage) keeps the old behavior of
          // going straight to that module's Lessons list.
          if (fromSection) {
            const mods = await supabase("modules", `?module_id=eq.${content_id}&select=*`);
            if (!mods?.length) return;
            const mod = mods[0];
            setAllCoursesSeed({
              course_id: mod.course_id || course_id || null,
              level_id:  mod.level_id  || null,
              theme_id:  mod.theme_id  || theme_id || null,
              module_id: content_id,
            });
            goForward("all-courses");
            break;
          }

          const [mods, themes] = await Promise.all([
            supabase("modules", `?module_id=eq.${content_id}&select=*`),
            theme_id ? supabase("themes", `?theme_id=eq.${theme_id}&select=*`) : Promise.resolve(null),
          ]);
          if (!mods?.length) return;
          const mod   = mods[0];
          const theme = themes?.[0] || { theme_id, title: theme_title };
          setSelectedCourse(courseObj);
          setSelectedTheme(theme);
          setSelectedLevelId(mod.level_id || null);
          setSelectedModule(mod);
          goForward("lessons");
          break;
        }

        case "lesson": {
          const [lessons, mods, themes] = await Promise.all([
            supabase("lessons", `?lesson_id=eq.${content_id}&select=*`),
            module_id ? supabase("modules", `?module_id=eq.${module_id}&select=*`) : Promise.resolve(null),
            theme_id  ? supabase("themes",  `?theme_id=eq.${theme_id}&select=*`)   : Promise.resolve(null),
          ]);
          if (!lessons?.length) return;
          const lesson = lessons[0];
          const mod    = mods?.[0]  || { module_id, module_name };
          const theme  = themes?.[0] || { theme_id, title: theme_title };
          // Always start lesson bookmarks from the first snippet
          setLessonProgress(prev => { const m = new Map(prev); m.delete(content_id); return m; });
          openLesson(lesson, { course: courseObj, theme, mod, levelId: mod.level_id || null, returnPage: "navigator", remember: false });
          break;
        }

        case "snippet": {
          // Find which lesson this snippet belongs to and its position
          const mapping = await supabase(
            "lesson_snippet_mapping",
            `?snippet_id=eq.${content_id}&select=lesson_id,order_index&order=order_index&limit=1`
          );
          if (!mapping?.length) {
            // Fallback: play as single-item playlist
            setPlaylistSnippetIds([content_id]);
            setPlaylistStartIndex(0);
            goForward("player");
            return;
          }
          const lessonId = mapping[0].lesson_id;

          // Get all snippets in this lesson (ordered) to find the index, plus
          // the lesson row itself first — module/theme are derived from the
          // LESSON (below), not from the caller's item, since some callers
          // (Most Bookmarked's community-leaderboard rows) don't carry
          // module_id/theme_id at all.
          const [allMappings, lessons] = await Promise.all([
            supabase("lesson_snippet_mapping", `?lesson_id=eq.${lessonId}&select=snippet_id,order_index&order=order_index`),
            supabase("lessons", `?lesson_id=eq.${lessonId}&select=*`),
          ]);

          const snippetIndex = Math.max(0, (allMappings || []).findIndex(m => String(m.snippet_id) === String(content_id)));
          const lesson = lessons?.[0] || { lesson_id: lessonId, lesson_name };

          const mods   = lesson.module_id ? await supabase("modules", `?module_id=eq.${lesson.module_id}&select=*`) : null;
          const mod    = mods?.[0] || { module_id: lesson.module_id || module_id, module_name };
          const themes = mod?.theme_id ? await supabase("themes", `?theme_id=eq.${mod.theme_id}&select=*`) : null;
          const theme  = themes?.[0] || { theme_id: mod?.theme_id || theme_id, title: theme_title };

          // Set progress to start at the bookmarked snippet
          setLessonProgress(prev => { const m = new Map(prev); m.set(lessonId, snippetIndex); return m; });
          // Opened from a ForYouPage bookmarks tab (My Bookmarks or Most Bookmarked):
          // return to ForYouPage, same rail tab. Otherwise return to the Navigator.
          if (fromSection) setForYouInitialSection(fromSection);
          openLesson(lesson, {
            course: courseObj, theme, mod, levelId: mod.level_id || null,
            returnPage: fromSection ? "for-you" : "navigator", remember: false,
          });
          // Most Bookmarked is community-wide (other users' bookmarks): reading to
          // the end of the lesson from there is not the viewer's own completion, so
          // no points/badges/tokens. My Bookmarks gets full credit like any other path.
          setSuppressLessonRewards(fromSection === "bookmarked");
          break;
        }

        case "quiz":
        case "question": {
          // For a question, resolve to whichever quiz contains it (the app has
          // no standalone per-question view yet).
          let quizId = content_type === "quiz" ? content_id : null;
          if (content_type === "question") {
            const refs = await supabase("quiz_questions", `?question_key=eq.${content_id}&select=quiz_id&limit=1`);
            quizId = refs?.[0]?.quiz_id || null;
          }
          if (!quizId) return;
          const quizzes = await supabase("quiz_sets", `?quiz_id=eq.${quizId}&select=*`);
          const quizRow = quizzes?.[0];
          if (!quizRow) return;
          const lessons = quizRow.lesson_id
            ? await supabase("lessons", `?lesson_id=eq.${quizRow.lesson_id}&select=*`)
            : null;
          await openQuiz(quizRow, { lesson: lessons?.[0] || null, returnPage: "bookmarks" });
          break;
        }

        default:
          break;
      }
    } catch (e) {
      console.warn("handleBookmarkNavigate:", e);
    }
  }

  function handleSaveSettings(next) {
    setSettings(next);
    saveSettings(next, user?.id || null);
  }

  async function handlePlayFromLikes(snippetIds, startIndex) {
    setPlaylistSnippetIds(snippetIds);
    setPlaylistStartIndex(startIndex);
    setPlaylistSource("likes");
    setPlaylistLabel(PLAYLIST.likes);
    setLikesPlaylistReturnPage("likes"); // standalone LikesPage, not ForYouPage
    goForward("player");
  }

  async function handlePlayFromDiscover(snippetIds, startIndex, termName) {
    setPlaylistSnippetIds(snippetIds);
    setPlaylistStartIndex(startIndex);
    setPlaylistSource("discover");
    setPlaylistLabel("\u{1F9ED} " + (termName || "Discover"));
    goForward("player");
  }

  async function handlePlayFromGateway(snippetIds, label) {
    if (!snippetIds || snippetIds.length === 0) return;
    setPlaylistSnippetIds(snippetIds);
    setPlaylistStartIndex(0);
    setPlaylistSource("gateway");
    setPlaylistLabel(label || PLAYLIST.gateway);
    goForward("player");
  }

  // Shared "Surprise Me" handler — used by both GatewayPage's surprise card
  // (via showAnother, which passes its own ids) and ForYouPage's Surprise
  // section (called with no args, so it fetches + shuffles a fresh batch).
  async function handleSurpriseMe(origin = "home", customIds = null) {
    let ids = customIds;
    if (!ids) {
      const data = await supabase("snippet_core", "?select=snippet_id&limit=60");
      ids = (Array.isArray(data) ? data : []).map(s => s.snippet_id);
      for (let i = ids.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [ids[i], ids[j]] = [ids[j], ids[i]];
      }
      ids = ids.slice(0, 20);
    }
    if (!ids || ids.length === 0) return;
    // Inlined rather than routed through handlePlayFromGateway — that helper
    // hardcodes playlistSource to "gateway", which would collide with the
    // distinct "surprise" source this playlist needs (so it gets its own
    // batching + a return destination that depends on where it was launched
    // from: Gateway/home vs ForYouPage's Surprise tab).
    setPlaylistSnippetIds(ids);
    setPlaylistStartIndex(0);
    setPlaylistSource("surprise");
    setPlaylistLabel("🎲 Surprise Mix");
    setSurpriseReturnPage(origin);
    if (origin === "for-you") setForYouInitialSection("surprise");
    goForward("player");
  }

  // Opens a lesson directly by lesson_id (used by ForYouPage recommendations/carousels)
  async function handleOpenLessonById(lessonId, fromSection) {
    try {
      const lessons = await supabase("lessons", `?lesson_id=eq.${lessonId}&select=*`);
      if (!Array.isArray(lessons) || !lessons.length) return;
      const lesson = lessons[0];
      const mods = await supabase("modules", `?module_id=eq.${lesson.module_id}&select=*`);
      const mod = Array.isArray(mods) && mods.length ? mods[0] : null;
      const themes = mod
        ? await supabase("themes", `?theme_id=eq.${mod.theme_id}&select=*`)
        : null;
      const theme = Array.isArray(themes) && themes.length ? themes[0] : null;
      // Which ForYouPage rail tab to reopen on when the user backs out: every
      // caller of handleOpenLessonById lives on ForYouPage.
      setForYouInitialSection(fromSection || "resume");
      openLesson(lesson, {
        ...(mod && { mod }), ...(theme && { theme }), ...(mod?.level_id && { levelId: mod.level_id }),
        returnPage: IS_SERIES ? "today" : "for-you",
      });
    } catch (e) {
      console.warn("handleOpenLessonById:", e);
    }
  }

  const [leavingGuest, setLeavingGuest] = useState(false);   // a guest tapped "Leave Guest Session": ask first
  const closeLeaveGuest = useCallback(() => setLeavingGuest(false), []);
  function requestSignOut() {
    if (IS_SERIES && user?.is_anonymous) setLeavingGuest(true);
    else handleSignOut();
  }
  async function handleSignOut() {
    try { await signOut(); } catch (e) { console.warn("signOut:", e); }
    setPage("home");
  }

  // URL → state (roadmap 2.3). Reuses the existing reconstruction helpers so a
  // cold deep link fetches everything it needs; warm Back/Forward hits the
  // fast path when the entity is already selected. Assigned to a ref each
  // render so the stable hashchange listener always sees fresh state.
  navigateFromHashRef.current = function navigateFromHash(hash) {
    const { name, id } = parseHash(hash);
    switch (name) {
      case "home":        setPage("home"); break;
      case "gateway":     setPage("gateway"); break;
      case "for-you":     setForYouInitialSection("resume"); setPage("for-you"); break;
      case "all-courses": setAllCoursesSeed(null); setPage("all-courses"); break;
      case "dashboard":
      case "settings":
      case "discover":
      case "likes":
      case "bookmarks":
      case "admin":
      case "editor":
        setPage(name); break;
      case "course":
        if (selectedCourse?.course_id === id) setPage("navigator");
        else handleBookmarkNavigate({ content_type: "course", content_id: id });
        break;
      case "course-overview":
        if (selectedCourse?.course_id === id) setPage("course");
        else handleBookmarkNavigate({ content_type: "course", content_id: id });
        break;
      case "lesson":
        if (selectedLesson?.lesson_id === id) setPage("player");
        else if (IS_SERIES) {
          const day = series.days.find(d => d.lessonId === id);
          if (day && isReleased(day, series.now)) openSeriesDay(day); else setPage("today");
        }
        else handleOpenLessonById(id);
        break;
      case "today":
      case "journey":
      case "explore":
      case "me":
      case "book":
      case "about":
        if (IS_SERIES) { setPage(name); break; }
        window.history.replaceState(null, "", "#/");   // series-only address in the full app: plain home
        setPage("home"); break;
      case "quiz":
        if (selectedQuiz?.quiz_id === id) setPage("quiz");
        else handleBookmarkNavigate({ content_type: "quiz", content_id: id });
        break;
      // State-only routes — can't be reconstructed cold; fall back sensibly.
      case "modules":  setPage(selectedTheme  ? "modules" : "all-courses"); break;
      case "lessons":  setPage(selectedModule ? "lessons" : "all-courses"); break;
      case "play":     setPage(playlistSnippetIds ? "player" : "for-you"); break;
      default:         setPage("home");
    }
  };

  const authContextValue = {
    user,
    profile,
    onSignIn:  () => setShowAuthModal("signin"),
    onSignOut: requestSignOut,
    onProfile: () => setShowProfileModal(true),
  };

  const commonProps = {
    user,
    profile,
    settings,
    onHome:       () => goBack(IS_SERIES ? "today" : "home"),
    onDashboard: () => goForward(IS_SERIES ? "me" : "dashboard"),
    onLikes:     () => goForward("likes"),
    onBookmarks: () => goForward("bookmarks"),
    onDiscover:  () => goForward("discover"),
    isAdmin,
    isCreator,
    userEditorialRole,
    onResume:    handleResume,
    bookmarks,
    onToggleBookmark: handleToggleBookmark,
    likes,
    onToggleLike: handleToggleLike,
    activePage:  page,
    onSaveSettings: handleSaveSettings,
    languages: shownLanguages,
    lessonProgress,
  };

  // Everything PageHeader needs, provided once instead of being passed through every page.
  const baseNavContext = {
    onHome:       () => { if (page !== "home") goBack("home"); },
    onAllCourses: () => { setAllCoursesSeed(null); goForward("all-courses"); },
    onForYou:     () => { setForYouInitialSection("resume"); goForward("for-you"); },
    onDashboard:  () => { if (page !== "dashboard") goForward("dashboard"); },
    onDiscover:   () => goForward("discover"),
    onResume:     handleResume,
    onAdmin:      () => goForward("admin"),
    onEditor:     () => goForward("editor"),
    onOpenSettings: () => goForward("settings"),
    isAdmin, userEditorialRole,
    activePage: page,
    settings, onSaveSettings: handleSaveSettings, languages: shownLanguages,
  };
  const seriesGo = (p) => { if (shownPage !== p) goForward(p); };
  const navContextValue = !IS_SERIES ? baseNavContext : {
    ...baseNavContext,
    navLinks: seriesNavLinks(settings, seriesGo, { quizOnly: !series.days.length || allQuizOnly(series.days) }),
    activeTabKey: seriesActiveTab(shownPage, shownPage === "quiz" ? quizReturnPage : playerReturnPage),
    onHome: () => seriesGo("today"), onAllCourses: () => seriesGo("journey"), onForYou: () => seriesGo("explore"),
    onDiscover: () => seriesGo("explore"), onDashboard: () => seriesGo("me"), onResume: () => seriesGo("today"),
    whatsappUrl: seriesSite.whatsappUrl, whatsappLabel: pt(settings, "waJoinGroup"),
  };
  // Score screen's WhatsApp box: lucky book draw (message to IndiYatra with the quiz number) and the group link.
  const seriesWhatsapp = (quiz) => {
    const day = (series.days || []).find(d => d.quizId && String(d.quizId) === String(quiz?.quiz_id))?.day;
    const groupUrl = seriesSite.whatsappUrl;
    return {
      drawUrl: whatsappMessageUrl(LUCKY_DRAW_NUMBER, luckyDrawText(pt(settings, "luckyDrawMsg"), day)),
      groupUrl,
      text: {
        drawTitle: pt(settings, "luckyDrawTitle"), drawBody: pt(settings, "luckyDrawBody"), drawBtn: pt(settings, "luckyDrawBtn"),
        groupBody: pt(settings, "waScoreGroup"),
        groupBtn: pt(settings, groupUrl.includes("/channel/") ? "obWhatsappChannel" : "obWhatsappGroup"),
      },
    };
  };
  const seriesBackLabel = (p) => pt(settings, p === "journey" ? "backToJourney" : p === "explore" ? "backToExplore" : p === "me" ? "backToMe" : "backToToday");
  const seriesPageProps = {
    settings, user, course: series.course, days: series.days, now: series.now,
    loading: series.loading, error: series.error, onReload: series.reload,
    canPlay: !!user || guestsCanPlay,                       // can start a quiz from here (signed in, guest, or a guest session is created on tap)
    isGuest: !!user?.is_anonymous, guestsCanPlay,
    guestNudge: seriesSite.guestNudge || pt(settings, "guestNudge"),
    openingDayId,
  };

  // Label for the Lesson-complete screen's primary "Back to ___" button when
  // the lesson was opened directly from a ForYouPage rail tab (playerReturnPage
  // === "for-you") — reflects the tab the user will actually land back on,
  // instead of the generic "Back to Lessons" used for every other origin
  // (Navigator, Lessons list, All Courses, etc.).
  function forYouTabBackLabel(section) {
    switch (section) {
      case "mylikes":     return "Back to Likes";
      case "liked":       return "Back to Most Liked";
      case "bookmarked":  return "Back to Most Bookmarked";
      case "mybookmarks": return "Back to My Bookmarks";
      default:            return "Back to For You";
    }
  }

  const renderPage = () => {
    switch (shownPage) {
      case "today":
        return (
          <SeriesTodayPage {...seriesPageProps} mapPercent={seriesMapPct}
            onOpenDay={(d, o) => openSeriesDay(d, { returnPage: "today", ...o })}
            onOpenQuiz={d => openSeriesQuiz(d, "today")}
            onSignIn={() => setShowAuthModal("signin")}
            onGoMe={() => goForward("me")} onGoJourney={() => goForward("journey")} />
        );
      case "journey":
        return (
          <SeriesJourneyPage {...seriesPageProps}
            onOpenDay={d => openSeriesDay(d, { returnPage: "journey" })}
            onOpenQuiz={d => openSeriesQuiz(d, "journey")}
            onSignIn={() => setShowAuthModal("signin")}
            staffPreview={seriesStaff} user={user} refreshKey={seriesRefresh} />
        );
      case "explore":
        return (
          <SeriesExplorePage {...seriesPageProps} bookmarks={bookmarks}
            onOpenSnippet={openSeriesSnippet}
            onSurprise={ids => handleSurpriseMe("explore", ids)} />
        );
      case "book":
        return <SeriesBookPage settings={settings} aboutText={seriesSite.aboutText} />;
      case "about":
        return <SeriesAboutPage settings={settings} aboutText={seriesSite.aboutText} teamText={seriesSite.teamText} onHowItWorks={() => goForward("gateway")} />;
      case "me":
        return (
          <SeriesMePage settings={settings} user={user} courseId={SERIES_COURSE_ID} days={series.days} now={series.now}
            refreshKey={seriesRefresh}
            onSignIn={() => setShowAuthModal("signin")}
            onOpenQuiz={d => openSeriesQuiz(d, "me")}
            onLikes={() => goForward("likes")} onBookmarks={() => goForward("bookmarks")} onSettings={() => goForward("settings")}
            onAdmin={isAdmin ? () => goForward("admin") : null} />
        );
      case "player": {
        const backToLessonsLabel = IS_SERIES ? seriesBackLabel(playerReturnPage)
          : playerReturnPage === "for-you"
          ? forYouTabBackLabel(forYouInitialSection)
          : "Back to Lessons";
        return (
          <SnippetPlayer
            {...commonProps}
            course={selectedCourse}
            theme={selectedTheme}
            module={selectedModule}
            lesson={selectedLesson}
            levelId={selectedLevelId}
            allLessons={IS_SERIES ? [] : moduleLessons}
            earnedBadges={earnedBadges}
            initialSnippetIndex={playlistSnippetIds ? playlistStartIndex : (lessonProgress.get(selectedLesson?.lesson_id) ?? 0)}
            playlistSnippetIds={playlistSnippetIds}
            onSnippetAdvance={handleSnippetAdvance}
            onComplete={suppressLessonRewards ? undefined : handleLessonComplete}
            showRewards={!suppressLessonRewards}
            backToLessonsLabel={backToLessonsLabel}
            onNextLesson={lesson => {
              setEarnedBadges([]);
              setSelectedLesson(lesson);
            }}
            onBackToLessons={() => { setEarnedBadges([]); setPlaylistSnippetIds(null); goBack(playerReturnPage); }}
            onBackToLikes={playlistSource === "likes" ? () => {
              setPlaylistSnippetIds(null);
              goBack(likesPlaylistReturnPage === "for-you" ? "for-you" : "likes");
            } : undefined}
            onBackToDiscover={
              playlistSource === "discover" ? () => { setPlaylistSnippetIds(null); goBack("discover"); } :
              playlistSource === "surprise" ? () => {
                setPlaylistSnippetIds(null);
                if (surpriseReturnPage === "for-you" || surpriseReturnPage === "explore") { goBack(surpriseReturnPage); } else { setPage("home"); }
              } :
              playlistSource === "gateway"  ? () => { setPlaylistSnippetIds(null); setPage("home"); } :
              undefined
            }
            playlistKind={playlistSource}
            batchMode={
              (playlistSource === "likes"    && likesPlaylistReturnPage === "for-you") ||
              playlistSource === "surprise"
            }
            playlistLabel={playlistLabel}
            snippetShareMsg={profile?.snippet_share_message || localStorage.getItem("indiyatra_snippet_share_message") || DEFAULT_SNIPPET_SHARE_MSG}
            lessonQuiz={lessonQuiz}
            onTakeQuiz={lessonQuiz ? () => openQuiz(lessonQuiz, { returnPage: IS_SERIES ? playerReturnPage : "player" }) : null}
            dashboardLabel={IS_SERIES ? pt(settings, "seeMyMap") : undefined}
          />
        );
      }
      case "lessons":
        return (
          <LessonsPage
            {...commonProps}
            course={selectedCourse}
            theme={selectedTheme}
            module={selectedModule}
            levelId={selectedLevelId}
            completedLessons={completedLessons}
            onLessonsLoaded={lessons => setModuleLessons(lessons)}
            onLessonClick={lesson => openLesson(lesson, { returnPage: "lessons" })}
            onQuizClick={(lesson, quiz) => openQuiz(quiz, { lesson, returnPage: "lessons" })}
            onBack={() => goBack("home")}
            onBackToCourse={() => goBack("navigator")}
            onBackToModules={() => goBack("modules")}
          />
        );
      case "modules":
        return (
          <ModulesPage
            {...commonProps}
            course={selectedCourse}
            theme={selectedTheme}
            levelId={selectedLevelId}
            completedLessons={completedLessons}
            onModuleClick={mod => { setSelectedModule(mod); goForward("lessons"); }}
            onBack={() => goBack("home")}
            onBackToCourse={() => goBack("navigator")}
          />
        );
      case "navigator":
        return (
          <CourseNavigatorPage
            {...commonProps}
            course={selectedCourse}
            completedLessons={completedLessons}
            onLessonSelect={(lesson, mod, thm, levelId) => {
              setNavigatorSelection({ levelId, themeId: mod.theme_id, moduleId: mod.module_id, lessonId: lesson.lesson_id });
              openLesson(lesson, { mod, theme: thm, levelId, returnPage: "navigator" });
            }}
            initialSelection={navigatorSelection}
            onQuizClick={(lesson, quiz, mod, thm, levelId) => {
              if (mod?.module_id) setNavigatorSelection({ levelId, themeId: mod.theme_id, moduleId: mod.module_id, lessonId: lesson.lesson_id });
              return openQuiz(quiz, { lesson, returnPage: "navigator" });
            }}
            onBack={() => goBack("home")}
            onBackToCourse={() => goBack("navigator")}
          />
        );
      case "all-courses":
        return (
          <AllCoursesPage
            {...commonProps}
            completedLessons={completedLessons}
            courseTreeSeed={allCoursesSeed}
            onLessonSelect={(lesson, mod, thm, levelId, course) => {
              // The one-time module seed has served its purpose once a real lesson is
              // picked: clear it so a later return to All Courses doesn't snap back to
              // the originally-clicked module. The Resume bookmark takes over from here.
              setAllCoursesSeed(null);
              openLesson(lesson, { course, mod, theme: thm, levelId, returnPage: "all-courses" });
            }}
            onQuizClick={(lesson, quiz, mod, thm, levelId, course) => {
              setAllCoursesSeed(null);
              return openQuiz(quiz, { course, lesson, returnPage: "all-courses" });
            }}
            onBack={() => goBack("home")}
          />
        );
      case "quiz":
        return (
          <QuizPlayer
            key={quizKey}
            {...commonProps}
            quiz={selectedQuiz}
            questions={quizQuestions}
            intro={quizIsRetake ? null : quizIntro}
            isRetake={quizIsRetake}
            lesson={selectedLesson}
            onBack={() => goBack(quizReturnPage)}
            onDashboard={() => goForward(IS_SERIES ? "me" : "dashboard")}
            onRetake={() => openQuiz(selectedQuiz)}
            onSignIn={() => setShowAuthModal("signin")}
            onSubmitted={IS_SERIES ? () => handleSeriesQuizSubmitted(quizKey) : undefined}
            nextLabel={seriesNext ? pt(settings, "celebrateNext", { n: seriesNext.day, name: seriesNext.name || "" }) : ""}
            seriesScore={IS_SERIES ? { upNext: nextLockedDay(series.days, series.now), guestText: guestsCanPlay ? (seriesSite.guestNudge || pt(settings, "scoreSignIn")) : "" } : null}
            onNext={seriesNext ? handleNextQuiz : null} nextBusy={!!openingDayId}
            celebrate={IS_SERIES ? seriesCelebration : null}
            onLeaderboard={IS_SERIES ? () => goForward("me") : null}
            onCelebrationEnd={IS_SERIES ? handleCelebrationEnd : undefined}
            renderAverage={IS_SERIES ? (max) => <QuizAverage settings={settings} courseId={SERIES_COURSE_ID} quizId={selectedQuiz?.quiz_id} max={max} /> : null}
            whatsapp={IS_SERIES ? seriesWhatsapp(selectedQuiz) : null}
            allowGuest={guestsCanPlay}
            onNeedSession={guestsCanPlay ? ensureQuizSession : null}
            guestNudge={guestsCanPlay ? (seriesSite.guestNudge || pt(settings, "guestNudge")) : null}
            backLabel={IS_SERIES ? seriesBackLabel(quizReturnPage) : undefined}
            dashboardLabel={IS_SERIES ? pt(settings, "seeMyMap") : undefined}
          />
        );
      case "course":
        return (
          <CoursePage
            {...commonProps}
            course={selectedCourse}
            completedLessons={completedLessons}
            onThemeClick={({ theme, levelId }) => {
              setSelectedTheme(theme);
              setSelectedLevelId(levelId);
              goForward("modules");
            }}
            onBack={() => goBack("home")}
          />
        );
      case "for-you":
        return (
          <ForYouPage
            {...commonProps}
            onBack={() => goBack("home")}
            initialSection={forYouInitialSection}
            completedLessons={completedLessons}
            onLessonSelect={(lesson, mod, thm, levelId, course) =>
              openLesson(lesson, { course, mod, theme: thm, levelId, returnPage: "for-you" })}
            onQuizClick={(lesson, quiz, mod, thm, levelId, course) =>
              openQuiz(quiz, { course, lesson, returnPage: "for-you" })}
            onPlaySnippet={(snippetIds, startIndex, sourceTag) => {
              setPlaylistSnippetIds(snippetIds);
              setPlaylistStartIndex(startIndex);
              setPlaylistSource("likes");
              setPlaylistLabel(sourceTag === "mostliked" ? "♥ Most Liked" : "♥ My Likes");
              setPlayerReturnPage("for-you");
              setSuppressLessonRewards(false);
              setLikesPlaylistReturnPage("for-you");
              setForYouInitialSection(sourceTag === "mostliked" ? "liked" : "mylikes");
              goForward("player");
            }}
            onNavigate={handleBookmarkNavigate}
            onOpenLesson={handleOpenLessonById}
            onSurpriseMe={handleSurpriseMe}
          />
        );
      case "dashboard":
        return (
          <DashboardPage
            {...commonProps}
            course={selectedCourse}
            completedLessons={completedLessons}
            onBack={() => goBack("home")}
          />
        );
      case "settings":
        return (
          <SettingsPage
            {...commonProps}
            onBack={() => goBack("home")}
            refreshProfile={refreshProfile}
          />
        );
      case "discover":
        return (
          <DiscoverPage
            {...commonProps}
            onBack={() => goBack("home")}
            onNavigate={handleBookmarkNavigate}
            onPlaySnippet={(snippetIds, startIndex, termName) => handlePlayFromDiscover(snippetIds, startIndex, termName)}
          />
        );
      case "bookmarks":
        return (
          <BookmarksPage
            {...commonProps}
            onBack={() => goBack("home")}
            onNavigate={handleBookmarkNavigate}
          />
        );
      case "likes":
        return (
          <LikesPage
            {...commonProps}
            onBack={() => goBack("home")}
            onPlaySnippet={(snippetIds, startIndex) => handlePlayFromLikes(snippetIds, startIndex)}
          />
        );
      case "admin":
        return (
          <Suspense fallback={<div style={{padding:"2rem",textAlign:"center",color:"var(--color-text-muted)"}}>Loading…</div>}>
            <AdminPage
              {...commonProps}
              defaultTab={IS_SERIES ? "Results" : "Overview"}
              onBack={() => goBack("home")}
            />
          </Suspense>
        );
      case "editor":
        return (
          <Suspense fallback={<div style={{padding:"2rem",textAlign:"center",color:"var(--color-text-muted)"}}>Loading…</div>}>
            <EditorPage
              {...commonProps}
              onBack={() => goBack("home")}
            />
          </Suspense>
        );
      case "gateway":
        if (IS_SERIES) return (
          <SeriesWelcomePage {...seriesPageProps} languages={shownLanguages} onSaveSettings={handleSaveSettings}
            whatsappUrl={seriesSite.whatsappUrl}
            onStart={() => goForward("today")}
            onSignIn={() => setShowAuthModal("signin")} />
        );
        return (
          <GatewayPage
            {...commonProps}
            onCourseFlow={() => setPage("home")}
            onExploreInterests={() => goForward("discover")}
            onPlayMostLiked={ids => handlePlayFromGateway(ids, "♥ Most Liked")}
            onPlayMostSaved={ids => handlePlayFromGateway(ids, "🔖 Most Saved")}
            onSurpriseMe={handleSurpriseMe}
          />
        );
      default:
        return (
          <HomePage
            {...commonProps}
            onCourseClick={course => { setSelectedCourse(course); goForward("navigator"); }}
          />
        );
    }
  };

  return (
    <AuthContext.Provider value={authContextValue}>
      <NavContext.Provider value={navContextValue}>
      <EntityPreviewProvider>
        <style>{transitionStyles}</style>
        <div key={shownPage} className={`page-enter-${navDirection}`} style={{ display: "block", width: "100%" }}>
          {renderPage()}
          {!["player", "quiz", "gateway"].includes(shownPage) && <AppFooter whatsappUrl={IS_SERIES ? seriesSite.whatsappUrl : ""} whatsappLabel={pt(settings, "waJoinGroup")} />}
        </div>

        {mapPopup && (
          <Suspense fallback={null}>
            <MilestoneModal open before={mapPopup.before} after={mapPopup.after} seenKey={user?.id || "anon"}
              courseId={IS_SERIES ? SERIES_COURSE_ID : null}
              onClose={() => setMapPopup(null)} onOpenDashboard={() => { setMapPopup(null); goForward(IS_SERIES ? "me" : "dashboard"); }} />
          </Suspense>
        )}

        {badgeAward && (
          <BadgeAward badge={badgeAward.list[0]} settings={settings} onNext={nextBadge}
            onSeeMine={shownPage === "me" ? null : () => { setBadgeAward(null); goForward("me"); }} />
        )}

        {mapInvite > 0 && (
          <MapInvite settings={settings} count={mapInvite} onClose={closeMapInvite}
            onSignIn={() => { rememberGoToMap(sessionStorage); setMapInvite(0); setShowAuthModal("signin"); }} />
        )}

        {leavingGuest && (
          <LeaveGuest settings={settings} onClose={closeLeaveGuest}
            onSignIn={() => { setLeavingGuest(false); setShowAuthModal("signin"); }}
            onLeave={() => { setLeavingGuest(false); handleSignOut(); }} />
        )}

        {showAuthModal && (
          <AuthModal initialMode={showAuthModal} onClose={() => setShowAuthModal(false)} />
        )}
        {toastMsg && (
          // Centred by a full-width row: the fadeUp animation sets `transform`, which used to cancel translateX(-50%).
          <div role="status" style={{ position: "fixed", bottom: "90px", left: 0, right: 0, display: "flex", justifyContent: "center", zIndex: 9999, pointerEvents: "none", padding: "0 12px" }}>
            <div style={{
              background: "var(--color-primary)", color: "white", padding: "10px 22px",
              borderRadius: "999px", fontSize: "0.875rem", fontWeight: 600, maxWidth: "100%", textAlign: "center",
              boxShadow: "0 4px 20px rgba(0,0,0,0.25)", animation: "fadeUp 0.2s ease both",
            }}>
              {toastMsg}
            </div>
          </div>
        )}
        {showProfileModal && (
          <ProfileModal
            onClose={() => setShowProfileModal(false)}
            onSaved={() => refreshProfile()}
          />
        )}
        {fetchErr && (
          <div role="alert" style={{
            position: "fixed", top: "10px", left: "50%", transform: "translateX(-50%)",
            display: "flex", alignItems: "center", gap: "12px",
            background: "white", border: "1px solid var(--color-danger)",
            color: "var(--color-text-body)", padding: "10px 14px 10px 18px",
            borderRadius: "12px", fontSize: "0.85rem", zIndex: 10000,
            boxShadow: "0 4px 20px rgba(0,0,0,0.18)", maxWidth: "92vw",
          }}>
            <i className="ti ti-cloud-off" style={{ color: "var(--color-danger)", fontSize: "1.1rem" }} />
            <span>
              {fetchErr.status === 401 || fetchErr.status === 403
                ? "Some content couldn't load (permission problem)."
                : fetchErr.status === 0
                  ? "You seem to be offline — some content couldn't load."
                  : "Some content couldn't load right now."}
            </span>
            <button
              onClick={() => window.location.reload()}
              style={{
                padding: "5px 14px", borderRadius: "999px", border: "none", cursor: "pointer",
                background: "var(--color-primary)", color: "white", fontWeight: 600, fontSize: "0.8rem",
              }}
            >Retry</button>
            <button
              aria-label="Dismiss"
              onClick={() => { fetchErrMuteRef.current = Date.now(); setFetchErr(null); }}
              style={{ border: "none", background: "none", cursor: "pointer", color: "var(--color-text-muted)", fontSize: "1rem", padding: "2px" }}
            ><i className="ti ti-x" /></button>
          </div>
        )}
      </EntityPreviewProvider>
      </NavContext.Provider>
    </AuthContext.Provider>
  );
}
