# IndiYatra Live (live.indiyatra.in) — IYMenti phase 1

Mentimeter-style live games on the existing IndiYatra quizzes. A separate small React app that uses the
**same Supabase project** as the main site. Design: the "IYMenti design document" in the IYMenti Claude project.

## What's in phase 1

- **Host live** (admins and listed hosts): any quiz, up to 10,000 players, every setting, four presets.
- **Play with friends** (any signed-in learner): open quizzes only, up to 20 players, quick settings, 1 game at a time,
  10 a day, closes after 2 hours or 15 idle minutes, paused while a big admin game is running.
- Big screen: QR code + 6-digit code, lobby, get-ready countdown, timer, live answer counts, reveal with explanation,
  leaderboard, podium, CSV export, keyboard shortcuts, phone remote.
- Players: code + nickname, no account; a reload rejoins the same seat.
- Security: questions are snapshotted per game; the correct option reaches phones only after the reveal; scores are
  computed in the database; players carry a secret per seat; friend-game limits are enforced in the database.

Not yet (phase 2/3): presets saved to the account, launch links, scheduled games, teams, festival themes,
choosing the question language in the Launch sheet (questions are English, falling back as the main app does),
Hindi screens, polls and word clouds.

## QuizHosts and Google Sheet quizzes

- A **QuizHost** is someone an admin has switched on in **QuizHosts** (top right of live.indiyatra.in/#/host, admins only).
- QuizHosts see **My quizzes → Import from Google Sheet**. Template: `public/iymenti-quiz-template.csv`
  (Question · Correct answer · Wrong answer 1–3 · Picture link · Explanation). The sheet, and any Google Drive
  pictures, must be shared as "Anyone with the link".
- Reading the sheet and fetching pictures happens in the Cloudflare functions `functions/api/sheet.js` and
  `functions/api/image.js` (they only work for signed-in QuizHosts). Pictures are shrunk to 1600 px and copied into
  the public Supabase storage bucket `live-quiz-images`, in a folder per QuizHost.
- Imported quizzes are kept separately from IndiYatra's quizzes (`live_custom_quizzes`). Only their QuizHost (and
  admins) can host them, from a link like `#/launch/c-<id>`. Admins can disable or delete any imported quiz.
- QuizHosts can host IndiYatra quizzes only once they are published and their day has opened (admins: any quiz).
- Limits (in `live_config`): 100 questions per quiz, 50 quizzes per QuizHost.

## Results on participants' screens (online and remote games)

- Launch sheet setting **Show results on participants' screens** (off by default; Quick and All settings, friends games too).
- After each reveal, every participant sees how everyone answered: a bar, percentage and count per option, with the
  correct answer and their own pick marked. Nothing is sent to phones while a question is open.
- The host can switch it during a game with **Phone results** on the big screen or the phone remote.
- Totals are counted once per question, at the reveal (`live_session_questions.counts`).

## Quiz after quiz

- On the winners screen the host presses **Start another quiz** and picks one. Everyone still on the page moves into
  its lobby by themselves (`live_follow`), with the same nickname and the same join code.
- Each quiz starts at zero, with its own leaderboard, winners and CSV. **Finish and show overall winners** adds up all
  the quizzes (`live_overall`) for the big screen, every phone and the overall CSV.
- Someone who taps Leave and joins again counts as a new person.

## Big screen layout

- Everything fits the height of the window: `lib/useFit.js` enlarges or shrinks text and spacing to fill it, also after zooming.
- Picture questions: the question runs across the screen, answers on the left, picture on the right.
- Game buttons are at the bottom; room and screen buttons slide in over the screen from the
  left edge (mouse to the edge, or tap the "More" tab).

## Host presses

- The main button says what it does next: Start · Stop and Show · Show leaderboard · Next question · Show winners.
- It pauses for 2 seconds after every screen change and is off during "Get ready". The database also ignores a press
  meant for a screen that has already moved on (`expect` in `live_host_action`), e.g. big screen and remote together.

## Participant screens

- Answers are shuffled on each phone (`lib/shuffle.js`), so every participant has their own order; a reload keeps it.
- The question screen shrinks text and spacing just enough to avoid scrolling (`lib/useFit.js`).

## Set up (once)

1. **Database.** In the Supabase SQL Editor run `supabase/migrations/20261224000100_live_quiz.sql`, then
   `supabase/tests/live_quiz_checks.sql` — every row must say PASS. Then run
   `supabase/migrations/20261224000200_live_sheet_quizzes.sql` and `supabase/tests/live_sheet_quizzes_checks.sql`. Then run
   `supabase/migrations/20261224000300_live_phone_results.sql` and `supabase/tests/live_phone_results_checks.sql`. Then run
   `supabase/migrations/20261224000400_live_next_quiz.sql` and `supabase/tests/live_next_quiz_checks.sql`. Then run
   `supabase/migrations/20261224000500_live_close_all.sql` and `supabase/tests/live_close_all_checks.sql`,
   `supabase/migrations/20261224000600_live_host_released_only.sql` and `supabase/tests/live_host_released_only_checks.sql`. Then re-run `supabase/tests/rls_policy_tests.sql`
   as usual. Rollback: `supabase/rollback/20261224000100_live_quiz_rollback.sql`.
2. **Sign-in redirect.** Supabase → Authentication → URL Configuration → Redirect URLs: add
   `https://live.indiyatra.in/**` (and `http://localhost:5173/**` for local testing).
3. **Realtime.** Nothing to do: the app uses public Broadcast channels, on by default. If Realtime is ever
   switched off the game still works, a little slower (screens fall back to polling).
4. **Hosting (Cloudflare Pages).** New project from this repo → Root directory `live` → Build command
   `npm run build` → Output `dist` → Environment variables `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
   (same values as the main site) and `VITE_MAIN_SITE_URL=https://path.indiyatra.in` → Custom domain
   `live.indiyatra.in`. (A second Vercel project with Root directory `live` works the same way.)
5. **Main site.** Deploy the main app as usual; the quiz score screen now shows "Play this quiz live".
   Optional: `VITE_LIVE_URL` if the live site lives somewhere other than https://live.indiyatra.in.

## Run locally

```
cd live
cp .env.example .env      # fill in the Supabase URL and anon key
npm install
npm run dev               # http://localhost:5173
```

## Close all live quizzes

On the host page, **Close all my live quizzes** ends every quiz you still have open. Admins also see how many are open
across all hosts and can close those too. Players go to the final results and results are kept.

## Day to day (SQL Editor)

- Make someone a QuizHost: the **QuizHosts** page on live.indiyatra.in (admins only).
- Friends games on/off: `update live_config set friends_mode = 'off';` (`'signed_in'` = on, `'admins'` = admins only).
- Monthly clean-up of old players and answers (summaries stay): `select live_cleanup();`
- Big event over 500 players: lift the Supabase spend cap the day before, restore it after.

## Routes

`#/` join · `#/play` player · `#/signin` · `#/host` quiz picker, My quizzes and games · `#/launch/<quiz id>?mode=admin|friends` · `#/launch/c-<id>` an imported quiz · `#/import` and `#/import/<id>` Google Sheet import · `#/hosts` QuizHosts (admins)
· `#/present/<game id>` big screen · `#/remote/<game id>` phone remote.

Big-screen keys: Space/→ next · ← back · R reveal · L leaderboard · P pause · + add 10 s · S skip · E explanation ·
J join info · K lock · M sound · F full screen · Esc end.
