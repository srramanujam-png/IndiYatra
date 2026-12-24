// Every call goes through a database function (see supabase/migrations/20261224000100_live_quiz.sql).
// The live tables themselves are closed to the browser.
import { supabase } from "./supabase";

async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
}

// ── Hosts ──
export const whoami        = ()                          => rpc("live_whoami");
export const quizCatalog   = (search = "", limit = 60)   => rpc("live_quiz_catalog", { p_search: search || null, p_limit: limit });
export const createSession = (quizId, mode, settings, language = "LANG_03") =>
  rpc("live_create_session", { p_quiz_id: quizId, p_mode: mode, p_settings: settings, p_language: language });
export const nextQuiz      = (afterSession, quizId, customQuizId, settings) =>
  rpc("live_next_quiz", { p_session: afterSession, p_quiz_id: quizId, p_custom_quiz: customQuizId, p_settings: settings });
export const createCustomSession = (customQuizId, settings) =>
  rpc("live_create_session", { p_custom_quiz: customQuizId, p_mode: "admin", p_settings: settings });

// ── QuizHosts: quizzes imported from Google Sheets ──
export const myCustomQuizzes  = (all = false)  => rpc("live_custom_quizzes_list", { p_all: all });
export const customQuiz       = (id)           => rpc("live_custom_quiz", { p_id: id });
export const saveCustomQuiz   = (id, title, description, sheetUrl, questions) =>
  rpc("live_save_custom_quiz", { p_id: id, p_title: title, p_description: description, p_sheet_url: sheetUrl, p_questions: questions });
export const deleteCustomQuiz = (id)           => rpc("live_delete_custom_quiz", { p_id: id });
export const setQuizDisabled  = (id, disabled, note = null) => rpc("live_set_custom_quiz_disabled", { p_id: id, p_disabled: disabled, p_note: note });

// ── Admins: who is a QuizHost ──
export const findPeople       = (search = "")  => rpc("live_admin_people", { p_search: search });
export const setQuizHost      = (profileId, on) => rpc("live_set_host", { p_profile: profileId, p_on: on });
export const hostState     = (sessionId)                 => rpc("live_host_state", { p_session: sessionId });
export const hostAction    = (sessionId, action, arg = {}) => rpc("live_host_action", { p_session: sessionId, p_action: action, p_arg: arg });
export const mySessions    = ()                          => rpc("live_my_sessions", { p_limit: 30 });
export const results       = (sessionId)                 => rpc("live_results", { p_session: sessionId });
export const openCounts    = ()                          => rpc("live_open_counts");
export const closeAll      = (everyone = false)          => rpc("live_close_all", { p_everyone: everyone });
export const overallResults = (sessionId)                => rpc("live_overall_results", { p_session: sessionId });

// ── Players (no account) ──
export const joinGame      = (code, nickname)            => rpc("live_join", { p_code: code, p_nickname: nickname });
export const playerState   = (p)                         => rpc("live_player_state", { p_session: p.session_id, p_player: p.player_id, p_secret: p.secret });
export const answer        = (p, idx, option)            => rpc("live_answer", { p_session: p.session_id, p_player: p.player_id, p_secret: p.secret, p_idx: idx, p_option: option });
export const followGame    = (p)                         => rpc("live_follow", { p_session: p.session_id, p_player: p.player_id, p_secret: p.secret });

// The player's seat in a game, kept on this phone so a reload rejoins.
const SEAT_KEY = "iylive-seat";
export function loadSeat() {
  try { return JSON.parse(localStorage.getItem(SEAT_KEY) || "null"); } catch { return null; }
}
export function saveSeat(seat) {
  try { seat ? localStorage.setItem(SEAT_KEY, JSON.stringify(seat)) : localStorage.removeItem(SEAT_KEY); } catch { /* private mode */ }
}
