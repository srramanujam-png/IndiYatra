// src/series/MapInvite.jsx — "Your map of Bharat is ready": invites a guest who keeps playing to sign in and see their map.
// When it shows is decided in mapInvite.js; the look is shared with the "Badge earned" moment (badgeAward.css).
import { useEffect, useRef } from "react";
import { t } from "./strings";
import "./badgeAward.css";

export default function MapInvite({ settings, count, onSignIn, onClose }) {
  const btnRef = useRef(null);
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose?.(); };
    window.addEventListener("keydown", onKey);
    const tm = setTimeout(() => btnRef.current?.focus({ preventScroll: true }), 50);
    return () => { window.removeEventListener("keydown", onKey); clearTimeout(tm); };
  }, [onClose]);
  return (
    <div className="bdg-wrap" role="dialog" aria-modal="true" aria-labelledby="inv-title" aria-describedby="inv-text">
      <div className="bdg-card inv-card">
        <img className="inv-map" src="/invite/map.webp" width="500" height="516" alt="" />
        <p className="bdg-eyebrow">{t(settings, "inviteEyebrow", { n: count })}</p>
        <h2 id="inv-title" className="bdg-name">{t(settings, "inviteTitle")}</h2>
        <p id="inv-text" className="bdg-text">{t(settings, "inviteBody")}</p>
        <div className="bdg-actions inv-actions">
          <button ref={btnRef} type="button" className="bdg-btn primary" onClick={onSignIn}>{t(settings, "inviteSignIn")}</button>
          <button type="button" className="bdg-btn ghost" onClick={onClose}>{t(settings, "inviteLater")}</button>
        </div>
      </div>
    </div>
  );
}
