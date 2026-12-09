-- ─────────────────────────────────────────────────────────────────────────────
-- IndiYatra · PILOT GUEST QUIZ TESTS (20261209000100_pilot_guest_quizzes.sql)
-- Same convention as quiz_answer_lock_tests.sql.
-- HOW TO RUN: paste into Supabase SQL Editor → Run. It builds its OWN throw-away data (prefixed 'PGT'),
-- then rolls everything back; the report arrives as an intentional "ERROR". Every line must start PASS.
-- ─────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  rep text := E'\n══ PILOT GUEST QUIZ TEST REPORT (all changes rolled back) ══\n';
  n int; j jsonb; r record;
  ug uuid := '95555555-5555-5555-5555-555555555555';   -- a guest (anonymous sign-in)
  ul uuid := '96666666-6666-6666-6666-666666666666';   -- a signed-in learner
  cA uuid := 'c9200000-0000-0000-0000-00000000000a';
  mid uuid := gen_random_uuid(); lopen uuid := gen_random_uuid(); lshut uuid := gen_random_uuid();
  q1 uuid := gen_random_uuid(); q2 uuid := gen_random_uuid(); q3 uuid := gen_random_uuid();
  r1 uuid := gen_random_uuid(); r2 uuid := gen_random_uuid(); r3 uuid := gen_random_uuid();
  zo text := 'PGT_OPEN'; zs text := 'PGT_SHUT';
  guest_claims text; learner_claims text;
BEGIN
  guest_claims   := json_build_object('sub', ug, 'role', 'authenticated', 'is_anonymous', true)::text;
  learner_claims := json_build_object('sub', ul, 'role', 'authenticated')::text;

  -- ── throw-away data ──
  INSERT INTO auth.users (id) VALUES (ug), (ul);
  INSERT INTO profiles (id, display_name) VALUES (ug, 'PGT guest'), (ul, 'PGT learner') ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
  INSERT INTO levels (level_id, level_number, title) VALUES ('PGTL', 96, 'PGT') ON CONFLICT DO NOTHING;
  INSERT INTO courses (course_id, course_name) VALUES (cA, 'PGT Course');
  INSERT INTO modules (module_id, module_name, level_id, course_id) VALUES (mid, 'PGT M', 'PGTL', cA);
  INSERT INTO lessons (lesson_id, module_id, lesson_name, sort_order, release_at) VALUES
    (lopen, mid, 'PGT open day', 1, now() - interval '1 day'),
    (lshut, mid, 'PGT day not yet open', 2, now() + interval '1 day');
  INSERT INTO standalone_questions (question_id, language, question, correct_option, wrong_option_1, wrong_option_2, wrong_option_3, question_key) VALUES
    (q1, 'LANG_03', 'PGT q1', 'right', 'w1', 'w2', 'w3', 991001),
    (q2, 'LANG_03', 'PGT q2', 'right', 'w1', 'w2', 'w3', 991002),
    (q3, 'LANG_03', 'PGT q3', 'right', 'w1', 'w2', 'w3', 991003);
  INSERT INTO quiz_sets (quiz_id, title, lesson_id, is_published) VALUES (zo, 'PGT open', lopen, true), (zs, 'PGT shut', lshut, true);
  INSERT INTO quiz_questions (id, quiz_id, question_type, question_key, points, sort_order) VALUES
    (r1, zo, 'standalone', 991001, 1, 1), (r2, zo, 'standalone', 991002, 1, 2), (r3, zs, 'standalone', 991003, 1, 1);

  -- ═══ the switch ═══
  rep := rep || CASE WHEN EXISTS (SELECT 1 FROM site_settings WHERE key = 'pilot_guests_can_play_quizzes')
                      AND EXISTS (SELECT 1 FROM site_settings WHERE key = 'pilot_guest_nudge')
    THEN E'PASS G1: both site settings exist\n' ELSE E'FAIL G1: site settings missing\n' END;
  UPDATE site_settings SET value = 'true' WHERE key = 'pilot_guests_can_play_quizzes';
  rep := rep || CASE WHEN public.guests_can_play_quizzes() THEN E'PASS G2: switch on = guests allowed\n' ELSE E'FAIL G2\n' END;

  -- ═══ as a guest, switch on ═══
  PERFORM set_config('request.jwt.claims', guest_claims, true);
  PERFORM set_config('role', 'authenticated', true);
  SELECT * INTO r FROM public.answer_quiz_question(zo, 'standalone', q1, 'w1');
  rep := rep || CASE WHEN r.is_correct = false AND r.correct_option = 'right' AND NOT r.already_answered
    THEN E'PASS G3: guest can answer; answer graded and locked\n' ELSE 'FAIL G3: ' || row_to_json(r)::text || E'\n' END;
  SELECT * INTO r FROM public.answer_quiz_question(zo, 'standalone', q2, 'right');
  j := public.submit_quiz_attempt(zo, jsonb_build_array(
         jsonb_build_object('ref_id', r1, 'question_id', q1, 'question_type', 'standalone', 'chosen_option', 'right'),
         jsonb_build_object('ref_id', r2, 'question_id', q2, 'question_type', 'standalone', 'chosen_option', 'right')));
  rep := rep || CASE WHEN (j->>'score')::int = 1 AND (j->>'max_score')::int = 2
    THEN E'PASS G4: guest can submit; scored from the locked answers (1 of 2, the browser could not change q1)\n' ELSE 'FAIL G4: ' || j::text || E'\n' END;
  BEGIN PERFORM * FROM public.answer_quiz_question(zs, 'standalone', q3, 'right'); rep := rep || E'FAIL G5: guest answered a day that has not opened\n';
  EXCEPTION WHEN OTHERS THEN rep := rep || CASE WHEN SQLERRM LIKE '%not opened%' THEN 'PASS G5: a day that has not opened is still closed to guests (' || SQLERRM || E')\n' ELSE 'FAIL G5: refused for another reason: ' || SQLERRM || E'\n' END; END;

  -- ═══ signed out ═══
  PERFORM set_config('request.jwt.claims', '{}', true);
  PERFORM set_config('role', 'anon', true);
  BEGIN PERFORM * FROM public.answer_quiz_question(zo, 'standalone', q1, 'right'); rep := rep || E'FAIL G6: signed-out visitor got an answer\n';
  EXCEPTION WHEN OTHERS THEN rep := rep || 'PASS G6: signed-out visitors still cannot answer (' || SQLERRM || E')\n'; END;

  -- ═══ who may flip the switch ═══
  PERFORM set_config('request.jwt.claims', guest_claims, true);
  PERFORM set_config('role', 'authenticated', true);
  UPDATE site_settings SET value = 'false' WHERE key = 'pilot_guests_can_play_quizzes';
  GET DIAGNOSTICS n = ROW_COUNT;
  rep := rep || CASE WHEN n = 0 THEN E'PASS G7: a guest cannot change the settings\n' ELSE E'FAIL G7: a guest changed a site setting\n' END;
  PERFORM set_config('request.jwt.claims', '{}', true);
  PERFORM set_config('role', 'anon', true);
  UPDATE site_settings SET value = 'false' WHERE key = 'pilot_guests_can_play_quizzes';
  GET DIAGNOSTICS n = ROW_COUNT;
  rep := rep || CASE WHEN n = 0 THEN E'PASS G8: a signed-out visitor cannot change the settings\n' ELSE E'FAIL G8: a visitor changed a site setting\n' END;
  rep := rep || CASE WHEN (SELECT count(*) FROM site_settings WHERE key IN ('pilot_guests_can_play_quizzes','pilot_guest_nudge')) = 2
    THEN E'PASS G9: visitors can read the two settings (the app needs them)\n' ELSE E'FAIL G9: settings not readable by visitors\n' END;

  -- ═══ switch off: tightened again, no migration ═══
  RESET role;
  UPDATE site_settings SET value = 'false' WHERE key = 'pilot_guests_can_play_quizzes';
  rep := rep || CASE WHEN NOT public.guests_can_play_quizzes() THEN E'PASS G10: switch off = guests not allowed\n' ELSE E'FAIL G10\n' END;
  PERFORM set_config('request.jwt.claims', guest_claims, true);
  PERFORM set_config('role', 'authenticated', true);
  BEGIN PERFORM * FROM public.answer_quiz_question(zo, 'standalone', q1, 'right'); rep := rep || E'FAIL G11: guest answered with the switch off\n';
  EXCEPTION WHEN OTHERS THEN rep := rep || CASE WHEN SQLERRM LIKE '%sign in%' THEN 'PASS G11: guest refused again with the switch off (' || SQLERRM || E')\n' ELSE 'FAIL G11: refused for another reason: ' || SQLERRM || E'\n' END; END;
  PERFORM set_config('request.jwt.claims', learner_claims, true);
  SELECT * INTO r FROM public.answer_quiz_question(zo, 'standalone', q1, 'right');
  rep := rep || CASE WHEN r.is_correct = true THEN E'PASS G12: a signed-in learner is unaffected by the switch\n' ELSE 'FAIL G12: ' || row_to_json(r)::text || E'\n' END;

  -- ═══ switch missing or odd: closed ═══
  RESET role;
  UPDATE site_settings SET value = 'yes please' WHERE key = 'pilot_guests_can_play_quizzes';
  rep := rep || CASE WHEN NOT public.guests_can_play_quizzes() THEN E'PASS G13: anything other than true counts as off\n' ELSE E'FAIL G13\n' END;
  DELETE FROM site_settings WHERE key = 'pilot_guests_can_play_quizzes';
  rep := rep || CASE WHEN NOT public.guests_can_play_quizzes() THEN E'PASS G14: a missing switch counts as off (safe default)\n' ELSE E'FAIL G14\n' END;

  RESET role;
  RAISE EXCEPTION '%', rep || E'══ END OF REPORT — the ERROR wrapper is intentional (it rolls everything back) ══';
END $$;
