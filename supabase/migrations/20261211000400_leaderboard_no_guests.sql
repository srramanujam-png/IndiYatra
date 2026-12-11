-- 20261211000400_leaderboard_no_guests.sql
-- Series leaderboard (Gopal, 11 Dec): signed-in learners only. Guests are left out, so the list does not fill
-- up with "Guest" rows. Otherwise as in 20261211000200: staff left out, ties share a place, learners who switched
-- leaderboard_visible off see only their own place. A guest who later signs in on the same account then appears.
-- Safe to re-run. To undo, run 20261211000200_pilot_quiz_leaderboard.sql again.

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
           COALESCE(NULLIF(split_part(trim(p.display_name), ' ', 1), ''), 'Traveller') AS display_name,
           s.correct,
           (s.profile_id = auth.uid()) AS is_me
    FROM scores s
    LEFT JOIN profiles p ON p.id = s.profile_id
    LEFT JOIN auth.users u ON u.id = s.profile_id
    WHERE s.profile_id NOT IN (SELECT profile_id FROM staff)
      AND NOT COALESCE(u.is_anonymous, false)
      AND (COALESCE(p.leaderboard_visible, true) OR s.profile_id = auth.uid())
  )
  SELECT * FROM (SELECT * FROM ranked ORDER BY rank, display_name LIMIT GREATEST(1, LEAST(p_limit, 50))) top
  UNION
  SELECT * FROM ranked WHERE is_me
  ORDER BY 1, 2;
$$;
REVOKE ALL ON FUNCTION public.course_quiz_leaderboard(uuid, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.course_quiz_leaderboard(uuid, int) TO authenticated, service_role;
