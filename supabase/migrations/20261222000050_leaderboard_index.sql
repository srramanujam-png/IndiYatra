-- 20261222000050_leaderboard_index.sql (22 Dec 2026). Run live by Gopal at 14:29 IST. Run ALONE (CONCURRENTLY cannot run in a transaction).
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_answer_log_leaderboard ON public.quiz_answer_log (quiz_id, profile_id, question_type, question_key) WHERE is_correct AND chosen_option IS NOT NULL;
