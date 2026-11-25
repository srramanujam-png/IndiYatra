-- ─────────────────────────────────────────────────────────────────────────────
-- IndiYatra · PILOT COURSE TESTS (20261125000100_pilot_course.sql)
-- Same convention as quiz_answer_lock_tests.sql.
-- HOW TO RUN: paste into Supabase SQL Editor → Run. It builds its OWN throw-away data (prefixed 'PLT'),
-- then rolls everything back; the report arrives as an intentional "ERROR". Every line must start PASS.
-- ─────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  rep text := E'\n══ PILOT COURSE TEST REPORT (all changes rolled back) ══\n';
  n int; j jsonb; r record; ok boolean; msg text;
  u1 uuid := '93333333-3333-3333-3333-333333333333'; u2 uuid := '94444444-4444-4444-4444-444444444444';
  cP uuid := 'c9100000-0000-0000-0000-00000000000a';   -- pilot course, quiz basis
  cD uuid := 'c9100000-0000-0000-0000-00000000000d';   -- ordinary course, dharma basis
  mP uuid := gen_random_uuid(); mD uuid := gen_random_uuid();
  l1 uuid := gen_random_uuid(); l2 uuid := gen_random_uuid(); l3 uuid := gen_random_uuid(); lD uuid := gen_random_uuid();
  q uuid[] := ARRAY(SELECT gen_random_uuid() FROM generate_series(1, 12));
  z1 text := 'PLT_Z1'; z2 text := 'PLT_Z2'; z3 text := 'PLT_Z3';
BEGIN
  -- ── throw-away data ──
  -- Day 1 (open): quiz of 3 · Day 2 (open): pool of 4, serves 2 · Day 3 (opens tomorrow): quiz of 5.  Total served = 10.
  INSERT INTO languages (language_id, language_code, language) VALUES ('LANG_03', 'plt', 'PLT lang') ON CONFLICT DO NOTHING;
  INSERT INTO languages (language_id, language_code, language) VALUES ('PLT_L2', 'plt2', 'PLT second') ON CONFLICT DO NOTHING;
  INSERT INTO auth.users (id) VALUES (u1), (u2);
  INSERT INTO profiles (id, display_name) VALUES (u1, 'PLT one'), (u2, 'PLT two') ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
  INSERT INTO levels (level_id, level_number, title) VALUES ('PLTL', 96, 'PLT') ON CONFLICT DO NOTHING;
  INSERT INTO courses (course_id, course_name, map_progress_basis) VALUES (cP, 'PLT Pilot', 'quiz_questions'), (cD, 'PLT Ordinary', 'dharma');
  INSERT INTO modules (module_id, module_name, level_id, course_id) VALUES (mP, 'PLT M', 'PLTL', cP), (mD, 'PLT MD', 'PLTL', cD);
  INSERT INTO lessons (lesson_id, module_id, lesson_name, sort_order, release_at) VALUES
    (l1, mP, 'PLT day one',   1, now() - interval '1 day'),
    (l2, mP, 'PLT day two',   2, now() - interval '1 minute'),
    (l3, mP, 'PLT day three', 3, now() + interval '1 day'),
    (lD, mD, 'PLT other',     1, NULL);
  INSERT INTO standalone_questions (question_id, language, question, correct_option, wrong_option_1, wrong_option_2, wrong_option_3, question_key)
    SELECT q[i], 'LANG_03', 'PLT q' || i, 'right', 'w1', 'w2', 'w3', 980000 + i FROM generate_series(1, 12) i;
  INSERT INTO quiz_sets (quiz_id, title, lesson_id, is_published, question_pool_size) VALUES
    (z1, 'PLT quiz 1', l1, true, NULL), (z2, 'PLT quiz 2', l2, true, 2), (z3, 'PLT quiz 3', l3, false, NULL);
  INSERT INTO quiz_questions (id, quiz_id, question_type, question_key, points, sort_order)
    SELECT gen_random_uuid(), CASE WHEN i <= 3 THEN z1 WHEN i <= 7 THEN z2 ELSE z3 END, 'standalone', 980000 + i, 1, i
    FROM generate_series(1, 12) i;
  INSERT INTO lesson_translations (lesson_id, language_id, lesson_name, lesson_description) VALUES (l1, 'PLT_L2', 'PLT pehla din', 'PLT desc');

  -- ═══ structure ═══
  rep := rep || CASE WHEN has_function_privilege('anon', 'public.course_quiz_progress(uuid)', 'EXECUTE')
    THEN E'FAIL P1: anon can execute course_quiz_progress\n' ELSE E'PASS P1: course_quiz_progress not executable by anon\n' END;
  rep := rep || CASE WHEN has_function_privilege('anon', 'public.get_course_schedule(uuid,text)', 'EXECUTE')
    THEN E'PASS P2: day list readable before sign-in (Welcome screen)\n' ELSE E'FAIL P2: anon cannot read the day list\n' END;
  rep := rep || CASE WHEN has_function_privilege('anon', 'public.schedule_course_daily(uuid,date,time,text)', 'EXECUTE')
    THEN E'FAIL P3: anon can execute schedule_course_daily\n' ELSE E'PASS P3: schedule_course_daily closed to anon\n' END;
  SELECT count(*) INTO n FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace
   WHERE ns.nspname = 'public' AND c.relname IN ('lesson_translations', 'course_translations') AND c.relrowsecurity;
  rep := rep || CASE WHEN n = 2 THEN E'PASS P4: RLS on both translation tables\n' ELSE E'FAIL P4: translation table without RLS\n' END;

  -- ═══ behaviour, as signed-in learner u1 ═══
  PERFORM set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);

  j := public.course_quiz_progress(cP);
  rep := rep || CASE WHEN (j->>'total')::int = 10 AND (j->>'answered')::int = 0
    THEN E'PASS P5: total counts every lesson quiz, released or not, pooled quiz at its pool size (10)\n' ELSE 'FAIL P5: ' || j::text || E'\n' END;

  PERFORM public.answer_quiz_question(z1, 'standalone', q[1], 'w1');      -- wrong: still answered
  PERFORM public.answer_quiz_question(z1, 'standalone', q[2], 'right');
  PERFORM public.answer_quiz_question(z1, 'standalone', q[3], NULL);      -- skip / time-out: not answered
  j := public.course_quiz_progress(cP);
  rep := rep || CASE WHEN (j->>'answered')::int = 2
    THEN E'PASS P6: right and wrong answers count, a skip does not\n' ELSE 'FAIL P6: ' || j::text || E'\n' END;

  j := public.get_map_state(cP);
  rep := rep || CASE WHEN j->>'basis' = 'quiz_questions' AND (j->>'progressPercent')::numeric = 20 AND (j->>'milestoneIndex')::int = 4
                       AND (j->'questions'->>'answered')::int = 2 AND (j->'questions'->>'total')::int = 10
    THEN E'PASS P7: map = 2 of 10 questions = 20%, milestone 4\n' ELSE 'FAIL P7: ' || j::text || E'\n' END;

  ok := false;
  BEGIN PERFORM public.answer_quiz_question(z3, 'standalone', q[8], 'right');
  EXCEPTION WHEN OTHERS THEN ok := SQLERRM LIKE '%not opened yet%' OR SQLERRM LIKE '%not published%'; msg := SQLERRM; END;
  rep := rep || CASE WHEN ok THEN E'PASS P8: a quiz for a lesson that has not opened is refused\n' ELSE 'FAIL P8: ' || COALESCE(msg, 'accepted') || E'\n' END;

  -- publish quiz 3 (as the owner) to prove the release lock alone stops it
  RESET role;
  UPDATE quiz_sets SET is_published = true WHERE quiz_id = z3;
  PERFORM set_config('role', 'authenticated', true);
  ok := false; msg := NULL;
  BEGIN PERFORM public.answer_quiz_question(z3, 'standalone', q[8], 'right');
  EXCEPTION WHEN OTHERS THEN ok := SQLERRM LIKE '%not opened yet%'; msg := SQLERRM; END;
  rep := rep || CASE WHEN ok THEN E'PASS P9: release lock holds even for a published quiz\n' ELSE 'FAIL P9: ' || COALESCE(msg, 'accepted') || E'\n' END;

  ok := false; msg := NULL;
  BEGIN PERFORM public.complete_lesson(l3);
  EXCEPTION WHEN OTHERS THEN ok := SQLERRM LIKE '%not opened yet%'; msg := SQLERRM; END;
  rep := rep || CASE WHEN ok THEN E'PASS P10: an unopened lesson cannot be completed\n' ELSE 'FAIL P10: ' || COALESCE(msg, 'accepted') || E'\n' END;
  j := public.complete_lesson(l1);
  rep := rep || CASE WHEN j->>'lesson_id' = l1::text THEN E'PASS P11: an opened lesson completes as before\n' ELSE 'FAIL P11: ' || j::text || E'\n' END;

  -- pooled quiz: answer 2, submit, retake and answer a 3rd → capped at the 2 served
  PERFORM public.answer_quiz_question(z2, 'standalone', q[4], 'right');
  PERFORM public.answer_quiz_question(z2, 'standalone', q[5], 'w2');
  PERFORM public.submit_quiz_attempt(z2, '[]'::jsonb);
  PERFORM public.answer_quiz_question(z2, 'standalone', q[6], 'right');
  j := public.course_quiz_progress(cP);
  rep := rep || CASE WHEN (j->>'answered')::int = 4
    THEN E'PASS P12: retakes of a pooled quiz cannot count more than it serves\n' ELSE 'FAIL P12: ' || j::text || E'\n' END;

  j := public.get_map_card(cP);
  rep := rep || CASE WHEN (j->'course'->>'percent')::numeric = 40 AND j->'nextUnlock'->>'unit' = 'questions'
                       AND (j->'nextUnlock'->>'questionsToGo')::int = 1 AND (j->'nextUnlock'->>'thresholdPercent')::int = 45
    THEN E'PASS P13: card shows 40% and 1 question to the 45% step\n' ELSE 'FAIL P13: ' || j::text || E'\n' END;

  j := public.get_course_schedule(cP, 'PLT_L2');
  rep := rep || CASE WHEN jsonb_array_length(j->'days') = 3
                       AND j->'days'->0->>'name' = 'PLT pehla din' AND j->'days'->1->>'name' = 'PLT day two'
                       AND (j->'days'->0->>'released')::boolean AND NOT (j->'days'->2->>'released')::boolean
                       AND (j->'days'->0->>'lessonDone')::boolean AND j->'days'->1->>'quizDoneAt' IS NOT NULL
                       AND (j->'days'->2->>'day')::int = 3
    THEN E'PASS P14: day list in order, translated title with fallback, release and progress flags\n' ELSE 'FAIL P14: ' || j::text || E'\n' END;

  ok := false; msg := NULL;
  BEGIN PERFORM * FROM public.schedule_course_daily(cP, current_date, '06:00', 'Asia/Kolkata');
  EXCEPTION WHEN OTHERS THEN ok := SQLERRM LIKE '%editorial staff only%'; msg := SQLERRM; END;
  rep := rep || CASE WHEN ok THEN E'PASS P15: learners cannot change the schedule\n' ELSE 'FAIL P15: ' || COALESCE(msg, 'accepted') || E'\n' END;

  j := public.get_map_state(cD);
  rep := rep || CASE WHEN j->>'basis' = 'dharma' AND j->'questions' = 'null'::jsonb
    THEN E'PASS P16: other courses keep the dharma basis\n' ELSE 'FAIL P16: ' || j::text || E'\n' END;

  -- ═══ another learner sees only their own ═══
  PERFORM set_config('request.jwt.claims', json_build_object('sub', u2, 'role', 'authenticated')::text, true);
  j := public.course_quiz_progress(cP);
  rep := rep || CASE WHEN (j->>'answered')::int = 0 THEN E'PASS P17: progress is per learner\n' ELSE 'FAIL P17: ' || j::text || E'\n' END;
  j := public.get_course_schedule(cP, NULL);
  rep := rep || CASE WHEN NOT (j->'days'->0->>'lessonDone')::boolean AND j->'days'->0->>'name' = 'PLT day one'
    THEN E'PASS P18: day list shows no one else''s progress; no language = original title\n' ELSE 'FAIL P18: ' || j::text || E'\n' END;

  -- ═══ signed out ═══
  PERFORM set_config('request.jwt.claims', '{}', true);
  PERFORM set_config('role', 'anon', true);
  j := public.get_course_schedule(cP, NULL);
  rep := rep || CASE WHEN jsonb_array_length(j->'days') = 3 AND NOT (j->'days'->0->>'lessonDone')::boolean
    THEN E'PASS P19: signed-out visitors get the day list without progress\n' ELSE 'FAIL P19: ' || COALESCE(j::text, 'null') || E'\n' END;

  RESET role;
  -- ═══ SQL editor (no signed-in user): an admin can set the schedule ═══
  SELECT count(*) INTO n FROM public.schedule_course_daily(cP, DATE '2027-01-04', '06:00', 'Asia/Kolkata');
  SELECT count(*) INTO n FROM lessons WHERE lesson_id IN (l1, l2, l3) AND release_at = CASE lesson_id
           WHEN l1 THEN TIMESTAMPTZ '2027-01-04 06:00+05:30' WHEN l2 THEN TIMESTAMPTZ '2027-01-05 06:00+05:30' ELSE TIMESTAMPTZ '2027-01-06 06:00+05:30' END;
  rep := rep || CASE WHEN n = 3 THEN E'PASS P20: schedule_course_daily gives day N the date N−1 days after day 1, 06:00 IST\n' ELSE 'FAIL P20: ' || n || E' of 3 lessons scheduled correctly\n' END;

  RAISE EXCEPTION '%', rep || E'══ END OF REPORT — the ERROR wrapper is intentional (it rolls everything back) ══';
END $$;
