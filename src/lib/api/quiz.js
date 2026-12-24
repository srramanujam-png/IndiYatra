import { supabaseClient } from "./client";

// ─── Quiz helpers ─────────────────────────────────────────────────────────────

export async function getQuizForLesson(lessonId) {
  const { data, error } = await supabaseClient
    .from("quiz_sets")
    .select("*")
    .eq("lesson_id", lessonId)
    .eq("is_published", true)
    .maybeSingle();
  if (error) console.error("[getQuizForLesson]", error);
  return { data: data || null, error };
}

export async function getQuizzesForLessons(lessonIds) {
  if (!lessonIds || lessonIds.length === 0) return { data: {}, error: null };
  const { data, error } = await supabaseClient
    .from("quiz_sets")
    .select("*")
    .in("lesson_id", lessonIds)
    .eq("is_published", true);
  if (error) { console.error("[getQuizzesForLessons]", error); return { data: {}, error }; }
  const map = {};
  (data || []).forEach(q => { if (q.lesson_id) map[q.lesson_id] = q; });
  return { data: map, error: null };
}

export async function getQuizQuestions(quizId, languageId) {
  // quiz_questions stores question_key (language-agnostic integer).
  // We resolve to the right language row at runtime.
  const { data: refs, error: refErr } = await supabaseClient
    .from("quiz_questions")
    .select("id, question_type, question_key, sort_order, points")
    .eq("quiz_id", quizId)
    .not("question_key", "is", null)
    .order("sort_order");
  if (refErr) { console.error("[getQuizQuestions] refs", refErr); return { data: [], error: refErr }; }
  if (!refs || refs.length === 0) return { data: [], error: null };

  const snippetRefs    = refs.filter(r => r.question_type === "snippet");
  const standaloneRefs = refs.filter(r => r.question_type === "standalone");

  // 2.4 (A3): question rows come from a SECURITY DEFINER RPC that returns a
  // server-shuffled `options` text[] and NO correct/wrong labels. Grading
  // happens server-side (gradeQuizAnswer / submitQuizAttempt).
  const { data: secureRows, error: secErr } = await supabaseClient
    .rpc("get_quiz_questions_secure", { p_quiz_id: quizId });
  if (secErr) { console.error("[getQuizQuestions] secure rows", secErr); return { data: [], error: secErr }; }

  // ── Type 1: snippet_questions ─────────────────────────────────────────────
  let snippetQMap = {};   // question_key → enriched question row
  if (snippetRefs.length > 0) {
    const keys = new Set(snippetRefs.map(r => r.question_key));

    // All languages for these keys; prefer requested lang → LANG_03 → any
    const sqAllRows = (secureRows || []).filter(r => r.question_type === "snippet" && keys.has(r.question_key));
    const sqByKeyLang = {};
    (sqAllRows || []).forEach(q => {
      if (!sqByKeyLang[q.question_key]) sqByKeyLang[q.question_key] = {};
      sqByKeyLang[q.question_key][q.language] = q;
    });
    const sqRows = [];
    keys.forEach(k => {
      const langs = sqByKeyLang[k] || {};
      const best = langs[languageId] || langs["LANG_03"] || Object.values(langs)[0];
      if (best) sqRows.push(best);
    });
    sqRows.forEach(q => { snippetQMap[q.question_key] = q; });

    const snippetIds = [...new Set((sqRows || []).map(q => q.snippet_id).filter(Boolean))];
    if (snippetIds.length > 0) {
      const [coreRes, transRes] = await Promise.all([
        supabaseClient.from("snippet_core").select("snippet_id, asset_id").in("snippet_id", snippetIds),
        supabaseClient.from("snippet_translations")
          .select("snippet_id, language, explanation, key_term, key_term_meaning, life_connection, quiz_recap, source_citation, hook")
          .in("snippet_id", snippetIds),
      ]);
      const coreMap = {};
      (coreRes.data || []).forEach(c => { coreMap[c.snippet_id] = c; });

      // Prefer requested language, fall back to LANG_03, then any available
      const allTransBySnippet = {};
      (transRes.data || []).forEach(t => {
        if (!allTransBySnippet[t.snippet_id]) allTransBySnippet[t.snippet_id] = {};
        allTransBySnippet[t.snippet_id][t.language] = t;
      });
      const transMap = {};
      snippetIds.forEach(sid => {
        const langs = allTransBySnippet[sid] || {};
        transMap[sid] = langs[languageId] || langs["LANG_03"] || Object.values(langs)[0] || {};
      });

      const assetIds = [...new Set(Object.values(coreMap).map(c => c.asset_id).filter(Boolean))];
      let assetMap = {};
      if (assetIds.length > 0) {
        const { data: assets } = await supabaseClient
          .from("asset_library").select("asset_id, file_path, alt_text").in("asset_id", assetIds);
        (assets || []).forEach(a => { assetMap[a.asset_id] = a; });
      }

      Object.keys(snippetQMap).forEach(qkey => {
        const sq    = snippetQMap[qkey];
        const core  = coreMap[sq.snippet_id]  || {};
        const trans = transMap[sq.snippet_id] || {};
        const asset = core.asset_id ? assetMap[core.asset_id] : null;
        snippetQMap[qkey] = { ...sq, asset, ...trans };
      });
    }
  }

  // ── Type 2: standalone_questions ──────────────────────────────────────────
  let standaloneQMap = {};   // question_key → enriched question row
  if (standaloneRefs.length > 0) {
    const keys = new Set(standaloneRefs.map(r => r.question_key));

    // All languages for these keys; prefer requested lang → LANG_03 → any
    const stAllRows = (secureRows || []).filter(r => r.question_type === "standalone" && keys.has(r.question_key));
    const stByKeyLang = {};
    (stAllRows || []).forEach(q => {
      if (!stByKeyLang[q.question_key]) stByKeyLang[q.question_key] = {};
      stByKeyLang[q.question_key][q.language] = q;
    });
    const stRows = [];
    keys.forEach(k => {
      const langs = stByKeyLang[k] || {};
      const best = langs[languageId] || langs["LANG_03"] || Object.values(langs)[0];
      if (best) stRows.push(best);
    });

    const assetIds = [...new Set((stRows || []).map(q => q.asset_id).filter(Boolean))];
    let assetMap = {};
    if (assetIds.length > 0) {
      const { data: assets } = await supabaseClient
        .from("asset_library").select("asset_id, file_path, alt_text").in("asset_id", assetIds);
      (assets || []).forEach(a => { assetMap[a.asset_id] = a; });
    }
    (stRows || []).forEach(q => {
      standaloneQMap[q.question_key] = { ...q, asset: q.asset_id ? assetMap[q.asset_id] : null };
    });
  }

  const resolved = refs.map(ref => {
    const q = ref.question_type === "snippet"
      ? snippetQMap[ref.question_key]
      : standaloneQMap[ref.question_key];
    if (!q) return null;
    return { ...q, question_type: ref.question_type, points: ref.points, _ref_id: ref.id };
  }).filter(Boolean);

  return { data: resolved, error: null };
}

// 2.4 (A2/A3): attempts are graded and inserted SERVER-SIDE. The client sends
// only what the learner chose; the RPC verifies quiz membership, resolves the
// correct answers, computes the score, enforces max_attempts, and inserts as
// auth.uid(). Returns { attempt_id, score, max_score, answers[] } (graded).
export async function saveQuizAttempt(userId, quizId, answersPayload) {
  const { data, error } = await supabaseClient.rpc("submit_quiz_attempt", {
    p_quiz_id: quizId,
    p_answers: answersPayload,
  });
  if (error) console.error("[saveQuizAttempt] FAILED:", JSON.stringify(error));
  else       console.log("[saveQuizAttempt] OK — id:", data?.attempt_id, "score:", data?.score, "/", data?.max_score);
  return { data, error };
}

// Audit fix H4: per-question checking that LOCKS the first answer on the server
// (answer_quiz_question — supabase/migrations/20261112000200_quiz_answer_lock.sql).
// Returns { is_correct, correct_option, chosen_option, already_answered }.
// chosen = null records a skip / time-out and reveals the answer.
// Signed-in, non-guest users only. chosen_option is what the server has on
// record: if the question was answered earlier in this run it can differ from
// `chosen`, and it is the one that counts.
// Falls back to the legacy grade_quiz_answer only while the migration has not
// been applied yet (after it, that function is closed to clients).
export async function gradeQuizAnswer(quizId, questionType, questionId, chosen) {
  let { data, error } = await supabaseClient.rpc("answer_quiz_question", {
    p_quiz_id:       quizId,
    p_question_type: questionType,
    p_question_id:   questionId,
    p_chosen:        chosen ?? null,
  });
  if (error && (error.code === "PGRST202" || error.code === "42883")) {
    ({ data, error } = await supabaseClient.rpc("grade_quiz_answer", {
      p_question_type: questionType,
      p_question_id:   questionId,
      p_chosen:        chosen ?? null,
    }));
  }
  if (error) { console.error("[gradeQuizAnswer]", JSON.stringify(error)); return { data: null, error }; }
  return { data: Array.isArray(data) ? data[0] : data, error: null };
}

// 2.4: full question row (incl. correct/wrong options) for the staff edit
// panels. RLS restricts these tables to editorial staff — learners get a 403.
export async function getFullQuestionRow(questionType, questionId) {
  const table = questionType === "standalone" ? "standalone_questions" : "snippet_questions";
  const { data, error } = await supabaseClient
    .from(table).select("*").eq("question_id", questionId).maybeSingle();
  return { data, error };
}

// ── Question bank import ──────────────────────────────────────────────────────
//
// adminImportQuestions(rows)
//
// Imports Type 1 (snippet-linked) questions from the "Questions" sheet of the
// import template.
//
// Required columns: snippet_key, language, question, option_1–option_4
// Optional columns: hint
//
// Rules:
//   - snippet_key must match an existing snippet_core.import_key
//   - option_1 is the CORRECT answer; option_2–4 are wrong answers
//   - All four options must be non-empty
//   - hint may be blank/null
//   - Existing (snippet_id × language) pairs are silently skipped
//
// Returns { questionsCreated, questionsSkipped, errors[] }

// adminImportQuestions(rows)
//
// Processes rows from the merged single-sheet import template.
// Rows without question_key or question text are silently skipped.
// Deduplication and upsert key: question_key (unique across both question tables).
//
// Required per question row: question_key, question, option_1–option_4
// Optional: snippet_key (links to snippet → Type 1), language, hint
//
// Returns { questionsCreated, questionsUpdated, questionsSkipped, errors[] }

export async function adminImportQuestions(rows) {
  const normalize = s => String(s || "").trim().replace(/\s+/g, " ").toLowerCase();
  const uuid = () => crypto.randomUUID();

  // ── Load lookup data upfront ────────────────────────────────────────────────
  const [langRes, snipCoreRes, existingSqRes, existingStRes, assetRes] = await Promise.all([
    supabaseClient.from("languages").select("language_id, language"),
    supabaseClient.from("snippet_core").select("snippet_id, import_key"),
    supabaseClient.from("snippet_questions").select("question_key, language"),
    supabaseClient.from("standalone_questions").select("question_key, language"),
    supabaseClient.from("asset_library").select("asset_id, file_path"),
  ]);

  const langMap = {};
  (langRes.data || []).forEach(r => { langMap[normalize(r.language)] = r.language_id; });

  const importKeyMap = {};  // snippet import_key → snippet_id
  (snipCoreRes.data || []).forEach(r => {
    if (r.import_key != null) importKeyMap[r.import_key] = r.snippet_id;
  });

  // Keyed by "question_key:language" — same question_key can exist in multiple languages
  const existingSqPairs = new Set(
    (existingSqRes.data || []).filter(q => q.question_key != null).map(q => `${q.question_key}:${q.language}`)
  );
  const existingStPairs = new Set(
    (existingStRes.data || []).filter(q => q.question_key != null).map(q => `${q.question_key}:${q.language}`)
  );

  // Asset dedup map (file_path → asset_id)
  const assetMap = {};
  (assetRes.data || []).forEach(a => { assetMap[normalize(a.file_path)] = a.asset_id; });

  const stats = { questionsCreated: 0, questionsUpdated: 0, questionsSkipped: 0, errors: [] };
  const processedSnippetIds = new Set();  // snippet_ids with new/updated questions this run

  for (const row of rows) {
    try {
      // ── question_key — required, dedup/upsert key ──────────────────────────
      const qKeyRaw = String(row.question_key || "").trim();
      const qKeyNum = qKeyRaw !== "" && !isNaN(qKeyRaw) ? Number(qKeyRaw) : null;
      if (qKeyNum === null) continue;  // no question_key → not a question row

      // ── question text ──────────────────────────────────────────────────────
      const question = String(row.question || "").trim();
      if (!question) {
        stats.errors.push(`question_key ${qKeyNum}: question text is blank`);
        continue;
      }

      // ── options — all four required ────────────────────────────────────────
      const opt1 = String(row.option_1 || "").trim();
      const opt2 = String(row.option_2 || "").trim();
      const opt3 = String(row.option_3 || "").trim();
      const opt4 = String(row.option_4 || "").trim();
      if (!opt1 || !opt2 || !opt3 || !opt4) {
        stats.errors.push(`question_key ${qKeyNum}: all four options are required (option_1 is the correct answer)`);
        continue;
      }

      // ── language ───────────────────────────────────────────────────────────
      const langId = langMap[normalize(row.language || "English")];
      if (!langId) {
        stats.errors.push(`question_key ${qKeyNum}: unknown language "${row.language}"`);
        continue;
      }

      // ── snippet_key → snippet_id (determines Type 1 vs Type 2) ────────────
      const snipKeyRaw = String(row.snippet_key || "").trim();
      const snipKeyNum = snipKeyRaw !== "" && !isNaN(snipKeyRaw) ? Number(snipKeyRaw) : null;
      let snippetId = null;
      if (snipKeyNum !== null) {
        snippetId = importKeyMap[snipKeyNum] ?? null;
        if (!snippetId) {
          stats.errors.push(`question_key ${qKeyNum}: snippet_key ${snipKeyNum} not found — import snippets first`);
          continue;
        }
      }

      const hint = String(row.hint || "").trim() || null;
      const isType2 = snippetId === null;

      // ── Asset handling (Type 2 only) ───────────────────────────────────────
      // Type 1 questions display the snippet's image at runtime; they don't
      // get their own asset_id. Type 2 standalone questions carry their own image.
      let assetId = null;
      if (isType2) {
        const picUrl = String(row.picture_url || "").trim();
        if (picUrl) {
          assetId = assetMap[normalize(picUrl)];
          if (!assetId) {
            assetId = uuid();
            const { error: assetErr } = await supabaseClient.from("asset_library").insert({
              asset_id:    assetId,
              file_path:   picUrl,
              asset_type:  "IMAGE",
              alt_text:    String(row.picture_alt          || "").trim(),
              attribution: String(row.picture_attribution  || "").trim(),
            });
            if (assetErr) {
              stats.errors.push(`question_key ${qKeyNum}: asset create failed — ${assetErr.message}`);
              assetId = null;
            } else {
              assetMap[normalize(picUrl)] = assetId;
            }
          }
        }
      }

      if (isType2) {
        // ────────────────────────────────────────────────────────────────────
        // TYPE 2 — standalone_questions
        // ────────────────────────────────────────────────────────────────────
        const expFields = {
          ...(String(row.explanation      || "").trim() && { explanation:      String(row.explanation).trim() }),
          ...(String(row.key_term         || "").trim() && { key_term:         String(row.key_term).trim() }),
          ...(String(row.key_term_meaning || "").trim() && { key_term_meaning: String(row.key_term_meaning).trim() }),
          ...(String(row.life_connection  || "").trim() && { life_connection:  String(row.life_connection).trim() }),
          ...(String(row.source_reference || "").trim() && { source_citation:  String(row.source_reference).trim() }),
        };

        const stPairKey = `${qKeyNum}:${langId}`;
        if (existingStPairs.has(stPairKey)) {
          const upd = {
            question,
            correct_option: opt1, wrong_option_1: opt2, wrong_option_2: opt3, wrong_option_3: opt4,
            ...expFields,
          };
          if (hint !== null) upd.hint = hint;
          if (assetId)       upd.asset_id = assetId;

          const { error } = await supabaseClient
            .from("standalone_questions").update(upd)
            .eq("question_key", qKeyNum).eq("language", langId);
          if (error) stats.errors.push(`question_key ${qKeyNum} (${row.language}): ${error.message}`);
          else stats.questionsUpdated++;
        } else {
          const insertRow = {
            question_key: qKeyNum, language: langId, question,
            correct_option: opt1, wrong_option_1: opt2, wrong_option_2: opt3, wrong_option_3: opt4,
            hint,
            ...expFields,
          };
          if (assetId) insertRow.asset_id = assetId;

          const { error } = await supabaseClient.from("standalone_questions").insert(insertRow);
          if (error) stats.errors.push(`question_key ${qKeyNum} (${row.language}): ${error.message}`);
          else { existingStPairs.add(stPairKey); stats.questionsCreated++; }
        }
      } else {
        // ────────────────────────────────────────────────────────────────────
        // TYPE 1 — snippet_questions
        // ────────────────────────────────────────────────────────────────────
        const sqPairKey = `${qKeyNum}:${langId}`;
        if (existingSqPairs.has(sqPairKey)) {
          const upd = {
            snippet_id: snippetId, question,
            correct_option: opt1, wrong_option_1: opt2, wrong_option_2: opt3, wrong_option_3: opt4,
          };
          if (hint !== null) upd.hint = hint;

          const { error } = await supabaseClient
            .from("snippet_questions").update(upd)
            .eq("question_key", qKeyNum).eq("language", langId);
          if (error) stats.errors.push(`question_key ${qKeyNum} (${row.language}): ${error.message}`);
          else { stats.questionsUpdated++; processedSnippetIds.add(snippetId); }
        } else {
          const insertRow = {
            question_key: qKeyNum, snippet_id: snippetId, language: langId, question,
            correct_option: opt1, wrong_option_1: opt2, wrong_option_2: opt3, wrong_option_3: opt4,
            hint,
          };

          const { error } = await supabaseClient.from("snippet_questions").insert(insertRow);
          if (error) stats.errors.push(`question_key ${qKeyNum} (${row.language}): ${error.message}`);
          else { existingSqPairs.add(sqPairKey); stats.questionsCreated++; processedSnippetIds.add(snippetId); }
        }
      }
    } catch (e) {
      stats.errors.push("Unexpected error: " + (e.message || String(e)));
    }
  }

  // ── Auto-wire quizzes after questions are saved ───────────────────────────
  if (stats.questionsCreated > 0 || stats.questionsUpdated > 0) {
    const wireErrors = await adminWireQuizzes(processedSnippetIds);
    stats.errors.push(...wireErrors);
    stats.quizSetsCreated  = wireErrors._quizSetsCreated  || 0;
    stats.quizLinksCreated = wireErrors._quizLinksCreated || 0;
  }

  return stats;
}

// adminWireQuizzes(snippetIds)
//
// For each snippet_id in the set:
//   1. Find which lessons it belongs to (via lesson_snippet_mapping)
//   2. Ensure each lesson has a quiz_set (create one if missing)
//   3. Add any new question_keys to quiz_questions (idempotent)
//
// Returns an error array (with hidden _quizSetsCreated / _quizLinksCreated counts).
export async function adminWireQuizzes(snippetIds) {
  const errors = [];
  errors._quizSetsCreated  = 0;
  errors._quizLinksCreated = 0;

  if (!snippetIds || snippetIds.size === 0) return errors;

  const snippetArr = [...snippetIds];

  // ── 1. Find lessons for these snippets ────────────────────────────────────
  const { data: mappings, error: mapErr } = await supabaseClient
    .from("lesson_snippet_mapping")
    .select("lesson_id, snippet_id")
    .in("snippet_id", snippetArr);
  if (mapErr) { errors.push("Wire: lesson_snippet_mapping fetch failed — " + mapErr.message); return errors; }
  if (!mappings?.length) return errors;

  const lessonIds = [...new Set(mappings.map(m => m.lesson_id))];

  // snippetIds grouped by lesson
  const lessonSnippets = {};
  mappings.forEach(m => {
    if (!lessonSnippets[m.lesson_id]) lessonSnippets[m.lesson_id] = new Set();
    lessonSnippets[m.lesson_id].add(m.snippet_id);
  });

  // ── 2. Find/create quiz_sets ──────────────────────────────────────────────
  const { data: existingSets } = await supabaseClient
    .from("quiz_sets").select("quiz_id, lesson_id").in("lesson_id", lessonIds);

  const lessonToQuizId = {};
  (existingSets || []).forEach(qs => { lessonToQuizId[qs.lesson_id] = qs.quiz_id; });

  const newLessonIds = lessonIds.filter(id => !lessonToQuizId[id]);
  if (newLessonIds.length) {
    const { data: lessons } = await supabaseClient
      .from("lessons").select("lesson_id, lesson_name").in("lesson_id", newLessonIds);

    for (const lesson of (lessons || [])) {
      const quizId = crypto.randomUUID();
      const { error } = await supabaseClient.from("quiz_sets").insert({
        quiz_id:           quizId,
        lesson_id:         lesson.lesson_id,
        title:             lesson.lesson_name || "Quiz",
        is_published:      true,
        shuffle_questions: false,
      });
      if (error) {
        errors.push(`Wire: create quiz_set for lesson ${lesson.lesson_id} — ${error.message}`);
      } else {
        lessonToQuizId[lesson.lesson_id] = quizId;
        errors._quizSetsCreated++;
      }
    }
  }

  // ── 3. Wire question_keys to quiz_questions ───────────────────────────────
  // One entry per (quiz_id, question_key) regardless of language.
  const quizIds = Object.values(lessonToQuizId);
  const { data: existingLinks } = await supabaseClient
    .from("quiz_questions").select("quiz_id, question_key")
    .in("quiz_id", quizIds).not("question_key", "is", null);

  const existingPairs = new Set(
    (existingLinks || []).map(r => `${r.quiz_id}:${r.question_key}`)
  );

  // Fetch question_keys for all processed snippets (deduplicated by question_key — language-agnostic)
  const { data: qRows } = await supabaseClient
    .from("snippet_questions")
    .select("question_key, snippet_id")
    .in("snippet_id", snippetArr)
    .not("question_key", "is", null);

  // One entry per snippet+question_key (ignore language duplicates)
  const uniqueByKey = {};
  (qRows || []).forEach(q => {
    const k = `${q.snippet_id}:${q.question_key}`;
    if (!uniqueByKey[k]) uniqueByKey[k] = q;
  });

  const toInsert = [];
  for (const [lessonId, quizId] of Object.entries(lessonToQuizId)) {
    const snippets = lessonSnippets[lessonId];
    if (!snippets) continue;
    let sortOrder = 0;
    for (const q of Object.values(uniqueByKey)) {
      if (!snippets.has(q.snippet_id)) continue;
      const pair = `${quizId}:${q.question_key}`;
      if (existingPairs.has(pair)) continue;
      toInsert.push({ quiz_id: quizId, question_type: "snippet", question_key: q.question_key, sort_order: sortOrder++, points: 1 });
      existingPairs.add(pair);
    }
  }

  // Batch insert in chunks of 500
  const CHUNK = 500;
  for (let i = 0; i < toInsert.length; i += CHUNK) {
    const { error } = await supabaseClient.from("quiz_questions").insert(toInsert.slice(i, i + CHUNK));
    if (error) errors.push("Wire: quiz_questions insert — " + error.message);
    else errors._quizLinksCreated += toInsert.slice(i, i + CHUNK).length;
  }

  return errors;
}

// getNextQuestionKey()
// Returns the next available question_key integer (MAX across both question
// tables + 1). Shared namespace ensures a question_key is unique regardless
// of whether it belongs to a Type 1 or Type 2 question.
export async function getNextQuestionKey() {
  const [sq, st] = await Promise.all([
    supabaseClient.from("snippet_questions").select("question_key").order("question_key", { ascending: false }).limit(1),
    supabaseClient.from("standalone_questions").select("question_key").order("question_key", { ascending: false }).limit(1),
  ]);
  const maxSq = sq.data?.[0]?.question_key ?? 0;
  const maxSt = st.data?.[0]?.question_key ?? 0;
  return Math.max(maxSq, maxSt) + 1;
}

export async function getAttemptCount(userId, quizId) {
  const { count, error } = await supabaseClient
    .from("quiz_attempts")
    .select("id", { count: "exact", head: true })
    .eq("profile_id", userId)
    .eq("quiz_id", quizId)
    .not("completed_at", "is", null);
  if (error) console.error("[getAttemptCount]", error);
  return { count: count || 0, error };
}

// ── Inline snippet / question edit helpers ────────────────────────────────────

// Fetch the snippet_questions row for a given snippet + language.
export async function getSnippetQuestion(snippetId, languageId) {
  const { data, error } = await supabaseClient
    .from("snippet_questions")
    .select("*")
    .eq("snippet_id", snippetId)
    .eq("language", languageId)
    .limit(1);
  if (error) console.error("[getSnippetQuestion]", error);
  return { data: (data && data[0]) || null, error };
}

// Save a snippet_questions row.
// If questionData contains a question_id, UPDATE that row.
// Otherwise INSERT a new row.
export async function saveSnippetQuestion(snippetId, languageId, questionData) {
  const { question_id, ...fields } = questionData;
  if (question_id) {
    // Update existing row by PK
    const { data, error } = await supabaseClient
      .from("snippet_questions")
      .update({ ...fields })
      .eq("question_id", question_id)
      .select()
      .single();
    if (error) console.error("[saveSnippetQuestion update]", error);
    return { data, error };
  } else {
    // Insert new row
    const { data, error } = await supabaseClient
      .from("snippet_questions")
      .insert({ snippet_id: snippetId, language: languageId, ...fields })
      .select()
      .single();
    if (error) console.error("[saveSnippetQuestion insert]", error);
    return { data, error };
  }
}

// Update a standalone_questions row by question_id.
export async function saveStandaloneQuestion(questionId, questionData) {
  const { data, error } = await supabaseClient
    .from("standalone_questions")
    .update({ ...questionData })
    .eq("question_id", questionId)
    .select()
    .single();
  if (error) console.error("[saveStandaloneQuestion]", error);
  return { data, error };
}

// A quiz left half-way: the answers already given in the open run (my_open_quiz_answers), attached to the
// questions as `_open` = { chosen_option, is_correct, correct_option }. Leaves the questions unchanged when
// there is no session, nothing answered yet, or the function is not installed.
// A visitor with no session yet has no answers or history (and the database refuses to look them up).
async function hasSession() {
  try { return !!(await supabaseClient.auth.getSession()).data?.session; } catch { return false; }
}

export async function attachOpenAnswers(quizId, questions) {
  const ids = (questions || []).map(q => q.question_id).filter(Boolean);
  if (!quizId || ids.length === 0 || !(await hasSession())) return questions;
  try {
    const { data, error } = await supabaseClient.rpc("my_open_quiz_answers", { p_quiz_id: quizId, p_question_ids: ids });
    if (error || !data?.length) return questions;
    const byId = new Map(data.map(r => [String(r.question_id), r]));
    return questions.map(q => (byId.has(String(q.question_id)) ? { ...q, _open: byId.get(String(q.question_id)) } : q));
  } catch { return questions; }
}

// Before opening a quiz: has this learner finished it before (a retake), and which questions have they ever
// answered in any attempt? Questions get `_tried: true`; returns { questions, finishedBefore }.
export async function attachQuizHistory(quizId, questions) {
  if (!quizId || !questions?.length || !(await hasSession())) return { questions, finishedBefore: 0 };
  try {
    const { data, error } = await supabaseClient.rpc("my_quiz_history", { p_quiz_id: quizId });
    if (error || !data) return { questions, finishedBefore: 0 };
    const tried = new Set(data.tried || []);
    return {
      questions: questions.map(q => (tried.has(`${q.question_type}:${q.question_key}`) ? { ...q, _tried: true } : q)),
      finishedBefore: Number(data.finished) || 0,
    };
  } catch { return { questions, finishedBefore: 0 }; }
}

// Numbers per quiz of a course, at most 10 minutes old: { [quizId]: { n, avg, max } }. n = finished attempts, retakes
// included ("128 played"); avg = average share of points (0 to 1) on people's first go, missing until 20 have finished.
export async function getQuizStats(courseId) {
  if (!courseId) return {};
  const { data, error } = await supabaseClient.rpc("quiz_stats", { p_course_id: courseId });
  if (!error) return data || {};
  // before 20261224000100_quiz_stats.sql is run: the played numbers alone
  const old = await supabaseClient.rpc("quiz_play_counts", { p_course_id: courseId });
  if (old.error) { console.warn("[getQuizStats]", old.error.message); return {}; }
  return Object.fromEntries(Object.entries(old.data || {}).map(([id, n]) => [id, { n }]));
}
