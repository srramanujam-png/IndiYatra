-- ─────────────────────────────────────────────────────────────────────────────
-- 20261224000100_live_quiz.sql  (24 Dec 2026) · IYMenti phase 1: live quizzes
--
-- Adds live, Mentimeter-style games played from live.indiyatra.in on the
-- existing quizzes. Nothing existing is changed: new live_* tables only, each
-- reachable ONLY through the functions below (RLS on, no policies, no grants).
--
--   Hosts      Admins (is_admin()) and anyone added to live_hosts run full
--              ("admin") games: up to 10,000 players, every setting.
--              Any signed-in, non-guest user runs "friends" games: up to 20
--              players, quick settings only, 1 game at a time, 10 a day,
--              closed after 2 hours or 15 idle minutes (live_config switch).
--   Players    No account. live_join() returns a player id + secret that the
--              phone keeps; every player call carries both. (Not Supabase
--              anonymous sign-in: its per-IP limit would block a hall of
--              players on one Wi-Fi.)
--   Answers    Each game snapshots its questions with options shuffled once.
--              The correct option is stored in live_session_questions and is
--              returned to players only after the host reveals it. Scores are
--              computed in the database at reveal time.
--   Realtime   Clients get a "poke" on Realtime Broadcast channel
--              live:<session id> and then re-read their state through these
--              functions, so a forged broadcast can do no more than cause a
--              re-read.
--
-- Safe to re-run (idempotent). Rollback: supabase/rollback/20261224000100_live_quiz_rollback.sql
-- After applying: run supabase/tests/live_quiz_tests.sql (rolls back what it does).
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 1. Tables ────────────────────────────────────────────────────────────────

-- One row: switches for friends games. friends_mode: 'signed_in' | 'admins' | 'off'
CREATE TABLE IF NOT EXISTS public.live_config (
  id                 boolean PRIMARY KEY DEFAULT true CHECK (id),
  friends_mode       text    NOT NULL DEFAULT 'signed_in' CHECK (friends_mode IN ('signed_in', 'admins', 'off')),
  friends_capacity   integer NOT NULL DEFAULT 300,   -- players in all friends games together
  friends_max_players integer NOT NULL DEFAULT 20,
  friends_daily_limit integer NOT NULL DEFAULT 10,
  busy_threshold     integer NOT NULL DEFAULT 100,   -- an admin game this big pauses new friends games
  updated_at         timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.live_config (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

-- Extra people (besides admins) who may run full games.
CREATE TABLE IF NOT EXISTS public.live_hosts (
  profile_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  added_by   uuid,
  added_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.live_sessions (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id             text NOT NULL REFERENCES public.quiz_sets(quiz_id) ON DELETE CASCADE,
  title               text NOT NULL,
  host_id             uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  mode                text NOT NULL CHECK (mode IN ('admin', 'friends')),
  join_code           text NOT NULL,
  status              text NOT NULL DEFAULT 'lobby' CHECK (status IN ('lobby', 'question', 'reveal', 'leaderboard', 'ended')),
  current_idx         integer NOT NULL DEFAULT -1,
  question_started_at timestamptz,           -- answers open at this time (after the get-ready countdown)
  paused_at           timestamptz,
  extra_seconds       integer NOT NULL DEFAULT 0,
  revealed_idx        integer NOT NULL DEFAULT -1,
  skipped             integer[] NOT NULL DEFAULT '{}',
  explain_now         boolean NOT NULL DEFAULT false,   -- host chose to show the explanation on this reveal
  locked              boolean NOT NULL DEFAULT false,
  settings            jsonb NOT NULL,
  language            text NOT NULL DEFAULT 'LANG_03',
  player_limit        integer NOT NULL,
  question_count      integer NOT NULL,
  summary             jsonb,                  -- kept after players and answers are cleaned up
  created_at          timestamptz NOT NULL DEFAULT now(),
  last_activity_at    timestamptz NOT NULL DEFAULT now(),
  ended_at            timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_live_sessions_open_code ON public.live_sessions (join_code) WHERE status <> 'ended';
CREATE INDEX IF NOT EXISTS idx_live_sessions_host ON public.live_sessions (host_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_live_sessions_open ON public.live_sessions (mode) WHERE status <> 'ended';

CREATE TABLE IF NOT EXISTS public.live_session_questions (
  session_id     uuid NOT NULL REFERENCES public.live_sessions(id) ON DELETE CASCADE,
  idx            integer NOT NULL,
  question_type  text NOT NULL,
  question_key   integer NOT NULL,
  question_id    uuid NOT NULL,
  question       text NOT NULL,
  options        text[] NOT NULL,
  correct_option text NOT NULL,
  explanation    text,
  image_url      text,
  PRIMARY KEY (session_id, idx)
);

CREATE TABLE IF NOT EXISTS public.live_players (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id    uuid NOT NULL REFERENCES public.live_sessions(id) ON DELETE CASCADE,
  nickname      text NOT NULL,
  secret_hash   text NOT NULL,
  score         integer NOT NULL DEFAULT 0,
  streak        integer NOT NULL DEFAULT 0,
  correct_count integer NOT NULL DEFAULT 0,
  removed       boolean NOT NULL DEFAULT false,
  joined_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_live_players_nick ON public.live_players (session_id, lower(nickname));
CREATE INDEX IF NOT EXISTS idx_live_players_rank ON public.live_players (session_id, score DESC, joined_at);

CREATE TABLE IF NOT EXISTS public.live_answers (
  session_id    uuid NOT NULL REFERENCES public.live_sessions(id) ON DELETE CASCADE,
  player_id     uuid NOT NULL REFERENCES public.live_players(id) ON DELETE CASCADE,
  idx           integer NOT NULL,
  chosen_option text NOT NULL,
  is_correct    boolean NOT NULL,
  elapsed_ms    integer NOT NULL,
  points        integer NOT NULL DEFAULT 0,
  answered_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, idx)
);
CREATE INDEX IF NOT EXISTS idx_live_answers_q ON public.live_answers (session_id, idx);

ALTER TABLE public.live_config            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_hosts             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_sessions          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_session_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_players           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_answers           ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.live_config, public.live_hosts, public.live_sessions, public.live_session_questions,
              public.live_players, public.live_answers FROM PUBLIC, anon, authenticated;

-- ── 2. Helpers (not callable by clients) ─────────────────────────────────────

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

-- Is the signed-in user allowed to run full games?
CREATE OR REPLACE FUNCTION public.live__is_admin_host() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL
     AND NOT COALESCE((auth.jwt() ->> 'is_anonymous')::boolean, false)
     AND (is_admin() OR EXISTS (SELECT 1 FROM live_hosts h WHERE h.profile_id = auth.uid()));
$$;

-- Friends games end after 2 hours, or 15 minutes without a host action. Ends them; true if it did.
CREATE OR REPLACE FUNCTION public.live__expire(p_session uuid) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  UPDATE live_sessions s SET status = 'ended', ended_at = now()
  WHERE s.id = p_session AND s.mode = 'friends' AND s.status <> 'ended'
    AND (s.created_at < now() - interval '2 hours' OR s.last_activity_at < now() - interval '15 minutes');
  RETURN FOUND;
END;
$$;

-- Milliseconds left on the current question (null = no time limit). Frozen while paused.
CREATE OR REPLACE FUNCTION public.live__remaining_ms(s public.live_sessions) RETURNS integer
  LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN s.status <> 'question' OR s.question_started_at IS NULL THEN NULL
    WHEN (s.settings ->> 'time_limit') IS NULL THEN NULL
    ELSE greatest(0, (extract(epoch FROM (
           s.question_started_at
           + make_interval(secs => (s.settings ->> 'time_limit')::int + s.extra_seconds)
           - COALESCE(s.paused_at, now()))) * 1000)::int)
  END;
$$;

-- Player check: right session, right secret, not removed.
CREATE OR REPLACE FUNCTION public.live__player(p_session uuid, p_player uuid, p_secret text) RETURNS public.live_players
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v live_players%ROWTYPE;
BEGIN
  SELECT * INTO v FROM live_players p
  WHERE p.id = p_player AND p.session_id = p_session AND p.secret_hash = md5(COALESCE(p_secret, ''));
  IF NOT FOUND THEN RAISE EXCEPTION 'not in this game' USING ERRCODE = '42501'; END IF;
  RETURN v;
END;
$$;

-- Host check: returns the session if the caller runs it (or is an admin host).
CREATE OR REPLACE FUNCTION public.live__host_session(p_session uuid) RETURNS public.live_sessions
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE s live_sessions%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '28000'; END IF;
  PERFORM live__expire(p_session);
  SELECT * INTO s FROM live_sessions WHERE id = p_session;
  IF NOT FOUND THEN RAISE EXCEPTION 'game not found'; END IF;
  IF s.host_id <> auth.uid() AND NOT live__is_admin_host() THEN
    RAISE EXCEPTION 'not your game' USING ERRCODE = '42501';
  END IF;
  RETURN s;
END;
$$;

-- Should the leaderboard show after question idx (0-based)?
CREATE OR REPLACE FUNCTION public.live__lb_after(s public.live_sessions, p_idx int) RETURNS boolean
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE s.settings ->> 'leaderboard'
    WHEN 'every'  THEN true
    WHEN 'every3' THEN (p_idx + 1) % 3 = 0
    ELSE false END;
$$;

REVOKE ALL ON FUNCTION public.live__defaults(), public.live__is_admin_host(), public.live__expire(uuid),
  public.live__remaining_ms(public.live_sessions), public.live__player(uuid, uuid, text),
  public.live__host_session(uuid), public.live__lb_after(public.live_sessions, int) FROM PUBLIC, anon, authenticated;

-- ── 3. Host: who am I, which quizzes ─────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.live_whoami() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c live_config%ROWTYPE; v_guest boolean := COALESCE((auth.jwt() ->> 'is_anonymous')::boolean, false);
BEGIN
  SELECT * INTO c FROM live_config WHERE id;
  RETURN jsonb_build_object(
    'signed_in',   auth.uid() IS NOT NULL AND NOT v_guest,
    'admin_host',  live__is_admin_host(),
    'friends_mode', c.friends_mode,
    'can_friends', auth.uid() IS NOT NULL AND NOT v_guest
                   AND (c.friends_mode = 'signed_in' OR (c.friends_mode = 'admins' AND live__is_admin_host())),
    'friends_max_players', c.friends_max_players);
END;
$$;

-- Quizzes a host may run. Friends: published and opened. Admin hosts: every quiz.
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
    AND (live__is_admin_host()
         OR (qs.is_published AND (qs.lesson_id IS NULL OR is_lesson_released(qs.lesson_id))))
    AND (p_search IS NULL OR p_search = '' OR qs.title ILIKE '%' || p_search || '%' OR qs.quiz_id ILIKE p_search || '%')
  ORDER BY qs.title
  LIMIT greatest(1, least(p_limit, 200));
$$;

-- ── 4. Host: create a game ───────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.live_create_session(
  p_quiz_id text, p_mode text DEFAULT 'admin', p_settings jsonb DEFAULT '{}'::jsonb, p_language text DEFAULT 'LANG_03'
) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid    uuid := auth.uid();
  c        live_config%ROWTYPE;
  q        quiz_sets%ROWTYPE;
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
  SELECT * INTO c FROM live_config WHERE id;
  SELECT * INTO q FROM quiz_sets WHERE quiz_id = p_quiz_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Quiz not found'; END IF;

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
    -- Close this host's stale games first, then apply the limits.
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
    -- Friends games take only the quick settings.
    v_quick := '{}'::jsonb;
    FOREACH k IN ARRAY ARRAY['questions', 'random_n', 'order', 'time_limit', 'scoring', 'leaderboard', 'late_join', 'late_join_until'] LOOP
      IF p_settings ? k THEN v_quick := v_quick || jsonb_build_object(k, p_settings -> k); END IF;
    END LOOP;
    v_set   := live__defaults() || v_quick;
    v_limit := c.friends_max_players;
  END IF;

  -- Validate the values that drive scoring and timing.
  IF (v_set ->> 'time_limit') IS NOT NULL AND (v_set ->> 'time_limit')::int NOT BETWEEN 5 AND 300 THEN
    RAISE EXCEPTION 'time_limit must be 5 to 300 seconds';
  END IF;
  IF v_set ->> 'scoring' NOT IN ('speed', 'fixed', 'none') THEN RAISE EXCEPTION 'invalid scoring'; END IF;

  -- Unique 6-digit code among open games.
  LOOP
    v_code := lpad((floor(random() * 900000) + 100000)::int::text, 6, '0');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM live_sessions s WHERE s.join_code = v_code AND s.status <> 'ended');
  END LOOP;

  v_id := gen_random_uuid();
  INSERT INTO live_sessions (id, quiz_id, title, host_id, mode, join_code, settings, language, player_limit, question_count)
  VALUES (v_id, q.quiz_id, q.title, v_uid, p_mode, v_code, v_set, COALESCE(p_language, 'LANG_03'), v_limit, 0);

  -- Snapshot the questions: one language row per question key (asked → LANG_03 → any).
  v_n := CASE WHEN v_set ->> 'questions' = 'random' THEN greatest(1, (v_set ->> 'random_n')::int) ELSE NULL END;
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

  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count = 0 THEN RAISE EXCEPTION 'This quiz has no questions yet'; END IF;
  UPDATE live_sessions SET question_count = v_count WHERE id = v_id;

  RETURN jsonb_build_object('session_id', v_id, 'join_code', v_code, 'question_count', v_count, 'mode', p_mode);
END;
$$;

-- ── 5. Players: join, state, answer ──────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.live_join(p_code text, p_nickname text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  s       live_sessions%ROWTYPE;
  c       live_config%ROWTYPE;
  v_nick  text := regexp_replace(btrim(COALESCE(p_nickname, '')), '\s+', ' ', 'g');
  v_try   text;
  v_n     int := 1;
  v_sec   text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_pid   uuid := gen_random_uuid();
  v_count int;
BEGIN
  IF length(v_nick) < 1 OR length(v_nick) > 20 THEN RAISE EXCEPTION 'Nickname must be 1 to 20 characters'; END IF;
  IF contains_profanity(v_nick) THEN RAISE EXCEPTION 'Please choose another nickname'; END IF;

  SELECT * INTO s FROM live_sessions WHERE join_code = btrim(p_code) AND status <> 'ended';
  IF NOT FOUND THEN RAISE EXCEPTION 'No game with that code'; END IF;
  IF live__expire(s.id) THEN RAISE EXCEPTION 'This game has ended'; END IF;
  IF s.locked THEN RAISE EXCEPTION 'The host has locked this game'; END IF;
  IF s.status <> 'lobby' THEN
    IF s.settings ->> 'late_join' = 'closed' THEN RAISE EXCEPTION 'This game has already started'; END IF;
    IF s.settings ->> 'late_join' = 'until' AND s.current_idx + 1 >= (s.settings ->> 'late_join_until')::int THEN
      RAISE EXCEPTION 'Joining has closed for this game';
    END IF;
  END IF;

  -- Serialise joins per game so the player limit holds under a rush.
  PERFORM 1 FROM live_sessions WHERE id = s.id FOR UPDATE;
  SELECT count(*) INTO v_count FROM live_players p WHERE p.session_id = s.id AND NOT p.removed;
  IF v_count >= s.player_limit THEN RAISE EXCEPTION 'This game is full'; END IF;
  IF s.mode = 'friends' THEN
    SELECT * INTO c FROM live_config WHERE id;
    SELECT count(*) INTO v_count FROM live_players p JOIN live_sessions x ON x.id = p.session_id
    WHERE x.mode = 'friends' AND x.status <> 'ended' AND NOT p.removed;
    IF v_count >= c.friends_capacity THEN RAISE EXCEPTION 'Busy right now, try again shortly.'; END IF;
  END IF;

  v_try := v_nick;
  WHILE EXISTS (SELECT 1 FROM live_players p WHERE p.session_id = s.id AND lower(p.nickname) = lower(v_try)) LOOP
    v_n := v_n + 1;
    v_try := left(v_nick, 17) || ' ' || v_n;
  END LOOP;

  INSERT INTO live_players (id, session_id, nickname, secret_hash) VALUES (v_pid, s.id, v_try, md5(v_sec));
  RETURN jsonb_build_object('session_id', s.id, 'player_id', v_pid, 'secret', v_sec, 'nickname', v_try);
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

CREATE OR REPLACE FUNCTION public.live_answer(p_session uuid, p_player uuid, p_secret text, p_idx int, p_option text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  me    live_players%ROWTYPE;
  s     live_sessions%ROWTYPE;
  qrow  live_session_questions%ROWTYPE;
  v_ms  int;
  v_rem int;
  a     live_answers%ROWTYPE;
BEGIN
  me := live__player(p_session, p_player, p_secret);
  IF me.removed THEN RAISE EXCEPTION 'You were removed from this game'; END IF;
  SELECT * INTO s FROM live_sessions WHERE id = p_session;
  IF s.status <> 'question' OR s.current_idx <> p_idx THEN RAISE EXCEPTION 'This question is closed'; END IF;
  IF s.question_started_at > now() THEN RAISE EXCEPTION 'Not open yet'; END IF;
  IF s.paused_at IS NOT NULL THEN RAISE EXCEPTION 'The game is paused'; END IF;
  IF p_idx = ANY (s.skipped) THEN RAISE EXCEPTION 'This question was skipped'; END IF;
  v_rem := live__remaining_ms(s);
  IF v_rem IS NOT NULL AND v_rem <= 0 AND now() > s.question_started_at
       + make_interval(secs => (s.settings ->> 'time_limit')::int + s.extra_seconds + 1.5) THEN
    RAISE EXCEPTION 'Time is up';   -- 1.5 s of grace for slow networks
  END IF;
  SELECT * INTO qrow FROM live_session_questions WHERE session_id = s.id AND idx = p_idx;
  IF NOT (p_option = ANY (qrow.options)) THEN RAISE EXCEPTION 'Not an option of this question'; END IF;

  v_ms := greatest(0, (extract(epoch FROM (now() - s.question_started_at)) * 1000)::int);
  IF (s.settings ->> 'allow_change')::boolean THEN
    INSERT INTO live_answers (session_id, player_id, idx, chosen_option, is_correct, elapsed_ms)
    VALUES (s.id, me.id, p_idx, p_option, p_option = qrow.correct_option, v_ms)
    ON CONFLICT (player_id, idx) DO UPDATE
      SET chosen_option = EXCLUDED.chosen_option, is_correct = EXCLUDED.is_correct,
          elapsed_ms = EXCLUDED.elapsed_ms, answered_at = now()
    RETURNING * INTO a;
  ELSE
    INSERT INTO live_answers (session_id, player_id, idx, chosen_option, is_correct, elapsed_ms)
    VALUES (s.id, me.id, p_idx, p_option, p_option = qrow.correct_option, v_ms)
    ON CONFLICT (player_id, idx) DO NOTHING
    RETURNING * INTO a;
    IF NOT FOUND THEN SELECT * INTO a FROM live_answers WHERE player_id = me.id AND idx = p_idx; END IF;
  END IF;
  RETURN jsonb_build_object('accepted', true, 'chosen', a.chosen_option);   -- right or wrong stays hidden until the reveal
END;
$$;

-- ── 6. Host: state and actions ───────────────────────────────────────────────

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

-- Score the current question once (at reveal or skip). Points: speed = 500..1000 by time
-- taken (1000 with no time limit), fixed = 100, none = 0; streak bonus +100 per earlier
-- correct answer in a row, up to +500.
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

  UPDATE live_sessions SET revealed_idx = p_idx WHERE id = p_session;
END;
$$;
REVOKE ALL ON FUNCTION public.live__score(uuid, int, boolean) FROM PUBLIC, anon, authenticated;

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
      WHERE e.key IN ('time_limit', 'ready_countdown', 'end_early', 'auto_advance', 'leaderboard', 'live_bars',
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

-- Hosts' recent games (Sessions page) and full results (export).
CREATE OR REPLACE FUNCTION public.live_my_sessions(p_limit int DEFAULT 30) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT COALESCE(jsonb_agg(x ORDER BY x.created_at DESC), '[]'::jsonb) FROM (
    SELECT s.id AS session_id, s.title, s.quiz_id, s.mode, s.status, s.join_code, s.created_at, s.ended_at,
           (SELECT count(*) FROM live_players p WHERE p.session_id = s.id AND NOT p.removed) AS players,
           s.summary
    FROM live_sessions s WHERE s.host_id = auth.uid()
    ORDER BY s.created_at DESC LIMIT greatest(1, least(p_limit, 100))) x;
$$;

CREATE OR REPLACE FUNCTION public.live_results(p_session uuid)
RETURNS TABLE(rank bigint, nickname text, score integer, correct integer, answers jsonb)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE s live_sessions%ROWTYPE;
BEGIN
  s := live__host_session(p_session);
  RETURN QUERY
  SELECT row_number() OVER (ORDER BY p.score DESC, p.joined_at), p.nickname, p.score, p.correct_count,
         (SELECT COALESCE(jsonb_object_agg((a.idx + 1)::text, jsonb_build_object('chosen', a.chosen_option, 'correct', a.is_correct, 'points', a.points)), '{}'::jsonb)
          FROM live_answers a WHERE a.player_id = p.id)
  FROM live_players p WHERE p.session_id = s.id AND NOT p.removed
  ORDER BY p.score DESC, p.joined_at;
END;
$$;

-- ── 7. Admin: switches, hosts, clean-up ──────────────────────────────────────

CREATE OR REPLACE FUNCTION public.live_set_config(p_friends_mode text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'admins only' USING ERRCODE = '42501'; END IF;
  UPDATE live_config SET friends_mode = p_friends_mode, updated_at = now() WHERE id;
END;
$$;

CREATE OR REPLACE FUNCTION public.live_set_host(p_profile uuid, p_on boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'admins only' USING ERRCODE = '42501'; END IF;
  IF p_on THEN
    INSERT INTO live_hosts (profile_id, added_by) VALUES (p_profile, auth.uid()) ON CONFLICT (profile_id) DO NOTHING;
  ELSE
    DELETE FROM live_hosts WHERE profile_id = p_profile;
  END IF;
END;
$$;

-- Deletes players and answers of games that ended more than 90 days ago (summaries stay).
-- Run monthly from the SQL Editor, or schedule with pg_cron.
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

-- ── 8. Permissions ───────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION
  public.live_whoami(), public.live_quiz_catalog(text, int), public.live_create_session(text, text, jsonb, text),
  public.live_join(text, text), public.live_player_state(uuid, uuid, text), public.live_answer(uuid, uuid, text, int, text),
  public.live_host_state(uuid), public.live_host_action(uuid, text, jsonb), public.live_my_sessions(int),
  public.live_results(uuid), public.live_set_config(text), public.live_set_host(uuid, boolean), public.live_cleanup()
FROM PUBLIC, anon;

-- Players need no account.
GRANT EXECUTE ON FUNCTION public.live_join(text, text), public.live_player_state(uuid, uuid, text),
  public.live_answer(uuid, uuid, text, int, text) TO anon, authenticated, service_role;
-- Hosts are signed in.
GRANT EXECUTE ON FUNCTION public.live_whoami(), public.live_quiz_catalog(text, int),
  public.live_create_session(text, text, jsonb, text), public.live_host_state(uuid), public.live_host_action(uuid, text, jsonb),
  public.live_my_sessions(int), public.live_results(uuid), public.live_set_config(text), public.live_set_host(uuid, boolean),
  public.live_cleanup() TO authenticated, service_role;
