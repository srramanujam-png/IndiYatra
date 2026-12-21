// src/series/SeriesTodayPage.jsx — returning learners land here: today's lesson, today's quiz,
// days to catch up, and when the next day opens.
import { t, formatDay, countdownText } from "./strings";
import { todayDay, todayStep, nextLockedDay, missedDays, streak, doneCount, isDone, hasQuiz, isQuizOnly } from "./schedule";
import PromoCard from "./PromoCard";
import { SeriesFrame, Cover, Countdown, SeriesStatus } from "./SeriesParts";
import useQuizPlayCounts from "./useQuizPlayCounts";

export default function SeriesTodayPage({ settings, user, course, days, now, loading, error, onReload, mapPercent = null,
  canPlay = false, isGuest = false, guestNudge = "", openingDayId = null,
  onOpenDay, onOpenQuiz, onSignIn, onGoMe, onGoJourney }) {
  const today = todayDay(days, now);
  const next = nextLockedDay(days, now);
  const isNew = doneCount(days) === 0;     // nothing done yet: show the promo video, and offer Day 1
  // A first-timer who arrives after Day 1 opened gets a "Start with Day 1" card above today's quiz,
  // so they can begin at the start of the story instead of only seeing the latest day.
  const day1 = isNew && today && today.day > 1 ? days[0] : null;
  const missed = missedDays(days, now).filter((d) => d !== day1).slice().reverse();   // most recent missed day first, under today's
  const s = streak(days, now);
  const step = todayStep(today);
  const quizOnly = !!today && isQuizOnly(today);
  const signedIn = !!user && !user.is_anonymous;
  const total = days?.length || 0;
  const allDone = total > 0 && doneCount(days) === total;
  const snippetPos = today && Number.isInteger(today.snippetIndex) ? Math.min(today.snippetIndex + 1, today.snippetCount || 1) : 0;
  const plays = useQuizPlayCounts(course?.courseId);
  const todayPlays = today?.quizId ? plays[today.quizId] || 0 : 0;
  const readFrac = today?.snippetCount ? (step === "start" ? 0 : step === "continue" ? snippetPos / today.snippetCount : 1) : 0;

  // finished today's quiz: it can be taken again from here (the same retake as on the score screen and in Journey)
  const retakeButton = today && hasQuiz(today) && isDone(today) && canPlay ? (
    <button type="button" className="pl-btn ghost block" onClick={() => onOpenQuiz(today)}
      disabled={!!openingDayId} aria-busy={openingDayId === today.lessonId || undefined}>
      {openingDayId === today.lessonId
        ? <><i className="ti ti-loader-2 pl-spin" aria-hidden="true" /> {t(settings, "opening")}</>
        : <><i className="ti ti-refresh" aria-hidden="true" /> {t(settings, "retakeQuiz")}</>}
    </button>
  ) : null;

  return (
    <SeriesFrame>
        <SeriesStatus loading={loading && !course} error={error && !course ? error : null} empty={!loading && !error && !course} settings={settings} onRetry={onReload} />

        {course && isNew && !today && <PromoCard settings={settings} total={total} />}

        {course && !today && days[0] && (
          <section className="pl-card">
            <h1 className="pl-title">{course.name}</h1>
            <Cover url={course.coverImageUrl} label={course.name} />
            <p className="pl-notice">{t(settings, "courseStartsOn", { date: formatDay(days[0].releaseAt, settings) })}</p>
            <p className="pl-meta"><i className="ti ti-clock" aria-hidden="true" /> <Countdown targetIso={days[0].releaseAt} now={now} settings={settings} /></p>
          </section>
        )}

        {course && today && (
          <>
            <div className="pl-topline">
              <span className="pl-daypill">{t(settings, "dayOf", { n: today.day, total })}</span>
              {s > 0 && <span className="pl-streak"><i className="ti ti-flame" aria-hidden="true" /> {t(settings, "streakDays", { n: s })}</span>}
            </div>

            {allDone ? (
              <section className="pl-card celebrate">
                <h1 className="pl-title">{t(settings, "courseComplete")}</h1>
                <p className="pl-body">{t(settings, "courseCompleteBody", { n: total })}</p>
                {signedIn && <button type="button" className="pl-btn primary block" onClick={onGoMe}>{t(settings, "seeMyMap")}</button>}
                {retakeButton}
              </section>
            ) : (
              <section className="pl-card" aria-labelledby="pl-today-h">
                <h1 id="pl-today-h" className="pl-title">{today.name}</h1>
                <Cover url={today.coverImageUrl} label={today.name} />
                {today.description && <p className="pl-body clamp">{today.description}</p>}
                {hasQuiz(today) && todayPlays > 0 && <p className="pl-meta"><i className="ti ti-users" aria-hidden="true" /> {t(settings, "playedCount", { n: todayPlays.toLocaleString() })}</p>}
                {step !== "done" && !quizOnly && (
                  <>
                    <div className="pl-bar" role="img" aria-label={t(settings, "snippetOf", { i: snippetPos, n: today.snippetCount })}><i style={{ width: `${Math.round(readFrac * 100)}%` }} /></div>
                    <p className="pl-meta">{step === "start" ? t(settings, "snippetsCount", { n: today.snippetCount }) : step === "continue" ? t(settings, "snippetOf", { i: snippetPos, n: today.snippetCount }) : t(settings, "snippetOf", { i: today.snippetCount, n: today.snippetCount })}</p>
                  </>
                )}
                {step === "start" && <button type="button" className="pl-btn primary block" onClick={() => onOpenDay(today)}>{t(settings, "startReading")}</button>}
                {step === "continue" && <button type="button" className="pl-btn primary block" onClick={() => onOpenDay(today)}>{t(settings, "continueReading")}</button>}
                {step === "quiz" && (canPlay
                  ? <button type="button" className="pl-btn primary block" onClick={() => onOpenQuiz(today)}
                      disabled={!!openingDayId} aria-busy={openingDayId === today.lessonId || undefined}>
                      {openingDayId === today.lessonId
                        ? <><i className="ti ti-loader-2 pl-spin" aria-hidden="true" /> {t(settings, "opening")}</>
                        : t(settings, "takeQuiz")}
                    </button>
                  : <button type="button" className="pl-btn primary block" onClick={onSignIn}>{t(settings, "signInToKeep")}</button>)}
                {step === "done" && (
                  <div className="pl-done">
                    <p className="pl-done-h"><i className="ti ti-circle-check" aria-hidden="true" /> {t(settings, "doneForToday")}</p>
                    {today.quizMaxScore != null && <p className="pl-meta">{t(settings, "quizDone", { score: today.quizBestScore ?? 0, max: today.quizMaxScore })}</p>}
                    {(!quizOnly || next) && <p className="pl-body">{t(settings, quizOnly ? "doneForTodayQuiz" : "doneForTodayBody")}</p>}
                    {retakeButton}
                    {!quizOnly && <button type="button" className="pl-btn ghost" onClick={() => onOpenDay(today, { fromStart: true })}>{t(settings, "readAgain")}</button>}
                  </div>
                )}
              </section>
            )}

            {day1 && (
              <section className="pl-card pl-day1" aria-labelledby="pl-day1-h">
                <h2 id="pl-day1-h" className="pl-day1-h"><i className="ti ti-flag" aria-hidden="true" /> {t(settings, "newHere")}</h2>
                <p className="pl-meta">{t(settings, "newHereBody", { name: day1.name })}</p>
                <button type="button" className="pl-btn ghost block" disabled={!!openingDayId} aria-busy={openingDayId === day1.lessonId || undefined}
                  onClick={() => (isQuizOnly(day1) ? (canPlay ? onOpenQuiz(day1) : onSignIn()) : onOpenDay(day1))}>
                  {openingDayId === day1.lessonId
                    ? <><i className="ti ti-loader-2 pl-spin" aria-hidden="true" /> {t(settings, "opening")}</>
                    : t(settings, "startDay1")}
                </button>
              </section>
            )}

            {isNew && <PromoCard settings={settings} total={total} />}

            {hasQuiz(today) && (step === "start" || step === "continue") && (
              <div className="pl-tile muted">
                <i className="ti ti-help-circle" aria-hidden="true" />
                <div><b>{t(settings, "takeQuiz")}</b><span>{t(settings, "quizAfterLesson")}</span></div>
              </div>
            )}

            {missed.slice(0, 3).map((d) => (
              <button key={d.lessonId} type="button" className="pl-tile warn" onClick={() => (isQuizOnly(d) ? (canPlay ? onOpenQuiz(d) : onSignIn()) : d.lessonDone && hasQuiz(d) && canPlay ? onOpenQuiz(d) : onOpenDay(d))}>
                <i className="ti ti-history" aria-hidden="true" />
                <div><b>{t(settings, "catchUp")}: {t(settings, "dayOf", { n: d.day, total })}</b><span>{d.name}</span><span>{t(settings, "catchUpBody")}</span></div>
                <i className="ti ti-chevron-right pl-tile-go" aria-hidden="true" />
              </button>
            ))}

            {missed.length > 3 && (
              <button type="button" className="pl-btn ghost block" onClick={onGoJourney}>{t(settings, "seeAllDays", { n: missed.length })}</button>
            )}

            {!signedIn && today.lessonDone && step !== "quiz" && (
              <div className="pl-tile">
                <i className="ti ti-user-circle" aria-hidden="true" />
                <div><b>{t(settings, "signInToKeep")}</b></div>
                <button type="button" className="pl-btn small" onClick={onSignIn}>{t(settings, "signIn")}</button>
              </div>
            )}

            {isGuest && guestNudge && doneCount(days) > 0 && (
              <div className="pl-tile">
                <i className="ti ti-user-circle" aria-hidden="true" />
                <div><b>{guestNudge}</b></div>
                <button type="button" className="pl-btn small" onClick={onSignIn}>{t(settings, "signIn")}</button>
              </div>
            )}

            {signedIn && mapPercent != null && (
              <button type="button" className="pl-tile" onClick={onGoMe}>
                <i className="ti ti-map-2" aria-hidden="true" />
                <div><b>{t(settings, "yourMap")}</b><span>{t(settings, "mapPercent", { p: mapPercent })}</span></div>
                <i className="ti ti-chevron-right pl-tile-go" aria-hidden="true" />
              </button>
            )}

            <section className="pl-section" aria-labelledby="pl-next-h">
              <h2 id="pl-next-h" className="pl-label">{t(settings, "tomorrow")}</h2>
              {next ? (
                <div className="pl-row static">
                  <span className="pl-dot pl-dot-locked" aria-hidden="true"><i className="ti ti-lock" /></span>
                  <span className="pl-row-main">
                    <span className="pl-row-title">{t(settings, "unlocksIn", { n: next.day, time: countdownText(next.releaseAt, now, settings) })}</span>
                    <span className="pl-row-sub">{formatDay(next.releaseAt, settings)}</span>
                  </span>
                </div>
              ) : <p className="pl-meta">{t(settings, "lastDayDone")}</p>}
            </section>
          </>
        )}
    </SeriesFrame>
  );
}
