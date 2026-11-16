import { supabaseClient } from "./client";

// ─── Progress persistence ─────────────────────────────────────────────────────

export async function loadCompletions(userId) {
  const { data, error } = await supabaseClient
    .from("lesson_completions")
    .select("lesson_id, points_earned")
    .eq("profile_id", userId);
  return { data, error };
}

// Audit fix H1: the SERVER records the completion and decides points, snippet
// count and course (complete_lesson RPC — see
// supabase/migrations/20261112000100_secure_lesson_completion.sql). The
// pointsEarned / snippetCount / courseId arguments are only used by the
// legacy fallback below, which runs solely while that migration has not been
// applied yet (after it, direct writes to lesson_completions are refused).
export async function saveCompletion(userId, lessonId, courseId, pointsEarned = 0, snippetCount = null) {
  const rpc = await supabaseClient.rpc("complete_lesson", { p_lesson_id: lessonId });
  if (!rpc.error) return { data: rpc.data, error: null };

  // PGRST202 / 42883 = function not deployed yet → legacy direct upsert.
  const missing = rpc.error.code === "PGRST202" || rpc.error.code === "42883";
  if (!missing) {
    console.error("[saveCompletion] complete_lesson failed:", JSON.stringify(rpc.error), { lessonId });
    return { data: null, error: rpc.error };
  }
  const { data, error } = await supabaseClient
    .from("lesson_completions")
    .upsert({
      profile_id: userId,
      lesson_id: lessonId,
      course_id: courseId,
      points_earned: pointsEarned,
      snippet_count: snippetCount,
      completed_at: new Date().toISOString(),
    }, { onConflict: "profile_id,lesson_id" });
  if (error) {
    console.error("[saveCompletion] UPSERT failed:", JSON.stringify(error),
      { userId, lessonId, courseId, pointsEarned, snippetCount });
  }
  return { data, error };
}

// ─── Lesson progress (resume + snippet tracking) ──────────────────────────────

export async function loadLessonProgress(userId) {
  const { data, error } = await supabaseClient
    .from("lesson_progress")
    .select("lesson_id, snippet_index")
    .eq("profile_id", userId);
  return { data, error };
}

export async function upsertLessonProgress(userId, lessonId, snippetIndex) {
  const { data, error } = await supabaseClient
    .from("lesson_progress")
    .upsert(
      { profile_id: userId, lesson_id: lessonId, snippet_index: snippetIndex, updated_at: new Date().toISOString() },
      { onConflict: "profile_id,lesson_id" }
    );
  if (error) {
    console.error("[upsertLessonProgress] UPSERT failed:", JSON.stringify(error),
      { userId, lessonId, snippetIndex });
  }
  return { data, error };
}

export async function deleteLessonProgress(userId, lessonId) {
  const { data, error } = await supabaseClient
    .from("lesson_progress")
    .delete()
    .eq("profile_id", userId)
    .eq("lesson_id", lessonId);
  if (error) {
    console.error("[deleteLessonProgress] DELETE failed:", JSON.stringify(error),
      { userId, lessonId });
  }
  return { data, error };
}
