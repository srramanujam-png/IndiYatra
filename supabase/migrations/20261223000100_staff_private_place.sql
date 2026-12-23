-- 20261223000100_staff_private_place.sql  (23 Dec 2026)
-- Creators and Admins see where they WOULD stand on the series leaderboard, privately, on their own Me page.
-- The public board does not change: staff are still not on the list, not in the total, and move nobody's place.
-- Returns one row for a staff member with at least one first-time right answer, otherwise nothing.
-- `total` = players on the public board (staff not counted). Needs 20261222000200. Safe to run again.
-- Undo: DROP FUNCTION public.course_quiz_my_staff_place(uuid);

CREATE OR REPLACE FUNCTION public.course_quiz_my_staff_place(p_course_id uuid)
RETURNS TABLE(rank int, correct int, total int)
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public' AS $$
#variable_conflict use_column
DECLARE
  v_me uuid := auth.uid();
BEGIN
  IF v_me IS NULL OR NOT EXISTS (
    SELECT 1 FROM user_roles_mapping urm JOIN roles r ON r.role_id = urm.role_id
    WHERE urm.profile_id = v_me AND lower(r.role_name) IN ('creator', 'admin')
  ) THEN RETURN; END IF;

  PERFORM refresh_leaderboard_cache(p_course_id);
  RETURN QUERY
  WITH players AS (          -- the same people as on the public board
    SELECT c.correct AS pts, c.reached_at AS at
    FROM leaderboard_cache c
    LEFT JOIN profiles p ON p.id = c.profile_id
    LEFT JOIN auth.users u ON u.id = c.profile_id
    WHERE c.course_id = p_course_id
      AND NOT EXISTS (SELECT 1 FROM user_roles_mapping urm JOIN roles r ON r.role_id = urm.role_id
                      WHERE urm.profile_id = c.profile_id AND lower(r.role_name) IN ('creator', 'admin'))
      AND NOT COALESCE(u.is_anonymous, false)
      AND COALESCE(p.leaderboard_visible, true)
  )
  SELECT (1 + (SELECT count(*) FROM players o WHERE o.pts > f.correct OR (o.pts = f.correct AND o.at < f.reached_at)))::int,
         f.correct, (SELECT count(*) FROM players)::int
  FROM leaderboard_first_scores(p_course_id, v_me) f;
END $$;
REVOKE ALL ON FUNCTION public.course_quiz_my_staff_place(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.course_quiz_my_staff_place(uuid) TO authenticated, service_role;

-- Check: expect one row, my_staff_place_ready = true.
SELECT has_function_privilege('authenticated', 'public.course_quiz_my_staff_place(uuid)', 'EXECUTE')
   AND NOT has_function_privilege('anon', 'public.course_quiz_my_staff_place(uuid)', 'EXECUTE') AS my_staff_place_ready;
