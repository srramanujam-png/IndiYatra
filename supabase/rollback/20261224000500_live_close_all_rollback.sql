-- Undoes 20261224000500_live_close_all.sql. Quizzes already closed stay closed.
DROP FUNCTION IF EXISTS public.live_close_all(boolean);
DROP FUNCTION IF EXISTS public.live_open_counts();
