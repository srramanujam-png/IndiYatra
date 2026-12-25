// src/series/strings.js — interface text for the series screens.
//
// Lesson titles, snippet text and quiz questions come translated from the database. This file holds
// only the words around them (buttons, labels). English is complete; add a block per language, keyed
// by languages.language_code (the code the language menu stores in settings.languageCode). A missing
// key falls back to English, so a partly translated block is safe to ship.
//
//   t(settings, "startDay", { n: 1 })  →  "Start day 1"

import { formatCountdown } from "./schedule";

const en = {
  // tabs
  tabToday: "Today",
  tabJourney: "Journey",
  tabExplore: "Explore",
  tabMe: "Me",
  tabBook: "Book",
  tabAbout: "About",

  // about (the page text itself comes from site_settings 'pilot_about'; this draft shows until that is filled in)
  aboutTitle: "About this series",
  aboutDraft: `## The Mahabharata Quiz Series
Eighteen short quizzes, one a day for eighteen days, that walk through the Mahabharata. Each question comes with a crisp explanation, so you learn something whether your answer is right or wrong.

## How it works
- A new quiz opens every morning. Find it on Today.
- Missed a day? Every opened quiz stays in Journey, so you can catch up.
- Sign in to keep your progress on any device and watch your map of India fill up on Me.

## Sources
The questions and explanations draw on standard editions and translations of the Mahabharata. The source for each question is shown under its explanation.

## Disclaimer
The Mahabharata exists in many versions and retellings, and details differ between them. Where versions disagree, we follow the sources noted with each question.

## Further reading
More quizzes and learning paths: https://indiyatra.in`,

  // Book tab: shows the "The book" part of the About text; this copy shows only while that part can't be found
  bookTitle: "The Essential Mahabharata for the Young",
  bookDraft: `## The book
The quizzes are based on The Essential Mahabharata for the Young by Arjun Bharadwaj and Hari Ravikumar, published by Praharsha Publications. The paintings are by MTV Acharya.
[![The Essential Mahabharata for the Young: book cover](https://pics.indiyatra.in/q01-04.jpg)](https://wa.me/917483128082?text=I%20would%20like%20to%20buy%20The%20Essential%20Mahabharata%20for%20the%20Young)
[Buy the book on WhatsApp](https://wa.me/917483128082?text=I%20would%20like%20to%20buy%20The%20Essential%20Mahabharata%20for%20the%20Young)`,

  // welcome
  chooseLanguage: "Choose your language",
  courseFacts: "{days} days · {snippets} snippets a day · about {minutes} min",
  courseFactsQuiz: "{days} daily quizzes · one opens each day",
  quizOnlyDay: "Quiz",
  startDay: "Start day {n}",
  noSignupNeeded: "No sign-up needed to try",
  haveAccount: "I already have an account",
  whatYoullLearn: "What you'll learn",
  moreDays: "… {n} more, one a day",

  // intro (four screens)
  obSkip: "Skip",
  obNext: "Next",
  obBack: "Back",
  obScreenOf: "Screen {i} of {n}",
  obPictureAlt: "Cover of The Essential Mahabharata for the Young: Krishna with the five Pandavas and Draupadi",
  obSeriesTitle: "The Mahabharata in {n} quizzes",
  obSeriesBody: "Daily quizzes for {n} days, starting this Gita Jayanti (Dec 20, 2026)",
  obPoint1: "Interesting questions",
  obPoint2: "A crisp story for each question",
  obPoint3: "Your personal dashboard",
  obQuizTitle: "How a quiz works",
  obQuizStep1: "Pick an answer.",
  obQuizStep2: "A note pops up with the explanation.",
  obQuizStep3: "Swipe from right to left for the next question.",
  obDailyTitle: "Your daily quiz and progress",
  obToday: "The latest quiz.",
  obJourney: "All the quizzes at a glance. Catch up with the ones you have missed.",
  obMe: "Watch how your progress greens up your Bharat map.",
  obAbout: "All about the Quiz Series, the sources and further reading.",
  obStartTitle: "Get started",
  obSignInWhy: "Sign in to track your progress, grow your Bharat map green and add yourself to the leaders' list. You can also see all the quizzes as a guest.",
  obWhatsappGroup: "Join WhatsApp Group",
  obWhatsappChannel: "Follow our WhatsApp Channel",
  obReminders: "Get daily reminders at 6 AM",
  // WhatsApp: header and footer icon, and the box on the quiz's score screen
  waJoinGroup: "Join our WhatsApp group",
  waScoreGroup: "Get the daily quiz link on WhatsApp every morning at 6 AM.",
  luckyDrawTitle: "Lucky draw: a book every day",
  luckyDrawBody: "Win a copy of The Essential Mahabharata for the Young. Send us a WhatsApp message to enter.",
  luckyDrawBtn: "Enter the lucky draw",
  luckyDrawMsg: "Join the Lucky draw for daily book gift, Essential Mahabharata for the Young",
  obFirstOpens: "The first quiz opens on {date}",
  obPlayGuest: "Play as guest",
  obLookAround: "Take a look around",
  obGoToday: "Go to today's quiz",
  gratitudeTitle: "Gratitude",
  gratitudeText: `We thank Arjun Bharadwaj ji for permission to use his book contents, pictures and quizzes from his Mahabharata course, as well as for reviewing the quiz drafts.

Arjun Bharadwaj ji and Arathi Bhagini of Vibhu Academy (https://vibhuacademy.com/) nurtured and encouraged IndiYatra quizzes. We are forever grateful to them.`,
  howItWorks: "How it works",
  aboutSeries: "About the Quiz Series",
  teamTitle: "Team Mahabharata",
  teamIntro: "The IndiYatra team behind the Mahabharata quiz series, in creating, validating and translating the content. In alphabetical order.",
  // the example is the series' own question 2.7 (question_key 1821)
  demoQuestion: "What led to Amba's sense of betrayal by Bhishma?",
  demoOptionA: "He cursed her",
  demoOptionB: "He abandoned her",
  demoOptionC: "He got only her sisters married",
  demoOptionD: "He separated her from her sisters",
  demoRight: "Correct!",
  demoWrong: "Correct answer: {answer}",
  demoNote: `Quick Read: Amba’s lover Shalva abandoned her because Bhishma had abducted her, and Bhishma also refused to marry her.

Note:
Amba was in love with a king named Shalva, and the two had an understanding. Amba fully intended to garland him in the swayamvara and choose him as her husband. Shalva pursued Bhishma when he abducted her but lost.

When Amba told Bhishma about Shalva, he set her free to do as she pleased. However, Shalva was no longer ready to marry Amba, since she had been kidnapped by another man, Bhishma.

Thus, Amba was left alone and helpless. She begged Bhishma to marry her himself, but he refused, citing his lifelong oath.

Picture Credit: MTV Acharya, The Essential Mahabharata for the Young, Praharsha Publications`,
  opensOn: "Opens {date}",
  open: "Open",
  courseStartsOn: "The course starts on {date}",

  // today: promo video for new learners, and the Day 1 entry for first-timers who arrive after day 1
  promoSub: "One quiz a day for {n} days",
  promoBook: "Based on the book The Essential Mahabharata for the Young by Arjun Bharadwaj and Hari Ravikumar, with paintings by MTV Acharya.",
  promoBody: "Short questions, crisp explanations, and a map of Bharat that grows greener with every question you try. Lucky participants win a copy of the book.",
  promoVideoLabel: "Promo video for the Mahabharata Quiz Series",
  newHere: "New here? Start from the beginning",
  newHereBody: "Day 1 · {name}",
  startDay1: "Start with Day 1",

  // today
  dayOf: "Day {n} of {total}",
  dayShort: "Day {n}",
  streakDays: "{n}-day streak",
  snippetOf: "Snippet {i} of {n}",
  snippetsCount: "{n} snippets",
  startReading: "Start reading",
  continueReading: "Continue reading",
  takeQuiz: "Take today's quiz",
  quizAfterLesson: "Opens after the last snippet",
  quizDone: "Quiz done · {score}/{max}",
  doneForToday: "Done for today",
  doneForTodayBody: "Well done. Come back tomorrow for the next lesson.",
  doneForTodayQuiz: "Well done. Come back tomorrow for the next quiz.",
  retakeQuiz: "Retake quiz",
  readAgain: "Read again",
  catchUp: "Catch up",
  catchUpBody: "Still open. Catching up keeps your streak going.",
  seeAllDays: "See all {n} days to catch up",
  tomorrow: "Coming next",
  unlocksIn: "Day {n} opens in {time}",
  lastDayDone: "That was the last day of the course.",
  courseComplete: "Course complete",
  courseCompleteBody: "You finished all {n} days. Your map shows everything you unveiled.",
  signInToKeep: "Sign in to take the quiz and keep your streak",
  guestNudge: "You're playing as a guest, so your progress stays on this phone. Sign in to keep it on any device.",
  signIn: "Sign in",
  yourMap: "Your map",
  mapPercent: "{p}% of the map unveiled",
  noCourse: "This course isn't available right now.",
  loading: "Loading…",
  retry: "Try again",
  couldNotLoad: "Can't connect right now. Please try again.",
  couldNotLoadHelp: "If this keeps happening, turn off any VPN or ad blocker, or switch between Wi-Fi and mobile data.",

  // journey
  daysDone: "{n} of {total} days done",
  quizzesDone: "{n} of {total} quizzes done",
  pctRight: "{p}% right",
  untriedLeft: "{n} questions to try",
  quizNo: "Quiz {n}",
  opensAt: "Opens {date}, {time}",
  notOpenTitle: "Not open yet",
  notOpenBody: "Quiz {n} opens on {date} at {time}. Come back then!",
  ok: "OK",
  stateDone: "Done",
  stateToday: "Today",
  stateMissed: "Catch up",
  stateLocked: "Opens {date}",
  statePreview: "Preview",
  quizScore: "Quiz {score}/{max}",
  playedCount: "{n} played",
  averageScore: "Average {avg}/{max}",
  averageScoreLong: "Average score of all players: {avg} / {max}",

  // after a quiz (Celebration.jsx). Verse lines: \n starts a new line.
  celebrateQuizDone: "Quiz complete · {title}",
  celebrateScored: "You scored",
  celebrateBoardEyebrow: "Leaderboard",
  celebrateTop: "You're #1 in {course}",
  celebrateMovedUp: "You moved up to #{rank}",
  celebrateJoined: "You're on the leaderboard at #{rank}",
  celebrateSeeAnswers: "See my answers",
  celebrateSeeBoard: "See the leaderboard",
  celebrateGuestNote: "Playing as a guest: this score is saved only in this browser.",
  celebrateShare: "Share",
  celebrateNext: "Next: Quiz {n} · {name}",
  celebrateGuestKeep: "Sign in and keep my score",
  celebrateSkip: "Skip",
  // a series badge just earned (BadgeAward.jsx); the same line shows when an earned badge is tapped on the Me map
  quizLoadFailed: "Couldn't open the quiz. Please check your connection and try again.",
  signInFailed: "Sign-in didn't finish. Please try again.",
  guestScoresMoved: "The quizzes you played as a guest are now in your account.",
  opening: "Opening…",
  badgeEarned: "Badge earned",
  badgeKeepGoing: "Keep going",
  badgeSeeMine: "See my badges",
  badgeText_BADGE_P02: "Your first quiz is done. Like Gargi, who never stopped asking, keep your questions coming.",
  badgeText_BADGE_S02: "Three in a row! Nachiketa waited three days at Yama's door for his answers. You've shown the same patience.",
  badgeText_BADGE_P05: "Every quiz so far, done. Like Dhruva, the Pole Star, you've held steady.",
  verseFinishDeva: "कर्मण्येवाधिकारस्ते\nमा फलेषु कदाचन ।",
  verseFinishIast: "karmaṇy evādhikāras te mā phaleṣu kadācana",
  verseFinishMeaning: "Your right is to the action alone, never to its fruits.",
  verseFinishRef: "Bhagavad Gita 2.47",
  verseBoardDeva: "यत्र योगेश्वरः कृष्णो यत्र पार्थो धनुर्धरः ।\nतत्र श्रीर्विजयो भूतिर्ध्रुवा नीतिर्मतिर्मम ॥",
  verseBoardIast: "yatra yogeśvaraḥ kṛṣṇo yatra pārtho dhanur-dharaḥ, tatra śrīr vijayo bhūtir dhruvā nītir matir mama",
  verseBoardMeaning: "Where there is Krishna and where there is Arjuna, there are fortune, victory, wellbeing and sound judgement.",
  verseBoardRef: "Bhagavad Gita 18.78",
  quiz: "Quiz",
  notOpenYet: "This day opens {date}",

  // score and answers page (ScorePage.jsx)
  scoreSignIn: "Sign in to keep this score",
  scoreDrawTitle: "Join Lucky Draw for the Book",
  scoreDrawBody: "Send us a WhatsApp message",
  scoreDrawBtn: "Enter",
  scoreHint: "Tap any question to read its story",
  scoreAgain: "{n} answers to look at again",
  scoreAgainOne: "1 answer to look at again",
  scoreRight: "{n} you got right",
  scoreAllRight: "All {n} right!",
  scoreNote: "Note",
  scoreReadAll: "Read the full note",
  scoreYours: "Your answer:",
  scoreCorrect: "Correct answer:",
  scoreNotAnswered: "Not answered",
  score_right: "Right",
  score_wrong: "Wrong",
  score_skipped: "Not answered",
  scoreUpToDate: "You're up to date! Quiz {n} opens {date}, {time}",
  scoreGetLink: "Get the link on WhatsApp",

  // explore
  searchPlaceholder: "Search stories in this course",
  noResults: "No stories match “{q}” yet. More open every day.",
  shelfNewest: "Newest: day {n}",
  shelfMostLiked: "Most liked in this course",
  shelfYourLikes: "Your likes",
  shelfYourBookmarks: "Your bookmarks",
  surpriseMe: "Surprise me",
  surpriseBody: "A random mix from the days that are open",
  exploreEmpty: "Stories appear here as the days open.",

  // me
  meTitle: "Your progress",
  meHeadline: "Your Bharat grows greener with every question you try",
  statQuizzesTaken: "Quizzes taken",
  statQuestionsTried: "Questions tried",
  statRight: "Answers right",
  statRank: "Leaderboard",
  leaderboard: "Leaderboard",
  leaderboardBody: "Ranked by questions answered right the first time. On the same score, whoever got there first is higher.",
  leaderboardYou: "You: #{rank} of {total}",
  leaderboardStaff: "You would be #{rank}, with {total} players on the board. Only you can see this: the team is not on the public list.",
  leaderboardGuest: "Sign in to appear on the leaderboard.",
  leaderboardEmpty: "No one on the board yet. Answer a question to be the first!",
  correctN: "{n} right",
  you: "You",
  untriedTitle: "Quizzes waiting for you",
  statDays: "Days done",
  statStreak: "Streak",
  statQuestions: "Questions answered",
  statDharma: "Dharma seeds",
  likes: "Likes",
  bookmarks: "Bookmarks",
  settings: "Settings",
  signInForMap: "Sign in to grow your India map",
  signInForMapBody: "Your map fills in as you answer the daily quiz questions.",
  // pop-up for guests who have finished two or more quizzes (MapInvite.jsx)
  inviteEyebrow: "{n} quizzes done",
  inviteTitle: "Your map of Bharat is ready!",
  inviteBody: "Every question you try turns a little more of it green. Sign in to see your own map and join the leaderboard. The quizzes you have played come with you.",
  inviteSignIn: "Sign in to see my map",
  inviteLater: "Not now",

  // before "Leave Guest Session" (LeaveGuest.jsx)
  leaveGuestTitle: "Leave and lose your scores?",
  leaveGuestBody: "Your guest quiz scores and map progress can't be brought back after you leave. Sign in to keep them.",
  leaveGuestSignIn: "Sign in and keep my scores",
  leaveGuestStay: "Stay as guest",
  leaveGuestLeave: "Leave anyway",

  // countdowns
  lessThanMinute: "less than a minute",
  minutes: "{m} min",
  hoursMinutes: "{h} h {m} min",
  days: "{n} days",

  // quiz introduction screen
  introStart: "Start quiz",
  introRead: "Read intro",
  introQuestions: "{n} questions",

  // player / quiz return buttons
  backToToday: "Back to Today",
  backToJourney: "Back to Journey",
  backToMe: "Back to Me",
  backToExplore: "Back to Explore",
  seeMyMap: "See my map",
};

// Add translations here, keyed by languages.language_code (three letters: ben, hin, kan…) — keys left out fall
// back to English. So far only the quiz introduction screen (23 Dec; not yet read by the translators).
export const STRINGS = {
  en,
  ben: { introStart: "ক্যুইজ শুরু করুন", introRead: "ভূমিকা পড়ুন", introQuestions: "{n}টি প্রশ্ন" },
  hin: { introStart: "क्विज़ शुरू करें", introRead: "परिचय पढ़ें", introQuestions: "{n} प्रश्न" },
  kan: { introStart: "ರಸಪ್ರಶ್ನೆ ಪ್ರಾರಂಭಿಸಿ", introRead: "ಪರಿಚಯ ಓದಿ", introQuestions: "{n} ಪ್ರಶ್ನೆಗಳು" },
  mar: { introStart: "क्विझ सुरू करा", introRead: "प्रस्तावना वाचा", introQuestions: "{n} प्रश्न" },
  san: { introStart: "प्रश्नोत्तरी आरभ्यताम्", introRead: "परिचयः पठ्यताम्", introQuestions: "{n} प्रश्नाः" },
  tam: { introStart: "வினாடி வினாவைத் தொடங்கு", introRead: "அறிமுகத்தைப் படி", introQuestions: "{n} கேள்விகள்" },
};

export function t(settings, key, vars) {
  const code = (settings?.languageCode || "en").toLowerCase();
  const s = STRINGS[code]?.[key] ?? en[key] ?? key;
  return vars ? s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`)) : s;
}

/** Locale for dates: the learner's language, Indian region, falling back to English (India). */
export function localeFor(settings) {
  const code = (settings?.languageCode || "en").toLowerCase();
  try { return Intl.DateTimeFormat.supportedLocalesOf([`${code}-IN`]).length ? `${code}-IN` : "en-IN"; } catch { return "en-IN"; }
}

export function formatDay(iso, settings) {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleDateString(localeFor(settings), { weekday: "short", day: "numeric", month: "short" });
}

export function formatTime(iso, settings) {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString(localeFor(settings), { hour: "numeric", minute: "2-digit" });
}

/** "Day 8 opens in 14 h 5 min" — the time part, in the learner's language. */
export function countdownText(targetIso, now, settings) {
  if (!targetIso) return "";
  const c = formatCountdown(Date.parse(targetIso), now);
  return t(settings, c.key, c.vars);
}
