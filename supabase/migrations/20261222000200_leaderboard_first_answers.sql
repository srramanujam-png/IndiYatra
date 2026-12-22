-- 20261222000200_leaderboard_first_answers.sql  (22 Dec 2026)
-- Series leaderboard, new rules (Gopal, 22 Dec):
--   1. A question counts only if the learner's FIRST answer to it was right. Retakes still teach and still grow the
--      map, but no longer raise a learner's place. A question first skipped or timed out (answer shown) never counts.
--   2. Ties go to whoever got there first: same score -> the earlier time of their last counted answer ranks higher.
--   3. Every learner gets their own place and the number of people on the board ("#48 of 612").
-- Unchanged: signed-in learners only (no guests), staff left out, learners who hid themselves see only their own place.
-- Speed: the board is rebuilt from the answers at most once a minute into leaderboard_cache; the caller's own score
-- and place are always worked out fresh, so the after-quiz moment sees a new place at once.
-- The function now also returns `total`; the app before 22 Dec ignores it. Safe to run again.
-- Undo: run 20261211000400_leaderboard_no_guests.sql again (after DROP FUNCTION public.course_quiz_leaderboard(uuid, int);),
--       then DROP FUNCTION public.refresh_leaderboard_cache(uuid); DROP FUNCTION public.leaderboard_first_scores(uuid, uuid);
--       DROP TABLE public.leaderboard_cache, public.leaderboard_cache_meta;

BEGIN;

CREATE TABLE IF NOT EXISTS public.leaderboard_cache (
  course_id  uuid NOT NULL,
  profile_id uuid NOT NULL,
  correct    int  NOT NULL,
  reached_at timestamptz,
  PRIMARY KEY (course_id, profile_id)
);
CREATE TABLE IF NOT EXISTS public.leaderboard_cache_meta (course_id uuid PRIMARY KEY, built_at timestamptz NOT NULL);
ALTER TABLE public.leaderboard_cache ENABLE ROW LEVEL SECURITY;        -- no policies: only the functions below use them
ALTER TABLE public.leaderboard_cache_meta ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.leaderboard_cache, public.leaderboard_cache_meta FROM PUBLIC, anon, authenticated;

-- First-answer scores for a course (everyone, or one learner). The first row for a question decides, skips included.
CREATE OR REPLACE FUNCTION public.leaderboard_first_scores(p_course uuid, p_profile uuid DEFAULT NULL)
RETURNS TABLE(profile_id uuid, correct int, reached_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH cq AS (
    SELECT qs.quiz_id FROM quiz_sets qs JOIN lessons l ON l.lesson_id = qs.lesson_id JOIN modules m ON m.module_id = l.module_id
    WHERE m.course_id = p_course
  ), firsts AS (
    SELECT DISTINCT ON (al.profile_id, al.quiz_id, al.question_type, al.question_key)
           al.profile_id, al.is_correct, al.chosen_option, al.answered_at
    FROM quiz_answer_log al
    WHERE al.quiz_id IN (SELECT quiz_id FROM cq) AND (p_profile IS NULL OR al.profile_id = p_profile)
    ORDER BY al.profile_id, al.quiz_id, al.question_type, al.question_key, al.answered_at, al.id
  )
  SELECT f.profile_id, (count(*) FILTER (WHERE f.is_correct AND f.chosen_option IS NOT NULL))::int,
         max(f.answered_at) FILTER (WHERE f.is_correct AND f.chosen_option IS NOT NULL)
  FROM firsts f GROUP BY f.profile_id
  HAVING count(*) FILTER (WHERE f.is_correct AND f.chosen_option IS NOT NULL) > 0;
$$;
REVOKE ALL ON FUNCTION public.leaderboard_first_scores(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Rebuild the stored board if it is more than a minute old. Only one caller rebuilds at a time; the others use the old copy.
CREATE OR REPLACE FUNCTION public.refresh_leaderboard_cache(p_course uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM leaderboard_cache_meta WHERE course_id = p_course AND built_at > now() - interval '60 seconds') THEN RETURN; END IF;
  IF NOT pg_try_advisory_xact_lock(hashtext('leaderboard:' || p_course::text)) THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM leaderboard_cache_meta WHERE course_id = p_course AND built_at > now() - interval '60 seconds') THEN RETURN; END IF;
  DELETE FROM leaderboard_cache WHERE course_id = p_course;
  INSERT INTO leaderboard_cache (course_id, profile_id, correct, reached_at)
    SELECT p_course, f.profile_id, f.correct, f.reached_at FROM leaderboard_first_scores(p_course) f;
  INSERT INTO leaderboard_cache_meta (course_id, built_at) VALUES (p_course, now())
    ON CONFLICT (course_id) DO UPDATE SET built_at = EXCLUDED.built_at;
END $$;
REVOKE ALL ON FUNCTION public.refresh_leaderboard_cache(uuid) FROM PUBLIC, anon, authenticated;

DROP FUNCTION IF EXISTS public.course_quiz_leaderboard(uuid, int);
CREATE FUNCTION public.course_quiz_leaderboard(p_course_id uuid, p_limit int DEFAULT 10)
RETURNS TABLE(rank int, display_name text, correct int, is_me boolean, total int)
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public' AS $$
#variable_conflict use_column
DECLARE
  v_me uuid := auth.uid();
BEGIN
  PERFORM refresh_leaderboard_cache(p_course_id);
  RETURN QUERY
  WITH staff AS (
    SELECT urm.profile_id FROM user_roles_mapping urm JOIN roles r ON r.role_id = urm.role_id
    WHERE lower(r.role_name) IN ('creator', 'admin')
  ), others AS (
    SELECT c.profile_id AS pid, c.correct AS pts, c.reached_at AS at, p.display_name AS pname
    FROM leaderboard_cache c
    LEFT JOIN profiles p ON p.id = c.profile_id
    LEFT JOIN auth.users u ON u.id = c.profile_id
    WHERE c.course_id = p_course_id AND c.profile_id IS DISTINCT FROM v_me
      AND c.profile_id NOT IN (SELECT s.profile_id FROM staff s)
      AND NOT COALESCE(u.is_anonymous, false)
      AND COALESCE(p.leaderboard_visible, true)
  ), mine AS (
    SELECT f.profile_id AS pid, f.correct AS pts, f.reached_at AS at, p.display_name AS pname
    FROM leaderboard_first_scores(p_course_id, v_me) f
    LEFT JOIN profiles p ON p.id = f.profile_id
    LEFT JOIN auth.users u ON u.id = f.profile_id
    WHERE v_me IS NOT NULL AND v_me NOT IN (SELECT s.profile_id FROM staff s) AND NOT COALESCE(u.is_anonymous, false)
  ), ranked AS (
    SELECT (RANK() OVER (ORDER BY a.pts DESC, a.at ASC))::int AS rk,
           COALESCE(NULLIF(split_part(trim(a.pname), ' ', 1), ''), 'Traveller') AS dn,
           a.pts AS c, (a.pid = v_me) AS im, (count(*) OVER ())::int AS tot
    FROM (SELECT * FROM others UNION ALL SELECT * FROM mine) a
  )
  SELECT x.rk, x.dn, x.c, x.im, x.tot FROM (
    (SELECT * FROM ranked ORDER BY rk, dn LIMIT GREATEST(1, LEAST(p_limit, 50)))
    UNION
    SELECT * FROM ranked WHERE im
  ) x ORDER BY 1, 2;
END $$;
REVOKE ALL ON FUNCTION public.course_quiz_leaderboard(uuid, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.course_quiz_leaderboard(uuid, int) TO authenticated, service_role;

COMMIT;

-- Check: the new top of the board (you are staff, so you are not on it). Expect up to 10 rows, places 1, 2, 3... with few or no ties.
SELECT rank, display_name, correct, total FROM public.course_quiz_leaderboard('a02cd61f-f19b-44fc-b69d-9359aa50b88d', 10);
