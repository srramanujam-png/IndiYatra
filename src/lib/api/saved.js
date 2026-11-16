import { supabaseClient } from "./client";

// ─── Snippet likes ───────────────────────────────────────────────────────────

export async function loadUserLikes(userId, snippetIds) {
  const { data, error } = await supabaseClient
    .from("snippet_likes")
    .select("snippet_id")
    .eq("profile_id", userId)
    .in("snippet_id", snippetIds);
  return { data, error };
}

export async function insertLike(userId, snippetId, courseId, themeId, moduleId, lessonId) {
  const { data, error } = await supabaseClient
    .from("snippet_likes")
    .insert({
      profile_id: userId,
      snippet_id: snippetId,
      course_id:  courseId  || null,
      theme_id:   themeId   || null,
      module_id:  moduleId  || null,
      lesson_id:  lessonId  || null,
      liked_at:   new Date().toISOString(),
    });
  return { data, error };
}

export async function deleteLike(userId, snippetId) {
  const { data, error } = await supabaseClient
    .from("snippet_likes")
    .delete()
    .eq("profile_id", userId)
    .eq("snippet_id", snippetId);
  return { data, error };
}

export async function updateLastVisited(userId, routeJson) {
  const { data, error } = await supabaseClient
    .from("profiles")
    .update({ last_visited_route: routeJson, updated_at: new Date().toISOString() })
    .eq("id", userId);
  return { data, error };
}

// ─── Bookmarks ───────────────────────────────────────────────────────────────

export async function loadUserBookmarks(userId) {
  const { data, error } = await supabaseClient
    .from("bookmarks")
    .select("content_type, content_id")
    .eq("profile_id", userId);
  return { data, error };
}

export async function insertBookmark(userId, contentType, contentId) {
  const { data, error } = await supabaseClient
    .from("bookmarks")
    .upsert(
      { profile_id: userId, content_type: contentType, content_id: contentId, saved_at: new Date().toISOString() },
      { onConflict: "profile_id,content_type,content_id" }
    );
  if (error) {
    console.error("[insertBookmark] UPSERT failed:", JSON.stringify(error), { userId, contentType, contentId });
  }
  return { data, error };
}

export async function deleteBookmark(userId, contentType, contentId) {
  const { data, error } = await supabaseClient
    .from("bookmarks")
    .delete()
    .eq("profile_id", userId)
    .eq("content_type", contentType)
    .eq("content_id", contentId);
  if (error) {
    console.error("[deleteBookmark] DELETE failed:", JSON.stringify(error), { userId, contentType, contentId });
  }
  return { data, error };
}

// ─── Generic likes (module / lesson / quiz / question) ───────────────────────
// Snippet likes keep using snippet_likes + insertLike/deleteLike above.
// These four content types share the plain `likes` table instead.

export async function loadUserGenericLikes(userId) {
  const { data, error } = await supabaseClient
    .from("likes")
    .select("content_type, content_id")
    .eq("profile_id", userId);
  return { data, error };
}

export async function insertGenericLike(userId, contentType, contentId) {
  const { data, error } = await supabaseClient
    .from("likes")
    .upsert(
      { profile_id: userId, content_type: contentType, content_id: contentId, liked_at: new Date().toISOString() },
      { onConflict: "profile_id,content_type,content_id" }
    );
  if (error) {
    console.error("[insertGenericLike] UPSERT failed:", JSON.stringify(error), { userId, contentType, contentId });
  }
  return { data, error };
}

export async function deleteGenericLike(userId, contentType, contentId) {
  const { data, error } = await supabaseClient
    .from("likes")
    .delete()
    .eq("profile_id", userId)
    .eq("content_type", contentType)
    .eq("content_id", contentId);
  if (error) {
    console.error("[deleteGenericLike] DELETE failed:", JSON.stringify(error), { userId, contentType, contentId });
  }
  return { data, error };
}

// NOTE: distinct from the pre-existing get_user_likes() RPC (snippet-centric,
// used by LikesPage.jsx / ForYouPage.jsx for the "My Likes" playlist view).
// This one spans all 5 content types (module/lesson/quiz/question/snippet) for
// the type filter described in rule 8.
export async function loadUserLikesByType() {
  const { data, error } = await supabaseClient.rpc("get_user_likes_by_type");
  if (error) {
    console.error("[loadUserLikesByType] RPC failed:", JSON.stringify(error));
  }
  return { data, error };
}

// Community leaderboards spanning module + lesson + snippet ("story"),
// used for ForYouPage's "Most Liked"/"Most Bookmarked" panels. Quiz/question
// are excluded server-side since they mirror their paired lesson/snippet.
// (Older lessons-only variants were removed in the C2 dead-code sweep.)
export async function getTopLikedItems(limit = 20) {
  const { data, error } = await supabaseClient.rpc("get_top_liked_items", { p_limit: limit });
  if (error) console.error("[getTopLikedItems] RPC failed:", JSON.stringify(error));
  return { data: data || [], error };
}

export async function getTopSavedItems(limit = 20) {
  const { data, error } = await supabaseClient.rpc("get_top_saved_items", { p_limit: limit });
  if (error) console.error("[getTopSavedItems] RPC failed:", JSON.stringify(error));
  return { data: data || [], error };
}

// ─── Like/bookmark pairing ─────────────────────────────────────────────────────
// Rules (confirmed): Module never pairs. Lesson <-> Quiz is bidirectional.
// Question <-> Snippet is bidirectional, only when the question is snippet-linked.
// Returns { type, id } for the paired entity, or null if this entity has no pair.

export async function getPairedContent(contentType, contentId) {
  if (contentType === "lesson") {
    const { data } = await supabaseClient
      .from("quiz_sets")
      .select("quiz_id")
      .eq("lesson_id", contentId)
      .eq("is_published", true)
      .maybeSingle();
    return data?.quiz_id ? { type: "quiz", id: data.quiz_id } : null;
  }

  if (contentType === "quiz") {
    const { data } = await supabaseClient
      .from("quiz_sets")
      .select("lesson_id")
      .eq("quiz_id", contentId)
      .maybeSingle();
    return data?.lesson_id ? { type: "lesson", id: data.lesson_id } : null;
  }

  if (contentType === "question") {
    // 2.4: snippet_question_map is an answer-free view (question tables are
    // staff-only now) — pairing only needs key ↔ snippet.
    const { data } = await supabaseClient
      .from("snippet_question_map")
      .select("snippet_id")
      .eq("question_key", contentId)
      .not("snippet_id", "is", null)
      .limit(1)
      .maybeSingle();
    return data?.snippet_id ? { type: "snippet", id: data.snippet_id } : null;
  }

  if (contentType === "snippet") {
    const { data } = await supabaseClient
      .from("snippet_question_map")
      .select("question_key")
      .eq("snippet_id", contentId)
      .not("question_key", "is", null)
      .limit(1)
      .maybeSingle();
    return data?.question_key != null ? { type: "question", id: String(data.question_key) } : null;
  }

  // module (and anything else) never pairs
  return null;
}
