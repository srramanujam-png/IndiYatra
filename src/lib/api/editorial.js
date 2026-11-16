import { supabaseClient } from "./client";

// ─── Editorial Workflow helpers ──────────────────────────────────────────────

// 2.9 (ED-A): ONE RPC answers workspace entry + default view + creator + admin.
// Returns { role, is_creator, has_assignments, is_admin, can_enter, default_view }.
export async function getWorkspaceAccess() {
  const { data, error } = await supabaseClient.rpc("get_workspace_access");
  if (error) console.error("[getWorkspaceAccess] RPC failed:", JSON.stringify(error));
  return { data, error };
}

// 2.9 (ED-A): Team tab — grant/revoke a global editorial role without SQL.
// role: 'editor' | 'verifier' | 'supervisor' | 'creator' | null (revoke).
export async function adminSetEditorialRole(profileId, role) {
  const { data, error } = await supabaseClient.rpc("admin_set_editorial_role", {
    p_profile: profileId, p_role: role ?? null,
  });
  if (error) console.error("[adminSetEditorialRole] RPC failed:", JSON.stringify(error));
  return { data, error };
}

// 2.9 (ED-A): Team tab listing — staff + per-content assignees with counts.
export async function getTeamMembers() {
  const { data, error } = await supabaseClient.rpc("get_team_members");
  if (error) console.error("[getTeamMembers] RPC failed:", JSON.stringify(error));
  return { data, error };
}

export async function getEditorialRole() {
  const { data, error } = await supabaseClient.rpc("get_editorial_role");
  if (error) console.error("[getEditorialRole] RPC failed:", JSON.stringify(error));
  return { data, error };
}

export async function getEditorialStaff() {
  const { data, error } = await supabaseClient.rpc("get_editorial_staff");
  if (error) console.error("[getEditorialStaff] RPC failed:", JSON.stringify(error));
  return { data, error };
}

export async function loadAllDrafts() {
  const { data, error } = await supabaseClient.rpc("get_all_drafts");
  if (error) console.error("[loadAllDrafts] RPC failed:", JSON.stringify(error));
  return { data, error };
}

export async function loadMyDrafts() {
  const { data, error } = await supabaseClient.rpc("get_my_drafts");
  if (error) console.error("[loadMyDrafts] RPC failed:", JSON.stringify(error));
  return { data, error };
}

export async function loadReviewQueue() {
  const { data, error } = await supabaseClient.rpc("get_review_queue");
  if (error) console.error("[loadReviewQueue] RPC failed:", JSON.stringify(error));
  return { data, error };
}

export async function assignDraft({ contentType, contentId, languageId, assignedTo, dueDate, notes }) {
  const { data, error } = await supabaseClient
    .from("content_drafts")
    .insert({
      content_type: contentType,
      content_id:   contentId,
      language_id:  languageId || null,
      assigned_to:  assignedTo,
      assigned_by:  (await supabaseClient.auth.getUser()).data?.user?.id,
      due_date:     dueDate || null,
      notes:        notes   || null,
      status:       "assigned",
    })
    .select()
    .single();
  if (error) console.error("[assignDraft] INSERT failed:", JSON.stringify(error));
  return { data, error };
}

export async function updateDraftStatus(draftId, status, comment) {
  // 1. Update the draft row
  const { data, error } = await supabaseClient
    .from("content_drafts")
    .update({ status })
    .eq("id", draftId)
    .select()
    .single();
  if (error) { console.error("[updateDraftStatus] UPDATE failed:", JSON.stringify(error)); return { data, error }; }

  // 2. Log a workflow event (fire-and-forget)
  const actorId = (await supabaseClient.auth.getUser()).data?.user?.id;
  supabaseClient
    .from("content_workflow_events")
    .insert({ draft_id: draftId, action: status, actor_id: actorId, comment: comment || null })
    .then(({ error: e }) => { if (e) console.warn("[updateDraftStatus] event insert:", e); });

  return { data, error };
}

export async function loadDraftEvents(draftId) {
  const { data, error } = await supabaseClient
    .from("content_workflow_events")
    .select("*")
    .eq("draft_id", draftId)
    .order("created_at", { ascending: true });
  if (error) console.error("[loadDraftEvents] SELECT failed:", JSON.stringify(error));
  return { data, error };
}

// ─── Editorial Phase B helpers ───────────────────────────────────────────────

// Load current live content for pre-filling the edit form.
// For snippet_translation: fetches the row matching snippet_id + language.
// For lesson:             fetches the row matching lesson_id.
// Uses the anon read client since these are public-read tables.
export async function loadDraftContent(contentType, contentId, languageId) {
  const { supabase: anonFetch } = await import("../supabase");
  if (contentType === "snippet_translation") {
    const lang = languageId || "";
    const rows = await anonFetch(
      "snippet_translations",
      `?snippet_id=eq.${encodeURIComponent(contentId)}&language=eq.${encodeURIComponent(lang)}&limit=1`
    );
    return { data: rows?.[0] || null };
  } else if (contentType === "lesson") {
    const rows = await anonFetch(
      "lessons",
      `?lesson_id=eq.${encodeURIComponent(contentId)}&limit=1`
    );
    return { data: rows?.[0] || null };
  }
  return { data: null };
}

// Load taxonomy terms already tagged against a piece of content.
export async function loadExistingTaxonomy(entityId, entityType) {
  const { supabase: anonFetch } = await import("../supabase");
  const rows = await anonFetch(
    "content_taxonomy_mapping",
    `?entity_id=eq.${encodeURIComponent(entityId)}&entity_type=eq.${encodeURIComponent(entityType)}&select=term_id`
  );
  return { data: (rows || []).map(r => r.term_id) };
}

// Load all taxonomy terms (for the term picker in the edit form).
export async function loadTaxonomyTerms() {
  const { supabase: anonFetch } = await import("../supabase");
  const rows = await anonFetch("taxonomy_terms", "?select=*&order=type,name");
  return { data: rows || [] };
}

// Save draft_data without changing the draft status.
export async function saveDraftData(draftId, draftData) {
  const { data, error } = await supabaseClient
    .from("content_drafts")
    .update({ draft_data: draftData })
    .eq("id", draftId)
    .select()
    .single();
  if (error) console.error("[saveDraftData] failed:", JSON.stringify(error));
  return { data, error };
}

// Save draft_data AND move status to 'submitted' for verifier review.
export async function submitDraft(draftId, draftData) {
  const { data, error } = await supabaseClient
    .from("content_drafts")
    .update({ draft_data: draftData, status: "submitted" })
    .eq("id", draftId)
    .select()
    .single();
  if (error) { console.error("[submitDraft] failed:", JSON.stringify(error)); return { data, error }; }

  // Log workflow event (fire-and-forget)
  const actorId = (await supabaseClient.auth.getUser()).data?.user?.id;
  supabaseClient
    .from("content_workflow_events")
    .insert({ draft_id: draftId, action: "submitted", actor_id: actorId, comment: "Editor submitted for review" })
    .then(({ error: e }) => { if (e) console.warn("[submitDraft] event:", e); });

  return { data, error };
}

// Call the publish_draft() Supabase RPC to write draft to live tables.
export async function publishDraft(draftId) {
  const { data, error } = await supabaseClient.rpc("publish_draft", { p_draft_id: draftId });
  if (error) console.error("[publishDraft] RPC failed:", JSON.stringify(error));
  return { data, error };
}

// ── Editorial content browser helpers ──────────────────────────────────────

// loadSnippetsForAssignment(languageId)
// Returns all snippets with per-language content status + English preview hook.
// content_status: 'full' | 'partial' | 'none'
// total_fields = 7 (hook, explanation, key_term, key_term_meaning, life_connection, quiz_recap, source_citation)
export async function loadSnippetsForAssignment(languageId) {
  const FIELDS = ["hook","explanation","key_term","key_term_meaning","life_connection","quiz_recap","source_citation"];
  const TOTAL = FIELDS.length;

  const { data: snippets, error } = await supabaseClient
    .from("snippet_core")
    .select("snippet_id")
    .order("snippet_id")
    .limit(300);
  if (error) { console.error("[loadSnippetsForAssignment]", error); return { data: [], error }; }

  // English preview hooks
  const { data: enRows } = await supabaseClient
    .from("snippet_translations")
    .select("snippet_id, hook")
    .eq("language", "LANG_01");

  // Target-language translations (for content status check)
  let langRows = [];
  if (languageId) {
    const { data } = await supabaseClient
      .from("snippet_translations")
      .select("snippet_id, hook, explanation, key_term, key_term_meaning, life_connection, quiz_recap, source_citation")
      .eq("language", languageId);
    langRows = data || [];
  }

  const enMap = {};
  (enRows || []).forEach(r => { enMap[r.snippet_id] = r.hook || ""; });
  const langMap = {};
  langRows.forEach(r => { langMap[r.snippet_id] = r; });

  const result = (snippets || []).map(s => {
    const tr = langMap[s.snippet_id];
    const filled = tr ? FIELDS.filter(f => tr[f] && tr[f].trim() !== "").length : 0;
    return {
      snippet_id:     s.snippet_id,
      preview_hook:   enMap[s.snippet_id] || "",
      content_status: !tr ? "none" : filled === TOTAL ? "full" : "partial",
      filled_count:   filled,
      total_fields:   TOTAL,
    };
  });

  return { data: result, error: null };
}

// loadLessonsForAssignment()
// Returns all lessons with a simple content status (full/partial/none) for the assignment browser.
export async function loadLessonsForAssignment() {
  const { data, error } = await supabaseClient
    .from("lessons")
    .select("lesson_id, lesson_name, lesson_description")
    .order("lesson_id")
    .limit(300);
  if (error) { console.error("[loadLessonsForAssignment]", error); return { data: [], error }; }

  const result = (data || []).map(l => ({
    lesson_id:      l.lesson_id,
    preview_hook:   l.lesson_name || "",
    lesson_name:    l.lesson_name || "",
    content_status: (l.lesson_name && l.lesson_description) ? "full" : l.lesson_name ? "partial" : "none",
    filled_count:   [l.lesson_name, l.lesson_description].filter(Boolean).length,
    total_fields:   2,
  }));

  return { data: result, error: null };
}

// checkActiveDrafts(contentIds, contentType, languageId)
// Returns active (non-terminal) drafts for the given content items.
// languageId is required for snippet_translation — conflicts are per-language,
// so an Assamese draft must not block a Bengali assignment for the same snippet.
export async function checkActiveDrafts(contentIds, contentType, languageId) {
  if (!contentIds || contentIds.length === 0) return { data: [], error: null };
  let q = supabaseClient
    .from("content_drafts")
    .select("content_id, language_id, status, assigned_to")
    .eq("content_type", contentType)
    .in("content_id", contentIds)
    .not("status", "in", "(published,rejected)");
  if (languageId) q = q.eq("language_id", languageId);
  const { data, error } = await q;
  if (error) console.error("[checkActiveDrafts]", error);
  return { data: data || [], error };
}

// ─── Content-role helpers (content_role_assignments) ─────────────────────────

// assignContentRole(profileId, contentType, contentId, languageId, subRole)
// Upserts a sub_role for a user on a specific piece of content.
// subRole must be 'editor' | 'verifier' | 'supervisor'.
export async function assignContentRole(profileId, contentType, contentId, languageId, subRole) {
  // Uses a SECURITY DEFINER RPC to bypass RLS on content_role_assignments.
  // Direct table INSERT/upsert returned 403 because Supabase evaluates RLS
  // UPDATE policies even for pure inserts with onConflict. The RPC runs as
  // DB owner and checks is_supervisor_or_admin() internally.
  const { data, error } = await supabaseClient.rpc("assign_content_role", {
    p_profile_id:   profileId,
    p_content_type: contentType,
    p_content_id:   contentId,
    p_language_id:  languageId || null,
    p_sub_role:     subRole,
  });
  if (error) console.error("[assignContentRole]", error);
  return { data, error };
}

// deleteAssignment(draft)
// Removes a content_draft (events cascade) and its associated content_role_assignment.
// draft must have: id, assigned_to, content_type, content_id, language_id.
export async function deleteAssignment(draft) {
  // 1. Delete the draft (workflow events cascade via FK ON DELETE CASCADE)
  const { error: draftErr } = await supabaseClient
    .from("content_drafts")
    .delete()
    .eq("id", draft.id);
  if (draftErr) { console.error("[deleteAssignment] draft", draftErr); return { error: draftErr }; }

  // 2. Delete the content role assignment for the same (user, content, language)
  let q = supabaseClient
    .from("content_role_assignments")
    .delete()
    .eq("profile_id",   draft.assigned_to)
    .eq("content_type", draft.content_type)
    .eq("content_id",   draft.content_id);
  if (draft.language_id) q = q.eq("language_id", draft.language_id);
  else                   q = q.is("language_id", null);
  const { error: roleErr } = await q;
  if (roleErr) console.warn("[deleteAssignment] role cleanup", roleErr); // non-fatal
  return { error: null };
}

// ─── Snippet image helpers ────────────────────────────────────────────────────

// uploadSnippetImage(blob, snippetId)
// Uploads a resized image Blob to the "snippet-images" Supabase Storage bucket.
// Returns { url: publicUrl, error }.
export async function uploadSnippetImage(blob, snippetId) {
  const filename = `${snippetId}/${Date.now()}.jpg`;
  const { error: upErr } = await supabaseClient.storage
    .from("snippet-images")
    .upload(filename, blob, { contentType: "image/jpeg", upsert: true });
  if (upErr) { console.error("[uploadSnippetImage]", upErr); return { url: null, error: upErr }; }
  const { data: { publicUrl } } = supabaseClient.storage
    .from("snippet-images")
    .getPublicUrl(filename);
  return { url: publicUrl, error: null };
}

// uploadContentImage(blob, entityType, entityId)
// Generic cover-image upload for Courses/Modules/Themes/Lessons (Admin
// Content editor) — mirrors uploadSnippetImage but writes to the
// "content-images" bucket (see supabase/module_cover_image.sql) under
// <entityType>/<entityId>/<timestamp>.jpg. entityType is the plural table
// name ("courses" | "modules" | "themes" | "lessons").
export async function uploadContentImage(blob, entityType, entityId) {
  const filename = `${entityType}/${entityId}/${Date.now()}.jpg`;
  const { error: upErr } = await supabaseClient.storage
    .from("content-images")
    .upload(filename, blob, { contentType: "image/jpeg", upsert: true });
  if (upErr) { console.error("[uploadContentImage]", upErr); return { url: null, error: upErr }; }
  const { data: { publicUrl } } = supabaseClient.storage
    .from("content-images")
    .getPublicUrl(filename);
  return { url: publicUrl, error: null };
}

// loadSnippetAsset(snippetId)
// Returns the current asset row for a snippet (for pre-fill in the edit form).
// Returns { data: { asset_id, file_path, alt_text, attribution } | null, error }.
export async function loadSnippetAsset(snippetId) {
  const { data: core, error: coreErr } = await supabaseClient
    .from("snippet_core")
    .select("asset_id")
    .eq("snippet_id", snippetId)
    .maybeSingle();
  if (coreErr || !core?.asset_id) return { data: null, error: coreErr };

  const { data: asset, error: assetErr } = await supabaseClient
    .from("asset_library")
    .select("asset_id, file_path, alt_text, attribution")
    .eq("asset_id", core.asset_id)
    .maybeSingle();
  return { data: asset || null, error: assetErr };
}
