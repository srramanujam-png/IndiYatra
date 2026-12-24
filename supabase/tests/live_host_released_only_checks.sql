-- live_host_released_only_checks.sql · run in the Supabase SQL Editor after 20261224000600_live_host_released_only.sql.
-- Read-only. Every row must say PASS.
WITH f AS (
  SELECT pg_get_functiondef('public.live_quiz_catalog(text, int)'::regprocedure) AS cat,
         pg_get_functiondef('public.live_create_session(text, text, jsonb, text, uuid)'::regprocedure) AS cre
), checks(name, ok) AS (
  SELECT 'Quiz list: only admins see unreleased quizzes', cat LIKE '%is_admin()%' AND cat NOT LIKE '%live__is_admin_host()%' FROM f
  UNION ALL SELECT 'Full games: QuizHosts wait for release', cre LIKE '%p_custom_quiz IS NULL AND NOT is_admin()%' FROM f
  UNION ALL SELECT 'Visitors cannot host', NOT has_function_privilege('anon', 'public.live_create_session(text, text, jsonb, text, uuid)', 'EXECUTE')
  UNION ALL SELECT 'Signed-in people can still host', has_function_privilege('authenticated', 'public.live_create_session(text, text, jsonb, text, uuid)', 'EXECUTE')
)
SELECT CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END AS result, name FROM checks ORDER BY ok, name;
