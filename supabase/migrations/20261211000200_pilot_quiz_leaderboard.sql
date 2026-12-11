-- 20261211000200_pilot_quiz_leaderboard.sql
-- Me page leaderboard (Gopal, 11 Dec): learners of one course ranked by the number of quiz questions
-- answered correctly so far. Same privacy rules as get_leaderboard: first word of the display name only
-- ('Guest' for guest players, 'Traveller' if no name), learners who switched leaderboard_visible off are left
-- out (but still see their own place). Staff (creator / admin) are left out, so their early previews don't
-- top the board. Ties share a place (RANK). Returns the top p_limit rows plus the caller's own row if lower.
-- Safe to re-run. Rollback: DROP FUNCTION public.course_quiz_leaderboard(uuid, int);

CREATE OR REPLACE FUNCTION public.course_quiz_leaderboard(p_course_id uuid, p_limit int DEFAULT 10)
RETURNS TABLE(rank int, display_name text, correct int, is_me boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH course_quizzes AS (
    SELECT qs.quiz_id
    FROM quiz_sets qs JOIN lessons l ON l.lesson_id = qs.lesson_id JOIN modules m ON m.module_id = l.module_id
    WHERE m.course_id = p_course_id
  ), staff AS (
    SELECT urm.profile_id FROM user_roles_mapping urm JOIN roles r ON r.role_id = urm.role_id
    WHERE lower(r.role_name) IN ('creator', 'admin')
  ), scores AS (
    SELECT al.profile_id, count(DISTINCT (al.quiz_id, al.question_type, al.question_key))::int AS correct
    FROM quiz_answer_log al
    WHERE al.quiz_id IN (SELECT quiz_id FROM course_quizzes)
      AND al.chosen_option IS NOT NULL AND al.is_correct
    GROUP BY al.profile_id
  ), ranked AS (
    SELECT (RANK() OVER (ORDER BY s.correct DESC))::int AS rank,
           CASE WHEN u.is_anonymous THEN 'Guest'
                ELSE COALESCE(NULLIF(split_part(trim(p.display_name), ' ', 1), ''), 'Traveller') END AS display_name,
           s.correct,
           (s.profile_id = auth.uid()) AS is_me
    FROM scores s
    LEFT JOIN profiles p ON p.id = s.profile_id
    LEFT JOIN auth.users u ON u.id = s.profile_id
    WHERE s.profile_id NOT IN (SELECT profile_id FROM staff)
      AND (COALESCE(p.leaderboard_visible, true) OR s.profile_id = auth.uid())
  )
  SELECT * FROM (SELECT * FROM ranked ORDER BY rank, display_name LIMIT GREATEST(1, LEAST(p_limit, 50))) top
  UNION
  SELECT * FROM ranked WHERE is_me
  ORDER BY 1, 2;
$$;
REVOKE ALL ON FUNCTION public.course_quiz_leaderboard(uuid, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.course_quiz_leaderboard(uuid, int) TO authenticated, service_role;
