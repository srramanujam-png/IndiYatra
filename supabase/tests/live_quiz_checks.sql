-- live_quiz_checks.sql · run in the Supabase SQL Editor after 20261224000100_live_quiz.sql.
-- Read-only. Every row must say PASS.
WITH checks(name, ok) AS (
  VALUES
  ('RLS on live_sessions',             (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.live_sessions'::regclass)),
  ('RLS on live_session_questions',    (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.live_session_questions'::regclass)),
  ('RLS on live_players',              (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.live_players'::regclass)),
  ('RLS on live_answers',              (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.live_answers'::regclass)),
  ('Visitors cannot read questions',   NOT has_table_privilege('anon', 'public.live_session_questions', 'SELECT')),
  ('Users cannot read questions',      NOT has_table_privilege('authenticated', 'public.live_session_questions', 'SELECT')),
  ('Visitors cannot write answers',    NOT has_table_privilege('anon', 'public.live_answers', 'INSERT')),
  ('Users cannot change scores',       NOT has_table_privilege('authenticated', 'public.live_players', 'UPDATE')),
  ('Visitors can join',                has_function_privilege('anon', 'public.live_join(text, text)', 'EXECUTE')),
  ('Visitors can answer',              has_function_privilege('anon', 'public.live_answer(uuid, uuid, text, int, text)', 'EXECUTE')),
  ('Visitors cannot host',             NOT has_function_privilege('anon', 'public.live_create_session(text, text, jsonb, text)', 'EXECUTE')),
  ('Visitors cannot read host state',  NOT has_function_privilege('anon', 'public.live_host_state(uuid)', 'EXECUTE')),
  ('Scoring is internal',              NOT has_function_privilege('authenticated', 'public.live__score(uuid, int, boolean)', 'EXECUTE')),
  ('Config row exists',                EXISTS (SELECT 1 FROM public.live_config))
)
SELECT CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END AS result, name FROM checks ORDER BY ok, name;
