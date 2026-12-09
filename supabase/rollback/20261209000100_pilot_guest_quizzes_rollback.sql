-- Rollback of 20261209000100_pilot_guest_quizzes.sql: guests are refused again (the November rule, unconditionally).
CREATE OR REPLACE FUNCTION public.answer_quiz_question(
  p_quiz_id text, p_question_type text, p_question_id uuid, p_chosen text DEFAULT NULL
) RETURNS TABLE(is_correct boolean, correct_option text, chosen_option text, already_answered boolean)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_uid     uuid := auth.uid();
  v_quiz    quiz_sets%ROWTYPE;
  v_prev    int;
  v_key     int;
  v_correct text;
  v_new     boolean := false;
  v_log     quiz_answer_log%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not signed in' USING ERRCODE = '28000';
  END IF;
  -- Guest (anonymous) sessions are free to create, so they would be an answer look-up service.
  IF COALESCE((auth.jwt() ->> 'is_anonymous')::boolean, false) THEN
    RAISE EXCEPTION 'sign in to play quizzes' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_quiz FROM quiz_sets WHERE quiz_id = p_quiz_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'quiz not found'; END IF;
  IF v_quiz.is_published IS DISTINCT FROM true AND NOT is_editorial_staff() THEN
    RAISE EXCEPTION 'quiz not published';
  END IF;
  IF v_quiz.max_attempts IS NOT NULL THEN
    SELECT count(*) INTO v_prev FROM quiz_attempts qa
    WHERE qa.profile_id = v_uid AND qa.quiz_id = p_quiz_id AND qa.completed_at IS NOT NULL;
    IF v_prev >= v_quiz.max_attempts THEN RAISE EXCEPTION 'max attempts reached'; END IF;
  END IF;

  IF p_question_type = 'snippet' THEN
    SELECT sq.question_key, sq.correct_option INTO v_key, v_correct
    FROM snippet_questions sq WHERE sq.question_id = p_question_id;
  ELSIF p_question_type = 'standalone' THEN
    SELECT st.question_key, st.correct_option INTO v_key, v_correct
    FROM standalone_questions st WHERE st.question_id = p_question_id;
  ELSE
    RAISE EXCEPTION 'invalid question_type %', p_question_type;
  END IF;
  IF v_correct IS NULL OR v_key IS NULL THEN RAISE EXCEPTION 'question not found'; END IF;
  IF NOT EXISTS (SELECT 1 FROM quiz_questions qq
                 WHERE qq.quiz_id = p_quiz_id AND qq.question_type = p_question_type AND qq.question_key = v_key) THEN
    RAISE EXCEPTION 'question is not part of this quiz';
  END IF;

  -- First answer wins. The key is shared by all language versions of a question,
  -- so switching language does not reopen it.
  INSERT INTO quiz_answer_log (profile_id, quiz_id, question_type, question_key, question_id, chosen_option, is_correct)
  VALUES (v_uid, p_quiz_id, p_question_type, v_key, p_question_id, p_chosen,
          CASE WHEN p_chosen IS NULL THEN NULL ELSE (p_chosen = v_correct) END)
  ON CONFLICT (profile_id, quiz_id, question_type, question_key) WHERE attempt_id IS NULL DO NOTHING
  RETURNING * INTO v_log;
  IF FOUND THEN
    v_new := true;
  ELSE
    SELECT * INTO v_log FROM quiz_answer_log l
    WHERE l.profile_id = v_uid AND l.quiz_id = p_quiz_id AND l.question_type = p_question_type
      AND l.question_key = v_key AND l.attempt_id IS NULL;
  END IF;

  RETURN QUERY SELECT v_log.is_correct, v_correct, v_log.chosen_option, NOT v_new;
END;
$$;

REVOKE ALL ON FUNCTION public.answer_quiz_question(text, text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.answer_quiz_question(text, text, uuid, text) TO authenticated, service_role;

DROP FUNCTION IF EXISTS public.guests_can_play_quizzes();
DELETE FROM public.site_settings WHERE key IN ('pilot_guests_can_play_quizzes', 'pilot_guest_nudge');
