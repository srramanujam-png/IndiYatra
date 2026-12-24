-- Rollback for 20261224000100_live_quiz.sql: removes live quizzes completely
-- (all live games, players and answers are deleted). Nothing else is touched.
DROP FUNCTION IF EXISTS public.live_whoami();
DROP FUNCTION IF EXISTS public.live_quiz_catalog(text, int);
DROP FUNCTION IF EXISTS public.live_create_session(text, text, jsonb, text);
DROP FUNCTION IF EXISTS public.live_join(text, text);
DROP FUNCTION IF EXISTS public.live_player_state(uuid, uuid, text);
DROP FUNCTION IF EXISTS public.live_answer(uuid, uuid, text, int, text);
DROP FUNCTION IF EXISTS public.live_host_state(uuid);
DROP FUNCTION IF EXISTS public.live_host_action(uuid, text, jsonb);
DROP FUNCTION IF EXISTS public.live_my_sessions(int);
DROP FUNCTION IF EXISTS public.live_results(uuid);
DROP FUNCTION IF EXISTS public.live_set_config(text);
DROP FUNCTION IF EXISTS public.live_set_host(uuid, boolean);
DROP FUNCTION IF EXISTS public.live_cleanup();
DROP FUNCTION IF EXISTS public.live__score(uuid, int, boolean);
DROP FUNCTION IF EXISTS public.live__lb_after(public.live_sessions, int);
DROP FUNCTION IF EXISTS public.live__host_session(uuid);
DROP FUNCTION IF EXISTS public.live__player(uuid, uuid, text);
DROP FUNCTION IF EXISTS public.live__remaining_ms(public.live_sessions);
DROP FUNCTION IF EXISTS public.live__expire(uuid);
DROP FUNCTION IF EXISTS public.live__is_admin_host();
DROP FUNCTION IF EXISTS public.live__defaults();
DROP TABLE IF EXISTS public.live_answers;
DROP TABLE IF EXISTS public.live_players;
DROP TABLE IF EXISTS public.live_session_questions;
DROP TABLE IF EXISTS public.live_sessions;
DROP TABLE IF EXISTS public.live_hosts;
DROP TABLE IF EXISTS public.live_config;
