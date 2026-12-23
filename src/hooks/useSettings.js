import { DEFAULT_LANG_ID, DEFAULT_LANG_CODE } from "../lib/supabase";

const STORAGE_KEY = "indiyatra_settings";

export const DEFAULT_SETTINGS = {
  languageId: DEFAULT_LANG_ID,
  languageCode: DEFAULT_LANG_CODE,
  languageName: 'English',
  fontSize: "md",
};

function storageKey(userId) {
  return userId ? `${STORAGE_KEY}_${userId}` : STORAGE_KEY;
}

export function loadSettings(userId = null) {
  try {
    // own settings first, else the last ones used on this device (so a language chosen as a visitor or guest is kept)
    const raw = localStorage.getItem(storageKey(userId)) || localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* corrupted/blocked localStorage — fall through to defaults */ }
  return { ...DEFAULT_SETTINGS };
}

export function saveSettings(s, userId = null) {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(s));
    if (userId) localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch { /* private mode / quota — settings just won't persist */ }
}
