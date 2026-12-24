-- Undoes 20261224000400_live_next_quiz.sql: restores the earlier functions, then drops what it added.
-- Quizzes already played stay, as separate games. Run this before the rollback of 20261224000300.

BEGIN;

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

CREATE OR REPLACE FUNCTION public.live_host_state(p_session uuid) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  s     live_sessions%ROWTYPE;
  qrow  live_session_questions%ROWTYPE;
  v_out jsonb;
  v_cnt int;
  v_ans int;
BEGIN
  s := live__host_session(p_session);
  SELECT count(*) INTO v_cnt FROM live_players p WHERE p.session_id = s.id AND NOT p.removed;
  v_out := jsonb_build_object(
    'session_id', s.id, 'quiz_id', s.quiz_id, 'title', s.title, 'mode', s.mode, 'join_code', s.join_code,
    'status', s.status,
    'phase', CASE WHEN s.status = 'question' AND s.question_started_at > now() THEN 'ready' ELSE s.status END,
    'ready_ms', CASE WHEN s.status = 'question' AND s.question_started_at > now()
                     THEN (extract(epoch FROM (s.question_started_at - now())) * 1000)::int END,
    'question_number', s.current_idx + 1, 'question_count', s.question_count,
    'paused', s.paused_at IS NOT NULL, 'locked', s.locked, 'explain_now', s.explain_now,
    'remaining_ms', live__remaining_ms(s), 'settings', s.settings, 'player_limit', s.player_limit,
    'players', v_cnt, 'skipped', s.current_idx = ANY (s.skipped),
    'is_last', s.current_idx + 1 >= s.question_count,
    'lb_after', live__lb_after(s, s.current_idx));

  IF s.status = 'lobby' THEN
    v_out := v_out || jsonb_build_object('lobby', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname) ORDER BY p.joined_at DESC), '[]'::jsonb)
      FROM (SELECT * FROM live_players p WHERE p.session_id = s.id AND NOT p.removed ORDER BY p.joined_at DESC LIMIT 200) p));
  END IF;

  IF s.status IN ('question', 'reveal', 'leaderboard') AND s.current_idx >= 0 THEN
    SELECT * INTO qrow FROM live_session_questions WHERE session_id = s.id AND idx = s.current_idx;
    SELECT count(*) INTO v_ans FROM live_answers a WHERE a.session_id = s.id AND a.idx = s.current_idx;
    v_out := v_out || jsonb_build_object(
      'question', jsonb_build_object('idx', qrow.idx, 'text', qrow.question, 'options', to_jsonb(qrow.options),
                                     'image_url', qrow.image_url, 'correct_option', qrow.correct_option,
                                     'explanation', qrow.explanation),
      'answered', v_ans,
      'counts', (SELECT COALESCE(jsonb_object_agg(o, (SELECT count(*) FROM live_answers a
                                                       WHERE a.session_id = s.id AND a.idx = s.current_idx AND a.chosen_option = o)), '{}'::jsonb)
                 FROM unnest(qrow.options) o),
      'next_question', (SELECT n.question FROM live_session_questions n WHERE n.session_id = s.id AND n.idx = s.current_idx + 1));
  END IF;

  IF s.status IN ('reveal', 'leaderboard', 'ended') THEN
    v_out := v_out || jsonb_build_object('top', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id, 'nickname', t.nickname, 'score', t.score, 'correct', t.correct_count)
                                ORDER BY t.score DESC, t.joined_at), '[]'::jsonb)
      FROM (SELECT * FROM live_players p WHERE p.session_id = s.id AND NOT p.removed
            ORDER BY p.score DESC, p.joined_at LIMIT 10) t));
  END IF;
  RETURN v_out;
END;
$$;

CREATE OR REPLACE FUNCTION public.live_cleanup() RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v int;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT is_admin() THEN RAISE EXCEPTION 'admins only' USING ERRCODE = '42501'; END IF;
  UPDATE live_sessions SET status = 'ended', ended_at = now()
  WHERE status <> 'ended' AND last_activity_at < now() - interval '1 day';
  DELETE FROM live_players p USING live_sessions s
  WHERE p.session_id = s.id AND s.status = 'ended' AND s.ended_at < now() - interval '90 days';
  GET DIAGNOSTICS v = ROW_COUNT;
  DELETE FROM live_session_questions q USING live_sessions s
  WHERE q.session_id = s.id AND s.status = 'ended' AND s.ended_at < now() - interval '90 days';
  RETURN v;
END;
$$;

DROP FUNCTION IF EXISTS public.live_next_quiz(uuid, text, uuid, jsonb);
DROP FUNCTION IF EXISTS public.live_follow(uuid, uuid, text);
DROP FUNCTION IF EXISTS public.live_overall_results(uuid);
DROP FUNCTION IF EXISTS public.live__save_overall(uuid);
DROP FUNCTION IF EXISTS public.live__overall_top(uuid, int);
DROP FUNCTION IF EXISTS public.live__open_next(uuid);
DROP TABLE IF EXISTS public.live_overall;
DROP INDEX IF EXISTS public.uq_live_players_person;
ALTER TABLE public.live_players DROP COLUMN IF EXISTS person_id;
ALTER TABLE public.live_sessions DROP COLUMN IF EXISTS next_session_id;
ALTER TABLE public.live_sessions DROP COLUMN IF EXISTS round;
ALTER TABLE public.live_sessions DROP COLUMN IF EXISTS series_id;

COMMIT;
