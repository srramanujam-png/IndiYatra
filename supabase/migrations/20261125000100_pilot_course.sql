-- ─────────────────────────────────────────────────────────────────────────────
-- IndiYatra · One-course pilot (25 Nov 2026)
--
-- Adds what the pilot app (VITE_PILOT_COURSE_ID) needs, without changing how
-- any other course behaves:
--   1. lessons.release_at   — when a lesson opens. NULL = open now (every
--      existing lesson). Same date for everyone (cohort release).
--   2. Server-side release lock: a quiz answer or a lesson completion for a
--      lesson that has not opened yet is refused (editorial staff excepted).
--   3. schedule_course_daily(course, first_day, time, tz) — editorial staff
--      give the course's lessons one opening date per day, in course order.
--   4. lesson_translations / course_translations — titles and descriptions
--      per language (snippet text and quiz questions are already translated).
--   5. courses.map_progress_basis — 'dharma' (default, unchanged behaviour)
--      or 'quiz_questions': the India map counts quiz questions ANSWERED
--      (right or wrong; a skip / time-out does not count) against ALL the
--      questions in the course's lesson quizzes, released or not.
--   6. course_quiz_progress(course) — the learner's own answered/total counts.
--   7. get_map_state / get_map_card — use the quiz basis when the course has it.
--   8. get_course_schedule(course, language) — the day list the pilot screens use.
--
-- Safe to re-run. Rollback: supabase/rollback/20261125000100_pilot_course_rollback.sql
-- Tests: supabase/tests/pilot_course_tests.sql
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 1. Release dates ─────────────────────────────────────────────────────────
ALTER TABLE public.lessons ADD COLUMN IF NOT EXISTS release_at timestamptz;
COMMENT ON COLUMN public.lessons.release_at IS 'When the lesson opens for learners. NULL = open now.';
CREATE INDEX IF NOT EXISTS idx_lessons_module_release ON public.lessons (module_id, release_at);

CREATE OR REPLACE FUNCTION public.is_lesson_released(p_lesson_id uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT COALESCE((SELECT l.release_at IS NULL OR l.release_at <= now() FROM lessons l WHERE l.lesson_id = p_lesson_id), true);
$$;
GRANT EXECUTE ON FUNCTION public.is_lesson_released(uuid) TO anon, authenticated, service_role;

-- ── 2. Release lock (server side) ────────────────────────────────────────────
-- Quiz answers: answer_quiz_question() writes quiz_answer_log first, so refusing
-- the insert here stops the correct option ever being revealed early.
CREATE OR REPLACE FUNCTION public.trg_quiz_answer_release_lock() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_lesson uuid;
BEGIN
  SELECT qs.lesson_id INTO v_lesson FROM quiz_sets qs WHERE qs.quiz_id = NEW.quiz_id;
  IF v_lesson IS NOT NULL AND NOT is_lesson_released(v_lesson) AND NOT is_editorial_staff() THEN
    RAISE EXCEPTION 'this lesson has not opened yet' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS quiz_answer_release_lock ON public.quiz_answer_log;
CREATE TRIGGER quiz_answer_release_lock BEFORE INSERT ON public.quiz_answer_log
  FOR EACH ROW EXECUTE FUNCTION public.trg_quiz_answer_release_lock();

CREATE OR REPLACE FUNCTION public.trg_lesson_completion_release_lock() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT is_lesson_released(NEW.lesson_id) AND NOT is_editorial_staff() THEN
    RAISE EXCEPTION 'this lesson has not opened yet' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS lesson_completion_release_lock ON public.lesson_completions;
CREATE TRIGGER lesson_completion_release_lock BEFORE INSERT ON public.lesson_completions
  FOR EACH ROW EXECUTE FUNCTION public.trg_lesson_completion_release_lock();

-- ── 3. Daily schedule helper ─────────────────────────────────────────────────
-- Day 1 = the course's first lesson (module sort order, then lesson sort order,
-- then lesson number). Re-running with a new date moves the whole schedule.
CREATE OR REPLACE FUNCTION public.schedule_course_daily(
  p_course_id uuid, p_first_day date, p_release_time time DEFAULT '06:00', p_tz text DEFAULT 'Asia/Kolkata'
) RETURNS TABLE(day int, lesson_id uuid, lesson_name text, release_at timestamptz)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  -- Editorial staff through the app, or an admin in the Supabase SQL editor (no signed-in user, and not
  -- arriving through the API, whose connections log in as 'authenticator').
  IF NOT (is_editorial_staff() OR is_admin() OR (auth.uid() IS NULL AND session_user <> 'authenticator')) THEN
    RAISE EXCEPTION 'editorial staff only' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  WITH ordered AS (
    SELECT l.lesson_id AS lid,
           row_number() OVER (ORDER BY m.sort_order, m.module_number, l.sort_order, l.lesson_number, l.created_at)::int AS d
    FROM lessons l JOIN modules m ON m.module_id = l.module_id
    WHERE m.course_id = p_course_id
  ), upd AS (
    UPDATE lessons l SET release_at = ((p_first_day + (o.d - 1)) + p_release_time) AT TIME ZONE p_tz
    FROM ordered o WHERE l.lesson_id = o.lid
    RETURNING l.lesson_id, l.lesson_name, l.release_at, o.d
  )
  SELECT upd.d, upd.lesson_id, upd.lesson_name, upd.release_at FROM upd ORDER BY upd.d;
END $$;
REVOKE ALL ON FUNCTION public.schedule_course_daily(uuid, date, time, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.schedule_course_daily(uuid, date, time, text) TO authenticated, service_role;

-- ── 4. Title / description translations ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.lesson_translations (
  lesson_id          uuid NOT NULL REFERENCES public.lessons(lesson_id) ON DELETE CASCADE,
  language_id        text NOT NULL REFERENCES public.languages(language_id),
  lesson_name        text NOT NULL,
  lesson_description text,
  updated_at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (lesson_id, language_id)
);
CREATE TABLE IF NOT EXISTS public.course_translations (
  course_id    uuid NOT NULL REFERENCES public.courses(course_id) ON DELETE CASCADE,
  language_id  text NOT NULL REFERENCES public.languages(language_id),
  course_name  text NOT NULL,
  description  text,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (course_id, language_id)
);
ALTER TABLE public.lesson_translations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_translations ENABLE ROW LEVEL SECURITY;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['lesson_translations', 'course_translations'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "public read %1$s" ON public.%1$I', t);
    EXECUTE format('CREATE POLICY "public read %1$s" ON public.%1$I FOR SELECT USING (true)', t);
    EXECUTE format('DROP POLICY IF EXISTS "editorial write %1$s" ON public.%1$I', t);
    EXECUTE format('CREATE POLICY "editorial write %1$s" ON public.%1$I FOR ALL USING (public.is_editorial_staff() OR public.is_admin()) WITH CHECK (public.is_editorial_staff() OR public.is_admin())', t);
    EXECUTE format('GRANT SELECT ON public.%I TO anon, authenticated', t);
    EXECUTE format('GRANT INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
  END LOOP;
END $$;

-- ── 5. Map basis per course ──────────────────────────────────────────────────
ALTER TABLE public.courses ADD COLUMN IF NOT EXISTS map_progress_basis text NOT NULL DEFAULT 'dharma';
DO $$ BEGIN
  ALTER TABLE public.courses ADD CONSTRAINT courses_map_progress_basis_check
    CHECK (map_progress_basis IN ('dharma', 'quiz_questions'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── 6. Quiz-question progress for one course (own rows only) ─────────────────
-- total    = questions a learner is served per lesson quiz (the pool size when a
--            quiz draws a subset), summed over ALL lesson quizzes of the course,
--            published / released or not.
-- answered = distinct questions the learner has answered (any attempt, right or
--            wrong), per quiz capped at that quiz's total so retakes of a pooled
--            quiz cannot pass 100%.
-- SECURITY DEFINER because quiz_answer_log has no client policies; it reads only auth.uid()'s rows.
CREATE INDEX IF NOT EXISTS idx_quiz_answer_log_profile_quiz ON public.quiz_answer_log (profile_id, quiz_id);
CREATE INDEX IF NOT EXISTS idx_quiz_sets_lesson ON public.quiz_sets (lesson_id);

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
                           AND qq.question_type = al.question_type AND qq.question_key = al.question_key))::int AS raw
    FROM q
  )
  SELECT jsonb_build_object(
           'total',    COALESCE(SUM(total), 0),
           'answered', COALESCE(SUM(LEAST(raw, total)), 0),
           'quizzes',  COALESCE(jsonb_agg(jsonb_build_object('quizId', quiz_id, 'lessonId', lesson_id,
                                  'total', total, 'answered', LEAST(raw, total)) ORDER BY quiz_id), '[]'::jsonb))
    INTO v FROM per;
  RETURN v;
END $$;
REVOKE ALL ON FUNCTION public.course_quiz_progress(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.course_quiz_progress(uuid) TO authenticated, service_role;

-- ── 7a. get_map_state: quiz basis for courses that ask for it ────────────────
-- Unchanged from 20260929000300 except: the course's map_progress_basis decides
-- what progress counts; the result gains 'basis' and 'questions'.
CREATE OR REPLACE FUNCTION public.get_map_state(p_course_id uuid DEFAULT NULL) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path TO 'public' AS $$
DECLARE
  v_uid       uuid := auth.uid();
  v_scope     uuid[];
  v_possible  bigint;
  v_awarded   bigint;
  v_lessons   int;
  v_idx       int := 0;
  v_progress  numeric;
  v_status    text := 'ok';
  v_counts    jsonb;
  v_badges    jsonb;
  v_features  jsonb;
  v_revision  int;
  v_basis     text := 'dharma';
  v_qp        jsonb;
  v_num       bigint;
  v_den       bigint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'get_map_state requires a signed-in user' USING ERRCODE = '28000';
  END IF;

  IF p_course_id IS NOT NULL THEN
    SELECT COALESCE(c.map_progress_basis, 'dharma') INTO v_basis FROM courses c WHERE c.course_id = p_course_id;
    v_basis := COALESCE(v_basis, 'dharma');
  END IF;

  -- lessons in scope
  SELECT COALESCE(array_agg(l.lesson_id), ARRAY[]::uuid[]) INTO v_scope
  FROM lessons l LEFT JOIN modules m ON m.module_id = l.module_id
  WHERE p_course_id IS NULL OR m.course_id = p_course_id;

  -- possible dharma seeds: per-lesson snippet_value total, capped at 1000
  SELECT COALESCE(SUM(pts), 0), COUNT(*) FILTER (WHERE pts > 0) INTO v_possible, v_lessons
  FROM (
    SELECT LEAST(1000, COALESCE(SUM(sc.snippet_value), 0)) AS pts
    FROM unnest(v_scope) AS s(lesson_id)
    LEFT JOIN lesson_snippet_mapping lsm ON lsm.lesson_id = s.lesson_id
    LEFT JOIN snippet_core sc ON sc.snippet_id = lsm.snippet_id
         AND EXISTS (SELECT 1 FROM snippet_translations st WHERE st.snippet_id = sc.snippet_id AND st.language = 'LANG_03')
    GROUP BY s.lesson_id
  ) per_lesson;

  -- awarded dharma seeds (own rows only — RLS user_tokens_own_read also enforces this)
  SELECT COALESCE(SUM(ut.quantity), 0) INTO v_awarded
  FROM user_tokens ut
  WHERE ut.profile_id = v_uid AND ut.token_type = 'dharma' AND ut.source_type = 'lesson'
    AND (p_course_id IS NULL OR ut.source_id IN (SELECT x::text FROM unnest(v_scope) x));
  v_awarded := LEAST(v_awarded, v_possible);

  IF v_basis = 'quiz_questions' THEN
    v_qp  := course_quiz_progress(p_course_id);
    v_den := (v_qp->>'total')::bigint;
    v_num := LEAST((v_qp->>'answered')::bigint, v_den);
  ELSE
    v_den := v_possible;
    v_num := v_awarded;
  END IF;

  IF v_den <= 0 THEN
    v_status := 'no_content'; v_progress := NULL; v_idx := 0;
  ELSE
    v_progress := round(100.0 * v_num / v_den, 4);
    v_idx      := LEAST(20, ((v_num * 20) / v_den)::int);   -- integer floor: exact at 5% boundaries
  END IF;

  -- earned plants per rule token type (distinct sources)
  SELECT COALESCE(jsonb_object_agg(r.token_type, COALESCE(c.qty, 0)), '{}'::jsonb) INTO v_counts
  FROM map_plant_rules r
  LEFT JOIN (
    SELECT ut.token_type, COUNT(DISTINCT ut.source_type || ':' || COALESCE(ut.source_id, ut.id::text)) AS qty
    FROM user_tokens ut
    WHERE ut.profile_id = v_uid
      AND (p_course_id IS NULL OR CASE ut.source_type
            WHEN 'lesson' THEN ut.source_id IN (SELECT x::text FROM unnest(v_scope) x)
            WHEN 'module' THEN ut.source_id IN (SELECT module_id::text FROM modules WHERE course_id = p_course_id)
            WHEN 'theme'  THEN ut.source_id IN (SELECT theme_id::text  FROM themes  WHERE course_id = p_course_id)
            WHEN 'level'  THEN ut.source_id IN (SELECT level_id        FROM modules WHERE course_id = p_course_id)
            WHEN 'course' THEN ut.source_id = p_course_id::text
            ELSE false END)
    GROUP BY ut.token_type
  ) c ON c.token_type = r.token_type;

  -- badge ring: first 12 active catalogue badges, earned flag from user_badges
  SELECT COALESCE(jsonb_agg(jsonb_build_object('badgeId', b.badge_id, 'name', b.badge_name, 'icon', b.badge_icon,
           'description', b.description, 'earned', ub.badge_id IS NOT NULL) ORDER BY b.sort_order, b.badge_id), '[]'::jsonb)
    INTO v_badges
  FROM (SELECT * FROM badges WHERE is_active ORDER BY sort_order, badge_id LIMIT 12) b
  LEFT JOIN user_badges ub ON ub.badge_id = b.badge_id AND ub.profile_id = v_uid;

  -- features/temples unlocked by the crossed milestones (published configuration)
  SELECT COALESCE(jsonb_agg(id ORDER BY ord, id), '[]'::jsonb) INTO v_features FROM (
    SELECT mf.feature_id AS id, mf.milestone_index AS ord FROM map_milestone_features mf WHERE mf.milestone_index <= v_idx
    UNION ALL
    SELECT mt.temple_id, mt.milestone_index FROM map_milestone_temples mt
      JOIN map_temples t ON t.temple_id = mt.temple_id AND t.enabled WHERE mt.milestone_index <= v_idx
  ) u;

  SELECT revision INTO v_revision FROM map_config_meta;

  RETURN jsonb_build_object(
    'status', v_status,
    'scope', CASE WHEN p_course_id IS NULL THEN 'platform' ELSE 'course' END,
    'courseId', p_course_id,
    'basis', v_basis,
    'contentVersion', 'c-' || substr(md5(v_den::text || ':' || v_lessons::text || ':' || v_basis), 1, 8),
    'configRevision', v_revision,
    'progressPercent', v_progress,
    'dharma', jsonb_build_object('awarded', v_awarded, 'possible', v_possible),
    'questions', CASE WHEN v_basis = 'quiz_questions' THEN jsonb_build_object('answered', v_num, 'total', v_den) END,
    'milestoneIndex', v_idx,                                        -- == plate number == thresholds crossed
    'crossedMilestones', (SELECT COALESCE(jsonb_agg(i), '[]'::jsonb) FROM generate_series(1, v_idx) i),
    'plantCounts', v_counts,
    'badges', v_badges,
    'unlockedFeatureIds', v_features
  );
END $$;
REVOKE ALL ON FUNCTION public.get_map_state(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_map_state(uuid) TO authenticated;

-- ── 7b. get_map_card: course % and "next unlock" in questions on the quiz basis ─
-- Unchanged from 20260929000500 except the block marked QUIZ BASIS.
CREATE OR REPLACE FUNCTION public.get_map_card(p_course_id uuid DEFAULT NULL) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path TO 'public' AS $$
DECLARE
  v_uid       uuid := auth.uid();
  v_l         jsonb;
  v_state     jsonb;
  v_last      jsonb;
  v_last_course uuid;
  v_focus     uuid;
  v_course    jsonb;
  v_next      jsonb;
  v_banyan    jsonb;
  v_awarded   bigint; v_possible bigint; v_idx int;
  v_remaining bigint; v_need bigint; v_avg numeric; v_stories bigint;
  v_qa        bigint; v_qt bigint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'get_map_card requires a signed-in user' USING ERRCODE = '28000';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('lesson_id', t.lesson_id, 'course_id', t.course_id, 'n', t.n, 'done', t.done)), '[]'::jsonb)
    INTO v_l
  FROM (
    SELECT l.lesson_id, m.course_id, COUNT(sc.snippet_id) AS n,
           EXISTS (SELECT 1 FROM lesson_completions lc WHERE lc.profile_id = v_uid AND lc.lesson_id = l.lesson_id) AS done
    FROM lessons l
    JOIN modules m ON m.module_id = l.module_id
    LEFT JOIN lesson_snippet_mapping lsm ON lsm.lesson_id = l.lesson_id
    LEFT JOIN snippet_core sc ON sc.snippet_id = lsm.snippet_id
         AND EXISTS (SELECT 1 FROM snippet_translations st WHERE st.snippet_id = sc.snippet_id AND st.language = 'LANG_03')
    GROUP BY l.lesson_id, m.course_id
  ) t;

  SELECT to_jsonb(x) INTO v_last FROM (
    SELECT * FROM (
      SELECT 'lesson'::text AS kind, l.lesson_id::text AS id, l.lesson_name AS title, m.course_id AS course_id, lv.last_seen_at AS at
      FROM lesson_views lv JOIN lessons l ON l.lesson_id = lv.lesson_id JOIN modules m ON m.module_id = l.module_id
      WHERE lv.profile_id = v_uid AND (p_course_id IS NULL OR m.course_id = p_course_id)
      UNION ALL
      SELECT 'quiz', qa.quiz_id, qs.title, COALESCE(qs.course_id, m2.course_id), qa.started_at
      FROM quiz_attempts qa JOIN quiz_sets qs ON qs.quiz_id = qa.quiz_id
      LEFT JOIN lessons l2 ON l2.lesson_id = qs.lesson_id LEFT JOIN modules m2 ON m2.module_id = COALESCE(qs.module_id, l2.module_id)
      WHERE qa.profile_id = v_uid AND (p_course_id IS NULL OR COALESCE(qs.course_id, m2.course_id) = p_course_id)
    ) u ORDER BY at DESC NULLS LAST LIMIT 1
  ) x;
  v_last_course := NULLIF(v_last->>'course_id', '')::uuid;
  v_focus := COALESCE(p_course_id, v_last_course);

  IF v_focus IS NOT NULL THEN
    SELECT jsonb_build_object('courseId', c.course_id, 'name', c.course_name,
             'snippetsTotal', COALESCE(s.total, 0), 'snippetsDone', COALESCE(s.done, 0),
             'percent', CASE WHEN COALESCE(s.total, 0) > 0 THEN round(100.0 * s.done / s.total, 1) END)
      INTO v_course
    FROM courses c
    LEFT JOIN (SELECT course_id, SUM(n) AS total, SUM(n) FILTER (WHERE done) AS done FROM jsonb_to_recordset(v_l) AS z(lesson_id uuid, course_id uuid, n bigint, done boolean) GROUP BY course_id) s
           ON s.course_id = c.course_id
    WHERE c.course_id = v_focus;
  END IF;

  v_state := get_map_state(p_course_id);
  IF v_state->>'status' = 'ok' AND v_state->>'basis' = 'quiz_questions' THEN
    -- QUIZ BASIS: the card's % and "next unlock" count quiz questions, not snippets.
    v_qa := (v_state->'questions'->>'answered')::bigint; v_qt := (v_state->'questions'->>'total')::bigint;
    v_idx := (v_state->>'milestoneIndex')::int;
    v_course := COALESCE(v_course, '{}'::jsonb) || jsonb_build_object(
      'unit', 'questions', 'questionsTotal', v_qt, 'questionsAnswered', v_qa,
      'percent', round(100.0 * v_qa / NULLIF(v_qt, 0), 1));
    IF v_idx < 20 AND v_qt > v_qa THEN
      v_need := GREATEST(1, CEIL(((v_idx + 1) * 5 * v_qt) / 100.0)::bigint - v_qa);
      v_next := jsonb_build_object('milestoneIndex', v_idx + 1, 'thresholdPercent', (v_idx + 1) * 5,
                                   'unit', 'questions', 'questionsToGo', LEAST(v_qt - v_qa, v_need));
    END IF;
  ELSIF v_state->>'status' = 'ok' THEN
    v_awarded := (v_state->'dharma'->>'awarded')::bigint; v_possible := (v_state->'dharma'->>'possible')::bigint;
    v_idx := (v_state->>'milestoneIndex')::int;
    SELECT COALESCE(SUM(n), 0) INTO v_remaining FROM jsonb_to_recordset(v_l) AS z(lesson_id uuid, course_id uuid, n bigint, done boolean) WHERE NOT done AND (p_course_id IS NULL OR course_id = p_course_id);
    IF v_idx < 20 AND v_remaining > 0 AND v_possible > v_awarded THEN
      v_need := GREATEST(1, CEIL(((v_idx + 1) * 5 * v_possible) / 100.0)::bigint - v_awarded);
      v_avg  := (v_possible - v_awarded)::numeric / v_remaining;
      v_stories := LEAST(v_remaining, GREATEST(1, CEIL(v_need / v_avg)::bigint));
      v_next := jsonb_build_object('milestoneIndex', v_idx + 1, 'thresholdPercent', (v_idx + 1) * 5, 'storiesToGo', v_stories);
    END IF;
  END IF;

  SELECT jsonb_build_object('courseId', c.course_id, 'name', c.course_name,
           'percent', round(100.0 * s.done / s.total, 1), 'storiesToGo', (s.total - s.done)) INTO v_banyan
  FROM courses c
  JOIN (SELECT course_id, SUM(n) AS total, SUM(n) FILTER (WHERE done) AS done FROM jsonb_to_recordset(v_l) AS z(lesson_id uuid, course_id uuid, n bigint, done boolean) GROUP BY course_id) s
    ON s.course_id = c.course_id
  WHERE s.total > 0 AND s.done < s.total
    AND (CASE WHEN p_course_id IS NULL THEN 2 * s.done >= s.total ELSE c.course_id = p_course_id END)
    AND NOT EXISTS (SELECT 1 FROM user_tokens ut WHERE ut.profile_id = v_uid AND ut.token_type = 'banyan'
                    AND ut.source_type = 'course' AND ut.source_id = c.course_id::text)
  ORDER BY (s.total - s.done) ASC, (s.done::numeric / s.total) DESC, c.course_id
  LIMIT 1;

  RETURN jsonb_build_object(
    'scope', CASE WHEN p_course_id IS NULL THEN 'platform' ELSE 'course' END,
    'lastViewed', v_last - 'course_id',
    'course', v_course,
    'nextUnlock', v_next,
    'nextBanyan', v_banyan);
END $$;
REVOKE ALL ON FUNCTION public.get_map_card(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_map_card(uuid) TO authenticated;

-- ── 8. Day list for the pilot screens ────────────────────────────────────────
-- One row per lesson of the course, in course order, with the title in the
-- requested language (falls back to the lesson's own text), the opening date,
-- and — for a signed-in learner — their own progress. Works for guests and
-- signed-out visitors too (progress fields are then empty).
CREATE OR REPLACE FUNCTION public.get_course_schedule(p_course_id uuid, p_language_id text DEFAULT NULL) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_course jsonb;
  v_days jsonb;
BEGIN
  SELECT jsonb_build_object(
           'courseId', c.course_id,
           'name', COALESCE(ct.course_name, c.course_name),
           'description', COALESCE(ct.description, c.description),
           'coverImageUrl', c.cover_image_url,
           'mapBasis', c.map_progress_basis)
    INTO v_course
  FROM courses c
  LEFT JOIN course_translations ct ON ct.course_id = c.course_id AND ct.language_id = p_language_id
  WHERE c.course_id = p_course_id;
  IF v_course IS NULL THEN RETURN NULL; END IF;

  WITH ordered AS (
    SELECT l.*, m.module_id AS mod_id, m.theme_id AS mod_theme, m.level_id AS mod_level,
           row_number() OVER (ORDER BY m.sort_order, m.module_number, l.sort_order, l.lesson_number, l.created_at)::int AS day
    FROM lessons l JOIN modules m ON m.module_id = l.module_id
    WHERE m.course_id = p_course_id
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'day', o.day,
           'lessonId', o.lesson_id,
           'moduleId', o.mod_id,
           'themeId', o.mod_theme,
           'levelId', o.mod_level,
           'name', COALESCE(lt.lesson_name, o.lesson_name),
           'description', COALESCE(lt.lesson_description, o.lesson_description),
           'coverImageUrl', o.cover_image_url,
           'releaseAt', o.release_at,
           'released', (o.release_at IS NULL OR o.release_at <= now()),
           'snippetCount', (SELECT count(*) FROM lesson_snippet_mapping lsm WHERE lsm.lesson_id = o.lesson_id),
           'quizId', qz.quiz_id,
           'quizPublished', qz.is_published,
           'lessonDone', v_uid IS NOT NULL AND EXISTS (SELECT 1 FROM lesson_completions lc WHERE lc.profile_id = v_uid AND lc.lesson_id = o.lesson_id),
           'lessonDoneAt', (SELECT lc.completed_at FROM lesson_completions lc WHERE lc.profile_id = v_uid AND lc.lesson_id = o.lesson_id LIMIT 1),
           'snippetIndex', (SELECT lp.snippet_index FROM lesson_progress lp WHERE lp.profile_id = v_uid AND lp.lesson_id = o.lesson_id LIMIT 1),
           'quizDoneAt', (SELECT min(qa.completed_at) FROM quiz_attempts qa WHERE qa.profile_id = v_uid AND qa.quiz_id = qz.quiz_id AND qa.completed_at IS NOT NULL),
           'quizBestScore', (SELECT max(qa.score) FROM quiz_attempts qa WHERE qa.profile_id = v_uid AND qa.quiz_id = qz.quiz_id AND qa.completed_at IS NOT NULL),
           'quizMaxScore', (SELECT max(qa.max_score) FROM quiz_attempts qa WHERE qa.profile_id = v_uid AND qa.quiz_id = qz.quiz_id AND qa.completed_at IS NOT NULL)
         ) ORDER BY o.day), '[]'::jsonb)
    INTO v_days
  FROM ordered o
  LEFT JOIN lesson_translations lt ON lt.lesson_id = o.lesson_id AND lt.language_id = p_language_id
  LEFT JOIN LATERAL (SELECT qs.quiz_id, qs.is_published FROM quiz_sets qs WHERE qs.lesson_id = o.lesson_id
                     ORDER BY qs.is_published DESC, qs.created_at LIMIT 1) qz ON true;

  RETURN jsonb_build_object('course', v_course, 'days', v_days, 'serverNow', now());
END $$;
REVOKE ALL ON FUNCTION public.get_course_schedule(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_course_schedule(uuid, text) TO anon, authenticated, service_role;
