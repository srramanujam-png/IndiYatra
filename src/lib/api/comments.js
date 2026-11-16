import { supabaseClient } from "./client";

// ─── Snippet Comments ─────────────────────────────────────────────────────────

/**
 * Posts a new comment on a snippet.
 * @param {string} userId     The poster's profile_id (auth.uid())
 * @param {string} snippetId  The snippet being commented on
 * @param {string} body       Comment text (1–500 chars)
 * @param {string} userName   Display name to store alongside the comment
 * Returns { data, error }
 */
export async function postComment(userId, snippetId, body, userName) {
  return supabaseClient.from("snippet_comments").insert({
    snippet_id: snippetId,
    profile_id: userId,
    user_name:  userName || "Learner",
    body:       body.trim(),
  }).select().single();
}

/**
 * Deletes a comment by its id. RLS ensures only the owner can delete.
 * @param {string} commentId  The uuid of the comment row
 * Returns { data, error }
 */
export async function deleteComment(commentId) {
  return supabaseClient.from("snippet_comments").delete().eq("id", commentId);
}

/**
 * Admin-only: deletes any comment for moderation purposes.
 * Relies on the comments_delete_admin RLS policy (ROLE_01 check in DB).
 * @param {string} commentId  The uuid of the comment row
 * Returns { data, error }
 */
export async function adminDeleteComment(commentId) {
  return supabaseClient.from("snippet_comments").delete().eq("id", commentId);
}

/**
 * Updates the body of an existing comment (own comment only — enforced by RLS).
 * @param {string} commentId  The uuid of the comment row
 * @param {string} newBody    Replacement text (1–500 chars)
 * Returns { data, error }
 */
export async function editComment(commentId, newBody) {
  return supabaseClient
    .from("snippet_comments")
    .update({ body: newBody.trim() })
    .eq("id", commentId)
    .select()
    .single();
}

// ─── Comment moderation (Roadmap 1.5) ─────────────────────────────────────────

/**
 * Reports a comment for moderation. Any authenticated session (including
 * anonymous) may report; RLS enforces reporter_id = auth.uid(). Body and
 * author are snapshotted so the report survives comment deletion.
 * Duplicate reports by the same session return a 23505 error — treat as success.
 * Returns { data, error }
 */
export async function reportComment({ commentId, snippetId, body, authorName, authorId, reporterId, reason }) {
  return supabaseClient.from("comment_reports").insert({
    comment_id:        commentId,
    snippet_id:        snippetId,
    comment_body:      body,
    comment_author:    authorName || null,
    comment_author_id: authorId || null,
    reporter_id:       reporterId,
    reason:            reason || null,
  }).select().single();
}

/**
 * Admin-only: fetches the comment report queue (RLS: is_admin()).
 * @param {string} status  'open' | 'resolved' | 'dismissed'
 * Returns { data, error }
 */
export async function adminGetCommentReports(status = "open") {
  return supabaseClient
    .from("comment_reports")
    .select("*")
    .eq("status", status)
    .order("created_at", { ascending: false });
}

/**
 * Admin-only: marks a report resolved or dismissed.
 * @param {string} reportId    Report uuid
 * @param {string} status      'resolved' | 'dismissed'
 * @param {string} resolvedBy  Admin's profile id
 * Returns { data, error }
 */
export async function adminSetReportStatus(reportId, status, resolvedBy) {
  return supabaseClient
    .from("comment_reports")
    .update({ status, resolved_at: new Date().toISOString(), resolved_by: resolvedBy })
    .eq("id", reportId)
    .select()
    .single();
}

/**
 * Admin-only helper for proactive moderation: most recent comments site-wide.
 * (Reads use the public-read policy; the Comments admin tab gates the UI.)
 * Returns { data, error }
 */
export async function adminGetRecentComments(limit = 50) {
  return supabaseClient
    .from("snippet_comments")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);
}
