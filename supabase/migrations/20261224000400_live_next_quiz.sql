-- 20261224000400_live_next_quiz.sql  (IYMenti phase 3)
-- 1. Quiz after quiz: when a quiz ends, the host can start another. Participants move into its lobby by themselves
--    (same nickname, same join code). Every quiz starts at zero and keeps its own leaderboard and winners.
-- 2. Overall winners: "Finish and show overall winners" adds up each participant's points from all the quizzes.
-- 3. Repeated presses: a host press meant for a screen that has already moved on is ignored, and nothing can close
--    a question during "Get ready".
-- Run after 20261224000300. Safe to re-run. Rollback: supabase/rollback/20261224000400_live_next_quiz_rollback.sql

BEGIN;

-- ── Tables ───────────────────────────────────────────────────────────────────
ALTER TABLE public.live_sessions ADD COLUMN IF NOT EXISTS series_id uuid REFERENCES public.live_sessions(id) ON DELETE SET NULL;       -- the first quiz of the series; null = a single quiz
ALTER TABLE public.live_sessions ADD COLUMN IF NOT EXISTS round integer NOT NULL DEFAULT 1;
ALTER TABLE public.live_sessions ADD COLUMN IF NOT EXISTS next_session_id uuid REFERENCES public.live_sessions(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_live_sessions_series ON public.live_sessions (series_id) WHERE series_id IS NOT NULL;

-- The same participant across the quizzes of a series; null = their own id (first quiz they joined).
ALTER TABLE public.live_players ADD COLUMN IF NOT EXISTS person_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS uq_live_players_person ON public.live_players (session_id, person_id) WHERE person_id IS NOT NULL;

-- Overall result, worked out once when the host finishes, so phones only read their own row.
CREATE TABLE IF NOT EXISTS public.live_overall (
  series_id uuid NOT NULL REFERENCES public.live_sessions(id) ON DELETE CASCADE,
  person_id uuid NOT NULL,
  nickname  text NOT NULL,
  total     integer NOT NULL,
  correct   integer NOT NULL,
  rank      integer NOT NULL,
  scores    jsonb NOT NULL,           -- { round: points }
  PRIMARY KEY (series_id, person_id)
);
CREATE INDEX IF NOT EXISTS idx_live_overall_rank ON public.live_overall (series_id, rank);
ALTER TABLE public.live_overall ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.live_overall FROM PUBLIC, anon, authenticated;

-- ── Helpers (not callable by clients) ────────────────────────────────────────

-- The open quiz that follows this one in its series, if any (a phone may have slept through a whole quiz).
CREATE OR REPLACE FUNCTION public.live__open_next(p_session uuid) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT n.id FROM live_sessions s JOIN live_sessions n
    ON n.series_id = COALESCE(s.series_id, s.id) AND n.round > s.round AND n.status <> 'ended'
  WHERE s.id = p_session AND s.next_session_id IS NOT NULL ORDER BY n.round DESC LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.live__overall_top(p_series uuid, p_limit int) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_agg(jsonb_build_object('id', t.person_id, 'nickname', t.nickname, 'score', t.total) ORDER BY t.rank)
  FROM (SELECT * FROM live_overall o WHERE o.series_id = p_series ORDER BY o.rank LIMIT p_limit) t;
$$;

-- Adds up every quiz of the series. Ties go to whoever joined first, as on the leaderboard.
CREATE OR REPLACE FUNCTION public.live__save_overall(p_session uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_series uuid;
BEGIN
  SELECT COALESCE(s.series_id, s.id) INTO v_series FROM live_sessions s WHERE s.id = p_session;
  IF EXISTS (SELECT 1 FROM live_sessions s WHERE (s.id = v_series OR s.series_id = v_series) AND s.status <> 'ended') THEN
    RAISE EXCEPTION 'A quiz is still running. End it first.';
  END IF;
  DELETE FROM live_overall o WHERE o.series_id = v_series;
  INSERT INTO live_overall (series_id, person_id, nickname, total, correct, rank, scores)
  SELECT v_series, t.person, t.nickname, t.total, t.correct, row_number() OVER (ORDER BY t.total DESC, t.first_joined, t.person), t.scores
  FROM (
    SELECT COALESCE(p.person_id, p.id) AS person, (array_agg(p.nickname ORDER BY s.round DESC))[1] AS nickname,
           sum(p.score)::int AS total, sum(p.correct_count)::int AS correct, min(p.joined_at) AS first_joined,
           jsonb_object_agg(s.round, p.score) AS scores
    FROM live_players p JOIN live_sessions s ON s.id = p.session_id
    WHERE s.id = v_series OR s.series_id = v_series
    GROUP BY 1 HAVING NOT bool_or(p.removed)
  ) t;
END;
$$;
REVOKE ALL ON FUNCTION public.live__open_next(uuid), public.live__overall_top(uuid, int), public.live__save_overall(uuid)
  FROM PUBLIC, anon, authenticated;

-- ── Host: start another quiz for the same participants ───────────────────────
CREATE OR REPLACE FUNCTION public.live_next_quiz(
  p_session uuid, p_quiz_id text DEFAULT NULL, p_custom_quiz uuid DEFAULT NULL, p_settings jsonb DEFAULT '{}'::jsonb
) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  s        live_sessions%ROWTYPE;
  v_new    jsonb;
  v_id     uuid;
  v_series uuid;
BEGIN
  PERFORM live__host_session(p_session);
  SELECT * INTO s FROM live_sessions WHERE id = p_session FOR UPDATE;
  IF s.next_session_id IS NOT NULL THEN RAISE EXCEPTION 'Another quiz has already been started after this one'; END IF;
  IF s.status <> 'ended' THEN RAISE EXCEPTION 'End this quiz first'; END IF;
  v_series := COALESCE(s.series_id, s.id);

  v_new := live_create_session(p_quiz_id, s.mode, p_settings, s.language, p_custom_quiz);   -- same checks and limits as any new game
  v_id  := (v_new ->> 'session_id')::uuid;

  -- Keep the join code people already have, unless another open game has taken it meanwhile.
  BEGIN
    UPDATE live_sessions SET join_code = s.join_code WHERE id = v_id;
    v_new := v_new || jsonb_build_object('join_code', s.join_code);
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  UPDATE live_sessions SET series_id = v_series, round = s.round + 1 WHERE id = v_id;
  UPDATE live_sessions SET series_id = v_series, next_session_id = v_id WHERE id = s.id;
  DELETE FROM live_overall o WHERE o.series_id = v_series;   -- the host carried on after all; totals are redone at the end
  RETURN v_new;
END;
$$;

-- ── Participant: move to the next quiz (their phone calls this by itself) ─────
CREATE OR REPLACE FUNCTION public.live_follow(p_session uuid, p_player uuid, p_secret text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  me       live_players%ROWTYPE;
  n        live_sessions%ROWTYPE;
  p        live_players%ROWTYPE;
  v_person uuid;
  v_try    text;
  v_n      int := 1;
BEGIN
  me := live__player(p_session, p_player, p_secret);
  IF me.removed THEN RAISE EXCEPTION 'You were removed from this game'; END IF;
  -- Serialise with other joins, so the player limit holds.
  SELECT * INTO n FROM live_sessions WHERE id = live__open_next(p_session) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No other quiz has started'; END IF;
  v_person := COALESCE(me.person_id, me.id);

  SELECT * INTO p FROM live_players x WHERE x.session_id = n.id AND x.person_id = v_person;
  IF NOT FOUND THEN
    IF (SELECT count(*) FROM live_players x WHERE x.session_id = n.id AND NOT x.removed) >= n.player_limit THEN
      RAISE EXCEPTION 'This game is full';
    END IF;
    v_try := me.nickname;
    WHILE EXISTS (SELECT 1 FROM live_players x WHERE x.session_id = n.id AND lower(x.nickname) = lower(v_try)) LOOP
      v_n := v_n + 1;
      v_try := left(me.nickname, 17) || ' ' || v_n;
    END LOOP;
    INSERT INTO live_players (session_id, nickname, secret_hash, person_id)
    VALUES (n.id, v_try, me.secret_hash, v_person) RETURNING * INTO p;
  END IF;
  RETURN jsonb_build_object('session_id', n.id, 'player_id', p.id, 'secret', p_secret, 'nickname', p.nickname, 'code', n.join_code);
END;
$$;

-- ── Host: overall results for the CSV ────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.live_overall_results(p_session uuid) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE s live_sessions%ROWTYPE; v_series uuid;
BEGIN
  s := live__host_session(p_session);
  v_series := COALESCE(s.series_id, s.id);
  RETURN jsonb_build_object(
    'quizzes', (SELECT jsonb_agg(jsonb_build_object('round', x.round, 'title', x.title) ORDER BY x.round)
                FROM live_sessions x WHERE x.id = v_series OR x.series_id = v_series),
    'rows', (SELECT COALESCE(jsonb_agg(jsonb_build_object('rank', o.rank, 'nickname', o.nickname, 'total', o.total,
                                                         'correct', o.correct, 'scores', o.scores) ORDER BY o.rank), '[]'::jsonb)
             FROM live_overall o WHERE o.series_id = v_series));
END;
$$;

REVOKE ALL ON FUNCTION public.live_next_quiz(uuid, text, uuid, jsonb), public.live_follow(uuid, uuid, text),
  public.live_overall_results(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.live_follow(uuid, uuid, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.live_next_quiz(uuid, text, uuid, jsonb), public.live_overall_results(uuid) TO authenticated, service_role;

-- ── Existing functions, with the additions above ─────────────────────────────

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
  v_series uuid;
  o      live_overall%ROWTYPE;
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
  IF s.status = 'ended' THEN
    v_series := COALESCE(s.series_id, s.id);
    v_out := v_out || jsonb_build_object('round', s.round, 'next', live__open_next(s.id) IS NOT NULL);
    SELECT * INTO o FROM live_overall x WHERE x.series_id = v_series AND x.person_id = COALESCE(me.person_id, me.id);
    IF FOUND THEN
      v_out := v_out || jsonb_build_object('overall', jsonb_build_object(
        'rank', o.rank, 'total', o.total,
        'people', (SELECT count(*) FROM live_overall x WHERE x.series_id = v_series),
        'quizzes', (SELECT max(x.round) FROM live_sessions x WHERE x.id = v_series OR x.series_id = v_series),
        'top', live__overall_top(v_series, (s.settings ->> 'podium')::int)));
    END IF;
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
  -- One press at a time: a second press waits here, then sees the screen the first one moved to.
  SELECT * INTO s FROM live_sessions WHERE id = p_session FOR UPDATE;
  IF p_action IN ('start', 'next', 'reveal', 'skip') THEN
    -- 'expect' is the screen the host was looking at ("status:question"). If the game has moved on, ignore the press.
    IF p_arg ? 'expect' AND p_arg ->> 'expect' <> s.status || ':' || s.current_idx THEN
      RETURN jsonb_build_object('ok', true, 'ignored', true);
    END IF;
    -- Nothing to stop yet during "Get ready".
    IF s.status = 'question' AND s.question_started_at > now() THEN
      RETURN jsonb_build_object('ok', true, 'ignored', true);
    END IF;
  END IF;
  IF p_action = 'finish_series' THEN
    PERFORM live__save_overall(s.id);
    RETURN jsonb_build_object('ok', true);
  END IF;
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
    'lb_after', live__lb_after(s, s.current_idx), 'round', s.round);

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
  IF s.status = 'ended' THEN
    v_out := v_out || jsonb_build_object(
      'next_session', s.next_session_id,
      'overall', live__overall_top(COALESCE(s.series_id, s.id), 10));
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
  DELETE FROM live_overall o USING live_sessions s
  WHERE o.series_id = s.id AND NOT EXISTS (
    SELECT 1 FROM live_sessions x WHERE (x.id = s.id OR x.series_id = s.id)
      AND (x.status <> 'ended' OR x.ended_at >= now() - interval '90 days'));
  RETURN v;
END;
$$;

COMMIT;
