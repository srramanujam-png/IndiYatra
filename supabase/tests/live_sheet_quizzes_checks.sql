-- live_sheet_quizzes_checks.sql · run in the Supabase SQL Editor after 20261224000200_live_sheet_quizzes.sql.
-- Read-only. Every row must say PASS.
WITH checks(name, ok) AS (
  VALUES
  ('RLS on live_custom_quizzes',          (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.live_custom_quizzes'::regclass)),
  ('RLS on live_custom_questions',        (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.live_custom_questions'::regclass)),
  ('Users cannot read imported answers',  NOT has_table_privilege('authenticated', 'public.live_custom_questions', 'SELECT')),
  ('Visitors cannot import',              NOT has_function_privilege('anon', 'public.live_save_custom_quiz(uuid, text, text, text, jsonb)', 'EXECUTE')),
  ('Visitors cannot list people',         NOT has_function_privilege('anon', 'public.live_admin_people(text)', 'EXECUTE')),
  ('New game function in place',          EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'live_create_session' AND pronargs = 5)),
  ('Old game function removed',           NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'live_create_session' AND pronargs = 4)),
  ('Picture bucket exists and is public', EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'live-quiz-images' AND public)),
  ('Picture upload rule in place',        EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND policyname = 'live_quiz_images_insert'))
)
SELECT CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END AS result, name FROM checks ORDER BY ok, name;
