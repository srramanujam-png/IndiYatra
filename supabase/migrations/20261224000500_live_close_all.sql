-- 20261224000500_live_close_all.sql  (IYMenti)
-- "Close all" on the host page: ends every live quiz that is still open.
--   * A host closes their own. An admin (is_admin()) can also close everyone's.
--   * Each quiz ends as if its host had pressed End game: players see the final results, and the summary is kept.
-- Run after 20261224000400. Safe to re-run.
-- Rollback: supabase/rollback/20261224000500_live_close_all_rollback.sql

BEGIN;

-- How many live quizzes are open, and how many players are in them. `everyone` is null unless the caller is an admin.
CREATE OR REPLACE FUNCTION public.live_open_counts() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH o AS (
    SELECT s.host_id = auth.uid() AS mine,
           (SELECT count(*) FROM live_players p WHERE p.session_id = s.id AND NOT p.removed) AS players
    FROM live_sessions s
    WHERE s.status <> 'ended' AND (s.host_id = auth.uid() OR is_admin())
  )
  SELECT jsonb_build_object(
    'mine', jsonb_build_object('quizzes', count(*) FILTER (WHERE mine), 'players', COALESCE(sum(players) FILTER (WHERE mine), 0)),
    'everyone', CASE WHEN is_admin() THEN jsonb_build_object('quizzes', count(*), 'players', COALESCE(sum(players), 0)) END)
  FROM o;
$$;

-- Ends them. Returns the ids, so the host page can tell the screens in each quiz straight away.
CREATE OR REPLACE FUNCTION public.live_close_all(p_everyone boolean DEFAULT false) RETURNS uuid[]
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ids uuid[] := '{}';
  r     record;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '28000'; END IF;
  IF p_everyone AND NOT is_admin() THEN RAISE EXCEPTION 'admins only' USING ERRCODE = '42501'; END IF;
  FOR r IN SELECT s.id FROM live_sessions s
           WHERE s.status <> 'ended' AND (p_everyone OR s.host_id = v_uid) ORDER BY s.id LOOP
    -- A friends game past its time limit ends here by itself; one that ended a moment ago is left alone.
    IF NOT live__expire(r.id) AND EXISTS (SELECT 1 FROM live_sessions s WHERE s.id = r.id AND s.status <> 'ended' FOR UPDATE) THEN
      PERFORM live_host_action(r.id, 'end');
    END IF;
    v_ids := v_ids || r.id;
  END LOOP;
  RETURN v_ids;
END;
$$;

REVOKE ALL ON FUNCTION public.live_open_counts(), public.live_close_all(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.live_open_counts(), public.live_close_all(boolean) TO authenticated, service_role;

COMMIT;
