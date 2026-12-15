-- 20261215000100_series_badges_fix.sql  (15 Dec 2026, audit item M2)
-- Problem: the series badges (Gargi · Curiosity, Nachiketa · Persistence, Dhruva · Endurance) were never
-- awarded. The trigger from 20261211000300_series_badges.sql looked for courses with map_progress_basis = 'quiz',
-- but that column only allows 'dharma' or 'quiz_questions', and the Mahabharata series is 'quiz_questions'.
-- Fix: the trigger and the catch-up now look for 'quiz_questions'. The badge rules themselves
-- (check_series_badges) are unchanged. Safe to re-run.
-- Note: the catch-up at the end also awards badges for TRIAL attempts. clear_series_results.sql (Sat 19 Dec)
-- removes them again, so run this file BEFORE that one.
-- Rollback: re-run 20261211000300_series_badges.sql (puts back the old, never-matching rule).

CREATE OR REPLACE FUNCTION public.fn_series_quiz_badges() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_course uuid;
BEGIN
  SELECT m.course_id INTO v_course
  FROM quiz_sets qs JOIN lessons l ON l.lesson_id = qs.lesson_id JOIN modules m ON m.module_id = l.module_id
  JOIN courses c ON c.course_id = m.course_id
  WHERE qs.quiz_id = NEW.quiz_id AND c.map_progress_basis = 'quiz_questions'
  LIMIT 1;
  IF v_course IS NOT NULL THEN PERFORM check_series_badges(NEW.profile_id, v_course); END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.fn_series_quiz_badges() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS quiz_attempt_series_badges ON public.quiz_attempts;
CREATE TRIGGER quiz_attempt_series_badges AFTER INSERT OR UPDATE OF completed_at ON public.quiz_attempts
  FOR EACH ROW WHEN (NEW.completed_at IS NOT NULL AND NEW.profile_id IS NOT NULL)
  EXECUTE FUNCTION public.fn_series_quiz_badges();

-- Catch-up: badges already earned by finished attempts.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT DISTINCT qa.profile_id, m.course_id
           FROM quiz_attempts qa
           JOIN quiz_sets qs ON qs.quiz_id = qa.quiz_id JOIN lessons l ON l.lesson_id = qs.lesson_id
           JOIN modules m ON m.module_id = l.module_id JOIN courses c ON c.course_id = m.course_id
           WHERE qa.completed_at IS NOT NULL AND qa.profile_id IS NOT NULL AND c.map_progress_basis = 'quiz_questions'
  LOOP
    PERFORM public.check_series_badges(r.profile_id, r.course_id);
  END LOOP;
END $$;

-- Check. Every row should say active = true and shown_on_me = true (the Me page shows the first 12 active
-- badges). "holders" = learners who now have the badge (trial players; cleared again on Sat 19 Dec).
-- Dhruva stays at 0 for now: it needs at least 4 opened quizzes.
SELECT b.badge_id, b.badge_name, b.is_active AS active,
       (SELECT count(*) FROM public.badges b2 WHERE b2.is_active
          AND (b2.sort_order, b2.badge_id) <= (b.sort_order, b.badge_id)) <= 12 AND b.is_active AS shown_on_me,
       (SELECT count(*) FROM public.user_badges ub WHERE ub.badge_id = b.badge_id) AS holders
FROM public.badges b
WHERE b.badge_id IN ('BADGE_P02', 'BADGE_S02', 'BADGE_P05')
ORDER BY b.badge_id;
