-- live_phone_results_checks.sql · run in the Supabase SQL Editor after 20261224000300_live_phone_results.sql.
-- Read-only. Every row must say PASS.
WITH checks(name, ok) AS (
  VALUES
  ('Totals column exists',            EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'live_session_questions' AND column_name = 'counts')),
  ('Setting is off by default',       (public.live__defaults() ->> 'phone_results') = 'false'),
  ('Totals are saved at the reveal',  pg_get_functiondef('public.live__score(uuid, int, boolean)'::regprocedure) LIKE '%SET counts%'),
  ('Phones follow the setting',       pg_get_functiondef('public.live_player_state(uuid, uuid, text)'::regprocedure) LIKE '%phone_results%'),
  ('Host can switch it mid-game',     pg_get_functiondef('public.live_host_action(uuid, text, jsonb)'::regprocedure) LIKE '%phone_results%'),
  ('Friends games can use it',        pg_get_functiondef('public.live_create_session(text, text, jsonb, text, uuid)'::regprocedure) LIKE '%phone_results%'),
  ('Visitors cannot read totals',     NOT has_table_privilege('anon', 'public.live_session_questions', 'SELECT')),
  ('Scoring is internal',             NOT has_function_privilege('authenticated', 'public.live__score(uuid, int, boolean)', 'EXECUTE')),
  ('Visitors cannot host',            NOT has_function_privilege('anon', 'public.live_create_session(text, text, jsonb, text, uuid)', 'EXECUTE'))
)
SELECT CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END AS result, name FROM checks ORDER BY ok, name;
