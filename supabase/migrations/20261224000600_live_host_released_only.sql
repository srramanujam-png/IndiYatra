-- 20261224000600_live_host_released_only.sql  (IYMenti)
-- QuizHosts could see and host every IndiYatra quiz, including unpublished ones and those whose day has not opened.
-- Now they get only quizzes that are published and open, plus their own Google Sheet quizzes. Admins keep every quiz.
-- "Start another quiz" (live_next_quiz) goes through live_create_session, so it follows the same rule.
-- Run after 20261224000500. Safe to re-run. If 000100 to 000300 are ever run again, run this one again after them.
-- Rollback: supabase/rollback/20261224000600_live_host_released_only_rollback.sql

BEGIN;

-- Quizzes a person may run. Admins: every quiz. Everyone else: published and opened.
CREATE OR REPLACE FUNCTION public.live_quiz_catalog(p_search text DEFAULT NULL, p_limit int DEFAULT 60)
RETURNS TABLE(quiz_id text, title text, description text, question_count integer, is_published boolean, released boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT qs.quiz_id, qs.title, qs.description,
         (SELECT count(DISTINCT qq.question_key)::int FROM quiz_questions qq
           WHERE qq.quiz_id = qs.quiz_id AND qq.question_key IS NOT NULL),
         qs.is_published,
         (qs.lesson_id IS NULL OR is_lesson_released(qs.lesson_id))
  FROM quiz_sets qs
  WHERE auth.uid() IS NOT NULL
    AND (is_admin()
         OR (qs.is_published AND (qs.lesson_id IS NULL OR is_lesson_released(qs.lesson_id))))
    AND (p_search IS NULL OR p_search = '' OR qs.title ILIKE '%' || p_search || '%' OR qs.quiz_id ILIKE p_search || '%')
  ORDER BY qs.title
  LIMIT greatest(1, least(p_limit, 200));
$$;

-- As in 20261224000300, plus the release check for QuizHosts.
CREATE OR REPLACE FUNCTION public.live_create_session(
  p_quiz_id text DEFAULT NULL, p_mode text DEFAULT 'admin', p_settings jsonb DEFAULT '{}'::jsonb,
  p_language text DEFAULT 'LANG_03', p_custom_quiz uuid DEFAULT NULL
) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid    uuid := auth.uid();
  c        live_config%ROWTYPE;
  q        quiz_sets%ROWTYPE;
  cq       live_custom_quizzes%ROWTYPE;
  v_title  text;
  v_set    jsonb;
  v_quick  jsonb;
  v_limit  int;
  v_code   text;
  v_id     uuid;
  v_count  int;
  v_n      int;
  k        text;
BEGIN
  IF v_uid IS NULL OR COALESCE((auth.jwt() ->> 'is_anonymous')::boolean, false) THEN
    RAISE EXCEPTION 'Sign in to host a live quiz' USING ERRCODE = '28000';
  END IF;
  IF p_mode NOT IN ('admin', 'friends') THEN RAISE EXCEPTION 'invalid mode'; END IF;
  IF (p_quiz_id IS NULL) = (p_custom_quiz IS NULL) THEN RAISE EXCEPTION 'Choose one quiz'; END IF;
  SELECT * INTO c FROM live_config WHERE id;

  IF p_custom_quiz IS NOT NULL THEN
    SELECT * INTO cq FROM live_custom_quizzes WHERE id = p_custom_quiz;
    IF NOT FOUND THEN RAISE EXCEPTION 'Quiz not found'; END IF;
    IF cq.disabled THEN RAISE EXCEPTION 'This quiz has been disabled by IndiYatra'; END IF;
    IF NOT live__is_admin_host() OR (cq.owner_id <> v_uid AND NOT is_admin()) THEN
      RAISE EXCEPTION 'Only the QuizHost who imported this quiz can host it' USING ERRCODE = '42501';
    END IF;
    IF p_mode <> 'admin' THEN RAISE EXCEPTION 'invalid mode'; END IF;
    v_title := cq.title;
  ELSE
    SELECT * INTO q FROM quiz_sets WHERE quiz_id = p_quiz_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Quiz not found'; END IF;
    v_title := q.title;
  END IF;

  IF p_mode = 'admin' THEN
    IF NOT live__is_admin_host() THEN RAISE EXCEPTION 'Only IndiYatra hosts can run full games' USING ERRCODE = '42501'; END IF;
    -- QuizHosts wait for the release day, like everyone else. Admins may run any quiz.
    IF p_custom_quiz IS NULL AND NOT is_admin()
       AND NOT (q.is_published AND (q.lesson_id IS NULL OR is_lesson_released(q.lesson_id))) THEN
      RAISE EXCEPTION 'This quiz is not open yet' USING ERRCODE = '42501';
    END IF;
    v_set   := live__defaults() || COALESCE(p_settings, '{}'::jsonb);
    v_limit := greatest(1, least(COALESCE((p_settings ->> 'player_limit')::int, 500), 10000));
  ELSE
    IF c.friends_mode = 'off' OR (c.friends_mode = 'admins' AND NOT live__is_admin_host()) THEN
      RAISE EXCEPTION 'Play with friends is switched off right now' USING ERRCODE = '42501';
    END IF;
    IF NOT q.is_published OR NOT (q.lesson_id IS NULL OR is_lesson_released(q.lesson_id)) THEN
      RAISE EXCEPTION 'This quiz is not open yet';
    END IF;
    PERFORM live__expire(s.id) FROM live_sessions s WHERE s.host_id = v_uid AND s.status <> 'ended' AND s.mode = 'friends';
    IF EXISTS (SELECT 1 FROM live_sessions s WHERE s.host_id = v_uid AND s.mode = 'friends' AND s.status <> 'ended') THEN
      RAISE EXCEPTION 'You already have a game running. End it to start another.';
    END IF;
    SELECT count(*) INTO v_count FROM live_sessions s
    WHERE s.host_id = v_uid AND s.mode = 'friends' AND s.created_at > now() - interval '1 day';
    IF v_count >= c.friends_daily_limit THEN
      RAISE EXCEPTION 'You have hosted % games today. Try again tomorrow.', v_count;
    END IF;
    IF EXISTS (SELECT 1 FROM live_sessions s
               WHERE s.mode = 'admin' AND s.status <> 'ended' AND s.last_activity_at > now() - interval '15 minutes'
                 AND (SELECT count(*) FROM live_players p WHERE p.session_id = s.id AND NOT p.removed) > c.busy_threshold) THEN
      RAISE EXCEPTION 'Busy right now, try again shortly.';
    END IF;
    v_quick := '{}'::jsonb;
    FOREACH k IN ARRAY ARRAY['questions', 'random_n', 'order', 'time_limit', 'scoring', 'leaderboard', 'late_join', 'late_join_until', 'phone_results'] LOOP
      IF p_settings ? k THEN v_quick := v_quick || jsonb_build_object(k, p_settings -> k); END IF;
    END LOOP;
    v_set   := live__defaults() || v_quick;
    v_limit := c.friends_max_players;
  END IF;

  IF (v_set ->> 'time_limit') IS NOT NULL AND (v_set ->> 'time_limit')::int NOT BETWEEN 5 AND 300 THEN
    RAISE EXCEPTION 'time_limit must be 5 to 300 seconds';
  END IF;
  IF v_set ->> 'scoring' NOT IN ('speed', 'fixed', 'none') THEN RAISE EXCEPTION 'invalid scoring'; END IF;

  LOOP
    v_code := lpad((floor(random() * 900000) + 100000)::int::text, 6, '0');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM live_sessions s WHERE s.join_code = v_code AND s.status <> 'ended');
  END LOOP;

  v_id := gen_random_uuid();
  INSERT INTO live_sessions (id, quiz_id, custom_quiz_id, title, host_id, mode, join_code, settings, language, player_limit, question_count)
  VALUES (v_id, CASE WHEN p_custom_quiz IS NULL THEN q.quiz_id END, p_custom_quiz, v_title, v_uid, p_mode, v_code, v_set,
          COALESCE(p_language, 'LANG_03'), v_limit, 0);

  v_n := CASE WHEN v_set ->> 'questions' = 'random' THEN greatest(1, (v_set ->> 'random_n')::int) ELSE NULL END;

  IF p_custom_quiz IS NOT NULL THEN
    INSERT INTO live_session_questions (session_id, idx, question_type, question_key, question_id, question, options, correct_option, explanation, image_url)
    SELECT v_id,
           (row_number() OVER (ORDER BY CASE WHEN v_set ->> 'order' = 'shuffle' THEN random() END, picked.idx) - 1)::int,
           'custom', picked.idx, p_custom_quiz, picked.question,
           (SELECT array_agg(o ORDER BY random()) FROM unnest(picked.correct_option || picked.wrong_options) o),
           picked.correct_option, picked.explanation, picked.image_url
    FROM (SELECT * FROM live_custom_questions cq2 WHERE cq2.quiz_id = p_custom_quiz
          ORDER BY CASE WHEN v_n IS NOT NULL THEN random() END, cq2.idx LIMIT v_n) picked;
  ELSE
    INSERT INTO live_session_questions (session_id, idx, question_type, question_key, question_id, question, options, correct_option, explanation, image_url)
    SELECT v_id,
           (row_number() OVER (ORDER BY CASE WHEN v_set ->> 'order' = 'shuffle' THEN random() END, picked.sort_order, picked.question_key) - 1)::int,
           picked.question_type, picked.question_key, best.question_id, best.question,
           (SELECT array_agg(o ORDER BY random()) FROM unnest(best.opts) o),
           best.correct_option, best.explanation, best.image_url
    FROM (
      SELECT r.* FROM (
        SELECT DISTINCT ON (qq.question_type, qq.question_key) qq.question_type, qq.question_key, qq.sort_order
        FROM quiz_questions qq WHERE qq.quiz_id = q.quiz_id AND qq.question_key IS NOT NULL
        ORDER BY qq.question_type, qq.question_key, qq.sort_order
      ) r
      ORDER BY CASE WHEN v_n IS NOT NULL THEN random() END, r.sort_order
      LIMIT v_n
    ) picked
    CROSS JOIN LATERAL (
      SELECT u.* FROM (
        SELECT sq.question_id, sq.question, sq.correct_option, sq.language,
               ARRAY[sq.correct_option, sq.wrong_option_1, sq.wrong_option_2, sq.wrong_option_3] AS opts,
               (SELECT t.explanation FROM snippet_translations t WHERE t.snippet_id = sq.snippet_id
                 ORDER BY (t.language = p_language) DESC, (t.language = 'LANG_03') DESC LIMIT 1) AS explanation,
               (SELECT a.file_path FROM snippet_core sc JOIN asset_library a ON a.asset_id = sc.asset_id
                 WHERE sc.snippet_id = sq.snippet_id LIMIT 1) AS image_url
        FROM snippet_questions sq
        WHERE picked.question_type = 'snippet' AND sq.question_key = picked.question_key
        UNION ALL
        SELECT st.question_id, st.question, st.correct_option, st.language,
               ARRAY[st.correct_option, st.wrong_option_1, st.wrong_option_2, st.wrong_option_3],
               st.explanation,
               (SELECT a.file_path FROM asset_library a WHERE a.asset_id = st.asset_id LIMIT 1)
        FROM standalone_questions st
        WHERE picked.question_type = 'standalone' AND st.question_key = picked.question_key
      ) u
      ORDER BY (u.language = p_language) DESC, (u.language = 'LANG_03') DESC
      LIMIT 1
    ) best;
  END IF;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count = 0 THEN RAISE EXCEPTION 'This quiz has no questions yet'; END IF;
  UPDATE live_sessions SET question_count = v_count WHERE id = v_id;

  RETURN jsonb_build_object('session_id', v_id, 'join_code', v_code, 'question_count', v_count, 'mode', p_mode);
END;
$$;

COMMIT;
