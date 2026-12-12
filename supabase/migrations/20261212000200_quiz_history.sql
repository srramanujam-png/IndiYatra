-- 20261212000200_quiz_history.sql  (12 Dec 2026)
-- A retake opens at the first question the learner has never answered in any attempt of that quiz,
-- and skips the intro card. my_quiz_history returns, for the signed-in learner (guests included):
--   { "finished": <finished attempts>, "tried": ["snippet:12", "standalone:40", ...] }
-- Only the learner's own data. Safe to re-run. Rollback: DROP FUNCTION public.my_quiz_history(text);
CREATE OR REPLACE FUNCTION public.my_quiz_history(p_quiz_id text) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object(
    'finished', (SELECT count(*) FROM quiz_attempts qa
                 WHERE qa.profile_id = auth.uid() AND qa.quiz_id = p_quiz_id AND qa.completed_at IS NOT NULL),
    'tried', COALESCE((SELECT jsonb_agg(DISTINCT l.question_type || ':' || l.question_key)
                       FROM quiz_answer_log l
                       WHERE l.profile_id = auth.uid() AND l.quiz_id = p_quiz_id AND l.chosen_option IS NOT NULL),
                      '[]'::jsonb));
$$;
REVOKE ALL ON FUNCTION public.my_quiz_history(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_quiz_history(text) TO authenticated, service_role;
