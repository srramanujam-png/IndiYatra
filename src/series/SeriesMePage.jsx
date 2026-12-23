// src/series/SeriesMePage.jsx — the learner's own view (series): headline, the India map, the next thing it will
// unveil, four numbers (quizzes taken, questions tried, % right, leaderboard place), the leaderboard, and the
// oldest quizzes still waiting to be tried. Plants are left out (no triggers in a quiz-only course); the map shows the
// three series badges (Curiosity, Persistence, Endurance).
import { useEffect, useState } from "react";
import DashboardMap from "../components/map/DashboardMap";
import { supabaseClient } from "../lib/api/client";
import { t } from "./strings";
import { SeriesFrame } from "./SeriesParts";
import { meStats } from "./schedule";

function Stat({ label, value }) {
  return <div className="pl-stat"><span className="pl-stat-v">{value}</span><span className="pl-stat-l">{label}</span></div>;
}

export default function SeriesMePage({ settings, user, courseId, days, now, refreshKey = 0, onSignIn, onOpenQuiz, onLikes, onBookmarks, onSettings, onAdmin = null }) {
  const signedIn = !!user && !user.is_anonymous;
  const userId = user?.id || null;
  const [qp, setQp] = useState(null);
  const [board, setBoard] = useState(null);
  const [staffPlace, setStaffPlace] = useState(null);   // Creators and Admins: where they would stand, shown only to them

  useEffect(() => {
    if (!userId || !courseId) return undefined;
    let live = true;
    supabaseClient.rpc("course_quiz_progress", { p_course_id: courseId }).then(({ data }) => { if (live) setQp(data || null); });
    supabaseClient.rpc("course_quiz_leaderboard", { p_course_id: courseId, p_limit: 10 })
      .then(async ({ data, error }) => {
        if (!live) return;
        setBoard(error ? [] : data || []);
        if (error || !signedIn || (data || []).some((r) => r.is_me)) { setStaffPlace(null); return; }
        // Not on the board: the server answers only for staff (nothing for a player without a right answer yet).
        const { data: place } = await supabaseClient.rpc("course_quiz_my_staff_place", { p_course_id: courseId });
        if (live) setStaffPlace(place?.[0] || null);
      });
    return () => { live = false; };
  }, [userId, signedIn, courseId, refreshKey]);

  const s = meStats(days, userId ? qp : null, now);
  const me = (board || []).find((r) => r.is_me);
  const dash = "–";

  return (
    <SeriesFrame wide>
        <h1 className="pl-title pl-me-title">{t(settings, "meHeadline")}</h1>

        {signedIn ? (
          <div className="pl-map"><DashboardMap courseId={courseId} refreshKey={refreshKey} seenKey={user.id} compact series enduranceUpToDate={s.upToDate} /></div>
        ) : (
          <section className="pl-card">
            <p className="pl-done-h"><i className="ti ti-map-2" aria-hidden="true" /> {t(settings, "signInForMap")}</p>
            <p className="pl-body">{t(settings, "signInForMapBody")}</p>
            <button type="button" className="pl-btn primary" onClick={onSignIn}>{t(settings, "signIn")}</button>
          </section>
        )}

        {userId && (
          <div className="pl-stats">
            <Stat label={t(settings, "statQuizzesTaken")} value={`${s.taken}/${s.released}`} />
            <Stat label={t(settings, "statQuestionsTried")} value={qp ? `${s.tried}/${s.total}` : dash} />
            <Stat label={t(settings, "statRight")} value={s.pct != null ? `${s.pct}%` : dash} />
            <Stat label={t(settings, "statRank")} value={me ? `#${me.rank}` : staffPlace ? `#${staffPlace.rank}` : dash} />
          </div>
        )}

        {userId && board && (
          <section className="pl-card pl-board" aria-labelledby="pl-board-h">
            <h2 id="pl-board-h" className="pl-label">{t(settings, "leaderboard")}</h2>
            <p className="pl-meta">{t(settings, "leaderboardBody")}</p>
            {!signedIn && <p className="pl-notice">{t(settings, "leaderboardGuest")}</p>}
            {me && me.total > 0 && <p className="pl-notice">{t(settings, "leaderboardYou", { rank: me.rank, total: me.total.toLocaleString() })}</p>}
            {!me && staffPlace && <p className="pl-notice">{t(settings, "leaderboardStaff", { rank: staffPlace.rank, total: staffPlace.total.toLocaleString() })}</p>}
            {board.length === 0 ? (signedIn && <p className="pl-body">{t(settings, "leaderboardEmpty")}</p>) : (
              <ol className="pl-board-list">
                {board.map((r, i) => (
                  <li key={`${r.rank}-${r.display_name}-${i}`} className={r.is_me ? "me" : ""}>
                    <span className="pl-board-rank">{r.rank}</span>
                    <span className="pl-board-name">{r.is_me ? `${r.display_name} (${t(settings, "you")})` : r.display_name}</span>
                    <span className="pl-board-score">{t(settings, "correctN", { n: r.correct })}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        )}

        {s.untried.length > 0 && (
          <section className="pl-section" aria-labelledby="pl-untried-h">
            <h2 id="pl-untried-h" className="pl-label">{t(settings, "untriedTitle")}</h2>
            {s.untried.slice(0, 3).map((d) => (
              <button key={d.lessonId} type="button" className="pl-tile warn" onClick={() => onOpenQuiz?.(d)}>
                <i className="ti ti-help-circle" aria-hidden="true" />
                <div><b>{d.day}. {d.name}</b></div>
                <i className="ti ti-chevron-right pl-tile-go" aria-hidden="true" />
              </button>
            ))}
          </section>
        )}

        <nav className="pl-links" aria-label={t(settings, "meTitle")}>
          <button type="button" className="pl-tile" onClick={onLikes}><i className="ti ti-heart" aria-hidden="true" /><div><b>{t(settings, "likes")}</b></div><i className="ti ti-chevron-right pl-tile-go" aria-hidden="true" /></button>
          <button type="button" className="pl-tile" onClick={onBookmarks}><i className="ti ti-bookmark" aria-hidden="true" /><div><b>{t(settings, "bookmarks")}</b></div><i className="ti ti-chevron-right pl-tile-go" aria-hidden="true" /></button>
          <button type="button" className="pl-tile" onClick={onSettings}><i className="ti ti-settings" aria-hidden="true" /><div><b>{t(settings, "settings")}</b></div><i className="ti ti-chevron-right pl-tile-go" aria-hidden="true" /></button>
          {onAdmin && <button type="button" className="pl-tile" onClick={onAdmin}><i className="ti ti-chart-bar" aria-hidden="true" /><div><b>Admin · quiz results</b></div><i className="ti ti-chevron-right pl-tile-go" aria-hidden="true" /></button>}
        </nav>
    </SeriesFrame>
  );
}
