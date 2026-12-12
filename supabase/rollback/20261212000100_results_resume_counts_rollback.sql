-- Rollback for 20261212000100_results_resume_counts.sql
DROP FUNCTION IF EXISTS public.admin_quiz_results(text, text, uuid, boolean, int, int);
DROP FUNCTION IF EXISTS public.admin_quiz_attempt_detail(bigint, uuid, text);
DROP FUNCTION IF EXISTS public.my_open_quiz_answers(text, uuid[]);
DROP FUNCTION IF EXISTS public.quiz_play_counts(uuid);
