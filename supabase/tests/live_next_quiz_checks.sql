-- live_next_quiz_checks.sql · run in the Supabase SQL Editor after 20261224000400_live_next_quiz.sql.
-- Read-only. Every row must say PASS.
WITH checks(name, ok) AS (
  VALUES
  ('Quizzes can be linked',              EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'live_sessions' AND column_name = 'next_session_id')),
  ('RLS on live_overall',                (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.live_overall'::regclass)),
  ('Visitors cannot read totals',        NOT has_table_privilege('anon', 'public.live_overall', 'SELECT')),
  ('Users cannot change totals',         NOT has_table_privilege('authenticated', 'public.live_overall', 'UPDATE')),
  ('Participants can move on',           has_function_privilege('anon', 'public.live_follow(uuid, uuid, text)', 'EXECUTE')),
  ('Visitors cannot start a quiz',       NOT has_function_privilege('anon', 'public.live_next_quiz(uuid, text, uuid, jsonb)', 'EXECUTE')),
  ('Visitors cannot read overall list',  NOT has_function_privilege('anon', 'public.live_overall_results(uuid)', 'EXECUTE')),
  ('Adding up is internal',              NOT has_function_privilege('authenticated', 'public.live__save_overall(uuid)', 'EXECUTE')),
  ('Repeated presses are ignored',       pg_get_functiondef('public.live_host_action(uuid, text, jsonb)'::regprocedure) LIKE '%expect%'),
  ('Results on phones still in place',   pg_get_functiondef('public.live_player_state(uuid, uuid, text)'::regprocedure) LIKE '%phone_results%'),
  ('Phones hear about the next quiz',    pg_get_functiondef('public.live_player_state(uuid, uuid, text)'::regprocedure) LIKE '%live__open_next%')
)
SELECT CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END AS result, name FROM checks ORDER BY ok, name;
