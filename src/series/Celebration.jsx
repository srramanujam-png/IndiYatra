// src/series/Celebration.jsx — the moment after a series quiz is finished, before the score screen.
//   kind "finish": the teaching sketch (Krishna teaching Arjuna) and Gita 2.47.
//   kind "rank":   the person moved up the leaderboard (or joined it): the charge sketch, their new place
//                  in a gold medallion, and Gita 18.78. Place 1 gets its own heading.
// The sketch draws itself in, a gold wash spreads, then the card slides up (about 2.5 s). Tapping the
// picture shows everything at once; Skip goes straight to the score screen. All wording is in strings.js.
import { useEffect, useState } from "react";
import { t } from "./strings";
import "./celebration.css";

const FONT_ID = "iy-deva-font";
function useDevanagariFont() {
  useEffect(() => {
    if (document.getElementById(FONT_ID)) return;
    const l = document.createElement("link");
    l.id = FONT_ID; l.rel = "stylesheet";
    l.href = "https://fonts.googleapis.com/css2?family=Tiro+Devanagari+Sanskrit:ital@0;1&display=swap";
    document.head.appendChild(l);
  }, []);
}

export default function Celebration({ settings, decision, quizTitle, correct, total, onContinue, onLeaderboard, onSignIn, nextLabel = "", onNext, nextBusy = false, onShare }) {
  useDevanagariFont();
  const [done, setDone] = useState(() => {
    try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
  });
  useEffect(() => { if (navigator.vibrate && decision?.kind === "rank") navigator.vibrate([20, 60, 20]); }, [decision?.kind]);

  const ready = !!decision;
  const isRank = decision?.kind === "rank";
  const more = !!nextLabel && !!onNext;               // another quiz is waiting
  const askGuest = !!decision?.guest && !!onSignIn;   // a guest: signing in is the main button (Gopal, 25 Dec)
  const rank = decision?.rank;
  const v = isRank ? "Board" : "Finish";
  const devaLines = t(settings, `verse${v}Deva`).split("\n");

  const heading = !isRank ? null
    : rank === 1 ? t(settings, "celebrateTop", { course: decision.course || "" })
    : decision.first ? t(settings, "celebrateJoined", { rank })
    : t(settings, "celebrateMovedUp", { rank });

  return (
    <div className={"cel-wrap" + (done ? " cel-done" : "") + (isRank ? " cel-rank" : "")} role="dialog" aria-modal="true" aria-label={heading || t(settings, "celebrateQuizDone", { title: quizTitle || "" })}>
      <div className="cel-box">
        <div className="cel-scene" onClick={() => setDone(true)}>
          <div className="cel-wash" />
          {ready && isRank && <div className="cel-rays" />}
          {ready && <div className="cel-glow" />}
          {ready && (
            <img className={"cel-img " + (isRank ? "charge" : "teach")} src={isRank ? "/celebrate/charge.webp" : "/celebrate/teaching.webp"} alt="" />
          )}
          {ready && isRank && rank != null && <div className={"cel-medal" + (rank === 1 ? " top" : "")} aria-hidden="true">#{rank}</div>}
        </div>
        <button type="button" className="cel-skip" onClick={onContinue}>{t(settings, "celebrateSkip")}</button>

        {ready && (
          <div className={"cel-card" + (askGuest || more ? " cel-more" : "")}>
            <p className="cel-eyebrow">{isRank ? t(settings, "celebrateBoardEyebrow") : t(settings, "celebrateQuizDone", { title: quizTitle || "" })}</p>
            {heading && <h2 className="cel-title">{heading}</h2>}
            <div className="cel-score">
              <span>{t(settings, "celebrateScored")} <b>{correct} / {total}</b></span>
              {onShare && <button type="button" className="cel-share" onClick={onShare}><i className="ti ti-share" aria-hidden="true" />{t(settings, "celebrateShare")}</button>}
            </div>
            {askGuest && <p className="cel-note">{t(settings, "celebrateGuestNote")}</p>}
            <div className="cel-verse">
              <p className="cel-deva" lang="sa">{devaLines.map((l, i) => <span key={i}>{l}{i < devaLines.length - 1 && <br />}</span>)}</p>
              <p className="cel-iast">{t(settings, `verse${v}Iast`)}</p>
              <p className="cel-mean">{t(settings, `verse${v}Meaning`)}</p>
              <p className="cel-ref">{t(settings, `verse${v}Ref`)}</p>
            </div>
            <div className="cel-actions">
              {askGuest && <button type="button" className="cel-btn" onClick={onSignIn}>{t(settings, "celebrateGuestKeep")}</button>}
              {more && <button type="button" className={askGuest ? "cel-btn second" : "cel-btn"} onClick={onNext} disabled={nextBusy} aria-busy={nextBusy || undefined}>{nextBusy ? t(settings, "opening") : nextLabel}</button>}
              {askGuest && more
                ? <button type="button" className="cel-link" onClick={onContinue}>{t(settings, "celebrateSeeAnswers")}</button>
                : <button type="button" className={askGuest || more ? "cel-btn second" : "cel-btn"} onClick={onContinue}>{t(settings, "celebrateSeeAnswers")}</button>}
              {isRank && onLeaderboard && <button type="button" className="cel-link" onClick={onLeaderboard}>{t(settings, "celebrateSeeBoard")}</button>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
