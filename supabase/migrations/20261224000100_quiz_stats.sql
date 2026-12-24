-- 20261224000100_quiz_stats.sql  (24 Dec 2026)
-- "2,791 played" and "Average 9.4/13" for every quiz of a course, from a small stored table refreshed at most every
-- 10 minutes. Until now each visit to Today or Journey counted all attempts again (quiz_play_counts).
--   n   = finished attempts, retakes and guests included (same rule as quiz_play_counts)
--   avg = average share of points (0 to 1) in each person's FIRST finished attempt, guests included. Retakes don't count
--         (people have seen the answers by then) and neither does staff. Left out until 20 people have finished.
--   max = points in the quiz
-- The app falls back to quiz_play_counts until this is run. Safe to run again.
-- Undo: DROP FUNCTION public.quiz_stats(uuid); DROP TABLE public.quiz_stats_cache, public.quiz_stats_cache_meta;

BEGIN;

CREATE TABLE IF NOT EXISTS public.quiz_stats_cache (
  course_id uuid NOT NULL,
  quiz_id   text NOT NULL,
  plays     int  NOT NULL,
  people    int  NOT NULL,
  avg_share numeric,
  max_score int,
  PRIMARY KEY (course_id, quiz_id)
);
CREATE TABLE IF NOT EXISTS public.quiz_stats_cache_meta (course_id uuid PRIMARY KEY, built_at timestamptz NOT NULL);
ALTER TABLE public.quiz_stats_cache ENABLE ROW LEVEL SECURITY;        -- no policies: only the function below uses them
ALTER TABLE public.quiz_stats_cache_meta ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quiz_stats_cache, public.quiz_stats_cache_meta FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.quiz_stats(p_course_id uuid) RETURNS jsonb
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  -- Rebuild if older than 10 minutes. One caller does it; the others get the old copy without waiting.
  IF NOT EXISTS (SELECT 1 FROM quiz_stats_cache_meta m WHERE m.course_id = p_course_id AND m.built_at > now() - interval '10 minutes')
     AND EXISTS (SELECT 1 FROM modules m WHERE m.course_id = p_course_id)
     AND pg_try_advisory_xact_lock(hashtext('quiz_stats:' || p_course_id::text)) THEN
    DELETE FROM quiz_stats_cache c WHERE c.course_id = p_course_id;
    INSERT INTO quiz_stats_cache (course_id, quiz_id, plays, people, avg_share, max_score)
    WITH cq AS (
      SELECT DISTINCT qs.quiz_id FROM quiz_sets qs JOIN lessons l ON l.lesson_id = qs.lesson_id JOIN modules m ON m.module_id = l.module_id
      WHERE m.course_id = p_course_id AND qs.is_published
    ), done AS MATERIALIZED (
      SELECT qa.id, qa.quiz_id, qa.profile_id, qa.score, qa.max_score, qa.completed_at
      FROM quiz_attempts qa WHERE qa.quiz_id IN (SELECT quiz_id FROM cq) AND qa.completed_at IS NOT NULL
    ), firsts AS (
      SELECT DISTINCT ON (d.quiz_id, d.profile_id) d.quiz_id, d.score, d.max_score
      FROM done d
      WHERE d.profile_id IS NOT NULL AND d.max_score > 0
        AND NOT EXISTS (SELECT 1 FROM user_roles_mapping urm JOIN roles r ON r.role_id = urm.role_id
                        WHERE urm.profile_id = d.profile_id AND lower(r.role_name) IN ('creator', 'admin'))
      ORDER BY d.quiz_id, d.profile_id, d.completed_at, d.id
    ), a AS (
      SELECT f.quiz_id, count(*)::int AS people, avg(COALESCE(f.score, 0)::numeric / f.max_score) AS share, max(f.max_score) AS mx
      FROM firsts f GROUP BY f.quiz_id
    )
    SELECT p_course_id, cq.quiz_id, (SELECT count(*) FROM done d WHERE d.quiz_id = cq.quiz_id)::int, COALESCE(a.people, 0), a.share, a.mx
    FROM cq LEFT JOIN a ON a.quiz_id = cq.quiz_id;
    INSERT INTO quiz_stats_cache_meta (course_id, built_at) VALUES (p_course_id, now())
      ON CONFLICT (course_id) DO UPDATE SET built_at = EXCLUDED.built_at;
  END IF;
  RETURN (
    SELECT COALESCE(jsonb_object_agg(c.quiz_id, jsonb_build_object('n', c.plays)
             || CASE WHEN c.people >= 20 THEN jsonb_build_object('avg', round(c.avg_share, 4), 'max', c.max_score) ELSE '{}'::jsonb END), '{}'::jsonb)
    FROM quiz_stats_cache c WHERE c.course_id = p_course_id
  );
END $$;
REVOKE ALL ON FUNCTION public.quiz_stats(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.quiz_stats(uuid) TO anon, authenticated, service_role;

COMMIT;

-- Check: one row per opened quiz, with how many people the average is based on.
SELECT s.key AS quiz, (s.value->>'n')::int AS played, c.people, round((s.value->>'avg')::numeric * (s.value->>'max')::int, 1) AS average, (s.value->>'max')::int AS out_of
FROM jsonb_each(public.quiz_stats('a02cd61f-f19b-44fc-b69d-9359aa50b88d')) s
JOIN public.quiz_stats_cache c ON c.quiz_id = s.key AND c.course_id = 'a02cd61f-f19b-44fc-b69d-9359aa50b88d'
WHERE (s.value->>'n')::int > 0 ORDER BY 1;
