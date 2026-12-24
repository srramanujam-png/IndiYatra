-- 20261224000300_live_phone_results.sql  (IYMenti phase 3)
-- New game setting 'phone_results': after each reveal, participants' screens show how everyone answered.
-- For online and remote games, where participants can't see the host's screen. Off by default.
--   * Totals reach phones only after the reveal, never while a question is open.
--   * The host can switch it on or off during a game. Friends games may use it too.
-- Run after 20261224000100 and 20261224000200. Safe to re-run.
-- Rollback: supabase/rollback/20261224000300_live_phone_results_rollback.sql

BEGIN;

ALTER TABLE public.live_session_questions ADD COLUMN IF NOT EXISTS counts jsonb;   -- { option: answers }, set at the reveal

CREATE OR REPLACE FUNCTION public.live__defaults() RETURNS jsonb
  LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_build_object(
    'questions',        'all',      -- 'all' | 'random'
    'random_n',         10,
    'order',            'quiz',     -- 'quiz' | 'shuffle'
    'time_limit',       20,         -- seconds; null = no limit
    'ready_countdown',  true,       -- 3 s "get ready" before answers open
    'end_early',        true,       -- presenter reveals once everyone has answered
    'auto_advance',     0,          -- 0 = manual; 5 or 10 s after the reveal
    'scoring',          'speed',    -- 'speed' | 'fixed' | 'none'
    'streak',           false,
    'allow_change',     false,
    'leaderboard',      'every',    -- 'every' | 'every3' | 'end' | 'never'
    'live_bars',        false,
    'phone_results',    false,      -- answer distribution on participants' screens after each reveal
    'podium',           3,
    'show_rank',        true,
    'show_image',       true,
    'show_explanation', 'host',     -- 'never' | 'host' | 'always'
    'late_join',        'always',   -- 'always' | 'until' | 'closed'
    'late_join_until',  3,          -- with 'until': joining stops once this question number has started
    'large_text',       false,
    'sound',            true
  );
$$;

CREATE OR REPLACE FUNCTION public.live__score(p_session uuid, p_idx int, p_skip boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE s live_sessions%ROWTYPE; v_limit_ms numeric;
BEGIN
  SELECT * INTO s FROM live_sessions WHERE id = p_session FOR UPDATE;
  IF s.revealed_idx >= p_idx THEN RETURN; END IF;   -- already scored
  IF p_skip THEN
    UPDATE live_sessions SET revealed_idx = p_idx, skipped = array_append(skipped, p_idx) WHERE id = p_session;
    RETURN;
  END IF;
  v_limit_ms := ((s.settings ->> 'time_limit')::numeric + s.extra_seconds) * 1000;

  UPDATE live_answers a SET points =
    CASE WHEN NOT a.is_correct OR s.settings ->> 'scoring' = 'none' THEN 0
         ELSE (CASE WHEN s.settings ->> 'scoring' = 'fixed' THEN 100
                    WHEN v_limit_ms IS NULL OR v_limit_ms <= 0 THEN 1000
                    ELSE greatest(500, round(1000 - 500 * least(a.elapsed_ms, v_limit_ms) / v_limit_ms))::int END)
              + (CASE WHEN (s.settings ->> 'streak')::boolean THEN least(100 * p.streak, 500) ELSE 0 END)
    END
  FROM live_players p
  WHERE a.session_id = p_session AND a.idx = p_idx AND p.id = a.player_id;

  UPDATE live_players p SET
    score         = p.score + COALESCE(a.points, 0),
    correct_count = p.correct_count + CASE WHEN a.is_correct THEN 1 ELSE 0 END,
    streak        = CASE WHEN a.is_correct THEN p.streak + 1 ELSE 0 END
  FROM live_players p2
  LEFT JOIN live_answers a ON a.player_id = p2.id AND a.idx = p_idx
  WHERE p.id = p2.id AND p.session_id = p_session;

  -- Count the answers once, here, so thousands of phones can read the result without counting again.
  UPDATE live_session_questions q SET counts = (
    SELECT jsonb_object_agg(o, (SELECT count(*) FROM live_answers a
                                WHERE a.session_id = p_session AND a.idx = p_idx AND a.chosen_option = o))
    FROM unnest(q.options) o)
  WHERE q.session_id = p_session AND q.idx = p_idx;

  UPDATE live_sessions SET revealed_idx = p_idx WHERE id = p_session;
END;
$$;

CREATE OR REPLACE FUNCTION public.live_player_state(p_session uuid, p_player uuid, p_secret text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  me     live_players%ROWTYPE;
  s      live_sessions%ROWTYPE;
  qrow   live_session_questions%ROWTYPE;
  a      live_answers%ROWTYPE;
  v_out  jsonb;
  v_rank int;
  v_cnt  int;
  v_phase text;
  v_revealed boolean;
BEGIN
  me := live__player(p_session, p_player, p_secret);
  PERFORM live__expire(p_session);
  SELECT * INTO s FROM live_sessions WHERE id = p_session;
  SELECT count(*) INTO v_cnt FROM live_players p WHERE p.session_id = s.id AND NOT p.removed;

  IF me.removed THEN RETURN jsonb_build_object('phase', 'removed', 'title', s.title); END IF;

  v_phase := CASE WHEN s.status = 'question' AND s.question_started_at > now() THEN 'ready' ELSE s.status END;
  v_revealed := s.status IN ('reveal', 'leaderboard') AND s.revealed_idx = s.current_idx;

  SELECT 1 + count(*) INTO v_rank FROM live_players p
  WHERE p.session_id = s.id AND NOT p.removed AND (p.score > me.score OR (p.score = me.score AND p.joined_at < me.joined_at));

  v_out := jsonb_build_object(
    'phase', v_phase, 'title', s.title, 'paused', s.paused_at IS NOT NULL,
    'question_number', s.current_idx + 1, 'question_count', s.question_count,
    'players', v_cnt, 'nickname', me.nickname, 'score', me.score, 'streak', me.streak,
    'rank', CASE WHEN (s.settings ->> 'show_rank')::boolean OR s.status = 'ended' THEN v_rank END,
    'time_limit', (s.settings ->> 'time_limit')::int,
    'large_text', (s.settings ->> 'large_text')::boolean,
    'ready_ms', CASE WHEN v_phase = 'ready' THEN (extract(epoch FROM (s.question_started_at - now())) * 1000)::int END,
    'remaining_ms', live__remaining_ms(s),
    'skipped', s.current_idx = ANY (s.skipped));

  IF s.status IN ('question', 'reveal', 'leaderboard') AND s.current_idx >= 0 THEN
    SELECT * INTO qrow FROM live_session_questions WHERE session_id = s.id AND idx = s.current_idx;
    SELECT * INTO a FROM live_answers WHERE player_id = me.id AND idx = s.current_idx;
    v_out := v_out || jsonb_build_object(
      'question', CASE WHEN v_phase = 'ready' THEN NULL ELSE jsonb_build_object(
          'idx', qrow.idx, 'text', qrow.question, 'options', to_jsonb(qrow.options),
          'image_url', CASE WHEN (s.settings ->> 'show_image')::boolean THEN qrow.image_url END) END,
      'my_answer', a.chosen_option);
    IF v_revealed THEN
      v_out := v_out || jsonb_build_object(
        'correct_option', qrow.correct_option,
        'my_correct', a.is_correct,
        'my_points', COALESCE(a.points, 0),
        'results', CASE WHEN COALESCE((s.settings ->> 'phone_results')::boolean, false) THEN qrow.counts END,
        'explanation', CASE WHEN s.settings ->> 'show_explanation' = 'always'
                              OR (s.settings ->> 'show_explanation' = 'host' AND s.explain_now) THEN qrow.explanation END);
    END IF;
  END IF;

  IF s.status = 'leaderboard' OR s.status = 'ended' THEN
    v_out := v_out || jsonb_build_object('top', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('nickname', t.nickname, 'score', t.score) ORDER BY t.score DESC, t.joined_at), '[]'::jsonb)
      FROM (SELECT p.nickname, p.score, p.joined_at FROM live_players p
            WHERE p.session_id = s.id AND NOT p.removed ORDER BY p.score DESC, p.joined_at
            LIMIT CASE WHEN s.status = 'ended' THEN (s.settings ->> 'podium')::int ELSE 5 END) t));
  END IF;
  RETURN v_out;
END;
$$;

CREATE OR REPLACE FUNCTION public.live_host_action(p_session uuid, p_action text, p_arg jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  s       live_sessions%ROWTYPE;
  v_ready interval;
BEGIN
  s := live__host_session(p_session);
  IF s.status = 'ended' AND p_action <> 'remove_player' THEN RAISE EXCEPTION 'This game has ended'; END IF;
  v_ready := CASE WHEN (s.settings ->> 'ready_countdown')::boolean THEN interval '3 seconds' ELSE interval '0' END;

  CASE p_action
  WHEN 'start', 'next' THEN
    IF s.status = 'question' THEN
      -- Next during a question = reveal it.
      PERFORM live__score(s.id, s.current_idx, false);
      UPDATE live_sessions SET status = 'reveal', paused_at = NULL WHERE id = s.id;
    ELSIF s.status = 'reveal' AND live__lb_after(s, s.current_idx) AND s.current_idx + 1 < s.question_count THEN
      UPDATE live_sessions SET status = 'leaderboard' WHERE id = s.id;
    ELSIF s.current_idx + 1 >= s.question_count AND s.status <> 'lobby' THEN
      UPDATE live_sessions SET status = 'ended', ended_at = now() WHERE id = s.id;
    ELSE
      UPDATE live_sessions SET status = 'question', current_idx = s.current_idx + 1,
             question_started_at = now() + v_ready, paused_at = NULL, extra_seconds = 0, explain_now = false
      WHERE id = s.id;
    END IF;
  WHEN 'reveal' THEN
    IF s.status <> 'question' THEN RAISE EXCEPTION 'No question is open'; END IF;
    PERFORM live__score(s.id, s.current_idx, false);
    UPDATE live_sessions SET status = 'reveal', paused_at = NULL WHERE id = s.id;
  WHEN 'skip' THEN
    IF s.status <> 'question' THEN RAISE EXCEPTION 'No question is open'; END IF;
    PERFORM live__score(s.id, s.current_idx, true);
    UPDATE live_sessions SET status = 'reveal', paused_at = NULL WHERE id = s.id;
  WHEN 'leaderboard' THEN
    IF s.status = 'reveal' THEN UPDATE live_sessions SET status = 'leaderboard' WHERE id = s.id;
    ELSIF s.status = 'leaderboard' THEN UPDATE live_sessions SET status = 'reveal' WHERE id = s.id;
    END IF;
  WHEN 'back' THEN
    IF s.status = 'leaderboard' THEN UPDATE live_sessions SET status = 'reveal' WHERE id = s.id; END IF;
  WHEN 'pause' THEN
    IF s.status = 'question' AND s.paused_at IS NULL THEN UPDATE live_sessions SET paused_at = greatest(now(), s.question_started_at) WHERE id = s.id; END IF;
  WHEN 'resume' THEN
    IF s.paused_at IS NOT NULL THEN
      UPDATE live_sessions SET question_started_at = s.question_started_at + (now() - s.paused_at), paused_at = NULL WHERE id = s.id;
    END IF;
  WHEN 'add_time' THEN
    IF s.status = 'question' AND (s.settings ->> 'time_limit') IS NOT NULL THEN
      UPDATE live_sessions SET extra_seconds = s.extra_seconds + 10 WHERE id = s.id;
    END IF;
  WHEN 'explain' THEN
    UPDATE live_sessions SET explain_now = NOT s.explain_now WHERE id = s.id;
  WHEN 'lock' THEN
    UPDATE live_sessions SET locked = true WHERE id = s.id;
  WHEN 'unlock' THEN
    UPDATE live_sessions SET locked = false WHERE id = s.id;
  WHEN 'remove_player' THEN
    UPDATE live_players SET removed = true WHERE session_id = s.id AND id = (p_arg ->> 'player_id')::uuid;
  WHEN 'set' THEN
    -- Mid-game changes to the settings that allow it.
    UPDATE live_sessions SET settings = settings || (
      SELECT COALESCE(jsonb_object_agg(e.key, e.value), '{}'::jsonb) FROM jsonb_each(COALESCE(p_arg, '{}'::jsonb)) e
      WHERE e.key IN ('time_limit', 'ready_countdown', 'end_early', 'auto_advance', 'leaderboard', 'live_bars', 'phone_results',
                      'podium', 'show_rank', 'show_image', 'show_explanation', 'late_join', 'late_join_until',
                      'large_text', 'sound'))
    WHERE id = s.id;
    IF s.mode = 'admin' AND (p_arg ->> 'player_limit') IS NOT NULL THEN
      UPDATE live_sessions SET player_limit = greatest(player_limit, least((p_arg ->> 'player_limit')::int, 10000)) WHERE id = s.id;
    END IF;
  WHEN 'end' THEN
    UPDATE live_sessions SET status = 'ended', ended_at = now() WHERE id = s.id;
  ELSE
    RAISE EXCEPTION 'unknown action %', p_action;
  END CASE;

  UPDATE live_sessions SET last_activity_at = now() WHERE id = s.id;
  -- Keep a summary once a game ends (it outlives the 90-day clean-up).
  UPDATE live_sessions x SET summary = jsonb_build_object(
      'players', (SELECT count(*) FROM live_players p WHERE p.session_id = x.id AND NOT p.removed),
      'top', (SELECT COALESCE(jsonb_agg(jsonb_build_object('nickname', t.nickname, 'score', t.score) ORDER BY t.score DESC), '[]'::jsonb)
              FROM (SELECT p.nickname, p.score FROM live_players p WHERE p.session_id = x.id AND NOT p.removed
                    ORDER BY p.score DESC, p.joined_at LIMIT 10) t))
  WHERE x.id = s.id AND x.status = 'ended';
  RETURN jsonb_build_object('ok', true);
END;
$$;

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
