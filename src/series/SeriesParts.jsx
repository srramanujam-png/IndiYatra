// src/series/SeriesParts.jsx — small pieces shared by the series screens.
import PageHeader from "../components/PageHeader";
import { globalStyles } from "../styles/global";
import { t, countdownText } from "./strings";
import { DEFAULT_COVER_URL } from "./config";

/** Page frame every series screen uses: the shared global styles (each page injects them), header, main column. */
export function SeriesFrame({ wide = false, className = "", children }) {
  return (
    <div className="pl-page">
      <style>{globalStyles}</style>
      <PageHeader />
      <main className={`pl-main${wide ? " wide" : ""}${className ? " " + className : ""}`}>{children}</main>
    </div>
  );
}

export function DayDot({ state, day, size = 36 }) {
  const icon = state === "done" ? "ti-check" : state === "locked" ? "ti-lock" : null;
  return (
    <span className={`pl-dot pl-dot-${state}`} style={{ width: size, height: size }} aria-hidden="true">
      {icon ? <i className={`ti ${icon}`} /> : day}
    </span>
  );
}

export function Countdown({ targetIso, now, settings }) {
  return <>{countdownText(targetIso, now, settings)}</>;
}

export function Cover({ url, label, className = "" }) {
  const src = url || DEFAULT_COVER_URL;
  return (
    <div className={`pl-cover${url ? "" : " art"} ${className}`} role="img" aria-label={label}
      style={{ backgroundImage: `url("${String(src).replace(/"/g, "%22")}")` }}>
      {!url && <span className="pl-cover-credit" aria-hidden="true">Painting: MTV Acharya</span>}
    </div>
  );
}

export function SeriesStatus({ loading, error, empty, settings, onRetry }) {
  if (loading) return <div className="pl-status" aria-busy="true"><span className="skel pl-skel" /><span className="skel pl-skel short" /></div>;
  if (error) return (
    <div className="pl-status" role="alert">
      <p>{t(settings, "couldNotLoad")}</p>
      <p className="pl-meta">{t(settings, "couldNotLoadHelp")}</p>
      {/* no answer at all: reload the page, because a stuck sign-in check would hold up a plain retry too */}
      {onRetry && <button type="button" className="pl-btn ghost" onClick={error.slow ? () => window.location.reload() : onRetry}>{t(settings, "retry")}</button>}
    </div>
  );
  if (empty) return <div className="pl-status"><p>{t(settings, "noCourse")}</p></div>;
  return null;
}
