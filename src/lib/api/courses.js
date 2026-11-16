import { supabaseClient } from "./client";

// ─── Course sidebar tree ───────────────────────────────────────────────────────
/**
 * Fetches the full Theme > Module > Lesson tree for a given course, with
 * per-lesson completion and progress status baked in.
 * Calls the get_course_tree(p_course_id) Supabase RPC.
 * Returns { data: [...flat rows], error }
 */
export async function getCourseTree(courseId) {
  return supabaseClient.rpc("get_course_tree", { p_course_id: courseId });
}
