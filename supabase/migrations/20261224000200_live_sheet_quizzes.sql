-- ─────────────────────────────────────────────────────────────────────────────
-- 20261224000200_live_sheet_quizzes.sql  (24 Dec 2026) · IYMenti: QuizHosts and Google Sheet quizzes
--
-- QuizHost = a person on the live_hosts list (an admin switches it on from the Hosts page of
-- live.indiyatra.in). A QuizHost can:
--   • import their own quiz from a Google Sheet (live.indiyatra.in reads the sheet and copies the
--     pictures into the public storage bucket "live-quiz-images", under a folder named after them),
--   • host full games of their own quizzes and of IndiYatra's quizzes.
-- Imported quizzes live in their own tables and never appear on path.indiyatra.in.
-- Admins see every imported quiz and can disable one.
--
-- Needs 20261224000100_live_quiz.sql first. Safe to re-run.
-- Rollback: supabase/rollback/20261224000200_live_sheet_quizzes_rollback.sql
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 1. Limits (in the one live_config row) ───────────────────────────────────
ALTER TABLE public.live_config ADD COLUMN IF NOT EXISTS custom_max_questions integer NOT NULL DEFAULT 100;
ALTER TABLE public.live_config ADD COLUMN IF NOT EXISTS custom_max_quizzes   integer NOT NULL DEFAULT 50;

-- ── 2. Imported quizzes ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.live_custom_quizzes (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id       uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title          text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  description    text CHECK (length(description) <= 500),
  sheet_url      text,
  question_count integer NOT NULL DEFAULT 0,
  disabled       boolean NOT NULL DEFAULT false,
  disabled_note  text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_live_custom_quizzes_owner ON public.live_custom_quizzes (owner_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.live_custom_questions (
  quiz_id        uuid NOT NULL REFERENCES public.live_custom_quizzes(id) ON DELETE CASCADE,
  idx            integer NOT NULL,
  question       text NOT NULL,
  correct_option text NOT NULL,
  wrong_options  text[] NOT NULL,
  image_url      text,
  explanation    text,
  PRIMARY KEY (quiz_id, idx)
);

ALTER TABLE public.live_custom_quizzes   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_custom_questions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.live_custom_quizzes, public.live_custom_questions FROM PUBLIC, anon, authenticated;

-- A live game is of an IndiYatra quiz (quiz_id) or of an imported quiz (custom_quiz_id).
ALTER TABLE public.live_sessions ALTER COLUMN quiz_id DROP NOT NULL;
ALTER TABLE public.live_sessions ADD COLUMN IF NOT EXISTS custom_quiz_id uuid REFERENCES public.live_custom_quizzes(id) ON DELETE CASCADE;
DO $$ BEGIN
  ALTER TABLE public.live_sessions ADD CONSTRAINT live_sessions_one_source
    CHECK ((quiz_id IS NULL) <> (custom_quiz_id IS NULL));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── 3. Who is a QuizHost (usable in storage policies, so callable by signed-in users) ──
CREATE OR REPLACE FUNCTION public.live_is_quiz_host() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT live__is_admin_host();
$$;
REVOKE ALL ON FUNCTION public.live_is_quiz_host() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.live_is_quiz_host() TO authenticated, service_role;

-- ── 4. Picture storage: public to read, QuizHosts write only in their own folder ──
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('live-quiz-images', 'live-quiz-images', true, 5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
ON CONFLICT (id) DO UPDATE SET public = true, file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

DROP POLICY IF EXISTS live_quiz_images_insert ON storage.objects;
CREATE POLICY live_quiz_images_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'live-quiz-images'
              AND (storage.foldername(name))[1] = auth.uid()::text
              AND public.live_is_quiz_host());
DROP POLICY IF EXISTS live_quiz_images_update ON storage.objects;
CREATE POLICY live_quiz_images_update ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'live-quiz-images' AND (storage.foldername(name))[1] = auth.uid()::text AND public.live_is_quiz_host());
DROP POLICY IF EXISTS live_quiz_images_delete ON storage.objects;
CREATE POLICY live_quiz_images_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'live-quiz-images' AND (storage.foldername(name))[1] = auth.uid()::text);

-- ── 5. QuizHost: save, list, read, delete their quizzes ──────────────────────

-- p_questions: [{ "question", "correct", "wrong": [..1–3..], "image_url", "explanation" }, ...]
-- p_id NULL = new quiz; otherwise replaces that quiz's questions ("Update from sheet").
CREATE OR REPLACE FUNCTION public.live_save_custom_quiz(
  p_id uuid, p_title text, p_description text, p_sheet_url text, p_questions jsonb
) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  c      live_config%ROWTYPE;
  v_id   uuid := p_id;
  v_n    int  := jsonb_array_length(COALESCE(p_questions, '[]'::jsonb));
  v_cnt  int;
  q      jsonb;
  i      int  := 0;
  v_wrong text[];
  v_img  text;
  r      int;   -- the row number in the host's sheet (sent by the import page), else the position
BEGIN
  IF NOT live__is_admin_host() THEN RAISE EXCEPTION 'Only QuizHosts can import quizzes' USING ERRCODE = '42501'; END IF;
  SELECT * INTO c FROM live_config WHERE id;
  IF btrim(COALESCE(p_title, '')) = '' THEN RAISE EXCEPTION 'Give the quiz a title'; END IF;
  IF v_n = 0 THEN RAISE EXCEPTION 'The sheet has no questions'; END IF;
  IF v_n > c.custom_max_questions THEN RAISE EXCEPTION 'A quiz can have at most % questions (this one has %)', c.custom_max_questions, v_n; END IF;
  IF contains_profanity(p_title) THEN RAISE EXCEPTION 'Please change the quiz title'; END IF;

  IF v_id IS NULL THEN
    SELECT count(*) INTO v_cnt FROM live_custom_quizzes WHERE owner_id = auth.uid();
    IF v_cnt >= c.custom_max_quizzes THEN RAISE EXCEPTION 'You can keep at most % quizzes. Delete one to add another.', c.custom_max_quizzes; END IF;
    INSERT INTO live_custom_quizzes (owner_id, title, description, sheet_url)
    VALUES (auth.uid(), btrim(p_title), NULLIF(btrim(COALESCE(p_description, '')), ''), p_sheet_url)
    RETURNING id INTO v_id;
  ELSE
    UPDATE live_custom_quizzes SET title = btrim(p_title), description = NULLIF(btrim(COALESCE(p_description, '')), ''),
           sheet_url = p_sheet_url, updated_at = now()
    WHERE id = v_id AND (owner_id = auth.uid() OR is_admin());
    IF NOT FOUND THEN RAISE EXCEPTION 'Quiz not found' USING ERRCODE = '42501'; END IF;
    DELETE FROM live_custom_questions WHERE quiz_id = v_id;
  END IF;

  FOR q IN SELECT * FROM jsonb_array_elements(p_questions) LOOP
    i := i + 1;
    r := COALESCE((q ->> 'row')::int, i);
    SELECT COALESCE(array_agg(btrim(w)) FILTER (WHERE btrim(w) <> ''), '{}') INTO v_wrong
    FROM jsonb_array_elements_text(COALESCE(q -> 'wrong', '[]'::jsonb)) w;
    IF btrim(COALESCE(q ->> 'question', '')) = '' THEN RAISE EXCEPTION 'Row %: no question', r; END IF;
    IF btrim(COALESCE(q ->> 'correct', '')) = '' THEN RAISE EXCEPTION 'Row %: no correct answer', r; END IF;
    IF cardinality(v_wrong) < 1 OR cardinality(v_wrong) > 3 THEN RAISE EXCEPTION 'Row %: needs 1 to 3 wrong answers', r; END IF;
    IF btrim(q ->> 'correct') = ANY (v_wrong) THEN RAISE EXCEPTION 'Row %: a wrong answer is the same as the correct one', r; END IF;
    IF length(q ->> 'question') > 300 THEN RAISE EXCEPTION 'Row %: question is longer than 300 characters', r; END IF;
    IF length(q ->> 'correct') > 120 OR EXISTS (SELECT 1 FROM unnest(v_wrong) w WHERE length(w) > 120) THEN
      RAISE EXCEPTION 'Row %: answers can be at most 120 characters', r;
    END IF;
    IF length(COALESCE(q ->> 'explanation', '')) > 2000 THEN RAISE EXCEPTION 'Row %: explanation is longer than 2000 characters', r; END IF;
    IF contains_profanity(concat_ws(' ', q ->> 'question', q ->> 'correct', array_to_string(v_wrong, ' '), q ->> 'explanation')) THEN
      RAISE EXCEPTION 'Row %: has words that are not allowed', r;
    END IF;
    v_img := NULLIF(btrim(COALESCE(q ->> 'image_url', '')), '');
    IF v_img IS NOT NULL AND v_img !~ '^(https://|http://localhost[:/])' THEN RAISE EXCEPTION 'Row %: picture link must start with https://', r; END IF;
    INSERT INTO live_custom_questions (quiz_id, idx, question, correct_option, wrong_options, image_url, explanation)
    VALUES (v_id, i - 1, btrim(q ->> 'question'), btrim(q ->> 'correct'), v_wrong, v_img,
            NULLIF(btrim(COALESCE(q ->> 'explanation', '')), ''));
  END LOOP;

  UPDATE live_custom_quizzes SET question_count = i, updated_at = now() WHERE id = v_id;
  RETURN v_id;
END;
$$;

-- My quizzes (admins: everyone's, with the owner's name).
CREATE OR REPLACE FUNCTION public.live_custom_quizzes_list(p_all boolean DEFAULT false) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT COALESCE(jsonb_agg(x ORDER BY x.updated_at DESC), '[]'::jsonb) FROM (
    SELECT q.id, q.title, q.description, q.sheet_url, q.question_count, q.disabled, q.disabled_note,
           q.created_at, q.updated_at, q.owner_id, q.owner_id = auth.uid() AS mine,
           COALESCE(p.display_name, '(no name)') AS owner_name
    FROM live_custom_quizzes q LEFT JOIN profiles p ON p.id = q.owner_id
    WHERE auth.uid() IS NOT NULL
      AND (q.owner_id = auth.uid() OR (p_all AND is_admin()))
    ORDER BY q.updated_at DESC LIMIT 500) x;
$$;

-- One quiz with its questions (owner or admin).
CREATE OR REPLACE FUNCTION public.live_custom_quiz(p_id uuid) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object(
    'id', q.id, 'title', q.title, 'description', q.description, 'sheet_url', q.sheet_url,
    'question_count', q.question_count, 'disabled', q.disabled, 'mine', q.owner_id = auth.uid(),
    'questions', (SELECT COALESCE(jsonb_agg(jsonb_build_object('question', c.question, 'correct', c.correct_option,
                    'wrong', to_jsonb(c.wrong_options), 'image_url', c.image_url, 'explanation', c.explanation) ORDER BY c.idx), '[]'::jsonb)
                  FROM live_custom_questions c WHERE c.quiz_id = q.id))
  FROM live_custom_quizzes q
  WHERE q.id = p_id AND auth.uid() IS NOT NULL AND (q.owner_id = auth.uid() OR is_admin());
$$;

CREATE OR REPLACE FUNCTION public.live_delete_custom_quiz(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  DELETE FROM live_custom_quizzes WHERE id = p_id AND (owner_id = auth.uid() OR is_admin());
  IF NOT FOUND THEN RAISE EXCEPTION 'Quiz not found' USING ERRCODE = '42501'; END IF;
END;
$$;

-- Admin: disable / enable an imported quiz (a disabled quiz cannot be launched).
CREATE OR REPLACE FUNCTION public.live_set_custom_quiz_disabled(p_id uuid, p_disabled boolean, p_note text DEFAULT NULL) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'admins only' USING ERRCODE = '42501'; END IF;
  UPDATE live_custom_quizzes SET disabled = p_disabled, disabled_note = CASE WHEN p_disabled THEN p_note END WHERE id = p_id;
END;
$$;

-- ── 6. Admin: find people and switch QuizHost on or off ──────────────────────
CREATE OR REPLACE FUNCTION public.live_admin_people(p_search text DEFAULT NULL) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'auth' AS $$
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'admins only' USING ERRCODE = '42501'; END IF;
  RETURN (SELECT COALESCE(jsonb_agg(x ORDER BY x.quiz_host DESC, x.display_name), '[]'::jsonb) FROM (
    SELECT p.id, COALESCE(p.display_name, '(no name)') AS display_name, u.email,
           EXISTS (SELECT 1 FROM live_hosts h WHERE h.profile_id = p.id) AS quiz_host,
           (SELECT h.added_at FROM live_hosts h WHERE h.profile_id = p.id) AS host_since,
           (SELECT count(*) FROM live_custom_quizzes q WHERE q.owner_id = p.id) AS quizzes
    FROM profiles p JOIN auth.users u ON u.id = p.id
    WHERE COALESCE(u.is_anonymous, false) = false
      AND (CASE WHEN COALESCE(btrim(p_search), '') = ''
                THEN EXISTS (SELECT 1 FROM live_hosts h WHERE h.profile_id = p.id)
                ELSE p.display_name ILIKE '%' || btrim(p_search) || '%' OR u.email ILIKE '%' || btrim(p_search) || '%' END)
    ORDER BY 4 DESC, 2 LIMIT 50) x);
END;
$$;

-- ── 7. Who am I (adds quiz_host / is_admin) ──────────────────────────────────
CREATE OR REPLACE FUNCTION public.live_whoami() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c live_config%ROWTYPE; v_guest boolean := COALESCE((auth.jwt() ->> 'is_anonymous')::boolean, false);
BEGIN
  SELECT * INTO c FROM live_config WHERE id;
  RETURN jsonb_build_object(
    'signed_in',   auth.uid() IS NOT NULL AND NOT v_guest,
    'admin_host',  live__is_admin_host(),
    'quiz_host',   live__is_admin_host(),
    'is_admin',    auth.uid() IS NOT NULL AND NOT v_guest AND is_admin(),
    'friends_mode', c.friends_mode,
    'can_friends', auth.uid() IS NOT NULL AND NOT v_guest
                   AND (c.friends_mode = 'signed_in' OR (c.friends_mode = 'admins' AND live__is_admin_host())),
    'friends_max_players', c.friends_max_players,
    'custom_max_questions', c.custom_max_questions);
END;
$$;

-- ── 8. Create a game: an IndiYatra quiz (p_quiz_id) or an imported one (p_custom_quiz) ──
DROP FUNCTION IF EXISTS public.live_create_session(text, text, jsonb, text);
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
    FOREACH k IN ARRAY ARRAY['questions', 'random_n', 'order', 'time_limit', 'scoring', 'leaderboard', 'late_join', 'late_join_until'] LOOP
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

-- ── 9. Permissions ───────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.live_save_custom_quiz(uuid, text, text, text, jsonb), public.live_custom_quizzes_list(boolean),
  public.live_custom_quiz(uuid), public.live_delete_custom_quiz(uuid), public.live_set_custom_quiz_disabled(uuid, boolean, text),
  public.live_admin_people(text), public.live_whoami(), public.live_create_session(text, text, jsonb, text, uuid)
FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.live_save_custom_quiz(uuid, text, text, text, jsonb), public.live_custom_quizzes_list(boolean),
  public.live_custom_quiz(uuid), public.live_delete_custom_quiz(uuid), public.live_set_custom_quiz_disabled(uuid, boolean, text),
  public.live_admin_people(text), public.live_whoami(), public.live_create_session(text, text, jsonb, text, uuid)
TO authenticated, service_role;
