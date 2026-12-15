-- 20261214000100_quiz_questions_release_lock.sql  (14 Dec 2026, audit item M1)
-- Problem: get_quiz_questions_secure() handed out the questions, options and explanations of ANY published
-- quiz, including quizzes whose day has not opened yet (it checked is_published, not release_at), and it is
-- callable without signing in. So the whole series could be read before 20 Dec.
-- Fix: a quiz's questions are returned only once its lesson has opened (lessons.release_at <= now()).
-- Admin and Creator accounts still see every quiz early (staff preview), as before.
-- Nothing else changes: same columns, same order, same permissions. Safe to re-run.
-- Rollback: re-run the get_quiz_questions_secure block of 00000000000000_migration_zero.sql.

CREATE OR REPLACE FUNCTION public.get_quiz_questions_secure(p_quiz_id text)
RETURNS TABLE(question_type text, question_id uuid, question_key integer, language text, snippet_id uuid,
              question text, hint text, options text[], explanation text, key_term text, key_term_meaning text,
              life_connection text, source_citation text, asset_id uuid)
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  WITH refs AS (
    SELECT DISTINCT qq.question_key, qq.question_type
    FROM quiz_questions qq
    JOIN quiz_sets qs ON qs.quiz_id = qq.quiz_id
    WHERE qq.quiz_id = p_quiz_id
      AND qq.question_key IS NOT NULL
      AND (   (qs.is_published = true
               AND (qs.lesson_id IS NULL OR is_lesson_released(qs.lesson_id)))   -- NEW: day must have opened
           OR is_editorial_staff()
           OR is_admin())
  )
  SELECT
    'snippet'::text, sq.question_id, sq.question_key, sq.language, sq.snippet_id,
    sq.question, sq.hint,
    (SELECT array_agg(o.opt ORDER BY random())
       FROM unnest(ARRAY[sq.correct_option, sq.wrong_option_1,
                         sq.wrong_option_2, sq.wrong_option_3]) AS o(opt)),
    NULL::text, NULL::text, NULL::text, NULL::text, NULL::text, NULL::uuid
  FROM snippet_questions sq
  JOIN refs r ON r.question_key = sq.question_key AND r.question_type = 'snippet'
  UNION ALL
  SELECT
    'standalone'::text, st.question_id, st.question_key, st.language, NULL::uuid,
    st.question, st.hint,
    (SELECT array_agg(o.opt ORDER BY random())
       FROM unnest(ARRAY[st.correct_option, st.wrong_option_1,
                         st.wrong_option_2, st.wrong_option_3]) AS o(opt)),
    st.explanation, st.key_term, st.key_term_meaning, st.life_connection,
    st.source_citation, st.asset_id
  FROM standalone_questions st
  JOIN refs r ON r.question_key = st.question_key AND r.question_type = 'standalone';
$$;

-- Check (run after the change). Expected while it is still before 20 Dec, run from the SQL editor (no signed-in
-- user, so you count as a visitor): quiz MB-01 and MB-18 both 0 questions, because no day has opened yet.
-- (In the app, your admin account still sees them.)
SELECT 'MB-01' AS quiz, count(*) AS questions_visible FROM public.get_quiz_questions_secure('MB-01')
UNION ALL
SELECT 'MB-18', count(*) FROM public.get_quiz_questions_secure('MB-18');
