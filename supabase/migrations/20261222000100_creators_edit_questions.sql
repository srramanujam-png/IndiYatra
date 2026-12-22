-- 20261222000100_creators_edit_questions.sql  (22 Dec 2026)
-- Creators may correct quiz questions from the pencil on the quiz screen.
-- They may change ONLY what the edit box shows: the question, the four options, the explanation,
-- key term and meaning, life connection and source line.
-- They may NOT add or delete questions, change a question's language, number (question_key), picture or hint,
-- or change which questions are in a quiz. Admins (and Creators with a Supervisor assignment) are unchanged.
-- A change goes live at once for everyone playing that quiz.
-- Safe to run again.
-- Undo:
--   DROP POLICY IF EXISTS standalone_questions_creator_update ON public.standalone_questions;
--   DROP TRIGGER IF EXISTS trg_creator_question_edit_scope ON public.standalone_questions;
--   DROP FUNCTION IF EXISTS public.creator_question_edit_scope();

BEGIN;

-- 1. Creators (is_editorial_staff = Creator or Admin role) may update rows.
DROP POLICY IF EXISTS standalone_questions_creator_update ON public.standalone_questions;
CREATE POLICY standalone_questions_creator_update ON public.standalone_questions
  FOR UPDATE USING (public.is_editorial_staff()) WITH CHECK (public.is_editorial_staff());

-- 2. ...but only the text fields. Anyone below Admin / Supervisor who tries to change anything else is refused.
CREATE OR REPLACE FUNCTION public.creator_question_edit_scope() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF public.is_supervisor_or_admin() OR auth.uid() IS NULL THEN RETURN NEW; END IF;   -- admins; SQL editor / server jobs
  IF NEW.question_id  IS DISTINCT FROM OLD.question_id
  OR NEW.language     IS DISTINCT FROM OLD.language
  OR NEW.question_key IS DISTINCT FROM OLD.question_key
  OR NEW.asset_id     IS DISTINCT FROM OLD.asset_id
  OR NEW.hint         IS DISTINCT FROM OLD.hint
  OR NEW.created_at   IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Creators can change only the question text, options and notes' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.creator_question_edit_scope() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_creator_question_edit_scope ON public.standalone_questions;
CREATE TRIGGER trg_creator_question_edit_scope BEFORE UPDATE ON public.standalone_questions
  FOR EACH ROW EXECUTE FUNCTION public.creator_question_edit_scope();

COMMIT;

-- Check: expect 5 rows; the new UPDATE policy uses is_editorial_staff().
SELECT policyname, cmd, qual FROM pg_policies WHERE tablename = 'standalone_questions' ORDER BY cmd, policyname;
