-- Rollback for 20261125000100_pilot_course.sql
-- Restores get_map_state / get_map_card exactly as in 20260929000300 / 20260929000500,
-- then removes everything the pilot migration added. Release dates and translations are lost.
BEGIN;
DROP TRIGGER IF EXISTS quiz_answer_release_lock ON public.quiz_answer_log;
DROP TRIGGER IF EXISTS lesson_completion_release_lock ON public.lesson_completions;
DROP FUNCTION IF EXISTS public.trg_quiz_answer_release_lock();
DROP FUNCTION IF EXISTS public.trg_lesson_completion_release_lock();
DROP FUNCTION IF EXISTS public.get_course_schedule(uuid, text);
DROP FUNCTION IF EXISTS public.schedule_course_daily(uuid, date, time, text);
-- ── original get_map_state (20260929000300) ──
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
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'get_map_state requires a signed-in user' USING ERRCODE = '28000';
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

  IF v_possible <= 0 THEN
    v_status := 'no_content'; v_progress := NULL; v_idx := 0;
  ELSE
    v_awarded  := LEAST(v_awarded, v_possible);
    v_progress := round(100.0 * v_awarded / v_possible, 4);
    v_idx      := LEAST(20, ((v_awarded * 20) / v_possible)::int);   -- integer floor: exact at 5% boundaries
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
    'contentVersion', 'c-' || substr(md5(v_possible::text || ':' || v_lessons::text), 1, 8),
    'configRevision', v_revision,
    'progressPercent', v_progress,
    'dharma', jsonb_build_object('awarded', v_awarded, 'possible', v_possible),
    'milestoneIndex', v_idx,                                        -- == plate number == thresholds crossed
    'crossedMilestones', (SELECT COALESCE(jsonb_agg(i), '[]'::jsonb) FROM generate_series(1, v_idx) i),
    'plantCounts', v_counts,
    'badges', v_badges,
    'unlockedFeatureIds', v_features
  );
END $$;

REVOKE ALL ON FUNCTION public.get_map_state(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_map_state(uuid) TO authenticated;

-- ── original get_map_card (20260929000500) ──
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
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'get_map_card requires a signed-in user' USING ERRCODE = '28000';
  END IF;

  -- per-lesson snippet counts + completion flag, computed ONCE (no temp table: this must stay STABLE / read-only)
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

  -- last viewed lesson or quiz (within the selected course when one is selected)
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

  -- next 5% step, in stories (snippets)
  v_state := get_map_state(p_course_id);
  IF v_state->>'status' = 'ok' THEN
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

  -- next banyan: nearest-to-complete course among those ≥ 50% done (or the selected course)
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

DROP FUNCTION IF EXISTS public.course_quiz_progress(uuid);
DROP FUNCTION IF EXISTS public.is_lesson_released(uuid);
DROP INDEX IF EXISTS public.idx_quiz_answer_log_profile_quiz;
DROP INDEX IF EXISTS public.idx_quiz_sets_lesson;
DROP INDEX IF EXISTS public.idx_lessons_module_release;
DROP TABLE IF EXISTS public.lesson_translations;
DROP TABLE IF EXISTS public.course_translations;
ALTER TABLE public.courses DROP CONSTRAINT IF EXISTS courses_map_progress_basis_check;
ALTER TABLE public.courses DROP COLUMN IF EXISTS map_progress_basis;
ALTER TABLE public.lessons DROP COLUMN IF EXISTS release_at;
COMMIT;
