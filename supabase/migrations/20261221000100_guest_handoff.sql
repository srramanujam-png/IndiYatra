-- 20261221000100_guest_handoff.sql  (21 Dec 2026)
-- A guest's quizzes move to the account they sign in to.
-- Until now only a guest who signed in with a Google account NEW to IndiYatra kept their scores (the guest account
-- became the Google account). Signing in to an account that already existed, or with email, left the scores behind
-- under the guest account: score 0, empty map.
-- How: just before signing in, the guest's app asks for a one-time code (create_guest_handoff) and keeps it on the phone.
-- After signing in, the app hands the code in (claim_guest_progress) and the guest's quizzes move over.
--   * Only the guest session itself can get the code; it works once, for 24 hours. Only its hash is stored.
--   * Finished quizzes always move. One the account had already finished counts as a retake, exactly as if the
--     learner had signed in first. Nothing in the account is overwritten or removed.
--   * A half-finished quiz moves unless the account has its own half-finished run of that quiz.
-- Safe to re-run. Rollback:
--   DROP FUNCTION IF EXISTS public.claim_guest_progress(text); DROP FUNCTION IF EXISTS public.create_guest_handoff();
--   DROP TABLE IF EXISTS public.guest_handoffs;

CREATE TABLE IF NOT EXISTS public.guest_handoffs (
  code_hash  text PRIMARY KEY,
  guest_id   uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  claimed_at timestamptz,
  claimed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  quizzes    int
);
CREATE INDEX IF NOT EXISTS idx_guest_handoffs_guest ON public.guest_handoffs (guest_id);
ALTER TABLE public.guest_handoffs ENABLE ROW LEVEL SECURITY;   -- no policies: reachable only through the functions below
REVOKE ALL ON public.guest_handoffs FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.create_guest_handoff() RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid  uuid := auth.uid();
  v_code text;
BEGIN
  IF v_uid IS NULL OR NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = v_uid AND u.is_anonymous) THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT 1 FROM quiz_answer_log l WHERE l.profile_id = v_uid) THEN RETURN NULL; END IF;   -- nothing to move
  DELETE FROM guest_handoffs WHERE guest_id = v_uid AND claimed_at IS NULL;                             -- the newest code is the valid one
  v_code := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  INSERT INTO guest_handoffs (code_hash, guest_id) VALUES (encode(sha256(convert_to(v_code, 'UTF8')), 'hex'), v_uid);
  RETURN v_code;
END $$;
REVOKE ALL ON FUNCTION public.create_guest_handoff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_guest_handoff() TO authenticated, service_role;

-- Returns {status: 'moved' | 'nothing' | 'same_account' | 'invalid', quizzes: finished quizzes moved}
CREATE OR REPLACE FUNCTION public.claim_guest_progress(p_code text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid     uuid := auth.uid();
  v_hash    text := encode(sha256(convert_to(COALESCE(p_code, ''), 'UTF8')), 'hex');
  v_guest   uuid;
  v_moved   bigint[] := '{}';
  v_quizzes int := 0;
  v_rows    int := 0;
  r         record;
BEGIN
  IF v_uid IS NULL OR NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = v_uid AND NOT COALESCE(u.is_anonymous, false)) THEN
    RAISE EXCEPTION 'sign in first' USING ERRCODE = '42501';
  END IF;
  SELECT h.guest_id INTO v_guest FROM guest_handoffs h
   WHERE h.code_hash = v_hash AND h.claimed_at IS NULL AND h.created_at > now() - interval '24 hours'
   FOR UPDATE;
  IF v_guest IS NULL THEN RETURN jsonb_build_object('status', 'invalid', 'quizzes', 0); END IF;
  UPDATE guest_handoffs SET claimed_at = now(), claimed_by = v_uid WHERE code_hash = v_hash;
  IF v_guest = v_uid THEN RETURN jsonb_build_object('status', 'same_account', 'quizzes', 0); END IF;   -- the guest account became this account
  IF NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = v_guest AND u.is_anonymous) THEN              -- never take from a real account
    RETURN jsonb_build_object('status', 'invalid', 'quizzes', 0);
  END IF;

  -- finished quizzes (respecting a quiz's limit on attempts, where one is set)
  FOR r IN SELECT qa.id, qa.quiz_id, qs.max_attempts
             FROM quiz_attempts qa JOIN quiz_sets qs ON qs.quiz_id = qa.quiz_id
            WHERE qa.profile_id = v_guest AND qa.completed_at IS NOT NULL ORDER BY qa.completed_at, qa.id
  LOOP
    CONTINUE WHEN r.max_attempts IS NOT NULL AND r.max_attempts <=
      (SELECT count(*) FROM quiz_attempts x WHERE x.profile_id = v_uid AND x.quiz_id = r.quiz_id AND x.completed_at IS NOT NULL);
    UPDATE quiz_attempts SET profile_id = v_uid WHERE id = r.id;
    v_moved := v_moved || r.id;
  END LOOP;
  UPDATE quiz_answer_log SET profile_id = v_uid
   WHERE profile_id = v_guest AND attempt_id = ANY (SELECT m::text FROM unnest(v_moved) m);
  SELECT count(DISTINCT quiz_id) INTO v_quizzes FROM quiz_attempts WHERE id = ANY (v_moved);

  -- quizzes left half-way
  UPDATE quiz_answer_log g SET profile_id = v_uid
   WHERE g.profile_id = v_guest AND g.attempt_id IS NULL
     AND NOT EXISTS (SELECT 1 FROM quiz_answer_log mine
                      WHERE mine.profile_id = v_uid AND mine.quiz_id = g.quiz_id AND mine.attempt_id IS NULL);
  GET DIAGNOSTICS v_rows = ROW_COUNT;

  -- badges earned by the moved quizzes
  FOR r IN SELECT DISTINCT m.course_id
             FROM quiz_attempts qa JOIN quiz_sets qs ON qs.quiz_id = qa.quiz_id
             JOIN lessons l ON l.lesson_id = qs.lesson_id JOIN modules m ON m.module_id = l.module_id
             JOIN courses c ON c.course_id = m.course_id
            WHERE qa.id = ANY (v_moved) AND c.map_progress_basis = 'quiz_questions'
  LOOP
    PERFORM check_series_badges(v_uid, r.course_id);
  END LOOP;

  UPDATE guest_handoffs SET quizzes = v_quizzes WHERE code_hash = v_hash;
  RETURN jsonb_build_object('status', CASE WHEN v_quizzes > 0 OR v_rows > 0 THEN 'moved' ELSE 'nothing' END, 'quizzes', v_quizzes);
END $$;
REVOKE ALL ON FUNCTION public.claim_guest_progress(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_guest_progress(text) TO authenticated, service_role;

-- Check: all three should say true.
SELECT 'handoff table' AS piece, to_regclass('public.guest_handoffs') IS NOT NULL AS ok
UNION ALL SELECT 'give a code', to_regprocedure('public.create_guest_handoff()') IS NOT NULL
UNION ALL SELECT 'move the quizzes', to_regprocedure('public.claim_guest_progress(text)') IS NOT NULL;
