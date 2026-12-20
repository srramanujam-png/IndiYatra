import { supabaseClient } from "./client";

// ─── Admin helpers ───────────────────────────────────────────────────────────

export async function adminGetUsers() {
  const { data, error } = await supabaseClient.rpc("admin_get_users");
  if (error) console.error("[adminGetUsers] RPC failed:", JSON.stringify(error));
  return { data, error };
}

export async function adminGetBadgeCounts() {
  const { data, error } = await supabaseClient.rpc("admin_get_badge_counts");
  if (error) console.error("[adminGetBadgeCounts] RPC failed:", JSON.stringify(error));
  return { data, error };
}

export async function adminToggleBadge(badgeId, isActive) {
  const { data, error } = await supabaseClient
    .from("badges")
    .update({ is_active: isActive })
    .eq("badge_id", badgeId);
  if (error) console.error("[adminToggleBadge] failed:", JSON.stringify(error));
  return { data, error };
}

export async function adminAddTerm(termId, name, type) {
  const { data, error } = await supabaseClient
    .from("taxonomy_terms")
    .insert({ term_id: termId, name, type });
  if (error) console.error("[adminAddTerm] failed:", JSON.stringify(error));
  return { data, error };
}

export async function adminUpdateTerm(termId, name) {
  const { data, error } = await supabaseClient
    .from("taxonomy_terms")
    .update({ name })
    .eq("term_id", termId);
  if (error) console.error("[adminUpdateTerm] failed:", JSON.stringify(error));
  return { data, error };
}

export async function adminDeleteTerm(termId) {
  const { data, error } = await supabaseClient
    .from("taxonomy_terms")
    .delete()
    .eq("term_id", termId);
  if (error) console.error("[adminDeleteTerm] failed:", JSON.stringify(error));
  return { data, error };
}

// ─── Badge admin helpers ──────────────────────────────────────────────────────

export async function adminUpdateBadge(badgeId, fields) {
  const { data, error } = await supabaseClient
    .from("badges")
    .update(fields)
    .eq("badge_id", badgeId);
  if (error) console.error("[adminUpdateBadge]", error);
  return { data, error };
}

export async function adminAddBadge(fields) {
  const { data, error } = await supabaseClient
    .from("badges")
    .insert(fields);
  if (error) console.error("[adminAddBadge]", error);
  return { data, error };
}

export async function adminDeleteBadge(badgeId) {
  const { data, error } = await supabaseClient
    .from("badges")
    .delete()
    .eq("badge_id", badgeId);
  if (error) console.error("[adminDeleteBadge]", error);
  return { data, error };
}

// ─── Token admin helpers ──────────────────────────────────────────────────────

export async function adminAwardToken(profileId, tokenType, quantity) {
  const { data, error } = await supabaseClient
    .from("user_tokens")
    .insert({
      profile_id:  profileId,
      token_type:  tokenType,
      quantity:    parseInt(quantity, 10),
      source_type: "manual_admin",
      source_id:   "admin",
    });
  if (error) console.error("[adminAwardToken]", error);
  return { data, error };
}

// Admin > Results: every quiz attempt, newest first (admin_quiz_results). Filters are optional.
export async function adminQuizResults({ quizId = null, search = null, profileId = null, includeOpen = false, limit = 200, offset = 0 } = {}) {
  const { data, error } = await supabaseClient.rpc("admin_quiz_results", {
    p_quiz_id: quizId || null, p_search: search || null, p_profile_id: profileId || null,
    p_include_open: !!includeOpen, p_limit: limit, p_offset: offset,
  });
  if (error) console.error("[adminQuizResults] RPC failed:", JSON.stringify(error));
  return { data: data || [], error };
}

// The answers of one finished attempt, or of an unfinished run (profileId + quizId).
export async function adminQuizAttemptDetail({ attemptId = null, profileId = null, quizId = null }) {
  const { data, error } = await supabaseClient.rpc("admin_quiz_attempt_detail", {
    p_attempt_id: attemptId, p_profile_id: profileId, p_quiz_id: quizId,
  });
  if (error) console.error("[adminQuizAttemptDetail] RPC failed:", JSON.stringify(error));
  return { data: data || [], error };
}

// Admin › Users for the quiz series (16 Dec 2026): guests marked, email, sign-in method, quizzes finished, correct answers.
// The API returns at most 1,000 rows per call (Supabase "Max rows"), so read it in pages of 1,000 until a
// short page comes back. Before 20 Dec only the newest 1,000 accounts (guests included) were shown.
export async function adminUsersOverview(courseId) {
  const PAGE = 1000;
  const all = [];
  for (let from = 0; from < 200000; from += PAGE) {
    const { data, error } = await supabaseClient
      .rpc("admin_users_overview", { p_course_id: courseId || null })
      .range(from, from + PAGE - 1);
    if (error) { console.error("[adminUsersOverview]", error); return { data: all, error }; }
    all.push(...(data || []));
    if (!data || data.length < PAGE) break;
  }
  // Pages can overlap if two accounts share a join time at a page edge; keep each person once.
  const seen = new Set();
  return { data: all.filter(r => !seen.has(r.profile_id) && seen.add(r.profile_id)), error: null };
}

// Admin › Errors: the app's own error reports (client_errors), the same message grouped.
export async function adminClientErrors(hours = 24) {
  const { data, error } = await supabaseClient.rpc("admin_client_errors", { p_hours: hours });
  if (error) console.error("[adminClientErrors]", error);
  return { data: data || [], error };
}
