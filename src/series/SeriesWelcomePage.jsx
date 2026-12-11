// src/series/SeriesWelcomePage.jsx — the intro: four swipeable screens, shown once to first-time visitors
// and replayable from About ("How it works"). Swiping is the browser's own scroll snapping.
import { useCallback, useRef, useState } from "react";
import { globalStyles } from "../styles/global";
import { logoUrl } from "../lib/supabase";
import { t, formatDay } from "./strings";
import { isReleased } from "./schedule";
import { WELCOME_PICTURE_URL } from "./config";
import IntroDemo from "./IntroDemo";
import IntroTour from "./IntroTour";
import "./welcome.css";

const SCREENS = 4;

export default function SeriesWelcomePage({ settings, user, languages = [], onSaveSettings, days, now, onStart, onSignIn, guestsCanPlay = false, whatsappUrl = "" }) {
  const trackRef = useRef(null);
  const [at, setAt] = useState(0);
  const [played, setPlayed] = useState({});     // screens whose animation has run through once
  const demoPlayed = useCallback(() => setPlayed((p) => ({ ...p, 1: true })), []);
  const tourPlayed = useCallback(() => setPlayed((p) => ({ ...p, 2: true })), []);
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
      <div className="ob-top">
        <img className="ob-logo" src={logoUrl} alt="IndiYatra" />
        <button type="button" className="ob-skip" onClick={onStart}>{t(settings, "obSkip")}</button>
      </div>

      <div className="ob-track" ref={trackRef} onScroll={onScroll}>
        <section {...slide(0, "ob-cover")}>
          <div className="ob-cover-pic">
            <img src={WELCOME_PICTURE_URL} alt={t(settings, "obPictureAlt")} onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />
          </div>
          <div className="ob-cover-text">
            <h1>{t(settings, "obSeriesTitle", { n: total })}</h1>
            <p>{t(settings, "obSeriesBody", { n: total })}</p>
            <ul className="ob-points">
              {["obPoint1", "obPoint2", "obPoint3"].map((key) => (
                <li key={key}><span className="ti ti-check" aria-hidden="true" />{t(settings, key)}</li>
              ))}
            </ul>
          </div>
        </section>

        <section {...slide(1, "")}>
          <div className="ob-body">
            <h2>{t(settings, "obQuizTitle")}</h2>
            <IntroDemo key={at === 1 ? "playing" : "waiting"} settings={settings} active={at === 1} onDone={demoPlayed} />
            <ol className="ob-steps">
              <li>{t(settings, "obQuizStep1")}</li>
              <li>{t(settings, "obQuizStep2")}</li>
              <li>{t(settings, "obQuizStep3")}</li>
            </ol>
          </div>
        </section>

        <section {...slide(2, "")}>
          <div className="ob-body ob-fill">
            <h2>{t(settings, "obDailyTitle")}</h2>
            <IntroTour key={at === 2 ? "playing" : "waiting"} settings={settings} active={at === 2} load={at >= 1} onDone={tourPlayed} />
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
            {whatsappUrl && (
              <div className="ob-whatsapp">
                <a className="pl-btn block ob-wa" href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                  <span className="ti ti-brand-whatsapp" aria-hidden="true" />
                  {t(settings, whatsappUrl.includes("/channel/") ? "obWhatsappChannel" : "obWhatsappGroup")}
                </a>
                <p className="pl-meta center">{t(settings, "obReminders")}</p>
              </div>
            )}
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
        <button type="button" className={`pl-btn primary ob-next${played[at] ? " lit" : ""}`} onClick={() => goTo(at + 1)} style={{ visibility: at < SCREENS - 1 ? "visible" : "hidden" }}>{t(settings, "obNext")}</button>
      </div>
    </div>
  );
}
