// src/series/SeriesJourneyPage.jsx — every quiz of the course as a coloured card: tried (green), opened but
// untried (blue), not open yet (saffron). A status line on top: quizzes done · % right · questions left to try.
import { useEffect, useState } from "react";
import { supabaseClient } from "../lib/api/client";
import { t, formatDay, formatTime } from "./strings";
import { todayDay, dayState, hasQuiz, isQuizOnly, allQuizOnly, journeyStats, journeyTone, allTried } from "./schedule";
import { SeriesFrame, SeriesStatus } from "./SeriesParts";
import useQuizStats, { averageOf } from "./useQuizStats";

function Thumb({ day, tone }) {
  const [bad, setBad] = useState(false);
  if (tone !== "locked" && day.coverImageUrl && !bad) {
    return <img className="pl-jthumb" src={day.coverImageUrl} alt="" loading="lazy" onError={() => setBad(true)} />;
  }
  return (
    <span className={`pl-jthumb pl-jthumb-${tone}`} aria-hidden="true">
      {tone === "locked" ? <i className="ti ti-lock" /> : day.day}
    </span>
  );
}

export default function SeriesJourneyPage({ settings, user, course, days, now, loading, error, onReload, onOpenDay, onOpenQuiz,
  onSignIn, staffPreview = false, canPlay = false, refreshKey = 0 }) {
  const today = todayDay(days, now);
  const total = days?.length || 0;
  const [progress, setProgress] = useState(null);
  const [pendingId, setPendingId] = useState(null);   // the card being opened (spinner)
  const [lockedDay, setLockedDay] = useState(null);   // "not open yet" popup

  const userId = user?.id || null;
  useEffect(() => {
    if (!userId || !course?.courseId) return undefined;
    let live = true;
    supabaseClient.rpc("course_quiz_progress", { p_course_id: course.courseId })
      .then(({ data, error: e }) => { if (live && !e) setProgress(data || null); });
    return () => { live = false; };
  }, [userId, course?.courseId, refreshKey]);

  const stat = useQuizStats(course?.courseId, refreshKey);
  const stats = journeyStats(days, user ? progress : null, now);
  const quizOnly = allQuizOnly(days);
  const statusParts = [
    t(settings, quizOnly ? "quizzesDone" : "daysDone", { n: stats.done, total }),
    stats.pct != null ? t(settings, "pctRight", { p: stats.pct }) : null,
    stats.untried != null && stats.untried > 0 ? t(settings, "untriedLeft", { n: stats.untried }) : null,
  ].filter(Boolean);

  async function open(d, st) {
    if (pendingId) return;
    if (navigator.vibrate) navigator.vibrate(12);
    if (st === "locked" && !staffPreview) { setLockedDay(d); return; }
    setPendingId(d.lessonId);
    try {
      if (isQuizOnly(d) || (hasQuiz(d) && (d.lessonDone || d.quizDoneAt))) {
        if (canPlay) await onOpenQuiz(d); else onSignIn?.();
      } else await onOpenDay(d);
    } finally { setPendingId(null); }
  }

  return (
    <SeriesFrame>
        <SeriesStatus loading={loading && !course} error={error && !course ? error : null} empty={!loading && !error && !course} settings={settings} onRetry={onReload} />
        {course && (
          <>
            <div className="pl-journey-head">
              <h1 className="pl-title">{course.name}</h1>
              <p className="pl-jstatus">{statusParts.map((p, i) => <span key={i}>{p}</span>)}</p>
              <div className="pl-bar green" role="img" aria-label={statusParts.join(", ")}><i style={{ width: `${total ? Math.round((stats.done / total) * 100) : 0}%` }} /></div>
            </div>
            <ol className="pl-jlist">
              {days.map((d) => {
                const st = dayState(d, today, now);
                const tone = journeyTone(d, user ? progress : null, now);
                const qs = d.quizId && st !== "locked" ? stat[d.quizId] : null;
                const avg = averageOf(qs, qs?.max);
                const everyone = [avg && t(settings, "averageScore", { avg, max: qs.max }), qs?.n > 0 && t(settings, "playedCount", { n: qs.n.toLocaleString() })]
                  .filter(Boolean).join(" · ") || null;
                const sub0 = d.quizMaxScore != null ? t(settings, "quizScore", { score: d.quizBestScore ?? 0, max: d.quizMaxScore })
                  : st === "locked" ? t(settings, "opensAt", { date: formatDay(d.releaseAt, settings), time: formatTime(d.releaseAt, settings) })
                  : st === "today" ? t(settings, "stateToday") : st === "missed" ? t(settings, "stateMissed") : null;
                const sub = [sub0, everyone].filter(Boolean).join(". ") || null;
                const busy = pendingId === d.lessonId;
                return (
                  <li key={d.lessonId}>
                    <button type="button" className={`pl-jcard tone-${tone}${busy ? " busy" : ""}`} onClick={() => open(d, st)}
                      aria-busy={busy || undefined}
                      aria-label={`${t(settings, "quizNo", { n: d.day })}: ${d.name}${sub ? ". " + sub : ""}`}>
                      <Thumb day={d} tone={tone} />
                      <span className="pl-jmain">
                        <span className="pl-jtitle"><span className="pl-jno">{d.day}.</span> {d.name}</span>
                        {sub0 && <span className="pl-jsub">{sub0}</span>}
                        {everyone && <span className="pl-jsub">{everyone}</span>}
                      </span>
                      <i className={`ti ${busy ? "ti-loader-2 pl-spin" : tone === "tried" && allTried(d, user ? progress : null) ? "ti-circle-check" : "ti-chevron-right"} pl-jgo`} aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ol>
          </>
        )}

        {lockedDay && (
          <div className="pl-modal-bg" onClick={() => setLockedDay(null)}>
            <div className="pl-modal" role="dialog" aria-modal="true" aria-labelledby="pl-locked-h" onClick={(e) => e.stopPropagation()}>
              <span className="pl-modal-ic" aria-hidden="true"><i className="ti ti-calendar-time" /></span>
              <h2 id="pl-locked-h" className="pl-title">{t(settings, "notOpenTitle")}</h2>
              <p className="pl-body">{t(settings, "notOpenBody", { n: lockedDay.day, date: formatDay(lockedDay.releaseAt, settings), time: formatTime(lockedDay.releaseAt, settings) })}</p>
              <button type="button" className="pl-btn primary block" autoFocus onClick={() => setLockedDay(null)}>{t(settings, "ok")}</button>
            </div>
          </div>
        )}
    </SeriesFrame>
  );
}
