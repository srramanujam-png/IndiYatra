import { useRecommendations } from "../hooks/useRecommendations";
import styles from "./RecommendationsRail.css?raw";

// ── Styles (injected inline — matches IndiYatra design system pattern) ─────────

// ── Thumb colour palettes (cycles by lesson index) ─────────────────────────────
const THUMB_PALETTES = [
  { bg: "#EEF5FF", icon: "🏛️" },
  { bg: "#FFF3E8", icon: "🪔" },
  { bg: "#E8F8F0", icon: "🌿" },
  { bg: "#F3EEFF", icon: "🎨" },
  { bg: "#FFF8E1", icon: "🏺" },
  { bg: "#E8F4FD", icon: "🌊" },
  { bg: "#FFF0F0", icon: "🎭" },
  { bg: "#F0FFF4", icon: "🌸" },
];

// ── Component ──────────────────────────────────────────────────────────────────
/**
 * RecommendationsRail — "Pick up where your interests left off" section.
 *
 * Props:
 *   userId     — auth user id (null = not logged in, rail hidden)
 *   onOpenLesson(lesson_id, lesson_name) — called when user taps a card
 *   limit      — max cards to show (default 8)
 */
export default function RecommendationsRail({ userId, onOpenLesson, limit = 8 }) {
  const { recommendations, loading, error } = useRecommendations({ userId, limit });

  // Don't render for anonymous/logged-out users
  if (!userId) return null;

  // Collect unique interest tags to display at the bottom
  const interestTags = [
    ...new Set(
      recommendations
        .filter(r => r.tag_overlap > 0)
        .flatMap(r => r.tag_names || [])
        .slice(0, 10)
    ),
  ].slice(0, 5);

  const hasData = !loading && recommendations.length > 0;
  const isEmpty = !loading && !error && recommendations.length === 0;

  return (
    <>
      <style>{styles}</style>

      <div className="rec-rail">
        <div className="rec-rail-head">
          <div className="rec-rail-title">
            ✦ Pick up where your interests left off
          </div>
          {hasData && (
            <div className="rec-rail-meta">
              {recommendations.length} lessons
            </div>
          )}
        </div>

        {/* Loading skeleton */}
        {loading && (
          <div className="rec-skel-row">
            {[1, 2, 3, 4].map(i => (
              <div key={i} className="rec-skel-card" />
            ))}
          </div>
        )}

        {/* Error — silently hide (rail just won't appear) */}
        {error && !loading && null}

        {/* Empty — user has no history yet */}
        {isEmpty && (
          <p className="rec-empty">
            Complete a few lessons and we'll personalise this for you.
          </p>
        )}

        {/* Cards carousel */}
        {hasData && (
          <>
            <div className="rec-carousel">
              {recommendations.map((rec, idx) => {
                const palette = THUMB_PALETTES[idx % THUMB_PALETTES.length];
                const isPopular = rec.total_completions > 10;

                return (
                  <div
                    key={rec.lesson_id}
                    className="rec-card unified-grid-card"
                    onClick={() => onOpenLesson?.(rec.lesson_id, rec.lesson_name)}
                    title={rec.lesson_name}
                  >
                    <div className="rec-thumb" style={{ background: palette.bg }}>
                      <span>{palette.icon}</span>
                      {rec.theme_title && (
                        <div className="rec-thumb-tag">{rec.theme_title}</div>
                      )}
                      {isPopular && (
                        <div className="rec-thumb-popular">Popular</div>
                      )}
                    </div>

                    <div className="rec-body">
                      <div className="rec-lesson-name">{rec.lesson_name}</div>
                      <div className="rec-meta-row">
                        {rec.course_name && (
                          <span className="rec-chip rec-chip-heritage">
                            {rec.course_name.length > 12
                              ? rec.course_name.slice(0, 12) + "…"
                              : rec.course_name}
                          </span>
                        )}
                        {rec.tag_overlap > 0 && (
                          <span className="rec-chip rec-chip-saffron">
                            {rec.tag_overlap} match{rec.tag_overlap !== 1 ? "es" : ""}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Interest tags row — shows what drove these recommendations */}
            {interestTags.length > 0 && (
              <div className="rec-interests">
                <span className="rec-interest-label">Based on your interest in</span>
                {interestTags.map(tag => (
                  <span key={tag} className="rec-interest-tag">{tag}</span>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
