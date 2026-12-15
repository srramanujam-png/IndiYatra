// src/series/BadgeAward.jsx — "Badge earned": shown after a quiz when it has earned a series badge (Gargi, Nachiketa,
// Dhruva). Several at once are shown one after another. The text is in strings.js (badgeText_<badge id>).
import { useEffect, useRef } from "react";
import { t } from "./strings";
import { isBadgePicture } from "./badgeAward";
import "./badgeAward.css";

export default function BadgeAward({ badge, settings, onNext, onSeeMine }) {
  const btnRef = useRef(null);
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onNext?.(); };
    window.addEventListener("keydown", onKey);
    const tm = setTimeout(() => btnRef.current?.focus(), 50);
    return () => { window.removeEventListener("keydown", onKey); clearTimeout(tm); };
  }, [badge?.badgeId, onNext]);
  if (!badge) return null;
  const text = t(settings, `badgeText_${badge.badgeId}`);
  return (
    <div className="bdg-wrap" role="dialog" aria-modal="true" aria-labelledby="bdg-title" onClick={(e) => { if (e.target === e.currentTarget) onNext?.(); }}>
      <div className="bdg-card" key={badge.badgeId}>
        <div className="bdg-pic">
          {isBadgePicture(badge.icon) ? <img src={badge.icon} alt="" /> : <span aria-hidden="true">{badge.icon}</span>}
        </div>
        <p className="bdg-eyebrow">{t(settings, "badgeEarned")}</p>
        <h2 id="bdg-title" className="bdg-name">{badge.name}</h2>
        {text !== `badgeText_${badge.badgeId}` && <p className="bdg-text">{text}</p>}
        <div className="bdg-actions">
          <button ref={btnRef} type="button" className="bdg-btn primary" onClick={onNext}>{t(settings, "badgeKeepGoing")}</button>
          {onSeeMine && <button type="button" className="bdg-btn ghost" onClick={onSeeMine}>{t(settings, "badgeSeeMine")}</button>}
        </div>
      </div>
    </div>
  );
}
