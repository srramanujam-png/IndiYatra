// src/pilot/PilotJourneyPage.jsx — the course page: one flat list of days (done / today / catch up / opens on …).
import { t, formatDay } from "./strings";
import { todayDay, dayState, doneCount, hasQuiz, isQuizOnly } from "./schedule";
import { PilotFrame, DayDot, PilotStatus } from "./PilotParts";

export default function PilotJourneyPage({ settings, user, course, days, now, loading, error, onReload, onOpenDay, onOpenQuiz, onLocked, onSignIn, staffPreview = false }) {
  const today = todayDay(days, now);
  const total = days?.length || 0;
  const done = doneCount(days);
  const signedIn = !!user && !user.is_anonymous;

  return (
    <PilotFrame>
        <PilotStatus loading={loading && !course} error={error && !course ? error : null} empty={!loading && !error && !course} settings={settings} onRetry={onReload} />
        {course && (
          <>
            <div className="pl-journey-head">
              <h1 className="pl-title">{course.name}</h1>
              <p className="pl-meta">{t(settings, "daysDone", { n: done, total })}</p>
              <div className="pl-bar green" role="img" aria-label={t(settings, "daysDone", { n: done, total })}><i style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} /></div>
            </div>
            <ol className="pl-list journey">
              {days.map((d) => {
                const st = dayState(d, today, now);
                const preview = st === "locked" && staffPreview;          // staff may open a day before it opens
                const sub = st === "locked" && !(preview && d.quizMaxScore != null) ? t(settings, "stateLocked", { date: formatDay(d.releaseAt, settings) })
                  : d.quizMaxScore != null ? t(settings, "quizScore", { score: d.quizBestScore ?? 0, max: d.quizMaxScore })
                  : isQuizOnly(d) ? t(settings, "quizOnlyDay") : t(settings, "snippetsCount", { n: d.snippetCount });
                const showQuiz = st !== "locked" && hasQuiz(d) && signedIn && !isQuizOnly(d) && (d.lessonDone || d.quizDoneAt);
                // the green tick already says "done"; the label is kept only when there's room (no Quiz button)
                const badge = st === "done" ? (showQuiz ? null : t(settings, "stateDone")) : preview ? t(settings, "statePreview") : st === "today" ? t(settings, "stateToday") : st === "missed" ? t(settings, "stateMissed") : null;
                return (
                  <li key={d.lessonId} className={`pl-row-wrap st-${st}`}>
                    <button type="button" className="pl-row" aria-disabled={st === "locked" && !preview}
                      onClick={() => (st === "locked" && !preview ? onLocked?.(d) : isQuizOnly(d) ? (signedIn ? onOpenQuiz(d) : onSignIn?.()) : onOpenDay(d))}
                      aria-label={`${t(settings, "dayOf", { n: d.day, total })}: ${d.name}. ${st === "done" ? t(settings, "stateDone") + ". " : ""}${badge && st !== "done" ? badge : sub}`}>
                      <DayDot state={st} day={d.day} />
                      <span className="pl-row-main">
                        <span className="pl-row-title">{d.name}</span>
                        <span className="pl-row-sub">{sub}</span>
                      </span>
                      {badge && <span className={`pl-tag tag-${preview ? "preview" : st}`}>{badge}</span>}
                    </button>
                    {showQuiz && (
                      <button type="button" className="pl-quiz-chip" onClick={() => onOpenQuiz(d)} aria-label={`${t(settings, "quiz")}: ${d.name}`}>
                        <i className="ti ti-help-circle" aria-hidden="true" /> {t(settings, "quiz")}
                      </button>
                    )}
                  </li>
                );
              })}
            </ol>
          </>
        )}
    </PilotFrame>
  );
}
