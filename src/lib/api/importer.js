import { supabaseClient } from "./client";

// ─── Bulk import helpers (Excel import tab) ─────────────────────────────────
//
// ── Import lookup helper ──────────────────────────────────────────────────────
// (2.7 cleanup: the unused Levenshtein fuzzy-lookup trio was removed — import
// matching is deliberately exact-only, see comment below.)

// Exact-only lookup — used by adminImportSnippetsFull so deliberate
// minor variations in lesson/module/theme/course/language names are never
// silently collapsed into an existing record.
function _exactLookup(needle, normMap) {
  if (!needle || normMap[needle] === undefined) return null;
  return { id: normMap[needle], matchedNorm: needle, score: 1, type: "exact" };
}

// adminImportSnippetsFull(rows)
//
// Single-sheet, text-only import. Each row = one snippet × one language.
// No IDs in the spreadsheet — matching is done by normalized text.
// This function INSERT-only: existing rows for a (snippet, language) pair
// are silently skipped. Upsert will be handled by a separate template later.
//
// Required columns:  english_hook, language
// Optional columns:  difficulty_level, snippet_value,
//                    picture_url, picture_alt, picture_attribution,
//                    hook, explanation, key_term, key_term_meaning,
//                    life_connection, refresher_question, source_reference,
//                    lesson, module, theme, level, course, order_index
//
// Tables written:    snippet_core  (new snippets only)
//                    snippet_translations (new language rows only)
//                    asset_library (new image URLs only)
//                    lesson_snippet_mapping (new pairs only)
//                    lessons / modules / themes / levels / courses (as needed)

export async function adminImportSnippetsFull(rows) {
  const normalize = s => String(s || "").trim().replace(/\s+/g, " ").toLowerCase();

  // ── 1. Load all lookup data upfront ──────────────────────────────────────
  const [
    langRes, allTransRes, snipCoreRes,
    lessonRes, moduleRes, themeRes, levelRes, courseRes, assetRes, mappingRes,
  ] = await Promise.all([
    supabaseClient.from("languages").select("language_id, language"),
    supabaseClient.from("snippet_translations").select("snippet_id, language"),
    supabaseClient.from("snippet_core").select("snippet_id, asset_id, import_key"),
    supabaseClient.from("lessons").select("lesson_id, lesson_name, module_id, sort_order"),
    supabaseClient.from("modules").select("module_id, module_name, course_id, level_id, theme_id, sort_order"),
    supabaseClient.from("themes").select("theme_id, title, sort_order"),
    supabaseClient.from("levels").select("level_id, title"),
    supabaseClient.from("courses").select("course_id, course_name, sort_order"),
    supabaseClient.from("asset_library").select("asset_id, file_path"),
    supabaseClient.from("lesson_snippet_mapping").select("lesson_id, snippet_id"),
  ]);

  // ── 2. Lookup maps (normalized text → id) ────────────────────────────────
  const langMap    = {};   // e.g. "tamil" → "LANG_13"
  const transSet   = new Set();   // "snip_id:lang_id" already exists
  const lessonMap  = {};
  const moduleMap  = {};
  const themeMap   = {};
  const levelMap   = {};
  const courseMap  = {};
  const assetMap   = {};
  const mappingSet = new Set();   // "lesson_id:snippet_id" already exists

  (langRes.data    || []).forEach(r => { langMap[normalize(r.language)]    = r.language_id; });
  (allTransRes.data|| []).forEach(r => { transSet.add(r.snippet_id + ":" + r.language); });
  (lessonRes.data  || []).forEach(r => { lessonMap[normalize(r.lesson_name)] = r.lesson_id; });
  (moduleRes.data  || []).forEach(r => { moduleMap[normalize(r.module_name)] = r.module_id; });
  (themeRes.data   || []).forEach(r => { themeMap[normalize(r.title)]       = r.theme_id; });
  (levelRes.data   || []).forEach(r => { levelMap[normalize(r.title)]       = r.level_id; });
  (courseRes.data  || []).forEach(r => { courseMap[normalize(r.course_name)]= r.course_id; });
  (assetRes.data   || []).forEach(r => { assetMap[normalize(r.file_path)]   = r.asset_id; });
  const importKeyMap   = {};          // import_key (int) → snippet_id
  const assetLinkedSet = new Set();  // snippetIds that already have an asset assigned
  (snipCoreRes.data|| []).forEach(r => {
    if (r.import_key != null) importKeyMap[r.import_key] = r.snippet_id;
    if (r.asset_id)           assetLinkedSet.add(r.snippet_id);
  });
  (mappingRes.data || []).forEach(r => { mappingSet.add(r.lesson_id + ":" + r.snippet_id); });

  // ── 3. sort_order trackers ────────────────────────────────────────────────
  const courseMaxOrder = Math.max(0, ...(courseRes.data || []).map(r => r.sort_order || 0));
  const themeMaxOrder  = Math.max(0, ...(themeRes.data  || []).map(r => r.sort_order || 0));
  let nextCourseOrder  = courseMaxOrder;
  let nextThemeOrder   = themeMaxOrder;

  const moduleGroupMax = {};
  (moduleRes.data || []).forEach(r => {
    const key = (r.course_id || "") + "|" + (r.level_id || "") + "|" + (r.theme_id || "");
    moduleGroupMax[key] = Math.max(moduleGroupMax[key] || 0, r.sort_order || 0);
  });

  const lessonModuleMax = {};
  (lessonRes.data || []).forEach(r => {
    if (r.module_id)
      lessonModuleMax[r.module_id] = Math.max(lessonModuleMax[r.module_id] || 0, r.sort_order || 0);
  });

  // ── 4. UUID generator (all content IDs are auto-generated UUIDs) ───────────
  const uuid = () => crypto.randomUUID();

  // ── 4. Process rows ───────────────────────────────────────────────────────
  const stats = {
    snippetsCreated:      0,
    translationsCreated:  0,
    translationsUpdated:  0,
    translationsSkipped:  0,
    assetsCreated:        0,
    lessonsCreated:       0,
    modulesCreated:       0,
    themesCreated:        0,
    levelsCreated:        0,
    coursesCreated:       0,
    mappingsCreated:      0,
    fuzzyMatches:         0,
    errors:               [],
  };

  for (const row of rows) {
    try {
      // ── Required field check ────────────────────────────────────────────
      const englishHook = String(row.english_hook || "").trim();
      if (!englishHook) {
        stats.errors.push("Row skipped — english_hook is blank");
        continue;
      }
      const langName  = normalize(row.language || "English");
      const langMatch = _exactLookup(langName, langMap);
      if (!langMatch) {
        stats.errors.push('Unknown language "' + (row.language || "") + '" — row skipped. Add it to the languages table first.');
        continue;
      }
      const langId = langMatch.id;
      if (langMatch.type === "fuzzy") stats.fuzzyMatches++;

      // ── Find or create snippet_core ─────────────────────────────────────
      // snippet_key is required — it is the sole deduplication key.
      const importKeyRaw = String(row.snippet_key || "").trim();
      const importKeyNum = importKeyRaw !== "" && !isNaN(importKeyRaw) ? Number(importKeyRaw) : null;
      if (importKeyNum === null) {
        stats.errors.push("Row skipped — snippet_key is missing or not a number (english_hook: " + englishHook + ")");
        continue;
      }

      let snippetId = importKeyMap[importKeyNum] !== undefined ? importKeyMap[importKeyNum] : null;
      const dv = v => v !== undefined && String(v).trim() !== "" ? Number(v) : undefined;

      if (!snippetId) {
        snippetId = uuid();
        const coreRow = { snippet_id: snippetId, import_key: importKeyNum };
        if (dv(row.difficulty_level) !== undefined) coreRow.difficulty_level = dv(row.difficulty_level);
        if (dv(row.snippet_value)    !== undefined) coreRow.snippet_value    = dv(row.snippet_value);
        const { error: coreErr } = await supabaseClient.from("snippet_core").insert(coreRow);
        if (coreErr) {
          stats.errors.push("Create snippet (key=" + importKeyNum + "): " + coreErr.message);
          continue;
        }
        importKeyMap[importKeyNum] = snippetId;
        stats.snippetsCreated++;
      } else {
        // Existing snippet — update non-empty fields
        const coreUpd = {};
        if (dv(row.difficulty_level) !== undefined) coreUpd.difficulty_level = dv(row.difficulty_level);
        if (dv(row.snippet_value)    !== undefined) coreUpd.snippet_value    = dv(row.snippet_value);
        if (Object.keys(coreUpd).length > 0) {
          await supabaseClient.from("snippet_core").update(coreUpd).eq("snippet_id", snippetId);
        }
      }

      // ── Find or create asset, then link to snippet ──────────────────────
      // If picture_url is provided in this row, create/find the asset and link
      // it (last import wins). If blank, leave existing asset untouched.
      const picUrl = String(row.picture_url || "").trim();
      if (picUrl) {
        let assetId = assetMap[normalize(picUrl)];
        if (!assetId) {
          assetId = uuid();
          const { error: assetErr } = await supabaseClient.from("asset_library").insert({
            asset_id:    assetId,
            file_path:   picUrl,
            asset_type:  "IMAGE",
            alt_text:    String(row.picture_alt         || "").trim(),
            attribution: String(row.picture_attribution || "").trim(),
          });
          if (!assetErr) {
            assetMap[normalize(picUrl)] = assetId;
            stats.assetsCreated++;
          } else {
            stats.errors.push("Asset create (" + picUrl + "): " + assetErr.message);
          }
        }
        if (assetId) {
          const { error: linkErr } = await supabaseClient
            .from("snippet_core")
            .update({ asset_id: assetId })
            .eq("snippet_id", snippetId);
          if (!linkErr) assetLinkedSet.add(snippetId);
        }
      }

      // ── Upsert translation ────────────────────────────────────────────────
      const transKey = snippetId + ":" + langId;
      const hookVal  = String(row.hook || "").trim() || (langId === "LANG_01" ? englishHook : "");
      if (transSet.has(transKey)) {
        // Partial update: only overwrite fields that have a value in this row
        const upd = {};
        if (hookVal) upd.hook = hookVal;
        const strFields = [
          ["explanation",      row.explanation],
          ["key_term",         row.key_term],
          ["key_term_meaning", row.key_term_meaning],
          ["life_connection",  row.life_connection],
          ["quiz_recap",       row.refresher_question],
          ["source_citation",  row.source_reference],
        ];
        strFields.forEach(([col, val]) => {
          if (String(val || "").trim()) upd[col] = String(val).trim();
        });
        if (Object.keys(upd).length > 0) {
          const { error: updErr } = await supabaseClient
            .from("snippet_translations")
            .update(upd)
            .eq("snippet_id", snippetId)
            .eq("language", langId);
          if (updErr) stats.errors.push("Update translation (" + snippetId + "/" + langId + "): " + updErr.message);
          else stats.translationsUpdated++;
        } else {
          stats.translationsSkipped++;
        }
      } else {
        const transRow = { snippet_translation_id: uuid(), snippet_id: snippetId, language: langId };
        if (hookVal)                              transRow.hook              = hookVal;
        if (String(row.explanation       || "").trim()) transRow.explanation       = String(row.explanation).trim();
        if (String(row.key_term          || "").trim()) transRow.key_term          = String(row.key_term).trim();
        if (String(row.key_term_meaning  || "").trim()) transRow.key_term_meaning  = String(row.key_term_meaning).trim();
        if (String(row.life_connection   || "").trim()) transRow.life_connection   = String(row.life_connection).trim();
        if (String(row.refresher_question|| "").trim()) transRow.quiz_recap        = String(row.refresher_question).trim();
        if (String(row.source_reference  || "").trim()) transRow.source_citation   = String(row.source_reference).trim();

        const { error: transErr } = await supabaseClient.from("snippet_translations").insert(transRow);
        if (transErr) {
          stats.errors.push("Translation (" + snippetId + "/" + langId + "): " + transErr.message);
        } else {
          transSet.add(transKey);
          stats.translationsCreated++;
        }
      }

      // ── Find or create lesson hierarchy → create mapping ────────────────
      const lessonName = String(row.lesson || "").trim();
      if (!lessonName) continue;

      const _lesM = _exactLookup(normalize(lessonName), lessonMap);
      let lessonId = _lesM ? _lesM.id : null;
      if (_lesM && _lesM.type === "fuzzy") stats.fuzzyMatches++;
      if (!lessonId) {
        // Find or create course
        let courseId = null;
        const courseName = String(row.course || "").trim();
        if (courseName) {
          const _cm = _exactLookup(normalize(courseName), courseMap);
          if (_cm) {
            courseId = _cm.id;
            if (_cm.type === "fuzzy") stats.fuzzyMatches++;
          } else {
            courseId = uuid();
            nextCourseOrder++;
            const { error: e } = await supabaseClient.from("courses").insert({ course_id: courseId, course_name: courseName, sort_order: nextCourseOrder });
            if (!e) { courseMap[normalize(courseName)] = courseId; stats.coursesCreated++; }
            else    { stats.errors.push("Create course (" + courseName + "): " + e.message); courseId = null; }
          }
        }

        // Find level — levels are fixed constants (Preparatory / Middle / Secondary)
        // They are pre-seeded by uuid_migration.sql; NOT auto-created from imports.
        let levelId = null;
        const levelName = String(row.level || "").trim();
        if (levelName) {
          const _lm = _exactLookup(normalize(levelName), levelMap);
          if (_lm) {
            levelId = _lm.id;
            if (_lm.type === "fuzzy") stats.fuzzyMatches++;
          } else {
            stats.errors.push('Unknown level "' + levelName + '" — must be one of: Preparatory, Middle, Secondary. Module will be created without a level.');
          }
        }

        // Find or create theme
        let themeId = null;
        const themeName = String(row.theme || "").trim();
        if (themeName) {
          const _tm = _exactLookup(normalize(themeName), themeMap);
          if (_tm) {
            themeId = _tm.id;
            if (_tm.type === "fuzzy") stats.fuzzyMatches++;
          } else {
            themeId = uuid();
            nextThemeOrder++;
            const { error: e } = await supabaseClient.from("themes").insert({ theme_id: themeId, title: themeName, sort_order: nextThemeOrder });
            if (!e) { themeMap[normalize(themeName)] = themeId; stats.themesCreated++; }
            else    { stats.errors.push("Create theme (" + themeName + "): " + e.message); themeId = null; }
          }
        }

        // Find or create module
        let moduleId = null;
        const moduleName = String(row.module || "").trim();
        if (moduleName) {
          const _mm = _exactLookup(normalize(moduleName), moduleMap);
          if (_mm) {
            moduleId = _mm.id;
            if (_mm.type === "fuzzy") stats.fuzzyMatches++;
          } else {
            moduleId = uuid();
            const modGroupKey = (courseId || "") + "|" + (levelId || "") + "|" + (themeId || "");
            moduleGroupMax[modGroupKey] = (moduleGroupMax[modGroupKey] || 0) + 1;
            const modRow = { module_id: moduleId, module_name: moduleName, visibility: "PUBLIC", sort_order: moduleGroupMax[modGroupKey] };
            if (courseId) modRow.course_id = courseId;
            if (levelId)  modRow.level_id  = levelId;
            if (themeId)  modRow.theme_id  = themeId;
            const { error: e } = await supabaseClient.from("modules").insert(modRow);
            if (!e) { moduleMap[normalize(moduleName)] = moduleId; stats.modulesCreated++; }
            else    { stats.errors.push("Create module (" + moduleName + "): " + e.message); moduleId = null; }
          }
        }

        // Create lesson
        lessonId = uuid();
        if (moduleId) lessonModuleMax[moduleId] = (lessonModuleMax[moduleId] || 0) + 1;
        const lesRow = { lesson_id: lessonId, lesson_name: lessonName };
        if (moduleId) { lesRow.module_id = moduleId; lesRow.sort_order = lessonModuleMax[moduleId]; }
        const { error: lesErr } = await supabaseClient.from("lessons").insert(lesRow);
        if (lesErr) {
          stats.errors.push("Create lesson (" + lessonName + "): " + lesErr.message);
          lessonId = null;
        } else {
          lessonMap[normalize(lessonName)] = lessonId;
          stats.lessonsCreated++;
        }
      }

      // Create lesson↔snippet mapping
      if (lessonId) {
        const mapKey = lessonId + ":" + snippetId;
        if (!mappingSet.has(mapKey)) {
          const mapRow = { lesson_id: lessonId, snippet_id: snippetId };
          const oi = String(row.order_index || "").trim();
          if (oi !== "") mapRow.order_index = Number(oi);
          const { error: mapErr } = await supabaseClient.from("lesson_snippet_mapping").insert(mapRow);
          if (mapErr) {
            stats.errors.push("Mapping (" + lessonId + "→" + snippetId + "): " + mapErr.message);
          } else {
            mappingSet.add(mapKey);
            stats.mappingsCreated++;
          }
        }
      }

    } catch (e) {
      stats.errors.push("Unexpected error on row: " + (e.message || String(e)));
    }
  }

  // ── Refresh course counts (snippet_count, language_count) ───────────────
  await supabaseClient.rpc("refresh_course_counts");

  return stats;
}

// adminDryRunImport(rows)
//
// Dry-run pass: resolves every unique text value in each lookup column
// WITHOUT writing anything to the database.
// Returns:
//   {
//     resolutions: { language, course, level, theme, module, lesson }
//       each field map: { [originalValue]: { type, id, resolvedTo, score } }
//         type: "exact" | "fuzzy" | "create" | "error"
//     rowIssues: [ { rowNum, englishHook, status:"ok"|"warn"|"error", issues[] } ]
//     counts: { total, ok, warn, error }
//   }

export async function adminDryRunImport(rows) {
  const normalize = s => String(s || "").trim().replace(/\s+/g, " ").toLowerCase();

  const [langRes, lessonRes, moduleRes, themeRes, levelRes, courseRes] = await Promise.all([
    supabaseClient.from("languages").select("language_id, language"),
    supabaseClient.from("lessons").select("lesson_id, lesson_name"),
    supabaseClient.from("modules").select("module_id, module_name"),
    supabaseClient.from("themes").select("theme_id, title"),
    supabaseClient.from("levels").select("level_id, title"),
    supabaseClient.from("courses").select("course_id, course_name"),
  ]);

  const langMap = {}, lessonMap = {}, moduleMap = {}, themeMap = {}, levelMap = {}, courseMap = {};
  const langDisp = {}, lessonDisp = {}, moduleDisp = {}, themeDisp = {}, levelDisp = {}, courseDisp = {};

  (langRes.data   || []).forEach(r => { const n = normalize(r.language);    langMap[n]   = r.language_id; langDisp[n]   = r.language; });
  (lessonRes.data || []).forEach(r => { const n = normalize(r.lesson_name); lessonMap[n] = r.lesson_id;   lessonDisp[n] = r.lesson_name; });
  (moduleRes.data || []).forEach(r => { const n = normalize(r.module_name); moduleMap[n] = r.module_id;   moduleDisp[n] = r.module_name; });
  (themeRes.data  || []).forEach(r => { const n = normalize(r.title);       themeMap[n]  = r.theme_id;    themeDisp[n]  = r.title; });
  (levelRes.data  || []).forEach(r => { const n = normalize(r.title);       levelMap[n]  = r.level_id;    levelDisp[n]  = r.title; });
  (courseRes.data || []).forEach(r => { const n = normalize(r.course_name); courseMap[n] = r.course_id;   courseDisp[n] = r.course_name; });

  const LOOKUP_MAPS = { language: langMap, course: courseMap, level: levelMap, theme: themeMap, module: moduleMap, lesson: lessonMap };
  const DISP_MAPS   = { language: langDisp, course: courseDisp, level: levelDisp, theme: themeDisp, module: moduleDisp, lesson: lessonDisp };
  const CAN_CREATE  = { language: false, course: true, level: false, theme: true, module: true, lesson: true };
  const FIELDS      = ["language", "course", "level", "theme", "module", "lesson"];

  // Collect unique values per field from the rows
  const uniqueVals = {};
  for (const f of FIELDS) uniqueVals[f] = new Set();
  for (const row of rows) {
    for (const f of FIELDS) {
      const v = String(row[f] || "").trim();
      if (v) uniqueVals[f].add(v);
    }
  }

  // Resolve each unique value
  const resolutions = {};
  for (const f of FIELDS) {
    resolutions[f] = {};
    for (const val of uniqueVals[f]) {
      const n = normalize(val);
      const match = _exactLookup(n, LOOKUP_MAPS[f]);
      if (match) {
        const resolvedName = DISP_MAPS[f][match.matchedNorm] || match.matchedNorm;
        resolutions[f][val] = { type: match.type, id: match.id, resolvedTo: resolvedName, score: match.score };
      } else if (CAN_CREATE[f]) {
        resolutions[f][val] = { type: "create", id: null, resolvedTo: val };
      } else {
        resolutions[f][val] = { type: "error", id: null, resolvedTo: null };
      }
    }
  }

  // Per-row analysis
  let okCount = 0, warnCount = 0, errorCount = 0;
  const rowIssues = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const issues = [];
    let hasError = false, hasWarn = false;

    const englishHook = String(row.english_hook || "").trim();
    if (!englishHook) {
      issues.push("english_hook is blank");
      hasError = true;
    }

    const langVal = String(row.language || "").trim();
    if (!langVal) {
      issues.push("language is blank — will default to English");
    } else {
      const res = resolutions.language[langVal];
      if (res && res.type === "error") {
        issues.push("Language \"" + langVal + "\" not found — add it to the languages table first");
        hasError = true;
      } else if (res && res.type === "fuzzy") {
        issues.push("Language \"" + langVal + "\" → fuzzy match \"" + res.resolvedTo + "\" (" + Math.round(res.score * 100) + "%)");
        hasWarn = true;
      }
    }

    for (const f of ["course", "level", "theme", "module", "lesson"]) {
      const v = String(row[f] || "").trim();
      if (!v) continue;
      const res = resolutions[f] && resolutions[f][v];
      if (res && res.type === "fuzzy") {
        issues.push(f.charAt(0).toUpperCase() + f.slice(1) + " \"" + v + "\" → fuzzy match \"" + res.resolvedTo + "\" (" + Math.round(res.score * 100) + "%)");
        hasWarn = true;
      }
    }

    const status = hasError ? "error" : hasWarn ? "warn" : "ok";
    if (status === "error") errorCount++;
    else if (status === "warn") warnCount++;
    else okCount++;

    if (status !== "ok") {
      rowIssues.push({ rowNum: i + 1, englishHook: englishHook || "(blank)", status, issues });
    }
  }

  return {
    resolutions,
    rowIssues,
    counts: { total: rows.length, ok: okCount, warn: warnCount, error: errorCount },
  };
}

// ── Admin token raw access ────────────────────────────────────────────────────

export async function adminGetTokensRaw() {
  return supabaseClient
    .from("user_tokens")
    .select("id, profile_id, token_type, quantity, source_type, source_id, awarded_at, profiles(display_name)")
    .order("awarded_at", { ascending: false });
}

// adminSaveOrder(type, items, auxId?)
// type "modules"  → items [{ module_id, module_number }]
// type "lessons"  → items [{ lesson_id, lesson_number }]
// type "snippets" → items [{ snippet_id, order_index }], auxId = lesson_id

export async function adminSaveOrder(type, items, auxId) {
  const errs = [];
  if (type === "modules") {
    for (const { module_id, module_number } of items) {
      const { error } = await supabaseClient.from("modules")
        .update({ module_number }).eq("module_id", module_id);
      if (error) errs.push(error.message);
    }
  } else if (type === "lessons") {
    for (const { lesson_id, lesson_number } of items) {
      const { error } = await supabaseClient.from("lessons")
        .update({ lesson_number }).eq("lesson_id", lesson_id);
      if (error) errs.push(error.message);
    }
  } else if (type === "snippets") {
    for (const { snippet_id, order_index } of items) {
      const { error } = await supabaseClient.from("lesson_snippet_mapping")
        .update({ order_index })
        .eq("lesson_id", auxId)
        .eq("snippet_id", snippet_id);
      if (error) errs.push(error.message);
    }
  }
  return { errors: errs };
}

// ── Token Catalogue CRUD ─────────────────────────────────────────────────────

/**
 * Fetches all rows from the tokens catalogue table.
 * Returns { data, error }
 */
export async function adminGetTokenCatalogue() {
  return supabaseClient
    .from("tokens")
    .select("token_type, token_name, token_icon, description, earn_trigger, sort_order, is_active")
    .order("sort_order", { ascending: true });
}

/**
 * Inserts a new token type into the catalogue.
 * @param {Object} fields  { token_type, token_name, token_icon, description, earn_trigger, sort_order, is_active }
 * Returns { data, error }
 */
export async function adminAddTokenType(fields) {
  return supabaseClient.from("tokens").insert([fields]);
}

/**
 * Updates an existing token type.
 * @param {string} tokenType  Primary key value to match
 * @param {Object} fields     Fields to update (any subset of columns)
 * Returns { data, error }
 */
export async function adminUpdateTokenType(tokenType, fields) {
  return supabaseClient.from("tokens").update(fields).eq("token_type", tokenType);
}

/**
 * Deletes a token type from the catalogue.
 * Will fail if user_tokens rows reference this type and FK is active.
 * @param {string} tokenType  Primary key value to delete
 * Returns { data, error }
 */
export async function adminDeleteTokenType(tokenType) {
  return supabaseClient.from("tokens").delete().eq("token_type", tokenType);
}
