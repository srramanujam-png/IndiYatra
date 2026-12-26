import { useState, useEffect, useRef, useCallback, useLayoutEffect } from "react";
import { HERITAGE, DEFAULT_LANG_ID, logoUrl } from "../lib/supabase";
import { supabaseClient, saveQuizAttempt, getAttemptCount, saveSnippetQuestion, saveStandaloneQuestion, gradeQuizAnswer, getFullQuestionRow } from "../lib/auth";
import { applyEdit, draftFromRow, draftProblem } from "../lib/questionEdit";
import { track } from "../lib/track";
import SharePopover from "../components/SharePopover";
import usePhonePicture from "../hooks/usePhonePicture";
import { globalStyles } from "../styles/global";
import { seriesScoreShareText, quizShareLink } from "../lib/shareLink";
import styles from "./QuizPlayer.css?raw";
import Celebration from "../series/Celebration";
import ScorePage from "../series/ScorePage";
import LineIcon from "../components/LineIcon";
import { t as seriesText } from "../series/strings";
import LiveQuizButtons from "../components/LiveQuizButtons";

const BLUE = HERITAGE;

// Shuffle an array (Fisher-Yates)
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}


const OPTION_LABELS = ["A", "B", "C", "D"];

// Phones: pauses before a panel slides up (ms)
const NOTE_DELAY_CORRECT = 1900;     // answer lights up → the note slides up
const NOTE_DELAY_WRONG   = 2300;     // a little longer, to take in the correct answer too
const NOTE_SLIDE         = 400;      // the note's slide; Read note / Next appear behind it once it is up
const INTRO_DELAY        = 700;      // laptop, or an intro without a picture
const INTRO_DELAY_PICTURE = 2700;    // phones: time to see the picture before the text covers it
const isPhoneWidth = () => window.matchMedia("(max-width: 899px)").matches;

// The note under one answer on the score page; null when the question has none.
function renderReviewNote(qItem) {
  if (!(qItem.explanation || qItem.key_term || qItem.life_connection || qItem.quiz_recap || qItem.source_citation)) return null;
  return (
    <>
      {qItem.explanation && <p style={{margin:"0 0 8px"}}>{qItem.explanation}</p>}
      {qItem.key_term && <p style={{margin:"0 0 4px",fontSize:"0.8125rem"}}><strong>Key Term:</strong> {qItem.key_term}{qItem.key_term_meaning ? ` — ${qItem.key_term_meaning}` : ""}</p>}
      {qItem.life_connection && <p style={{margin:"0 0 4px",fontSize:"0.8125rem"}}><strong>Life Connection:</strong> {qItem.life_connection}</p>}
      {qItem.quiz_recap && <p style={{margin:"0 0 4px",fontSize:"0.8125rem"}}><strong>Refresher:</strong> {qItem.quiz_recap}</p>}
      {qItem.source_citation && <p style={{margin:"0",fontSize:"0.75rem",color:"var(--color-text-muted)"}}>{qItem.source_citation}</p>}
    </>
  );
}

export default function QuizPlayer({
  quiz,
  questions: rawQuestions = [],
  settings,
  user,
  onBack,
  onDashboard,
  onRetake,
  onSignIn,
  onSubmitted,                       // called with the server's result once a signed-in attempt is saved
  allowGuest = false,                // series: a guest session may answer (the database decides too)
  onNeedSession = null,              // series: async () => bool; starts a guest session at the first answer of a visitor who has none (opened from a shared link)
  guestNudge = null,                 // series: text inviting a guest to sign in, shown on the score screen
  backLabel = "Back to Lessons",
  dashboardLabel = "Go to Dashboard",
  bookmarks = new Set(),
  onToggleBookmark,
  likes = new Set(),
  onToggleLike,
  isAdmin = false,
  isCreator = false,
  languages = [],                    // for the edit box: names the language being edited
  intro = null,                      // { image, text }: the quiz's intro card before question 1 (null = no card)
  isRetake = false,                  // finished before: open at the first question never answered in any attempt
  celebrate = null,                  // series: async () => decision for the after-quiz moment (see Celebration.jsx); null = straight to the score
  onLeaderboard = null,              // series: open the leaderboard (from the after-quiz moment)
  seriesScore = null,                // series: { upNext, guestText } shows the series' own score and answers page
  nextLabel = "", onNext = null, nextBusy = false,   // series: another quiz is waiting ("Next: Quiz 5 · …")
  onCelebrationEnd,                  // series: the after-quiz moment has closed
  renderAverage = null,              // series: (points in the quiz) => the "average score" line under the numbers
  whatsapp = null,                   // series: { drawUrl, groupUrl, text: {...} } for the score screen's WhatsApp box; null = none
}) {
  const canEdit = isAdmin || isCreator;
  const isTimed = !!(quiz?.question_time_limit);
  const quizTimeLimit = quiz?.time_limit || null; // overall quiz seconds

  // ── Shuffle questions + options on mount ─────────────────────────────────
  // A score screen saved in this tab within the last 20 minutes (see the effect after finishQuiz): after a reload —
  // e.g. the phone reloading the page on the way back from WhatsApp — the learner lands back on their score.
  const scoreStoreKey = `iy-quiz-score:${quiz?.quiz_id ?? ""}`;
  const [savedScore] = useState(() => {
    try {
      const v = JSON.parse(sessionStorage.getItem(scoreStoreKey) || "null");
      return v && Date.now() - v.at < 20 * 60 * 1000 ? v : null;
    } catch { return null; }
  });
  const [questions] = useState(() => {
    // Pool selection: always random; shuffle_questions controls display order
    let qs = [...rawQuestions];
    const order = savedScore?.order;
    const byKey = new Map(qs.map(qq => [String(qq.question_key), qq]));
    if (order && order.every(k => byKey.has(k))) {
      qs = order.map(k => byKey.get(k));           // the saved score's questions, in the same order
    } else if (quiz?.question_pool_size && quiz.question_pool_size < qs.length) {
      // a run left half-way keeps the questions already answered in it
      qs = [...shuffle(qs.filter(qq => qq._open)), ...shuffle(qs.filter(qq => !qq._open))].slice(0, quiz.question_pool_size);
      if (quiz?.shuffle_questions) qs = shuffle(qs);
    } else if (quiz?.shuffle_questions) {
      qs = shuffle(qs);
    }
    // 2.4 (A3): questions arrive with a server-shuffled `options` text[] and
    // NO answer labels. q.correct_option is null until the server reveals it
    // (after the learner answers, times out, or finishes). The legacy shape
    // (correct_option + wrong_option_1..3) is kept as a fallback for any
    // stale caller.
    return qs.map(q => ({
      ...q,
      // answered earlier in this run (the server already showed this person the answer)
      ...(q._open && q._open.correct_option != null ? { correct_option: q._open.correct_option } : {}),
      _options: shuffle(
        (q.options && q.options.length
          ? q.options
          : [q.correct_option, q.wrong_option_1, q.wrong_option_2, q.wrong_option_3].filter(Boolean)
        ).map(label => ({ label }))
      ),
    }));
  });

  // Where the learner is, kept per quiz in sessionStorage so a page reload (e.g. the phone reloading the tab after
  // a trip to WhatsApp) comes back to the same question. Stored by question key, since order can be shuffled.
  const posStoreKey = `iy-quiz-pos:${quiz?.quiz_id ?? ""}`;
  // A quiz left half-way (answers saved on the server for this run): show those answers and open at the
  // first question not yet answered.
  const [openAnswers] = useState(() => {
    const m = new Map();
    if (savedScore?.data) return m;
    questions.forEach((qq, i) => {
      const o = qq._open;
      if (!o) return;
      const chosen = o.chosen_option == null ? null : (o.is_correct ? (o.correct_option ?? o.chosen_option) : o.chosen_option);
      m.set(i, { chosen, isCorrect: chosen === null ? null : o.is_correct === true, revealed: true });
    });
    return m;
  });
  const resumeAt = openAnswers.size > 0
    ? (() => { const i = questions.findIndex((_, k) => !openAnswers.has(k)); return i >= 0 ? i : questions.length - 1; })()
    : isRetake && !savedScore?.data
    ? Math.max(0, questions.findIndex(qq => !qq._tried))   // all tried: start at question 1
    : null;
  const [current,     setCurrent]   = useState(() => {
    if (resumeAt != null) return resumeAt;
    try {
      const saved = sessionStorage.getItem(posStoreKey);
      const i = saved == null ? -1 : questions.findIndex(qq => String(qq.question_key) === saved);
      return i > 0 ? i : 0;
    } catch { return 0; }
  });
  // answers: Map<index, { chosen: string|null, isCorrect: bool|null, revealed: bool }>
  const [answers,     setAnswers]   = useState(() => openAnswers);
  // 'intro' (fresh start only) | 'quiz' | 'confirm_finish' | 'score'
  const [phase,       setPhase]     = useState(() => (savedScore?.data ? "score" : intro && openAnswers.size === 0 && current === 0 ? "intro" : "quiz"));
  const [introText,   setIntroText] = useState("wait");  // intro card's text: 'wait' (picture only) | 'open' | 'closed' (phones: closed with the X)
  const [pending,     setPending]   = useState(null);    // option tapped, waiting for the server's check
  const [celebration, setCelebration] = useState(null);  // the after-quiz moment's decision, once known
  const [scoreData,   setScoreData] = useState(() => savedScore?.data || null);
  const [shareOpen, setShareOpen] = useState(false);
  const [explainSheet, setExplainSheet] = useState(false); // mobile slide-up sheet
  // Phones: true from the answer until the note is up. No Next / Read note / edge arrow meanwhile, so nobody
  // taps past the note by mistake; they appear behind the note and are there when it is closed.
  const [noteWait, setNoteWait] = useState(false);
  // Floating action bar (shown while the explanation sheet is open) — keeps
  // the question card visible above the dimmed area and resizes the sheet
  // to start right below it (same pattern as SnippetPlayer's reveal sheet).
  const [sheetTopPx, setSheetTopPx] = useState(null);
  const questionTextRef = useRef(null);
  const questionBlockRef = useRef(null);
  const sheetTimerRef = useRef(null);

  // Swipe state (same as SnippetPlayer)
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const touchStartX = useRef(null);
  const touchStartY = useRef(null);
  const [sheetDragY, setSheetDragY] = useState(0);
  const [sheetDragged, setSheetDragged] = useState(false);
  const sheetGrabY = useRef(null);
  const [signinToast, setSigninToast] = useState("");
  const toastTimerRef = useRef(null);
  const gradingRef    = useRef(false); // 2.4: one grading RPC in flight at a time

  // Edit panel state
  const [showEditPanel, setShowEditPanel] = useState(false);
  const [editDraft,     setEditDraft]     = useState({});
  const [editRow,       setEditRow]       = useState(null);   // the row being edited, as the database has it
  const [editSaving,    setEditSaving]    = useState(false);
  const [editMsg,       setEditMsg]       = useState("");

  // ── Attempt count (max_attempts enforcement) ──────────────────────────────
  const [attemptCount, setAttemptCount] = useState(user && quiz ? null : 0);
  useEffect(() => {
    if (!user || !quiz) return;
    getAttemptCount(user.id, quiz.quiz_id).then(({ count }) => setAttemptCount(count));
  }, []);

  // Timers
  const [qTimeLeft,    setQTimeLeft]    = useState(quiz?.question_time_limit || 0);
  const [quizTimeLeft, setQuizTimeLeft] = useState(quizTimeLimit || 0);
  const qTimerRef    = useRef(null);
  const quizTimerRef = useRef(null);
  const explainRef   = useRef(null);

  // Scroll so question+options stay visible and explanation peeks in at the bottom
  useEffect(() => {
    const currentAns = answers.get(current);
    if (currentAns && currentAns.chosen !== null && explainRef.current) {
      const id = setTimeout(() => {
        if (!explainRef.current) return;   // left the question meanwhile
        const rect = explainRef.current.getBoundingClientRect();
        // Only scroll if explanation is below the fold
        if (rect.top > window.innerHeight * 0.78) {
          // Position explanation title at ~82% down — question/options stay visible above
          const target = window.scrollY + rect.top - window.innerHeight * 0.82;
          window.scrollTo({ top: Math.max(0, target), behavior: "smooth" });
        }
      }, 120);
      return () => clearTimeout(id);
    }
  }, [answers, current]);

  useEffect(() => {
    if (explainSheet) { setSheetDragged(false); setSheetDragY(0); }
  }, [explainSheet]);

  // Close the mobile explanation sheet (and any pending open timer) when the question changes
  const currentRef = useRef(current);
  useEffect(() => {
    currentRef.current = current;
    setExplainSheet(false);
    setNoteWait(false);
    return () => clearTimeout(sheetTimerRef.current);
  }, [current]);

  // When the explanation sheet opens on phones: bring the question up to just below the top bar, then start
  // the sheet (and its tap-to-close overlay) right under the question text, so the question stays readable and
  // the note gets the rest of the screen. The sheet always keeps at least 60% of the screen.
  useLayoutEffect(() => {
    function layout() {
      if (!questionBlockRef.current) return;
      const isMobile = window.matchMedia("(max-width: 899px)").matches;
      if (explainSheet && isMobile) {
        const bar = document.querySelector(".qp-topbar");
        const barBottom = bar ? bar.getBoundingClientRect().bottom : 0;
        const qEl = questionTextRef.current || questionBlockRef.current;
        const top = questionBlockRef.current.getBoundingClientRect().top;
        if (top < barBottom + 4) window.scrollBy(0, top - barBottom - 8);   // scrolled past it: bring it back
        const bottom = qEl.getBoundingClientRect().bottom;
        setSheetTopPx(Math.max(barBottom + 8, Math.min(bottom + 4, window.innerHeight * 0.40)));
      } else {
        setSheetTopPx(null);
      }
    }
    layout();
    if (explainSheet) {
      window.addEventListener("resize", layout);
      return () => window.removeEventListener("resize", layout);
    }
  }, [explainSheet, current]);

  const total = questions.length;
  const q     = questions[current];

  useEffect(() => {
    try {
      const k = questions[current]?.question_key;
      if (phase === "score") sessionStorage.removeItem(posStoreKey);
      else if (phase !== "intro" && k != null) sessionStorage.setItem(posStoreKey, String(k));
    } catch { /* storage unavailable: nothing to remember */ }
  }, [current, phase, questions, posStoreKey]);

  // Fetch the next two questions' pictures while this one is on screen, so they appear at once.
  useEffect(() => {
    const imgs = [];
    for (const i of [current + 1, current + 2]) {
      const src = questions[i]?.asset?.file_path;
      if (src) { const im = new Image(); im.decoding = "async"; im.src = src; imgs.push(im); }
    }
    return () => { imgs.length = 0; };
  }, [current, questions]);
  const ans   = answers.get(current);
  const isAnswered  = !!ans;
  const phonePic = usePhonePicture({
    current,
    hasPicture: !!q?.asset?.file_path,
    showAtOnce: isAnswered || isTimed,
    onScreen: attemptCount !== null && phase !== "score" && phase !== "intro",   // the pauses start once the question is visible
  });

  // ── Question timer ────────────────────────────────────────────────────────
  const clearQTimer = useCallback(() => {
    if (qTimerRef.current) { clearInterval(qTimerRef.current); qTimerRef.current = null; }
  }, []);

  const startQTimer = useCallback(() => {
    if (!isTimed || isAnswered) return;
    clearQTimer();
    setQTimeLeft(quiz.question_time_limit);
    qTimerRef.current = setInterval(() => {
      setQTimeLeft(prev => {
        if (prev <= 1) {
          clearInterval(qTimerRef.current);
          qTimerRef.current = null;
          // Record as unanswered (null); ask the server to reveal the answer
          setAnswers(m => {
            const next = new Map(m);
            if (!next.has(current)) next.set(current, { chosen: null, isCorrect: null, revealed: true });
            return next;
          });
          revealCorrect(current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }, [isTimed, isAnswered, quiz, current, clearQTimer]);

  useEffect(() => {
    if (phase !== "quiz") { clearQTimer(); return; }
    startQTimer();
    return clearQTimer;
  }, [current, phase]);

  // ── Intro card ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (phase !== "intro") return undefined;
    const hasPicture = !!(intro?.image || questions[0]?.asset?.file_path);
    const id = setTimeout(() => setIntroText("open"), hasPicture && isPhoneWidth() ? INTRO_DELAY_PICTURE : INTRO_DELAY);
    return () => clearTimeout(id);
  }, [phase, intro?.image, questions]);
  function startQuiz() {
    if (navigator.vibrate) navigator.vibrate(8);
    setPhase("quiz");
    window.scrollTo(0, 0);
  }

  // ── Quiz-level timer ──────────────────────────────────────────────────────
  useEffect(() => {
    if (!quizTimeLimit || phase !== "quiz") return;
    quizTimerRef.current = setInterval(() => {
      setQuizTimeLeft(prev => {
        if (prev <= 1) {
          clearInterval(quizTimerRef.current);
          finishQuiz();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => { if (quizTimerRef.current) clearInterval(quizTimerRef.current); };
  }, [phase]);

  // ── Answer a question ─────────────────────────────────────────────────────
  // 2.4 (A3): the client no longer knows the correct answer up front — it asks
  // the grading RPC when the learner commits. The RPC's reveal is stored on
  // the question object (render re-reads it after setAnswers re-renders).
  function revealCorrect(idx) {
    const qq = questions[idx];
    if (!qq || qq.correct_option != null || !qq.question_id) return;
    gradeQuizAnswer(quiz?.quiz_id, qq.question_type, qq.question_id, null)
      .then(({ data }) => {
        if (data?.correct_option != null) {
          qq.correct_option = data.correct_option;
          setAnswers(m => new Map(m)); // trigger re-render with the reveal
        }
      })
      .catch(e => console.warn("[revealCorrect]", e));
  }

  async function selectOption(optionLabel) {
    if (isAnswered || gradingRef.current) return;
    // Audit fix H4: answers are checked and locked on the server, per account.
    if (q.correct_option == null && !user && onNeedSession) {
      gradingRef.current = true;
      setPending(optionLabel);
      const ok = await onNeedSession();   // says why and opens the sign-in box itself when it can't
      gradingRef.current = false;
      if (!ok) { setPending(null); return; }
    } else if (q.correct_option == null && (!user || (user.is_anonymous && !allowGuest))) {
      showSigninToast("Sign in to play quizzes");
      onSignIn?.();
      return;
    }
    clearQTimer();

    let isCorrect;
    let lockedChoice = optionLabel;
    if (q.correct_option != null) {
      // Answer already revealed locally (staff/legacy fallback path)
      isCorrect = optionLabel === q.correct_option;
    } else {
      gradingRef.current = true;
      setPending(optionLabel);   // light the tapped option at once; the server's check follows
      const { data, error } = await gradeQuizAnswer(quiz?.quiz_id, q.question_type, q.question_id, optionLabel);
      gradingRef.current = false;
      setPending(null);
      if (error || !data) {
        showSigninToast(/max attempts/i.test(error?.message || "")
          ? "You have used all your attempts for this quiz"
          : "Couldn't check your answer — please tap again");
        startQTimer();
        return;
      }
      isCorrect = data.is_correct === true;
      q.correct_option = data.correct_option; // reveal for styling + explanation
      // The server keeps the FIRST answer given to a question in this run
      // (e.g. the quiz was left half-way and reopened). Show what counts.
      if (data.already_answered) {
        lockedChoice = data.chosen_option ?? null;
        showSigninToast("You answered this earlier — your first answer counts");
      }
    }

    if (navigator.vibrate) navigator.vibrate(isCorrect ? [15] : [15, 60, 15]);

    setAnswers(m => {
      const next = new Map(m);
      next.set(current, { chosen: lockedChoice, isCorrect: lockedChoice === null ? null : isCorrect, revealed: true });
      return next;
    });
    // Mobile: a pause so the learner takes in their choice + the correct answer, then the explanation slides up.
    // (Skipped if they swiped to another question while the server was checking.)
    if (lockedChoice !== null && currentRef.current === current && isPhoneWidth()) {
      setNoteWait(true);
      clearTimeout(sheetTimerRef.current);
      sheetTimerRef.current = setTimeout(() => {
        setExplainSheet(true);
        sheetTimerRef.current = setTimeout(() => setNoteWait(false), NOTE_SLIDE);
      }, isCorrect ? NOTE_DELAY_CORRECT : NOTE_DELAY_WRONG);
    }
  }

  // ── Navigation ────────────────────────────────────────────────────────────
  function goNext() {
    if (current < total - 1) { setCurrent(c => c + 1); }
  }
  function goPrev() {
    if (isTimed) return; // disabled in timed mode
    if (current > 0) { setCurrent(c => c - 1); }
  }

  // ── Touch / Swipe handlers — same behavior as SnippetPlayer ────────────────
  function onTouchStart(e) {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
    setIsDragging(false);
  }

  function onTouchMove(e) {
    if (touchStartX.current === null) return;
    const dx = e.touches[0].clientX - touchStartX.current;
    const dy = e.touches[0].clientY - touchStartY.current;
    // Only handle horizontal swipes (not vertical scroll)
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 8) {
      setIsDragging(true);
      // Resistance at edges
      const atStart = current === 0 && dx > 0;
      const atEnd   = current === total - 1 && dx < 0;
      const resistance = (atStart || atEnd) ? 0.15 : 0.38;
      setDragOffset(dx * resistance);
    }
  }

  function onTouchEnd(e) {
    const dx = e.changedTouches[0].clientX - (touchStartX.current ?? e.changedTouches[0].clientX);
    const dy = e.changedTouches[0].clientY - (touchStartY.current ?? e.changedTouches[0].clientY);
    touchStartX.current = null;
    touchStartY.current = null;
    setDragOffset(0);
    setIsDragging(false);
    if (Math.abs(dx) < 60) return;
    // Ignore mostly-vertical gestures (fast scrolls) — only clearly horizontal swipes navigate
    if (Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (dx < 0) goNext();
    else {
      if (isTimed && current > 0) { showSigninToast("No going back in timed mode"); return; }
      goPrev();
    }
  }

  // Mobile: once answered, a tap anywhere on the question area opens the explanation sheet
  function onCardTap(e) {
    if (!isAnswered || ans?.chosen === null || noteWait) return;   // a double tap on an option must not cut the pause short
    if (!window.matchMedia("(max-width: 899px)").matches) return;
    if (e.target.closest("button")) return; // real buttons keep their own behavior
    clearTimeout(sheetTimerRef.current);
    setExplainSheet(true);
  }

  // Drag down on the sheet handle/header to dismiss
  function onSheetGrabStart(e) {
    sheetGrabY.current = e.touches[0].clientY;
    setSheetDragged(true);
  }
  function onSheetGrabMove(e) {
    if (sheetGrabY.current === null) return;
    setSheetDragY(Math.max(0, e.touches[0].clientY - sheetGrabY.current));
  }
  function onSheetGrabEnd(e) {
    const dy = e.changedTouches[0].clientY - (sheetGrabY.current ?? e.changedTouches[0].clientY);
    sheetGrabY.current = null;
    if (dy > 90) setExplainSheet(false);
    setSheetDragY(0);
  }

  // Drag-down anywhere on the sheet dismisses it (when its body is scrolled to top)
  const sheetBodyRef = useRef(null);
  const sheetStartScroll = useRef(0);
  function onSheetTouchStart(e) {
    sheetStartScroll.current = sheetBodyRef.current ? sheetBodyRef.current.scrollTop : 0;
    sheetGrabY.current = e.touches[0].clientY;
    setSheetDragged(true);
    onTouchStart(e);
  }
  function onSheetTouchMove(e) {
    const dy = e.touches[0].clientY - (sheetGrabY.current ?? e.touches[0].clientY);
    const dx = e.touches[0].clientX - (touchStartX.current ?? e.touches[0].clientX);
    if (sheetStartScroll.current <= 0 && dy > 0 && dy > Math.abs(dx)) setSheetDragY(dy);
    onTouchMove(e);
  }
  function onSheetTouchEnd(e) {
    const dy = e.changedTouches[0].clientY - (sheetGrabY.current ?? e.changedTouches[0].clientY);
    const dx = e.changedTouches[0].clientX - (touchStartX.current ?? e.changedTouches[0].clientX);
    sheetGrabY.current = null;
    if (sheetStartScroll.current <= 0 && dy > 90 && dy > Math.abs(dx) * 1.5) setExplainSheet(false);
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) setExplainSheet(false); // horizontal swipe closes
    setSheetDragY(0);
    onTouchEnd(e);
  }

  function showSigninToast(msg) {
    setSigninToast(msg);
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setSigninToast(""), 2200);
  }
  // Not "goNext": that is the next QUESTION. A second function of that name silently replaced it (25 Dec).
  function goNextQuiz() { forgetScore(); onNext(); }
  function forgetScore() { try { sessionStorage.removeItem(scoreStoreKey); } catch { /* ignore */ } }

  // 1. Ask only when something is unanswered; with every question answered, go straight to the score.
  function requestFinish() {
    const unanswered = questions.reduce((n, _, i) => n + (answers.has(i) ? 0 : 1), 0);
    if (unanswered === 0) { finishQuiz(); return; }
    setPhase("confirm_finish");
  }
  async function finishQuiz() {
    clearQTimer();
    if (quizTimerRef.current) clearInterval(quizTimerRef.current);

    // 2.4: reveal correct answers for skipped questions (review screen needs
    // them); answered questions were already revealed by the grading RPC.
    const unrevealed = questions.filter(qq => qq.correct_option == null && qq.question_id);
    if (unrevealed.length > 0) {
      await Promise.all(unrevealed.map(qq =>
        gradeQuizAnswer(quiz?.quiz_id, qq.question_type, qq.question_id, null)
          .then(({ data }) => { if (data?.correct_option != null) qq.correct_option = data.correct_option; })
          .catch(() => {})
      ));
    }

    let correct = 0, wrong = 0, skipped = 0, totalPoints = 0, earnedPoints = 0;
    const answersArr = questions.map((q, i) => {
      const a = answers.get(i);
      const pts = q.points || 1;
      totalPoints += pts;
      if (!a || a.chosen === null) {
        skipped++;
        return { question_id: q.question_id, question_type: q.question_type, chosen_option: null, correct_option: q.correct_option, is_correct: null, points_awarded: 0 };
      }
      if (a.isCorrect) { correct++; earnedPoints += pts; }
      else { wrong++; }
      return { question_id: q.question_id, question_type: q.question_type, chosen_option: a.chosen, correct_option: q.correct_option, is_correct: a.isCorrect, points_awarded: a.isCorrect ? pts : 0 };
    });

    const passPct = quiz?.pass_percent;
    const passed  = passPct != null ? (earnedPoints / totalPoints * 100) >= passPct : null;

    const sd = { correct, wrong, skipped, total, totalPoints, earnedPoints, answersArr, passed };
    setScoreData(sd);
    if (celebrate) {
      // the after-quiz moment first; it waits up to 2.5 s for the leaderboard check, then shows the plain version
      setPhase("celebrate");
      const fallback = { kind: "finish", guest: !!user?.is_anonymous };
      Promise.race([Promise.resolve().then(celebrate), new Promise(r => setTimeout(() => r(fallback), 2500))])
        .then(d => setCelebration(d || fallback), () => setCelebration(fallback));
    } else {
      setPhase("score");
    }
    try {
      sessionStorage.setItem(scoreStoreKey, JSON.stringify({ at: Date.now(), data: sd,
        order: questions.map(qq => String(qq.question_key)) }));
    } catch { /* storage unavailable */ }

    // Save attempt — 2.4: server re-grades and scores; client sends choices only
    if (user) {
      setAttemptCount(c => (c ?? 0) + 1); // increment eagerly so score screen reflects new count
      const payload = questions.map((q, i) => ({
        ref_id:        q._ref_id,
        question_id:   q.question_id,
        question_type: q.question_type,
        chosen_option: answers.get(i)?.chosen ?? null,
      }));
      saveQuizAttempt(user.id, quiz.quiz_id, payload)
        .then(({ data }) => {
          if (data && (data.score !== earnedPoints || data.max_score !== totalPoints)) {
            console.warn("[finishQuiz] server score differs from local:",
              data.score + "/" + data.max_score, "vs", earnedPoints + "/" + totalPoints);
          }
          onSubmitted?.(data || null);
        });
      track("quiz_complete", {
        contentType: "quiz", contentId: quiz.quiz_id,
        meta: { score: earnedPoints, max: totalPoints, passed },
      });
    }
  }

  // ── Edit panel ────────────────────────────────────────────────────────────
  // Always from the database: the question on screen never carries its wrong options, so a box filled from it
  // would save them as empty (this emptied 5 live questions before 26 Dec).
  async function openEditPanel() {
    if (!q?.question_id) return;
    const { data, error } = await getFullQuestionRow(q.question_type, q.question_id);
    if (error || !data) {
      showSigninToast(error ? "Couldn't open the question — please tap Edit again" : "Your account can't edit questions. Ask an admin for the Creator role.");
      return;
    }
    const row = { ...q, ...data };   // q: the notes of a snippet question, which are kept in another table
    setEditRow({ row, index: current });
    setEditDraft(draftFromRow(row));
    setEditMsg("");
    setShowEditPanel(true);
  }

  async function saveEdit() {
    if (editSaving || !editRow) return;
    const { row, index } = editRow;
    const problem = draftProblem(editDraft);
    if (problem) { setEditMsg(problem); return; }
    setEditSaving(true);
    setEditMsg("");
    const langId = row.language || settings?.languageId || DEFAULT_LANG_ID;
    let failed = false;

    if (row.question_type === "snippet" && row.snippet_id) {
      // Save snippet translation
      const { error: tErr } = await supabaseClient
        .from("snippet_translations")
        .upsert({
          snippet_id:       row.snippet_id,
          language:         langId,
          hook:             editDraft.hook,
          explanation:      editDraft.explanation,
          key_term:         editDraft.key_term,
          key_term_meaning: editDraft.key_term_meaning,
          life_connection:  editDraft.life_connection,
          quiz_recap:       editDraft.quiz_recap,
          source_citation:  editDraft.source_citation,
        }, { onConflict: "snippet_id,language" });
      if (tErr) { setEditMsg("Translation save failed: " + tErr.message); failed = true; }

      // Save question row
      if (!failed) {
        const { error: qErr } = await saveSnippetQuestion(row.snippet_id, langId, {
          question:       editDraft.question,
          correct_option: editDraft.correct_option,
          wrong_option_1: editDraft.wrong_option_1,
          wrong_option_2: editDraft.wrong_option_2,
          wrong_option_3: editDraft.wrong_option_3,
        });
        if (qErr) { setEditMsg("Question save failed: " + qErr.message); failed = true; }
      }
    } else if (row.question_type === "standalone" && row.question_id) {
      const { error: stErr } = await saveStandaloneQuestion(row.question_id, {
        question:         editDraft.question,
        correct_option:   editDraft.correct_option,
        wrong_option_1:   editDraft.wrong_option_1,
        wrong_option_2:   editDraft.wrong_option_2,
        wrong_option_3:   editDraft.wrong_option_3,
        explanation:      editDraft.explanation,
        key_term:         editDraft.key_term,
        key_term_meaning: editDraft.key_term_meaning,
        life_connection:  editDraft.life_connection,
        source_citation:  editDraft.source_citation,
      });
      if (stErr) { setEditMsg(stErr.code === "PGRST116" ? "Not saved: your account can't edit questions." : "Save failed: " + stErr.message); failed = true; }
    }

    setEditSaving(false);
    if (!failed) {
      const newLabel = applyEdit(questions[index], row, editDraft);   // show the new text at once
      setAnswers(m => {
        const next = new Map(m);
        const a = next.get(index);
        if (a) next.set(index, { ...a, chosen: newLabel(a.chosen) });
        return next;
      });
      setEditMsg("Saved!");
      setTimeout(() => { setShowEditPanel(false); setEditMsg(""); }, 800);
    }
  }

  // ── Helpers ───────────────────────────────────────────────────────────────
  function getOptionClass(opt) {
    if (!isAnswered) return pending === opt.label ? "selected pending" : "";
    const a = answers.get(current);
    if (!a || a.chosen === null) return ""; // unanswered (timer)
    // 2.4: correctness is known only after the server reveal
    if (q.correct_option != null && opt.label === q.correct_option) return "correct locked";
    if (a.chosen === opt.label) return a.isCorrect ? "correct locked" : "wrong locked";
    return "locked";
  }

  const langName = (id) => languages.find(l => l.language_id === id)?.language || id;

  function formatTime(s) {
    const m = Math.floor(s / 60);
    return m > 0 ? `${m}m ${s % 60}s` : `${s}s`;
  }

  // Share the quiz — deep link so the recipient lands on this quiz, not the home page
  const quizShareUrl  = quizShareLink(quiz?.quiz_id);
  // on the score screen a series day shares the learner's score ("I got 9/13 in …"); otherwise the plain message
  const quizShareText = (phase === "score" || phase === "celebrate") && scoreData
    ? seriesScoreShareText(quiz?.quiz_id, scoreData.correct, scoreData.total, quizShareUrl) || `${quiz?.title || "IndiYatra Quiz"}\n\nTry this quiz on IndiYatra!`
    : `${quiz?.title || "IndiYatra Quiz"}\n\nTry this quiz on IndiYatra!`;
  function handleShareQuiz() { setShareOpen(true); }

  // Explanation content — snippet-style blocks (inline panel on desktop + mobile sheet)
  function renderExplainBlocks() {
    return (
      <>
        {q.explanation
          ? <div className="snip-explanation fs-body">{q.explanation}</div>
          : <div className="snip-explanation fs-body" style={{ color: "var(--color-text-muted)", fontStyle: "italic" }}>No explanation available.</div>
        }
        {q.key_term && (
          <div className="snip-key-term">
            <div className="snip-kt-label">Key Term</div>
            <div className="snip-kt-word fs-body">{q.key_term}</div>
            {q.key_term_meaning && <div className="snip-kt-meaning fs-body">{q.key_term_meaning}</div>}
          </div>
        )}
        {q.life_connection && (
          <div className="snip-life">
            <div className="snip-life-label">Life Connection</div>
            <div className="snip-life-text fs-body">{q.life_connection}</div>
          </div>
        )}
        {q.quiz_recap && (
          <div className="snip-quiz">
            <div className="snip-quiz-label">Refresher Questions</div>
            <div className="snip-quiz-text fs-body">{q.quiz_recap}</div>
          </div>
        )}
        {q.source_citation && <div className="snip-citation">{q.source_citation}</div>}
      </>
    );
  }

  // Social strip — rendered in the inline panel (desktop) and the mobile sheet
  // Left = actions on THIS question, right = actions on the WHOLE quiz + share,
  // centre = question progress counter (quizzes have no comment action).
  // Like / bookmark for the current question — in the desktop explanation panel and in the phone note's header.
  function renderQuestionActions() {
    const qKey = q?.question_key != null ? String(q.question_key) : null;
    const tap = () => { if (navigator.vibrate) navigator.vibrate(8); };
    return (
      <>
                {qKey && (
                  <>
                    <button
                      className={"qp-social-btn" + (likes.has("question:" + qKey) ? " active" : "") + (!user || user.is_anonymous ? " disabled" : "")}
                      title={!user || user.is_anonymous ? "Sign in to like" : likes.has("question:" + qKey) ? "Unlike this question" : "Like this question"}
                      onClick={() => { tap(); if (!user || user.is_anonymous) { showSigninToast("Sign in to like questions"); return; } onToggleLike?.("question", qKey, "Question"); }}
                    >
                      <span className="qp-social-icon">
                        <svg viewBox="0 0 24 24" fill={likes.has("question:" + qKey) ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M20.8 4.6c-1.7-1.6-4.4-1.6-6 .1L12 7.5 9.2 4.7c-1.6-1.7-4.3-1.7-6 0-1.7 1.7-1.7 4.4 0 6.1L12 19l8.8-8.2c1.7-1.7 1.7-4.4 0-6.1z"/></svg>
                      </span>
                    </button>
                    <button
                      className={"qp-social-btn" + (bookmarks.has("question:" + qKey) ? " active" : "") + (!user || user.is_anonymous ? " disabled" : "")}
                      title={!user || user.is_anonymous ? "Sign in to bookmark" : bookmarks.has("question:" + qKey) ? "Remove bookmark" : "Bookmark this question"}
                      onClick={() => { tap(); if (!user || user.is_anonymous) { showSigninToast("Sign in to bookmark questions"); return; } onToggleBookmark?.("question", qKey, "Question"); }}
                    >
                      <span className="qp-social-icon">
                        <svg viewBox="0 0 24 24" fill={bookmarks.has("question:" + qKey) ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
                      </span>
                    </button>
                  </>
                )}
      </>
    );
  }

  function renderSocialStrip() {
    return (
      <div className="qp-social">
        <div className="qp-social-left">{renderQuestionActions()}</div>
      </div>
    );
  }

  // ── Loading attempt count ─────────────────────────────────────────────────
  if (attemptCount === null) {
    return (
      <div className="qp-wrap">
        <style>{globalStyles}{styles}</style>
        <div className="qp-loading">Loading…</div>
      </div>
    );
  }

  // ── Max attempts reached ──────────────────────────────────────────────────
  if (quiz?.max_attempts && attemptCount >= quiz.max_attempts) {
    return (
      <div className="qp-wrap">
        <style>{globalStyles}{styles}</style>
        <div className="qp-topbar">
          <img className="qp-logo" src={logoUrl} alt="IndiYatra" />
          <button className="qp-back" onClick={onBack}><i className="ti ti-arrow-left" /> Back</button>
          <div className="qp-title">{quiz.display_title || quiz.title}</div>
          <div style={{ width: 60 }} />
        </div>
        <div style={{ display:"flex", alignItems:"center", justifyContent:"center", flex:1, padding:"2rem 1rem" }}>
          <div className="qp-score-card" style={{ maxWidth:360 }}>
            <div className="qp-score-emoji">🔒</div>
            <div className="qp-score-title">Max Attempts Reached</div>
            <div className="qp-score-subtitle">
              You've used all {quiz.max_attempts} attempt{quiz.max_attempts !== 1 ? "s" : ""} for this quiz.
            </div>
            <div className="qp-score-actions">
              <button className="qp-score-btn secondary" onClick={onBack}>{backLabel}</button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!quiz || total === 0) {
    return (
      <div className="qp-wrap">
        <style>{globalStyles}{styles}</style>
        <div className="qp-loading">No questions available for this quiz.</div>
      </div>
    );
  }

  // ── Score Screen ──────────────────────────────────────────────────────────
  if ((phase === "score" || phase === "celebrate") && scoreData) {
    const { correct, wrong, skipped, passed } = scoreData;
    const emoji = correct === total ? "🏆" : correct >= total / 2 ? "👍" : "📖";

    return (
      <div className="qp-wrap">
        <style>{globalStyles}{styles}</style>
        <SharePopover open={shareOpen} onClose={() => setShareOpen(false)} title="Share Quiz" subtitle={quiz?.title || ""} text={quizShareText} url={quizShareUrl} contentType="quiz" contentId={quiz?.quiz_id} />
        <div className="qp-topbar">
          <img className="qp-logo" src={logoUrl} alt="IndiYatra" />
          <button className="qp-back" onClick={onBack}>
            <i className="ti ti-arrow-left" /> Back
          </button>
          <div className="qp-title">{quiz.display_title || quiz.title}</div>
          <div style={{ width: 60 }} />
        </div>

        {phase === "celebrate" && (
          <Celebration settings={settings} decision={celebration} quizTitle={quiz.title}
            correct={scoreData.correct} total={total}
            onContinue={() => { setPhase("score"); window.scrollTo(0, 0); onCelebrationEnd?.(); }}
            onLeaderboard={onLeaderboard ? () => { forgetScore(); onCelebrationEnd?.(); onLeaderboard(); } : null}
            onSignIn={onSignIn ? () => { setPhase("score"); onCelebrationEnd?.(); onSignIn(); } : null}
            nextLabel={nextLabel} nextBusy={nextBusy} onNext={onNext ? goNextQuiz : null} onShare={handleShareQuiz} />
        )}
        {seriesScore ? (
          <ScorePage settings={settings} scoreData={{ ...scoreData, total }} questions={questions} average={renderAverage?.(scoreData.totalPoints)}
            onShare={handleShareQuiz} renderNote={renderReviewNote} whatsapp={whatsapp} upNext={seriesScore.upNext}
            guestText={user?.is_anonymous && onSignIn ? seriesScore.guestText : ""} onSignIn={onSignIn}
            nextLabel={nextLabel} nextBusy={nextBusy} onNext={onNext ? goNextQuiz : null}
            live={<LiveQuizButtons quiz={quiz} isAdmin={isAdmin} />}
            onRetake={onRetake && !(quiz.max_attempts && attemptCount >= quiz.max_attempts) ? () => { forgetScore(); onRetake(); } : null}
            onMap={onDashboard ? () => { forgetScore(); onDashboard(); } : null} />
        ) : (
        <div className="qp-score-wrap">
        {signinToast && <div className="signin-toast">{signinToast}</div>}
          <div className="qp-score-card">
            <div className="qp-score-emoji">{emoji}</div>
            <div className="qp-score-title">You have completed the {String(quiz.title || "").replace(/^the\s+/i, "")} Quiz</div>

            {passed !== null && (
              <>
                <div className={`qp-pass-badge ${passed ? "pass" : "fail"}`}>
                  {passed ? "✓ Passed" : "✗ Not Passed"}
                </div>
                <div style={{ fontSize:"0.8125rem", color:"var(--color-text-muted)", marginBottom:16 }}>
                  {Math.round(scoreData.earnedPoints / scoreData.totalPoints * 100)}% scored
                  {quiz.pass_percent ? ` · ${quiz.pass_percent}% to pass` : ""}
                </div>
              </>
            )}
            {quiz.max_attempts && (
              <div style={{ fontSize:"0.8125rem", color:"var(--color-text-muted)", marginBottom:8 }}>
                Attempt {Math.min(attemptCount, quiz.max_attempts)} of {quiz.max_attempts}
              </div>
            )}

            <div className="qp-score-numbers">
              <div className="qp-score-stat">
                <div className="qp-score-stat-num correct">{correct}</div>
                <div className="qp-score-stat-lbl">Correct</div>
              </div>
              <div className="qp-score-stat">
                <div className="qp-score-stat-num wrong">{wrong}</div>
                <div className="qp-score-stat-lbl">Wrong</div>
              </div>
              {skipped > 0 && (
                <div className="qp-score-stat">
                  <div className="qp-score-stat-num skipped">{skipped}</div>
                  <div className="qp-score-stat-lbl">Skipped</div>
                </div>
              )}
              <div className="qp-score-stat">
                <div className="qp-score-stat-num" style={{ color: BLUE }}>{total}</div>
                <div className="qp-score-stat-lbl">Total</div>
              </div>
            </div>

            {renderAverage?.(scoreData.totalPoints)}

            <LiveQuizButtons quiz={quiz} isAdmin={isAdmin} />

            {whatsapp && (whatsapp.drawUrl || whatsapp.groupUrl) && (
              <div className="qp-wa-box">
                {whatsapp.drawUrl && (
                  <>
                    <p className="qp-wa-title">🎁 {whatsapp.text.drawTitle}</p>
                    <p>{whatsapp.text.drawBody}</p>
                    <a className="qp-score-btn qp-wa-btn solid" href={whatsapp.drawUrl} target="_blank" rel="noopener noreferrer">
                      <span className="ti ti-brand-whatsapp" aria-hidden="true" />{whatsapp.text.drawBtn}
                    </a>
                  </>
                )}
                {whatsapp.drawUrl && whatsapp.groupUrl && <hr className="qp-wa-sep" />}
                {whatsapp.groupUrl && (
                  <>
                    <p>{whatsapp.text.groupBody}</p>
                    <a className="qp-score-btn qp-wa-btn outline" href={whatsapp.groupUrl} target="_blank" rel="noopener noreferrer">
                      <span className="ti ti-brand-whatsapp" aria-hidden="true" />{whatsapp.text.groupBtn}
                    </a>
                  </>
                )}
              </div>
            )}

            {/* Social strip on score screen */}
            <div className="qp-social" style={{justifyContent:"center", gap:24, borderTop:"1px solid var(--color-border)", paddingTop:16}}>
              <button
                className={"qp-social-btn" + (likes.has("quiz:" + quiz?.quiz_id) ? " active" : "") + (!user || user.is_anonymous ? " disabled" : "")}
                title={!user || user.is_anonymous ? "Sign in to like" : "Like this quiz"}
                onClick={() => { if (!user || user.is_anonymous) { showSigninToast("Sign in to like quizzes"); return; } onToggleLike?.("quiz", String(quiz?.quiz_id), quiz?.title || "Quiz"); }}
              >
                <span className="qp-social-icon">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill={likes.has("quiz:" + quiz?.quiz_id) ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M20.8 4.6c-1.7-1.6-4.4-1.6-6 .1L12 7.5 9.2 4.7c-1.6-1.7-4.3-1.7-6 0-1.7 1.7-1.7 4.4 0 6.1L12 19l8.8-8.2c1.7-1.7 1.7-4.4 0-6.1z"/></svg>
                </span>
                <span>Like</span>
              </button>
              <button
                className={"qp-social-btn" + (bookmarks.has("quiz:" + quiz?.quiz_id) ? " active" : "") + (!user || user.is_anonymous ? " disabled" : "")}
                title={!user || user.is_anonymous ? "Sign in to bookmark" : "Bookmark this quiz"}
                onClick={() => { if (!user || user.is_anonymous) { showSigninToast("Sign in to bookmark quizzes"); return; } onToggleBookmark?.("quiz", String(quiz?.quiz_id), quiz?.title || "Quiz"); }}
              >
                <span className="qp-social-icon">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill={bookmarks.has("quiz:" + quiz?.quiz_id) ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
                </span>
                <span>Save</span>
              </button>
              <button
                className="qp-social-btn"
                onClick={handleShareQuiz}
                title="Share quiz" aria-label="Share quiz"
              >
                <span className="qp-social-icon">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
                </span>
                <span>Share</span>
              </button>
            </div>

            {user?.is_anonymous && guestNudge && onSignIn && (
              <div className="qp-guest-nudge" role="note">
                <p>{guestNudge}</p>
                <button className="qp-score-btn primary" onClick={onSignIn}>Sign in</button>
              </div>
            )}

            <div className="qp-score-actions">
              {nextLabel && onNext && (
                <button className="qp-score-btn primary" onClick={goNextQuiz} disabled={nextBusy}>{nextLabel}</button>
              )}
              {onRetake && !(quiz.max_attempts && attemptCount >= quiz.max_attempts) && (
                <button className={"qp-score-btn " + (nextLabel && onNext ? "secondary" : "primary")} onClick={() => { forgetScore(); onRetake(); }}>
                  Retake Quiz
                </button>
              )}
              <button className="qp-score-btn secondary" onClick={() => { forgetScore(); onBack(); }}>
                {backLabel}
              </button>
              <button className="qp-score-btn ghost" onClick={() => { forgetScore(); onDashboard(); }}>
                {dashboardLabel}
              </button>
            </div>
          </div>

          {/* Answer review */}
          <div className="qp-review-title">Answer Review</div>
          {questions.map((qItem, i) => {
            const a = scoreData.answersArr[i];
            const isCorrect  = a.is_correct === true;
            const isWrong    = a.is_correct === false;
            const isSkipped  = a.is_correct === null;
            const icon = isCorrect ? "✅" : isWrong ? "❌" : "⏭️";

            return (
              <div className={"qp-review-item " + (isCorrect ? "r-correct" : isWrong ? "r-wrong" : "r-skipped")} key={qItem.question_id || i}>
                <div className="qp-review-header">
                  <div className="qp-review-icon">{icon}</div>
                  <div className="qp-review-q">Q{i + 1}. {qItem.question}</div>
                </div>
                <div className="qp-review-answers">
                  {isSkipped ? (
                    <div className="qp-review-ans-row">
                      <span className="qp-review-ans-label">Status: </span>
                      <span className="qp-review-ans-val skipped">Not answered</span>
                    </div>
                  ) : (
                    <>
                      <div className="qp-review-ans-row">
                        <span className="qp-review-ans-label">Your answer: </span>
                        <span className={`qp-review-ans-val ${isCorrect ? "correct" : "wrong"}`}>{a.chosen_option}</span>
                      </div>
                      {!isCorrect && (
                        <div className="qp-review-ans-row">
                          <span className="qp-review-ans-label">Correct answer: </span>
                          <span className="qp-review-ans-val correct">{a.correct_option}</span>
                        </div>
                      )}
                    </>
                  )}
                </div>
                {renderReviewNote(qItem) && <div className="qp-review-explanation">{renderReviewNote(qItem)}</div>}
              </div>
            );
          })}
        </div>
        )}
      </div>
    );
  }

  // ── Intro card (before question 1 on a fresh start) ─────────────────────────
  if (phase === "intro") {
    const pic = intro?.image || questions[0]?.asset?.file_path || null;
    const onIntroTouchEnd = (e) => {
      const dx = e.changedTouches[0].clientX - (touchStartX.current ?? e.changedTouches[0].clientX);
      const dy = e.changedTouches[0].clientY - (touchStartY.current ?? e.changedTouches[0].clientY);
      touchStartX.current = null; touchStartY.current = null;
      if (dx < -60 && Math.abs(dx) > Math.abs(dy) * 1.5) startQuiz();   // swipe forward = start
    };
    return (
      <div className="qp-wrap">
        <style>{globalStyles}{styles}</style>
        <div className="qp-topbar">
          <img className="qp-logo" src={logoUrl} alt="IndiYatra" />
          <button className="qp-back" onClick={onBack}><i className="ti ti-arrow-left" /> Back</button>
          <div className="qp-title-wrap"><div className="qp-title">{quiz.display_title || quiz.title}</div></div>
          <div style={{ width: 60 }} />
        </div>
        <div className="qp-intro" onTouchStart={onTouchStart} onTouchEnd={onIntroTouchEnd}>
          <h1 className="qp-intro-title">{quiz.display_title || quiz.title}</h1>
          {pic && <div className="qp-intro-pic"><img src={pic} alt="" /></div>}
          <div className={"qp-intro-sheet" + (introText === "open" ? " show" : "")}>
            <button type="button" className="qp-intro-close" aria-label="Close the introduction" onClick={() => setIntroText("closed")}><i className="ti ti-x" aria-hidden="true" /></button>
            {intro?.text && <p className="qp-intro-text fs-body">{intro.text}</p>}
            <p className="qp-intro-meta">{total === 1 ? "1 question" : seriesText(settings, "introQuestions", { n: total })}{isTimed ? ` · ${quiz.question_time_limit}s each` : ""}</p>
            <button type="button" className="qp-sheet-next" onClick={startQuiz}>
              {seriesText(settings, "introStart")} <i className="ti ti-arrow-right" aria-hidden="true" />
            </button>
          </div>
          {/* Phones: the introduction was closed to see the picture — a way back to it, and Start */}
          {introText === "closed" && (
            <div className="qp-intro-bar">
              <button type="button" className="qp-read-note" onClick={() => setIntroText("open")}><i className="ti ti-notes" aria-hidden="true" /> {seriesText(settings, "introRead")}</button>
              <button type="button" className="qp-sheet-next" onClick={startQuiz}>{seriesText(settings, "introStart")} <i className="ti ti-arrow-right" aria-hidden="true" /></button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── Quiz player ───────────────────────────────────────────────────────────
  const qTimePct    = isTimed && quiz.question_time_limit ? (qTimeLeft / quiz.question_time_limit) * 100 : 100;
  const quizTimePct = quizTimeLimit ? (quizTimeLeft / quizTimeLimit) * 100 : 100;
  const isUrgent    = isTimed && qTimeLeft <= 5;

  // Options (and the last question's Finish) — in the card, or in the phone slide-up panel
  const holdActions = noteWait || pending != null;   // see noteWait
  const optionsBlock = q && (
    <div ref={phonePic.optionsRef} className={phonePic.ready ? undefined : "qp-not-ready"}>
      <div className="qp-options">
        {q._options.map((opt, oi) => {
          const cls = getOptionClass(opt);
          return (
            <button
              key={opt.label}
              className={`qp-option fs-body ${cls}`}
              onClick={() => selectOption(opt.label)}
              disabled={isAnswered || (pending != null && pending !== opt.label)}
              aria-busy={pending === opt.label || undefined}
            >
              <span className="qp-option-marker">{OPTION_LABELS[oi]}</span>
              <span className="qp-option-text">{opt.label}</span>
              {cls.includes("correct") && <i className="qp-option-result-icon ti ti-check" />}
              {cls.includes("wrong") && <i className="qp-option-result-icon ti ti-x" />}
            </button>
          );
        })}
      </div>

      {/* Phones (desktop uses the bottom bar): once answered, Next stays here after the note is closed,
          with a way back to the note; on the last question, Finish. */}
      {isAnswered ? (
        <div className={"qp-last-cta qp-after" + (holdActions ? " qp-hold" : "")}>
          {ans?.chosen !== null && (
            <button type="button" className="qp-read-note" onClick={() => { clearTimeout(sheetTimerRef.current); setExplainSheet(true); }}>
              <i className="ti ti-notes" aria-hidden="true" /> Read note
            </button>
          )}
          {current === total - 1
            ? <button type="button" className="qp-inline-finish" onClick={requestFinish}><i className="ti ti-flag-3" aria-hidden="true" /> Finish quiz</button>
            : <button type="button" className="qp-inline-next" onClick={() => { if (navigator.vibrate) navigator.vibrate(8); goNext(); }}>Next question <i className="ti ti-arrow-right" aria-hidden="true" /></button>}
        </div>
      ) : current === total - 1 && (
        <div className={"qp-last-cta" + (holdActions ? " qp-hold" : "")}>
          <button className="qp-inline-finish" onClick={requestFinish}>
            <i className="ti ti-flag-3" /> Finish quiz
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className={"qp-wrap" + (explainSheet ? " qp-sheet-up" : "")}>
      <style>{globalStyles}{styles}</style>

      {/* Top bar */}
      <div className="qp-topbar">
        <img className="qp-logo" src={logoUrl} alt="IndiYatra" />
        <button className="qp-back" onClick={onBack}>
          <i className="ti ti-arrow-left" /> Back
        </button>
        <div className="qp-title-wrap">
          <div className="qp-title">{quiz.display_title || quiz.title}</div>
          <span className="qp-counter">{current + 1}/{total}</span>
        </div>
        <button className="qp-finish" onClick={requestFinish} aria-label="Finish quiz">
          <i className="ti ti-flag-3" /> Finish
        </button>
      </div>

      {/* Quiz-level timer bar */}
      {quizTimeLimit > 0 && (
        <div className="qp-quiz-timer">
          <i className="ti ti-clock" />
          <span>{formatTime(quizTimeLeft)} remaining</span>
          <div className="qp-quiz-timer-bar">
            <div className="qp-quiz-timer-fill" style={{ width: `${quizTimePct}%` }} />
          </div>
        </div>
      )}

      <div
        className="qp-body"
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        {signinToast && <div className="signin-toast">{signinToast}</div>}

        {/* Per-question timer */}
        {isTimed && !isAnswered && (
          <div className="qp-q-timer">
            <i className="ti ti-hourglass" />
            <span>{qTimeLeft}s</span>
            <div className="qp-q-timer-bar">
              <div className={`qp-q-timer-fill${isUrgent ? " urgent" : ""}`} style={{ width: `${qTimePct}%` }} />
            </div>
          </div>
        )}

        {/* Unanswered (timer expired) indicator */}
        {isAnswered && ans?.chosen === null && (
          <div className="qp-unanswered-badge">
            <i className="ti ti-clock-x" /> Time expired — this question was not answered
          </div>
        )}


        {/* Phones: arrows at the screen edges show that you can swipe (and can be tapped) */}
        {!explainSheet && !holdActions && current > 0 && !isTimed && (
          <button type="button" className="qp-edge prev" aria-label="Previous question" onClick={goPrev}><i className="ti ti-chevron-left" /></button>
        )}
        {!explainSheet && !holdActions && current < total - 1 && (
          <button type="button" className={"qp-edge next" + (current === 0 ? " hint" : "")} aria-label="Next question" onClick={goNext}><i className="ti ti-chevron-right" /></button>
        )}

        {/* Two-column layout */}
        <div
          className="qp-main"
          key={current}
          onClick={onCardTap}
          style={{
            ...(dragOffset !== 0 ? { transform: `translateX(${dragOffset}px)` } : {}),
            transition: isDragging ? "none" : "transform 0.3s cubic-bezier(0.25,0.46,0.45,0.94)",
          }}
        >

          {/* Left column: question card + options + inline nav */}
          <div className="qp-card" ref={questionBlockRef}>
            <div className="qp-card-body" ref={questionTextRef}>
              {canEdit && (
                <div className="qp-edit-row">
                  <button className="qp-edit-btn" onClick={openEditPanel} title="Edit this question">
                    <i className="ti ti-pencil" /> Edit
                  </button>
                </div>
              )}
              <div className="qp-question fs-heading">{q.question}</div>
            </div>

            {phonePic.isPhone && q.asset?.file_path && (
              <div
                className={"qp-phone-pic" + (phonePic.tall ? " tall" : "")}
                {...(phonePic.tall ? {
                  role: "button",
                  tabIndex: 0,
                  "aria-label": phonePic.open ? "Hide the options to see the whole picture" : "Show the options",
                  onClick: (e) => { e.stopPropagation(); phonePic.toggle(); },
                  onKeyDown: (e) => { if (e.key === "Enter") phonePic.toggle(); },
                } : {})}
              >
                <img
                  ref={phonePic.imgRef}
                  src={q.asset.file_path}
                  alt={q.asset.alt_text || ""}
                  onLoad={phonePic.measure}
                  onError={phonePic.onError}
                  style={phonePic.maxH ? { maxHeight: phonePic.maxH } : undefined}
                />
              </div>
            )}

            {!phonePic.inPanel && optionsBlock}
          </div>

          {/* Right column: image */}
          {!phonePic.isPhone && (
            <div className="qp-right-col">
              {q.asset?.file_path ? (
                <div className="qp-right-col-img">
                  <img src={q.asset.file_path} alt={q.asset.alt_text || ""} />
                </div>
              ) : (
                <div className="qp-right-col-empty">
                  <i className="ti ti-photo" style={{ fontSize: "2rem" }} />
                </div>
              )}
            </div>
          )}

          {/* Second row (desktop): the explanation under the question and picture, as wide as the
              question column so lines stay readable. Mobile uses the slide-up sheet instead. */}
          {isAnswered && ans?.chosen !== null && (
            <div className="qp-explain-row">
              <div className="qp-explain-section" ref={explainRef}>
                <div className="qp-explain-label">Question Reference and Explanation</div>
                {renderExplainBlocks()}
                {renderSocialStrip()}
              </div>
            </div>
          )}
        </div>

        {/* Phones, tall picture: options slide up over it */}
        {phonePic.inPanel && (
          <div key={"opts-" + current} className={"qp-opts-panel" + (phonePic.open ? " open" : "")} onClick={onCardTap}>
            {optionsBlock}
          </div>
        )}
        {phonePic.inPanel && !phonePic.open && (
          <button key={"show-" + current} type="button" className="qp-show-opts" onClick={phonePic.toggle}>
            Show options
          </button>
        )}

        {/* Explanation sheet — mobile slide-up (matches snippet tap-to-read) */}
        {explainSheet && isAnswered && ans?.chosen !== null && (
          <>
            <div
              className="qp-sheet-overlay"
              onClick={() => setExplainSheet(false)}
            />
            <div
              className="qp-sheet"
              style={{
                ...(sheetDragged ? { animation: "none" } : {}),
                ...(sheetTopPx != null ? { top: sheetTopPx, maxHeight: "none", minHeight: 0 } : {}),
                transform: `translateY(${sheetDragY}px)`,
                transition: sheetDragY ? "none" : "transform 0.25s ease",
              }}
              onTouchStart={e => { e.stopPropagation(); onSheetTouchStart(e); }}
              onTouchMove={e => { e.stopPropagation(); onSheetTouchMove(e); }}
              onTouchEnd={e => { e.stopPropagation(); onSheetTouchEnd(e); }}
              onClick={e => { if (e.target.closest("button, a, input, textarea")) return; setExplainSheet(false); }}
            >
              <div
                className="qp-sheet-grab"
                onTouchStart={e => { e.stopPropagation(); onSheetGrabStart(e); }}
                onTouchMove={e => { e.stopPropagation(); onSheetGrabMove(e); }}
                onTouchEnd={e => { e.stopPropagation(); onSheetGrabEnd(e); }}
              >
                <div className="qp-sheet-handle" />
                <button className="qp-sheet-close" aria-label="Close" onClick={() => setExplainSheet(false)}><i className="ti ti-x" /></button>
                <div className={"qp-sheet-header " + (ans.isCorrect ? "correct" : "wrong")}>
                  <span className="qp-sheet-verdict">
                    {ans.isCorrect
                      ? <><i className="ti ti-circle-check" /> Correct!</>
                      : <><i className="ti ti-circle-x" /> Correct answer: {q.correct_option}</>}
                  </span>
                  <span className="qp-sheet-actions" onTouchStart={e => e.stopPropagation()}>{renderQuestionActions()}</span>
                </div>
              </div>
              <div className="qp-sheet-body" ref={sheetBodyRef}>
                {renderExplainBlocks()}
              </div>
              {/* Always-visible next step: swiping also works, but a button is easier to find */}
              <div className="qp-sheet-foot">
                {current === total - 1
                  ? <button type="button" className="qp-sheet-next finish" onClick={requestFinish}><i className="ti ti-flag-3" aria-hidden="true" /> Finish quiz</button>
                  : <button type="button" className="qp-sheet-next" onClick={() => { if (navigator.vibrate) navigator.vibrate(8); setExplainSheet(false); goNext(); }}>Next question <i className="ti ti-arrow-right" aria-hidden="true" /></button>}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Fixed bottom nav — same pattern as SnippetPlayer */}
      <div className="player-nav desktop-only">
        <button className="pnav-btn pnav-prev" onClick={goPrev} disabled={current === 0 || isTimed}>← Prev</button>
        {current < total - 1
          ? <button className="pnav-btn pnav-center-finish" onClick={requestFinish}><i className="ti ti-flag-3" style={{ fontSize: 13 }} /> Finish</button>
          : <span />}
        {current === total - 1
          ? <button className="pnav-btn pnav-finish" onClick={requestFinish}>Finish ✓</button>
          : <button className="pnav-btn pnav-next" onClick={goNext}>Next →</button>}
      </div>

      {/* Edit panel (admin/creator) */}
      {showEditPanel && canEdit && editRow && (
        <>
          <div className="qp-edit-overlay" onClick={() => setShowEditPanel(false)} />
          <div className="qp-edit-panel">
            <div className="qp-edit-header">
              <div>
                <div className="qp-edit-header-title">Edit Question</div>
                <div className="qp-edit-header-sub">
                  Language: {langName(editRow.row.language)}
                </div>
                {settings?.languageId && editRow.row.language !== settings.languageId && (
                  <div className="qp-edit-msg err" role="alert">
                    There is no {langName(settings.languageId)} version of this question yet. You are changing the {langName(editRow.row.language)} one.
                  </div>
                )}
              </div>
              <button className="qp-edit-close" onClick={() => setShowEditPanel(false)}>✕</button>
            </div>

            <div className="qp-edit-body">
              {/* Question fields — always shown */}
              <div className="qp-edit-section-label">Quiz Question</div>
              {[
                { key: "question",       label: "Question",        rows: 3 },
                { key: "correct_option", label: "Correct Option ✓", rows: 2, green: true },
                { key: "wrong_option_1", label: "Wrong Option 1",  rows: 2 },
                { key: "wrong_option_2", label: "Wrong Option 2",  rows: 2 },
                { key: "wrong_option_3", label: "Wrong Option 3",  rows: 2 },
              ].map(({ key, label, rows, green }) => (
                <div className="qp-edit-field" key={key}>
                  <label style={green ? { color: "var(--color-secondary)" } : undefined}>{label}</label>
                  <textarea
                    rows={rows}
                    value={editDraft[key] || ""}
                    onChange={e => setEditDraft(prev => ({ ...prev, [key]: e.target.value }))}
                  />
                </div>
              ))}

              {/* Snippet translation fields — Type 1 or Type 2 with explanation */}
              <hr className="qp-edit-divider" />
              <div className="qp-edit-section-label">
                {editRow.row.question_type === "snippet" ? "Snippet Content" : "Explanation & Context"}
              </div>
              {[
                ...(editRow.row.question_type === "snippet" ? [
                  { key: "hook",             label: "Hook (headline)",     rows: 2 },
                ] : []),
                { key: "explanation",      label: "Explanation",         rows: 5 },
                { key: "key_term",         label: "Key Term",            rows: 1 },
                { key: "key_term_meaning", label: "Key Term Meaning",    rows: 2 },
                { key: "life_connection",  label: "Life Connection",     rows: 3 },
                ...(editRow.row.question_type === "snippet" ? [
                  { key: "quiz_recap",     label: "Refresher Questions", rows: 2 },
                ] : []),
                { key: "source_citation",  label: "Source / Citation",   rows: 1 },
              ].map(({ key, label, rows }) => (
                <div className="qp-edit-field" key={key}>
                  <label>{label}</label>
                  <textarea
                    rows={rows}
                    value={editDraft[key] || ""}
                    onChange={e => setEditDraft(prev => ({ ...prev, [key]: e.target.value }))}
                  />
                </div>
              ))}
            </div>

            <div className="qp-edit-footer">
              {editMsg && (
                <span className={"qp-edit-msg " + (editMsg === "Saved!" ? "ok" : "err")}>{editMsg}</span>
              )}
              <button className="qp-edit-cancel-btn" onClick={() => setShowEditPanel(false)}>Cancel</button>
              <button className="qp-edit-save-btn" onClick={saveEdit} disabled={editSaving}>
                {editSaving ? "Saving…" : "Save Changes"}
              </button>
            </div>
          </div>
        </>
      )}

      <SharePopover open={shareOpen} onClose={() => setShareOpen(false)} title="Share Quiz" subtitle={quiz?.title || ""} text={quizShareText} url={quizShareUrl} contentType="quiz" contentId={quiz?.quiz_id} />

      {/* Finish confirmation overlay */}
      {phase === "confirm_finish" && (() => {
        const unanswered = questions.reduce((n, _, i) => n + (answers.has(i) ? 0 : 1), 0);
        return (
          <div className="qp-overlay" onClick={() => setPhase("quiz")}>
            <div className="qp-confirm-card" role="dialog" aria-modal="true" aria-labelledby="qp-confirm-h" onClick={e => e.stopPropagation()}>
              <button className="qp-confirm-x" aria-label="Close" onClick={() => setPhase("quiz")}><i className="ti ti-x" /></button>
              <div className="qp-confirm-icon" aria-hidden="true"><LineIcon name="flag" size={52} weight={1.1} /></div>
              <h2 id="qp-confirm-h" className="qp-confirm-title">Finish the quiz?</h2>
              <p className="qp-confirm-body">
                You have {unanswered} unanswered question{unanswered === 1 ? "" : "s"}. They won't count towards your score.
              </p>
              <button className="qp-confirm-btn secondary" onClick={() => setPhase("quiz")}>Go back and answer</button>
              <button className="qp-confirm-btn primary" onClick={finishQuiz}>Show my score</button>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
