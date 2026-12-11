// src/series/SeriesWelcomePage.jsx — the intro: four swipeable screens, shown once to first-time visitors
// and replayable from About ("How it works"). Swiping is the browser's own scroll snapping.
import { useRef, useState } from "react";
import { globalStyles } from "../styles/global";
import { t, formatDay } from "./strings";
import { isReleased } from "./schedule";
import { WELCOME_PICTURE_URL } from "./config";
import "./welcome.css";

const SCREENS = 4;

export default function SeriesWelcomePage({ settings, user, languages = [], onSaveSettings, days, now, onStart, onSignIn, guestsCanPlay = false }) {
  const trackRef = useRef(null);
  const [at, setAt] = useState(0);
  const total = days?.length || 18;
  const first = days?.[0] || null;
  const signedIn = !!user && !user.is_anonymous;

  const goTo = (i) => {
    const el = trackRef.current;
    if (!el) return;
    const smooth = !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: Math.max(0, Math.min(SCREENS - 1, i)) * el.clientWidth, behavior: smooth ? "smooth" : "auto" });
  };
  const onScroll = (e) => {
    const el = e.currentTarget;
    if (el.clientWidth) setAt(Math.round(el.scrollLeft / el.clientWidth));
  };
  const onKeyDown = (e) => {
    if (e.key === "ArrowRight") { e.preventDefault(); goTo(at + 1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); goTo(at - 1); }
  };
  const pickLanguage = (l) => onSaveSettings?.({ ...settings, languageId: l.language_id, languageCode: l.language_code, languageName: l.language });

  // Screens off to the side are inert, so the Tab key and screen readers only see the one on show.
  const slide = (i, className) => ({
    className: `ob-slide ${className}`, inert: at !== i,
    "aria-roledescription": "slide", "aria-label": t(settings, "obScreenOf", { i: i + 1, n: SCREENS }),
  });

  return (
    <div className="ob" onKeyDown={onKeyDown}>
      <style>{globalStyles}</style>
      <button type="button" className={`ob-skip${at === 0 ? " on-picture" : ""}`} onClick={onStart}>{t(settings, "obSkip")}</button>

      <div className="ob-track" ref={trackRef} onScroll={onScroll}>
        <section {...slide(0, "ob-cover")}>
          <div className="ob-cover-pic" style={{ "--ob-picture": `url("${WELCOME_PICTURE_URL}")` }}>
            <img src={WELCOME_PICTURE_URL} alt={t(settings, "obPictureAlt")} onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />
          </div>
          <div className="ob-cover-text">
            <h1>{t(settings, "obSeriesTitle", { n: total })}</h1>
            <p>{t(settings, "obSeriesBody", { n: total })}</p>
          </div>
        </section>

        <section {...slide(1, "")}>
          <div className="ob-body">
            <div className="ob-demo" aria-hidden="true">
              <div className="ob-demo-q"><i /><i className="short" /></div>
              <div className="ob-demo-opt"><b>A</b><i /></div>
              <div className="ob-demo-opt right"><b><span className="ti ti-check" /></b><i /></div>
              <div className="ob-demo-opt"><b>C</b><i /></div>
              <div className="ob-demo-note"><i /><i /><i className="short" /></div>
              <span className="ob-demo-swipe"><span className="ti ti-hand-finger" /><span className="ti ti-arrow-narrow-left" /></span>
            </div>
            <h2>{t(settings, "obQuizTitle")}</h2>
            <ol className="ob-steps">
              <li>{t(settings, "obQuizStep1")}</li>
              <li>{t(settings, "obQuizStep2")}</li>
              <li>{t(settings, "obQuizStep3")}</li>
            </ol>
          </div>
        </section>

        <section {...slide(2, "")}>
          <div className="ob-body">
            <h2>{t(settings, "obDailyTitle")}</h2>
            <ul className="ob-places">
              {[["ti-sun", "tabToday", "obToday"], ["ti-route", "tabJourney", "obJourney"], ["ti-map-2", "tabMe", "obMe"]].map(([icon, name, body]) => (
                <li key={name}>
                  <span className={`ti ${icon}`} aria-hidden="true" />
                  <div><b>{t(settings, name)}</b><span>{t(settings, body)}</span></div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section {...slide(3, "")}>
          <div className="ob-body">
            <h2>{t(settings, "obStartTitle")}</h2>
            {languages.length > 1 && (
              <div className="ob-lang">
                <p id="ob-lang-h" className="pl-label">{t(settings, "chooseLanguage")}</p>
                <div className="pl-chips" role="radiogroup" aria-labelledby="ob-lang-h">
                  {languages.map((l) => {
                    const on = settings?.languageId === l.language_id;
                    return (
                      <button key={l.language_id} type="button" role="radio" aria-checked={on}
                        className={`pl-chip${on ? " on" : ""}`} onClick={() => pickLanguage(l)}>{l.language}</button>
                    );
                  })}
                </div>
              </div>
            )}
            {!signedIn && <p className="ob-lead">{t(settings, "obSignInWhy")}</p>}
            {first && !isReleased(first, now) && <p className="pl-notice">{t(settings, "obFirstOpens", { date: formatDay(first.releaseAt, settings) })}</p>}
            <button type="button" className="pl-btn primary block" onClick={onStart}>
              {t(settings, signedIn ? "obGoToday" : guestsCanPlay ? "obPlayGuest" : "obLookAround")}
            </button>
            {!signedIn && <button type="button" className="pl-btn ghost block" onClick={onSignIn}>{t(settings, "signIn")}</button>}
          </div>
        </section>
      </div>

      <div className="ob-nav">
        <button type="button" className="ob-back" onClick={() => goTo(at - 1)} style={{ visibility: at > 0 ? "visible" : "hidden" }}>{t(settings, "obBack")}</button>
        <div className="ob-dots">
          {Array.from({ length: SCREENS }, (_, i) => (
            <button key={i} type="button" className={at === i ? "on" : ""} aria-current={at === i ? "step" : undefined}
              aria-label={t(settings, "obScreenOf", { i: i + 1, n: SCREENS })} onClick={() => goTo(i)} />
          ))}
        </div>
        <button type="button" className="pl-btn primary ob-next" onClick={() => goTo(at + 1)} style={{ visibility: at < SCREENS - 1 ? "visible" : "hidden" }}>{t(settings, "obNext")}</button>
      </div>
    </div>
  );
}
