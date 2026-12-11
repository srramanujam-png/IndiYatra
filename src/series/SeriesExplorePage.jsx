// src/series/SeriesExplorePage.jsx — search and shelves, limited to the days that are open.
// Merges the full app's Discover (search) and For You (shelves). A shelf appears only once it has
// a few stories in it, so the first days don't show a row of empty boxes.
import { useEffect, useMemo, useState } from "react";
import { supabaseClient } from "../lib/api/client";
import { DEFAULT_LANG_ID } from "../lib/supabase";
import { t } from "./strings";
import { isReleased, todayDay } from "./schedule";
import { SeriesFrame, SeriesStatus } from "./SeriesParts";

const MIN_SHELF = 3;
const SHELF_MAX = 12;

async function loadOpenSnippets(lessonIds, languageId, userId) {
  if (!lessonIds.length) return [];
  const { data: maps, error: e1 } = await supabaseClient.from("lesson_snippet_mapping")
    .select("lesson_id, snippet_id, order_index").in("lesson_id", lessonIds).order("order_index");
  if (e1) throw e1;
  const ids = [...new Set((maps || []).map((m) => m.snippet_id))];
  if (!ids.length) return [];
  const langs = [...new Set([languageId || DEFAULT_LANG_ID, DEFAULT_LANG_ID])];
  const [{ data: tr, error: e2 }, { data: core }, liked] = await Promise.all([
    supabaseClient.from("snippet_translations").select("snippet_id, language, hook, key_term, key_term_meaning, explanation").in("snippet_id", ids).in("language", langs),
    supabaseClient.from("snippet_core").select("snippet_id, like_count").in("snippet_id", ids),
    userId ? supabaseClient.from("snippet_likes").select("snippet_id").eq("profile_id", userId).in("snippet_id", ids) : Promise.resolve({ data: [] }),
  ]);
  if (e2) throw e2;
  const text = new Map();
  for (const r of tr || []) if (!text.has(r.snippet_id) || r.language === languageId) text.set(r.snippet_id, r);
  const likes = new Map((core || []).map((c) => [c.snippet_id, c.like_count || 0]));
  const mine = new Set((liked.data || []).map((l) => l.snippet_id));
  return (maps || []).map((m) => ({
    snippetId: m.snippet_id, lessonId: m.lesson_id, order: m.order_index,
    hook: text.get(m.snippet_id)?.hook || "", keyTerm: text.get(m.snippet_id)?.key_term || "",
    meaning: text.get(m.snippet_id)?.key_term_meaning || "", explanation: text.get(m.snippet_id)?.explanation || "",
    likeCount: likes.get(m.snippet_id) || 0, likedByMe: mine.has(m.snippet_id),
  })).filter((s) => s.hook || s.keyTerm);
}

function SnippetCard({ s, dayOf, onOpen }) {
  return (
    <button type="button" className="pl-snip" onClick={() => onOpen(s)}>
      <span className="pl-snip-day">{dayOf(s.lessonId)}</span>
      <span className="pl-snip-hook">{s.hook || s.keyTerm}</span>
      {s.keyTerm && <span className="pl-snip-term">{s.keyTerm}</span>}
    </button>
  );
}

function Shelf({ title, items, dayOf, onOpen }) {
  if (items.length < MIN_SHELF) return null;
  return (
    <section className="pl-section" aria-label={title}>
      <h2 className="pl-label">{title}</h2>
      <div className="pl-shelf">{items.slice(0, SHELF_MAX).map((s) => <SnippetCard key={s.snippetId} s={s} dayOf={dayOf} onOpen={onOpen} />)}</div>
    </section>
  );
}

export default function SeriesExplorePage({ settings, user, course, days, now, loading, error, onReload, bookmarks = new Set(), onOpenSnippet, onSurprise }) {
  const open = useMemo(() => (days || []).filter((d) => isReleased(d, now)), [days, now]);
  const openKey = open.map((d) => d.lessonId).join(",");
  const [res, setRes] = useState({ key: null, snips: null, err: null });
  const [q, setQ] = useState("");
  const userId = user && !user.is_anonymous ? user.id : null;
  const loadKey = `${openKey}|${settings?.languageId || ""}|${userId || ""}`;

  useEffect(() => {
    let live = true;
    loadOpenSnippets(openKey ? openKey.split(",") : [], settings?.languageId, userId)
      .then((r) => { if (live) setRes({ key: loadKey, snips: r, err: null }); })
      .catch((e) => { if (live) setRes({ key: loadKey, snips: [], err: e }); });
    return () => { live = false; };
  }, [loadKey, openKey, settings?.languageId, userId]);
  // keep showing the last results while a new language / new day loads
  const snips = res.snips;
  const err = res.key === loadKey ? res.err : null;

  const dayNo = useMemo(() => new Map((days || []).map((d) => [d.lessonId, d.day])), [days]);
  const dayOf = (lessonId) => t(settings, "dayShort", { n: dayNo.get(lessonId) ?? "?" });
  const today = todayDay(days, now);
  const all = snips || [];
  const needle = q.trim().toLowerCase();
  const results = needle ? all.filter((s) => [s.hook, s.keyTerm, s.meaning, s.explanation].some((x) => x && x.toLowerCase().includes(needle))) : null;

  const surprise = () => {
    const ids = all.map((s) => s.snippetId);
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    if (ids.length) onSurprise(ids.slice(0, 15));
  };

  return (
    <SeriesFrame>
        <SeriesStatus loading={loading && !course} error={error && !course ? error : null} empty={!loading && !error && !course} settings={settings} onRetry={onReload} />
        {course && (
          <>
            <label className="pl-search">
              <i className="ti ti-search" aria-hidden="true" />
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t(settings, "searchPlaceholder")} aria-label={t(settings, "searchPlaceholder")} />
            </label>

            {snips === null && <div className="pl-status" aria-busy="true"><span className="skel pl-skel" /></div>}
            {err && <SeriesStatus error={err} settings={settings} onRetry={onReload} />}

            {results && (
              <section className="pl-section" aria-live="polite">
                {results.length === 0 ? <p className="pl-meta">{t(settings, "noResults", { q: q.trim() })}</p>
                  : <div className="pl-grid">{results.slice(0, 40).map((s) => <SnippetCard key={s.snippetId} s={s} dayOf={dayOf} onOpen={onOpenSnippet} />)}</div>}
              </section>
            )}

            {!results && snips && (
              all.length === 0 ? <p className="pl-meta">{t(settings, "exploreEmpty")}</p> : (
                <>
                  <button type="button" className="pl-tile surprise" onClick={surprise}>
                    <i className="ti ti-dice-5" aria-hidden="true" />
                    <div><b>{t(settings, "surpriseMe")}</b><span>{t(settings, "surpriseBody")}</span></div>
                    <i className="ti ti-chevron-right pl-tile-go" aria-hidden="true" />
                  </button>
                  {today && <Shelf title={t(settings, "shelfNewest", { n: today.day })} items={all.filter((s) => s.lessonId === today.lessonId)} dayOf={dayOf} onOpen={onOpenSnippet} />}
                  <Shelf title={t(settings, "shelfMostLiked")} items={all.filter((s) => s.likeCount > 0).sort((a, b) => b.likeCount - a.likeCount)} dayOf={dayOf} onOpen={onOpenSnippet} />
                  <Shelf title={t(settings, "shelfYourLikes")} items={all.filter((s) => s.likedByMe)} dayOf={dayOf} onOpen={onOpenSnippet} />
                  <Shelf title={t(settings, "shelfYourBookmarks")} items={all.filter((s) => bookmarks.has("snippet:" + s.snippetId))} dayOf={dayOf} onOpen={onOpenSnippet} />
                </>
              )
            )}
          </>
        )}
    </SeriesFrame>
  );
}
