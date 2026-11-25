# One-course pilot — setup

The pilot is the same app with one setting: `VITE_PILOT_COURSE_ID`. When it is set, the app shows only
that course, as four tabs (Today, Journey, Explore, Me) plus a Welcome screen for first-time visitors.
When it is not set, the full app runs exactly as before.

Decisions this follows (25 Nov 2026): lessons open on the same dates for everyone; one flat list of days;
a missed day can be caught up and catching up keeps the streak; the India map counts quiz questions
**answered** (right or wrong; a skip or time-out does not count) out of all the questions in the course's
lesson quizzes, including days not open yet.

## 1. Database (Supabase SQL editor)

1. Run `supabase/migrations/20261125000100_pilot_course.sql`.
2. Run `supabase/tests/pilot_course_tests.sql`. Every line must say PASS (the report arrives as an
   intentional ERROR, which also undoes the test data).
3. Switch the course's map to quiz questions:
   ```sql
   UPDATE courses SET map_progress_basis = 'quiz_questions' WHERE course_id = '<course uuid>';
   ```
4. Give the 18 lessons their opening dates — day 1 on the start date, one day apart, at 06:00 India time.
   Course order is module sort order, then lesson sort order, then lesson number.
   ```sql
   SELECT * FROM schedule_course_daily('<course uuid>', DATE '2026-12-01', TIME '06:00', 'Asia/Kolkata');
   ```
   The result lists day, lesson and opening time — check it. Run it again with another date to move the
   whole schedule. A lesson with no date (`release_at` NULL) is open now.
5. Titles and descriptions in other languages (snippet text and quiz questions are already translated):
   ```sql
   INSERT INTO lesson_translations (lesson_id, language_id, lesson_name, lesson_description)
   VALUES ('<lesson uuid>', 'LANG_01', '…', '…')
   ON CONFLICT (lesson_id, language_id) DO UPDATE SET lesson_name = EXCLUDED.lesson_name, lesson_description = EXCLUDED.lesson_description;
   -- same for course_translations (course_id, language_id, course_name, description)
   ```
   A missing translation shows the lesson's own title.
6. Make sure every quiz question exists in every pilot language, or learners in that language can't reach 100%.

Rollback: `supabase/rollback/20261125000100_pilot_course_rollback.sql` (loses the dates and translations).

### What the server enforces
- A quiz answer or a lesson completion for a day that has not opened is refused (editorial staff excepted).
- Each question counts once per learner, whichever attempt answered it; a quiz that draws a subset from a
  larger pool counts at its pool size, so retakes can't pass 100%.
- Not enforced: the text of an unopened lesson can still be read through the API by someone who goes
  looking. The app never shows it.

## 2. App

Add to `.env.local` (or the host's build settings) next to the Supabase keys:
```
VITE_PILOT_COURSE_ID=<course uuid>
```
Build and deploy as usual (`npm run build`). The pilot is a separate deployment from the full app.

## 3. Interface text in other languages

Buttons and labels are in `src/pilot/strings.js`. English is complete. Add a block per language, keyed by
the `language_code` in the `languages` table, for example `hi: { tabToday: "आज", … }`. Keys left out show
in English.

## What each screen uses

| Screen | Data | Reuses |
|---|---|---|
| Welcome | `get_course_schedule` (works signed out) | language list, AuthModal |
| Today | `get_course_schedule`, `get_map_state` | SnippetPlayer, QuizPlayer |
| Journey | `get_course_schedule` | — |
| Explore | open days' snippets (`lesson_snippet_mapping`, `snippet_translations`, `snippet_core`, `snippet_likes`) | SnippetPlayer (playlist for Surprise me) |
| Me | `course_quiz_progress`, `lesson_completions`, `get_map_state`, `get_map_card` | DashboardMap, Likes, Bookmarks, Settings pages |

After a quiz is submitted the map pops up if it reached a new 5% step (`MilestoneModal`, this course only).
