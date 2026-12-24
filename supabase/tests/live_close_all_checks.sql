-- live_close_all_checks.sql · run in the Supabase SQL Editor after 20261224000500_live_close_all.sql.
-- Read-only: it closes nothing. Every row must say PASS.
WITH checks(name, ok) AS (
  VALUES
  ('Hosts can close their quizzes',  has_function_privilege('authenticated', 'public.live_close_all(boolean)', 'EXECUTE')),
  ('Visitors cannot close quizzes',  NOT has_function_privilege('anon', 'public.live_close_all(boolean)', 'EXECUTE')),
  ('Visitors cannot count quizzes',  NOT has_function_privilege('anon', 'public.live_open_counts()', 'EXECUTE')),
  ('Everyone''s: admins only',       pg_get_functiondef('public.live_close_all(boolean)'::regprocedure) LIKE '%admins only%')
)
SELECT CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END AS result, name FROM checks ORDER BY ok, name;
