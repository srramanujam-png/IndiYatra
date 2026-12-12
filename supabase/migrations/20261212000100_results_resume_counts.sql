-- 20261212000100_results_resume_counts.sql  (glitch session, 12 Dec 2026)
-- 1. admin_quiz_results / admin_quiz_attempt_detail : Admin > Results (every attempt, filter by quiz and user).
-- 2. my_open_quiz_answers : a quiz left half-way reopens at the first unanswered question, with the
--    earlier answers shown (only answers the server has already revealed to this same person).
-- 3. quiz_play_counts      : "128 played" on the Today and Journey quiz cards (finished attempts, retakes included).
-- Safe to re-run. Rollback: supabase/rollback/20261212000100_results_resume_counts_rollback.sql

-- ── 1a. Admin: list of attempts ────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_quiz_results(
  p_quiz_id      text    DEFAULT NULL,
  p_search       text    DEFAULT NULL,   -- part of a name or email
  p_profile_id   uuid    DEFAULT NULL,
  p_include_open boolean DEFAULT false,  -- also list runs that were started but not finished
  p_limit        int     DEFAULT 200,
  p_offset       int     DEFAULT 0
) RETURNS TABLE(
  status text, attempt_id bigint, quiz_id text, quiz_title text,
  profile_id uuid, display_name text, email text, is_guest boolean,
  attempt_no int, score int, max_score int, answered int,
  started_at timestamptz, completed_at timestamptz, total_count bigint
)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admins only' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  WITH fin AS (
    SELECT 'finished'::text AS status, qa.id AS attempt_id, qa.quiz_id, qa.profile_id,
           row_number() OVER (PARTITION BY qa.profile_id, qa.quiz_id ORDER BY qa.completed_at, qa.id)::int AS attempt_no,
           qa.score, qa.max_score,
           COALESCE(jsonb_array_length(CASE WHEN jsonb_typeof(qa.answers) = 'array' THEN qa.answers END), 0)::int AS answered,
           qa.started_at, qa.completed_at
    FROM quiz_attempts qa
    WHERE qa.completed_at IS NOT NULL
  ), opn AS (
    SELECT 'unfinished'::text, NULL::bigint, l.quiz_id, l.profile_id, NULL::int,
           count(*) FILTER (WHERE l.is_correct)::int, NULL::int,
           count(*) FILTER (WHERE l.chosen_option IS NOT NULL)::int,
           min(l.answered_at), NULL::timestamptz
    FROM quiz_answer_log l
    WHERE l.attempt_id IS NULL AND p_include_open
    GROUP BY l.quiz_id, l.profile_id
  ), allrows AS (
    SELECT * FROM fin UNION ALL SELECT * FROM opn
  ), joined AS (
    SELECT r.status, r.attempt_id, r.quiz_id, qs.title AS quiz_title, r.profile_id,
           p.display_name, u.email::text AS email, COALESCE(u.is_anonymous, false) AS is_guest,
           r.attempt_no, r.score, r.max_score, r.answered, r.started_at, r.completed_at
    FROM allrows r
    LEFT JOIN quiz_sets qs ON qs.quiz_id = r.quiz_id
    LEFT JOIN profiles  p  ON p.id = r.profile_id
    LEFT JOIN auth.users u ON u.id = r.profile_id
    WHERE (p_quiz_id IS NULL OR r.quiz_id = p_quiz_id)
      AND (p_profile_id IS NULL OR r.profile_id = p_profile_id)
      AND (NULLIF(trim(p_search), '') IS NULL
           OR p.display_name ILIKE '%' || trim(p_search) || '%'
           OR u.email        ILIKE '%' || trim(p_search) || '%')
  )
  SELECT j.*, count(*) OVER () AS total_count
  FROM joined j
  ORDER BY COALESCE(j.completed_at, j.started_at) DESC NULLS LAST
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 200), 1), 1000) OFFSET GREATEST(COALESCE(p_offset, 0), 0);
END $$;
REVOKE ALL ON FUNCTION public.admin_quiz_results(text, text, uuid, boolean, int, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_quiz_results(text, text, uuid, boolean, int, int) TO authenticated, service_role;

-- ── 1b. Admin: the answers of one attempt (or of an unfinished run) ────────────
CREATE OR REPLACE FUNCTION public.admin_quiz_attempt_detail(
  p_attempt_id bigint DEFAULT NULL,
  p_profile_id uuid   DEFAULT NULL,   -- with p_quiz_id: the unfinished run
  p_quiz_id    text   DEFAULT NULL
) RETURNS TABLE(n int, question text, chosen_option text, correct_option text, is_correct boolean)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admins only' USING ERRCODE = '42501';
  END IF;
  IF p_attempt_id IS NOT NULL THEN
    RETURN QUERY
    SELECT e.ord::int,
           COALESCE(sq.question, st.question),
           e.a->>'chosen_option',
           COALESCE(e.a->>'correct_option', sq.correct_option, st.correct_option),
           (e.a->>'is_correct')::boolean
    FROM quiz_attempts qa
    CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(qa.answers) = 'array' THEN qa.answers ELSE '[]'::jsonb END)
         WITH ORDINALITY AS e(a, ord)
    LEFT JOIN snippet_questions    sq ON e.a->>'question_type' = 'snippet'    AND sq.question_id::text = e.a->>'question_id'
    LEFT JOIN standalone_questions st ON e.a->>'question_type' = 'standalone' AND st.question_id::text = e.a->>'question_id'
    WHERE qa.id = p_attempt_id
    ORDER BY e.ord;
  ELSE
    RETURN QUERY
    SELECT (row_number() OVER (ORDER BY l.answered_at))::int,
           COALESCE(sq.question, st.question),
           l.chosen_option,
           COALESCE(sq.correct_option, st.correct_option),
           l.is_correct
    FROM quiz_answer_log l
    LEFT JOIN snippet_questions    sq ON l.question_type = 'snippet'    AND sq.question_id = l.question_id
    LEFT JOIN standalone_questions st ON l.question_type = 'standalone' AND st.question_id = l.question_id
    WHERE l.attempt_id IS NULL AND l.profile_id = p_profile_id AND l.quiz_id = p_quiz_id
    ORDER BY l.answered_at;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.admin_quiz_attempt_detail(bigint, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_quiz_attempt_detail(bigint, uuid, text) TO authenticated, service_role;

-- ── 2. Learner: my answers in the run I have not finished yet ──────────────────
-- p_question_ids are the question rows the player shows (in the learner's language). Returns one row per
-- question already answered (or timed out) in the open run, with the correct option in that language.
-- These answers were already revealed to the same person by answer_quiz_question, so nothing new leaks.
CREATE OR REPLACE FUNCTION public.my_open_quiz_answers(p_quiz_id text, p_question_ids uuid[])
RETURNS TABLE(question_id uuid, chosen_option text, is_correct boolean, correct_option text)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RETURN; END IF;
  RETURN QUERY
  WITH qs AS (
    SELECT sq.question_id, 'snippet'::text AS qtype, sq.question_key AS qkey, sq.correct_option
    FROM snippet_questions sq WHERE sq.question_id = ANY(p_question_ids)
    UNION ALL
    SELECT st.question_id, 'standalone', st.question_key, st.correct_option
    FROM standalone_questions st WHERE st.question_id = ANY(p_question_ids)
  )
  SELECT qs.question_id, l.chosen_option, l.is_correct, qs.correct_option
  FROM qs
  JOIN quiz_answer_log l
    ON l.profile_id = v_uid AND l.quiz_id = p_quiz_id AND l.attempt_id IS NULL
   AND l.question_type = qs.qtype AND l.question_key = qs.qkey
  WHERE EXISTS (SELECT 1 FROM quiz_questions qq
                WHERE qq.quiz_id = p_quiz_id AND qq.question_type = qs.qtype AND qq.question_key = qs.qkey);
END $$;
REVOKE ALL ON FUNCTION public.my_open_quiz_answers(text, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_open_quiz_answers(text, uuid[]) TO authenticated, service_role;

-- ── 3. Public: finished attempts per quiz of a course ("128 played") ───────────
CREATE OR REPLACE FUNCTION public.quiz_play_counts(p_course_id uuid) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT COALESCE(jsonb_object_agg(x.quiz_id, x.n), '{}'::jsonb)
  FROM (
    SELECT qs.quiz_id, count(qa.id)::int AS n
    FROM quiz_sets qs
    JOIN lessons l ON l.lesson_id = qs.lesson_id
    JOIN modules m ON m.module_id = l.module_id
    LEFT JOIN quiz_attempts qa ON qa.quiz_id = qs.quiz_id AND qa.completed_at IS NOT NULL
    WHERE m.course_id = p_course_id AND qs.is_published
    GROUP BY qs.quiz_id
  ) x;
$$;
REVOKE ALL ON FUNCTION public.quiz_play_counts(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.quiz_play_counts(uuid) TO anon, authenticated, service_role;
