-- Rollback for 20261224000200_live_sheet_quizzes.sql: removes Google Sheet quizzes (and their live games).
-- QuizHosts stay on the live_hosts list. Pictures already uploaded stay in the "live-quiz-images"
-- bucket; empty and delete it from Supabase → Storage if you no longer want them.
-- AFTER running this, run 20261224000100_live_quiz.sql again: it restores the earlier
-- live_create_session and live_whoami.
DROP FUNCTION IF EXISTS public.live_create_session(text, text, jsonb, text, uuid);
DROP FUNCTION IF EXISTS public.live_save_custom_quiz(uuid, text, text, text, jsonb);
DROP FUNCTION IF EXISTS public.live_custom_quizzes_list(boolean);
DROP FUNCTION IF EXISTS public.live_custom_quiz(uuid);
DROP FUNCTION IF EXISTS public.live_delete_custom_quiz(uuid);
DROP FUNCTION IF EXISTS public.live_set_custom_quiz_disabled(uuid, boolean, text);
DROP FUNCTION IF EXISTS public.live_admin_people(text);
DROP POLICY IF EXISTS live_quiz_images_insert ON storage.objects;
DROP POLICY IF EXISTS live_quiz_images_update ON storage.objects;
DROP POLICY IF EXISTS live_quiz_images_delete ON storage.objects;
DROP FUNCTION IF EXISTS public.live_is_quiz_host();
DELETE FROM public.live_sessions WHERE custom_quiz_id IS NOT NULL;
ALTER TABLE public.live_sessions DROP CONSTRAINT IF EXISTS live_sessions_one_source;
ALTER TABLE public.live_sessions DROP COLUMN IF EXISTS custom_quiz_id;
ALTER TABLE public.live_sessions ALTER COLUMN quiz_id SET NOT NULL;
DROP TABLE IF EXISTS public.live_custom_questions;
DROP TABLE IF EXISTS public.live_custom_quizzes;
ALTER TABLE public.live_config DROP COLUMN IF EXISTS custom_max_questions;
ALTER TABLE public.live_config DROP COLUMN IF EXISTS custom_max_quizzes;
