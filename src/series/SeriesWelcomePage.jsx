// src/series/SeriesWelcomePage.jsx — first visit: language first, then the course and one button.
import { t, formatDay } from "./strings";
import { isReleased, minutesFor, allQuizOnly } from "./schedule";
import { SeriesFrame, Cover, DayDot, SeriesStatus } from "./SeriesParts";

export default function SeriesWelcomePage({ settings, languages = [], onSaveSettings, course, days, now, loading, error, onReload, onStartDay, onSignIn, guestsCanPlay = false }) {
  const first = days?.[0] || null;
  const avgSnippets = days?.length ? Math.round(days.reduce((a, d) => a + (d.snippetCount || 0), 0) / days.length) : 0;
  const quizOnly = allQuizOnly(days);
  const firstOpen = first && isReleased(first, now);
  const preview = (days || []).slice(0, 3);
  const more = Math.max(0, (days?.length || 0) - preview.length);

  const pickLanguage = (l) => onSaveSettings?.({ ...settings, languageId: l.language_id, languageCode: l.language_code, languageName: l.language });

  return (
    <SeriesFrame className="pl-welcome">
        {languages.length > 1 && (
          <section aria-labelledby="pl-lang-h" className="pl-lang">
            <h2 id="pl-lang-h" className="pl-label">{t(settings, "chooseLanguage")}</h2>
            <div className="pl-chips" role="radiogroup" aria-labelledby="pl-lang-h">
              {languages.map((l) => {
                const on = settings?.languageId === l.language_id;
                return (
                  <button key={l.language_id} type="button" role="radio" aria-checked={on}
                    className={`pl-chip${on ? " on" : ""}`} onClick={() => pickLanguage(l)}>{l.language}</button>
                );
              })}
            </div>
          </section>
        )}

        <SeriesStatus loading={loading && !course} error={error && !course ? error : null} empty={!loading && !error && !course} settings={settings} onRetry={onReload} />

        {course && (
          <>
            <Cover url={course.coverImageUrl} label={course.name} className="pl-hero" />
            <h1 className="pl-title">{course.name}</h1>
            {course.description && <p className="pl-body">{course.description}</p>}
            <p className="pl-meta">{quizOnly ? t(settings, "courseFactsQuiz", { days: days.length }) : t(settings, "courseFacts", { days: days.length, snippets: avgSnippets, minutes: minutesFor(avgSnippets) })}</p>

            {first && (firstOpen ? (
              <button type="button" className="pl-btn primary block" onClick={() => onStartDay(first)}>{t(settings, "startDay", { n: 1 })}</button>
            ) : (
              <p className="pl-notice">{t(settings, "courseStartsOn", { date: formatDay(first.releaseAt, settings) })}</p>
            ))}
            {firstOpen && (!quizOnly || guestsCanPlay) && <p className="pl-meta center">{t(settings, "noSignupNeeded")}</p>}
            <button type="button" className="pl-btn ghost block" onClick={onSignIn}>{t(settings, "haveAccount")}</button>

            {preview.length > 0 && (
              <section aria-labelledby="pl-learn-h" className="pl-section">
                <h2 id="pl-learn-h" className="pl-label">{t(settings, "whatYoullLearn")}</h2>
                <ol className="pl-list">
                  {preview.map((d) => {
                    const open = isReleased(d, now);
                    return (
                      <li key={d.lessonId} className="pl-row static">
                        <DayDot state={open ? "today" : "locked"} day={d.day} size={30} />
                        <span className="pl-row-main"><span className="pl-row-title">{d.name}</span></span>
                        <span className="pl-row-side">{open ? t(settings, "open") : formatDay(d.releaseAt, settings)}</span>
                      </li>
                    );
                  })}
                </ol>
                {more > 0 && <p className="pl-meta">{t(settings, "moreDays", { n: more })}</p>}
              </section>
            )}
          </>
        )}
    </SeriesFrame>
  );
}
