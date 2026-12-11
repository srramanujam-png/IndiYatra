-- 20261211000100_pilot_quiz_progress_correct.sql
-- Journey page status line (Gopal, 11 Dec): "% right of the questions tried".
-- course_quiz_progress gains 'correct' (course total and per quiz). Everything else is unchanged from
-- 20261125000100_pilot_course.sql; still signed-in users only (guests have a session, so they count).
-- Safe to re-run. Rollback: re-run the course_quiz_progress block of 20261125000100_pilot_course.sql.

CREATE OR REPLACE FUNCTION public.course_quiz_progress(p_course_id uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'course_quiz_progress requires a signed-in user' USING ERRCODE = '28000';
  END IF;
  WITH q AS (
    SELECT qs.quiz_id, qs.lesson_id,
           (SELECT count(*) FROM quiz_questions qq WHERE qq.quiz_id = qs.quiz_id AND qq.question_key IS NOT NULL)::int AS n,
           qs.question_pool_size AS pool
    FROM quiz_sets qs JOIN lessons l ON l.lesson_id = qs.lesson_id JOIN modules m ON m.module_id = l.module_id
    WHERE m.course_id = p_course_id
  ), per AS (
    SELECT q.quiz_id, q.lesson_id,
           CASE WHEN q.pool IS NOT NULL AND q.pool > 0 AND q.pool < q.n THEN q.pool ELSE q.n END AS total,
           (SELECT count(DISTINCT (al.question_type, al.question_key)) FROM quiz_answer_log al
             WHERE al.profile_id = v_uid AND al.quiz_id = q.quiz_id AND al.chosen_option IS NOT NULL
               AND EXISTS (SELECT 1 FROM quiz_questions qq WHERE qq.quiz_id = q.quiz_id
                           AND qq.question_type = al.question_type AND qq.question_key = al.question_key))::int AS raw,
           (SELECT count(DISTINCT (al.question_type, al.question_key)) FROM quiz_answer_log al
             WHERE al.profile_id = v_uid AND al.quiz_id = q.quiz_id AND al.chosen_option IS NOT NULL AND al.is_correct
               AND EXISTS (SELECT 1 FROM quiz_questions qq WHERE qq.quiz_id = q.quiz_id
                           AND qq.question_type = al.question_type AND qq.question_key = al.question_key))::int AS raw_ok
    FROM q
  )
  SELECT jsonb_build_object(
           'total',    COALESCE(SUM(total), 0),
           'answered', COALESCE(SUM(LEAST(raw, total)), 0),
           'correct',  COALESCE(SUM(LEAST(raw_ok, total)), 0),
           'quizzes',  COALESCE(jsonb_agg(jsonb_build_object('quizId', quiz_id, 'lessonId', lesson_id,
                                  'total', total, 'answered', LEAST(raw, total), 'correct', LEAST(raw_ok, total)) ORDER BY quiz_id), '[]'::jsonb))
    INTO v FROM per;
  RETURN v;
END $$;
REVOKE ALL ON FUNCTION public.course_quiz_progress(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.course_quiz_progress(uuid) TO authenticated, service_role;
