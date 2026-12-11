-- 20261211000300_series_badges.sql
-- Badges for quiz series (courses with map_progress_basis = 'quiz', e.g. the Mahabharata series). Gopal, 11 Dec:
--   Gargi · Curiosity        (BADGE_P02)  finish your first quiz of the series
--   Nachiketa · Persistence (BADGE_S02)  finish three quizzes in a row, in series order (e.g. Quiz 4, 5 and 6)
--   Dhruva · Endurance       (BADGE_P05)  finish every quiz released so far, once at least 4 quizzes have been released.
--                            Kept once earned; the app shows it coloured only while the learner is up to date
--                            and greyed while a newer quiz is waiting (hidden until first earned).
-- "Finish" = a completed quiz attempt (the learner reached the score screen).
-- Checked whenever an attempt is completed (trigger on quiz_attempts); a one-time catch-up at the end awards
-- badges already earned. Badges are awarded once and kept. The lesson-based rules for other courses are unchanged.
-- Safe to re-run. Rollback:
--   DROP TRIGGER IF EXISTS quiz_attempt_series_badges ON public.quiz_attempts;
--   DROP FUNCTION IF EXISTS public.fn_series_quiz_badges(); DROP FUNCTION IF EXISTS public.check_series_badges(uuid, uuid);

CREATE OR REPLACE FUNCTION public.check_series_badges(p_profile uuid, p_course uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_any       boolean;
  v_run3      boolean;
  v_released  int;
  v_open_left int;
BEGIN
  IF p_profile IS NULL OR p_course IS NULL THEN RETURN; END IF;

  WITH ord AS (
    SELECT row_number() OVER (ORDER BY m.sort_order, m.module_number, l.sort_order, l.lesson_number, l.created_at)::int AS n,
           (l.release_at IS NULL OR l.release_at <= now()) AS released,
           EXISTS (SELECT 1 FROM quiz_attempts qa WHERE qa.profile_id = p_profile AND qa.quiz_id = qz.quiz_id
                   AND qa.completed_at IS NOT NULL) AS done
    FROM lessons l
    JOIN modules m ON m.module_id = l.module_id
    JOIN LATERAL (SELECT qs.quiz_id FROM quiz_sets qs WHERE qs.lesson_id = l.lesson_id
                  ORDER BY qs.is_published DESC, qs.created_at LIMIT 1) qz ON true
    WHERE m.course_id = p_course
  ), w AS (
    SELECT released, done, lead(done, 1) OVER (ORDER BY n) AS d1, lead(done, 2) OVER (ORDER BY n) AS d2 FROM ord
  )
  SELECT COALESCE(bool_or(done), false),
         COALESCE(bool_or(done AND d1 AND d2), false),
         count(*) FILTER (WHERE released)::int,
         count(*) FILTER (WHERE released AND NOT done)::int
    INTO v_any, v_run3, v_released, v_open_left
  FROM w;

  IF NOT v_any THEN RETURN; END IF;
  PERFORM fn_award_badge(p_profile, 'BADGE_P02');                                                   -- Curiosity
  IF v_run3 THEN PERFORM fn_award_badge(p_profile, 'BADGE_S02'); END IF;                             -- Persistence
  IF v_released >= 4 AND v_open_left = 0 THEN PERFORM fn_award_badge(p_profile, 'BADGE_P05'); END IF; -- Endurance
END $$;
REVOKE ALL ON FUNCTION public.check_series_badges(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_series_quiz_badges() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_course uuid;
BEGIN
  SELECT m.course_id INTO v_course
  FROM quiz_sets qs JOIN lessons l ON l.lesson_id = qs.lesson_id JOIN modules m ON m.module_id = l.module_id
  JOIN courses c ON c.course_id = m.course_id
  WHERE qs.quiz_id = NEW.quiz_id AND c.map_progress_basis = 'quiz'
  LIMIT 1;
  IF v_course IS NOT NULL THEN PERFORM check_series_badges(NEW.profile_id, v_course); END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.fn_series_quiz_badges() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS quiz_attempt_series_badges ON public.quiz_attempts;
CREATE TRIGGER quiz_attempt_series_badges AFTER INSERT OR UPDATE OF completed_at ON public.quiz_attempts
  FOR EACH ROW WHEN (NEW.completed_at IS NOT NULL AND NEW.profile_id IS NOT NULL)
  EXECUTE FUNCTION public.fn_series_quiz_badges();

-- One-time catch-up for attempts completed before this file was run.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT DISTINCT qa.profile_id, m.course_id
           FROM quiz_attempts qa
           JOIN quiz_sets qs ON qs.quiz_id = qa.quiz_id JOIN lessons l ON l.lesson_id = qs.lesson_id
           JOIN modules m ON m.module_id = l.module_id JOIN courses c ON c.course_id = m.course_id
           WHERE qa.completed_at IS NOT NULL AND qa.profile_id IS NOT NULL AND c.map_progress_basis = 'quiz'
  LOOP
    PERFORM public.check_series_badges(r.profile_id, r.course_id);
  END LOOP;
END $$;

-- The three badges as characters (Gargi, Nachiketa, Dhruva). Shared catalogue, so the names show everywhere.
-- badge_icon is a first letter until the pictures arrive. The app shows its own "not yet earned" text for these.
UPDATE public.badges SET badge_name = 'Gargi · Curiosity', badge_icon = 'G',
  description = 'Gargi - You are curious. You have completed your first quiz. Gargi is the epitome of curiosity, as she questioned Yajnavalkya in King Janaka''s court continuously.'
  WHERE badge_id = 'BADGE_P02';
UPDATE public.badges SET badge_name = 'Nachiketa · Persistence', badge_icon = 'N',
  description = 'Nachiketa - You are persistent. You have completed three quizzes in a row. Nachiketa is the epitome of persistence, as he waited three days at Yama''s door and kept asking until Yama answered him.'
  WHERE badge_id = 'BADGE_S02';
UPDATE public.badges SET badge_name = 'Dhruva · Endurance', badge_icon = 'D',
  description = 'Dhruva - You endure. You are up to date with every quiz released so far. Dhruva is the epitome of endurance, as his tapas never wavered and he became the Pole Star, the star that never moves.'
  WHERE badge_id = 'BADGE_P05';
