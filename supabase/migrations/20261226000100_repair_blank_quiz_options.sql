-- 20261226000100_repair_blank_quiz_options.sql  (26 Dec 2026)
-- 1. Puts back the wrong answers that the edit box emptied on 5 live questions (4 Bengali, 1 Tamil), from the
--    import file of 22 Dec. Only EMPTY options are filled: the question, correct answer and notes that the
--    Creators corrected stay as they are.
-- 2. From now on the database refuses a question with an empty question or option, whoever saves it.
-- Safe to run again. Undo part 2:
--   ALTER TABLE public.standalone_questions DROP CONSTRAINT IF EXISTS standalone_questions_no_blank_text;

BEGIN;

UPDATE public.standalone_questions s
SET wrong_option_1 = COALESCE(NULLIF(btrim(s.wrong_option_1), ''), v.w1),
    wrong_option_2 = COALESCE(NULLIF(btrim(s.wrong_option_2), ''), v.w2),
    wrong_option_3 = COALESCE(NULLIF(btrim(s.wrong_option_3), ''), v.w3)
FROM (VALUES
  ('81e4b1e3-8f77-4e50-90a6-850510f0f2b7'::uuid, 'LANG_02', 1695, 'পুরোচনের কন্যা', 'যে সহকারী সুড়ঙ্গটি তৈরি করেছিল', 'যে গুপ্তচর পাণ্ডবদের সতর্ক করেছিল'),   -- quiz 5, Bengali
  ('110e77b8-9cc3-4598-9054-76d3176974da'::uuid, 'LANG_02', 1841, 'ভীষ্ম', 'গবল্গণ', 'সঞ্জয়'),   -- quiz 5, Bengali
  ('96acb78a-8853-4a92-8569-97c5208b4e97'::uuid, 'LANG_02', 1675, 'হিড়িম্বা; ঘটোৎকচ', 'সুভদ্রা; অভিমন্যু', 'উলূপি; ইরাবান'),   -- quiz 6, Bengali
  ('7252956e-3279-4c1a-a85f-bf260d2ebc57'::uuid, 'LANG_02', 1662, 'ভীষ্ম', 'কর্ণ', 'গান্ধারী'),   -- quiz 7, Bengali
  ('0db8cd51-cca5-4614-bd2a-05cea5ae9828'::uuid, 'LANG_13', 1672, 'ஸிஷுபாலன்.', 'துரியோதனன்.', 'கர்ணன்.')   -- quiz 7, Tamil
) AS v(question_id, language, question_key, w1, w2, w3)
WHERE s.question_id = v.question_id AND s.language = v.language AND s.question_key = v.question_key
  AND (btrim(s.wrong_option_1) = '' OR btrim(s.wrong_option_2) = '' OR btrim(s.wrong_option_3) = '');

ALTER TABLE public.standalone_questions DROP CONSTRAINT IF EXISTS standalone_questions_no_blank_text;
ALTER TABLE public.standalone_questions ADD CONSTRAINT standalone_questions_no_blank_text CHECK (
  btrim(question) <> '' AND btrim(correct_option) <> '' AND btrim(wrong_option_1) <> ''
  AND btrim(wrong_option_2) <> '' AND btrim(wrong_option_3) <> '') NOT VALID;   -- NOT VALID: checks every new save, not old rows

COMMIT;

-- Check. Expect 5 rows saying "repaired". Any row saying "STILL EMPTY" (a quiz not open yet, for example) needs a repair too.
SELECT CASE WHEN btrim(question) = '' OR btrim(correct_option) = '' OR btrim(wrong_option_1) = ''
              OR btrim(wrong_option_2) = '' OR btrim(wrong_option_3) = '' THEN 'STILL EMPTY' ELSE 'repaired' END AS status,
       language, question_key, correct_option, wrong_option_1, wrong_option_2, wrong_option_3
FROM public.standalone_questions
WHERE question_id IN ('81e4b1e3-8f77-4e50-90a6-850510f0f2b7', '110e77b8-9cc3-4598-9054-76d3176974da', '96acb78a-8853-4a92-8569-97c5208b4e97', '7252956e-3279-4c1a-a85f-bf260d2ebc57', '0db8cd51-cca5-4614-bd2a-05cea5ae9828')
   OR btrim(question) = '' OR btrim(correct_option) = '' OR btrim(wrong_option_1) = ''
   OR btrim(wrong_option_2) = '' OR btrim(wrong_option_3) = ''
ORDER BY 1 DESC, 2, 3;
