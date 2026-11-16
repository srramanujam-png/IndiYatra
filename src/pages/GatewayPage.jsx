import { useState, useEffect } from "react";
import { supabase, SAFFRON, HERITAGE, GREEN, DIFFICULTY_STARS, DEFAULT_LANG_CODE } from "../lib/supabase";
import { globalStyles } from "../styles/global";
import { GATEWAY, FALLBACK } from "../config/appStrings";
import PageHeader from "../components/PageHeader";
import styles from "./GatewayPage.css?raw";

const RED = "var(--color-danger)";

const ACCENT_MAP = { HERITAGE, GREEN, SAFFRON, RED };


export default function GatewayPage({
  onCourseFlow,
  onExploreInterests,
  onPlayMostLiked,
  onPlayMostSaved,
  onSurpriseMe,
  // commonProps passed through from App.jsx
}) {
  const [snippet,     setSnippet]     = useState(null);
  const [asset,       setAsset]       = useState(null);
  const [translation, setTranslation] = useState(null);
  const [loading,     setLoading]     = useState(true);
  const [snippetPool, setSnippetPool] = useState([]);

  useEffect(() => { loadInitialData(); }, []);

  async function loadInitialData() {
    // Try editorially curated featured_snippets first
    const featured = await supabase(
      "featured_snippets",
      "?select=display_order,snippet_id,snippet_core(snippet_id,asset_id,difficulty_level,like_count)&order=display_order.asc&limit=10"
    );
    const featList = Array.isArray(featured) ? featured.sort((a, b) => a.display_order - b.display_order) : [];

    if (featList.length > 0) {
      const heroCore = featList[0].snippet_core;
      const pool = featList.slice(1).map(f => f.snippet_id).filter(Boolean);
      setSnippetPool(pool);
      if (heroCore) await loadSnippetDetail(heroCore);
    } else {
      // Fallback: top snippets by like_count
      const [topSnippets, allIds] = await Promise.all([
        supabase("snippet_core", "?select=snippet_id,asset_id,difficulty_level,like_count&order=like_count.desc&limit=10"),
        supabase("snippet_core", "?select=snippet_id&order=like_count.desc&limit=60"),
      ]);
      const ids = (allIds || []).map(s => s.snippet_id);
      const pool = ids.slice(1);
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      setSnippetPool(pool);
      for (const candidate of (topSnippets || [])) {
        const hasData = await loadSnippetDetail(candidate);
        if (hasData) break;
      }
    }
    setLoading(false);
  }

  async function loadSnippetDetail(core) {
    const [transData, assetData] = await Promise.all([
      supabase("snippet_translations", `?select=hook,explanation,key_term,key_term_meaning,life_connection,quiz_recap,source_citation,language&snippet_id=eq.${core.snippet_id}`),
      core.asset_id
        ? supabase("asset_library", `?select=file_path,alt_text&asset_id=eq.${core.asset_id}&limit=1`)
        : Promise.resolve([]),
    ]);
    // Pick best translation: user lang → eng → first available (mirrors SnippetPlayer logic)
    const list = Array.isArray(transData) ? transData : [];
    const byLang = {};
    list.forEach(t => { byLang[t.language] = t; });
    const trans = byLang[DEFAULT_LANG_CODE] || Object.values(byLang)[0] || null;
    setSnippet(core);
    setTranslation(trans);
    setAsset(Array.isArray(assetData) && assetData.length > 0 ? assetData[0] : null);
    return trans !== null;
  }

  function showAnother() {
    const ids = [snippet?.snippet_id, ...snippetPool].filter(Boolean);
    onSurpriseMe("home", ids);
  }

  async function handleMostLiked() {
    const data = await supabase("snippet_core", "?select=snippet_id&order=like_count.desc&limit=20&like_count=gt.0");
    const ids = (Array.isArray(data) ? data : []).map(s => s.snippet_id);
    onPlayMostLiked(ids);
  }

  async function handleMostSaved() {
    const data = await supabase("bookmarks", "?select=content_id&content_type=eq.snippet");
    const counts = {};
    if (Array.isArray(data)) {
      data.forEach(r => { counts[r.content_id] = (counts[r.content_id] || 0) + 1; });
    }
    const ids = Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([id]) => id);
    onPlayMostSaved(ids.length > 0 ? ids : []);
  }

  const CHOICE_ACTIONS = [onCourseFlow, onExploreInterests, handleMostLiked, handleMostSaved];

  return (
    <>
      <style>{globalStyles + styles}</style>
      <div className="gw-wrap">

        <PageHeader />

        {/* ── Hero ── */}
        <div className="gw-hero">

          {/* Left col: welcome + headline + subtitle + desktop features */}
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div className="gw-pill">
              <i className="ti ti-sparkles" aria-hidden="true" />
              {GATEWAY.welcomePill}
            </div>
            <h1 className="gw-headline">{GATEWAY.heroHeadline}</h1>
            <p className="gw-subtitle">{GATEWAY.heroSubtitle}</p>

            <div className="gw-features" style={{ marginTop: "auto", paddingTop: "20px" }}>
              {GATEWAY.features.map((f, i) => (
                <div className="gw-feature" key={i}>
                  <div className="gw-feature-icon" style={{ color: [SAFFRON, HERITAGE, GREEN][i] }}>
                    <i className={`ti ${f.icon}`} aria-hidden="true" />
                  </div>
                  <div className="gw-feature-body">
                    <div className="gw-feature-title">{f.title}</div>
                    <div className="gw-feature-desc">{f.desc}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right col: scrollable snippet */}
          <div>
            <div className="gw-snip-outer">
              {loading ? (
                <>
                  <div className="gw-skel gw-skel-img" />
                  <div className="gw-skel gw-skel-line gw-skel-long" />
                  <div className="gw-skel gw-skel-line gw-skel-med" />
                  <div style={{ height: 24 }} />
                </>
              ) : (
                <>
                  <div className="gw-snip-img">
                    {asset
                      ? <img src={asset.file_path} alt={asset.alt_text || ""} onError={e => { e.target.style.display = "none"; }} />
                      : <div className="gw-snip-img-placeholder"><i className="ti ti-photo" aria-hidden="true" /></div>
                    }
                  </div>
                  <div className="gw-scroll-hint">
                    <i className="ti ti-arrows-vertical" aria-hidden="true" />
                    scroll inside
                  </div>
                  <div className="gw-snip-scroll">
                    <div className="gw-snip-body">
                      <span className="gw-snip-tag">
                        <i className="ti ti-sparkles" aria-hidden="true" /> {GATEWAY.featuredTag}
                      </span>
                      <p className="gw-snip-hook">{translation?.hook || FALLBACK.snippetHook}</p>

                      {translation?.explanation && (
                        <p className="gw-snip-explanation">{translation.explanation}</p>
                      )}

                      {(translation?.key_term || translation?.life_connection || translation?.quiz_recap) && (
                        <div className="gw-snip-divider" />
                      )}

                      {translation?.key_term && (
                        <div>
                          <div className="gw-snip-section-label">Key Term</div>
                          <div className="gw-snip-key-block">
                            <div className="gw-snip-key-word">{translation.key_term}</div>
                            {translation.key_term_meaning && (
                              <div className="gw-snip-key-meaning">{translation.key_term_meaning}</div>
                            )}
                          </div>
                        </div>
                      )}

                      {translation?.life_connection && (
                        <div>
                          <div className="gw-snip-section-label">Life Connection</div>
                          <p className="gw-snip-section-text">{translation.life_connection}</p>
                        </div>
                      )}

                      {translation?.quiz_recap && (
                        <div>
                          <div className="gw-snip-section-label">Refresher Questions</div>
                          <p className="gw-snip-section-text">{translation.quiz_recap}</p>
                        </div>
                      )}

                      {translation?.source_citation && (
                        <div className="gw-snip-citation">{translation.source_citation}</div>
                      )}

                      {snippet?.difficulty_level > 0 && (
                        <div className="gw-snip-meta">
                          <span className="gw-snip-stars">{DIFFICULTY_STARS[snippet.difficulty_level] || ""}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            {!loading && snippetPool.length > 0 && (
              <button className="gw-swipe-btn" onClick={showAnother}>
                {GATEWAY.swipeMore}
              </button>
            )}
          </div>
        </div>

        {/* ── Choice cards ── */}
        <div className="gw-choices-wrap">
          <div className="gw-choices-title">{GATEWAY.exploreTitle}</div>

          <div className="gw-choices-grid">
            {GATEWAY.choices.map((c, i) => (
              <button
                key={i}
                className="gw-choice-card"
                onClick={CHOICE_ACTIONS[i]}
                style={{ "--card-accent": ACCENT_MAP[c.accentVar] || SAFFRON }}
              >
                <i className={`ti ${c.icon} gw-choice-icon`} aria-hidden="true" />
                <span className="gw-choice-title">{c.title}</span>
                <span className="gw-choice-sub">{c.sub}</span>
              </button>
            ))}
          </div>

          <button className="gw-surprise-card" onClick={() => onSurpriseMe("home")}>
            <div className="gw-surprise-left">
              <i className="ti ti-dice-3 gw-surprise-icon" aria-hidden="true" />
              <div>
                <div className="gw-surprise-title">{GATEWAY.surpriseTitle}</div>
                <div className="gw-surprise-sub">{GATEWAY.surpriseSub}</div>
              </div>
            </div>
            <div className="gw-surprise-cta">
              <i className="ti ti-arrow-right" aria-hidden="true" />
              {GATEWAY.surpriseCta}
            </div>
          </button>
        </div>

        {/* ── Feature highlights — mobile only (below surprise me) ── */}
        <div className="gw-mobile-features">
          <div className="gw-mobile-features-title">Why IndiYatra?</div>
          <div className="gw-features" style={{ display: "flex" }}>
            {GATEWAY.features.map((f, i) => (
              <div className="gw-feature" key={i}>
                <div className="gw-feature-icon" style={{ color: [SAFFRON, HERITAGE, GREEN][i] }}>
                  <i className={`ti ${f.icon}`} aria-hidden="true" />
                </div>
                <div className="gw-feature-body">
                  <div className="gw-feature-title">{f.title}</div>
                  <div className="gw-feature-desc">{f.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

      </div>
    </>
  );
}
