// src/series/LeaveGuest.jsx — asked before "Leave Guest Session": a guest's scores can't be brought back afterwards.
// The look is shared with the "Badge earned" moment (badgeAward.css).
import { useEffect, useRef } from "react";
import { t } from "./strings";
import "./badgeAward.css";

export default function LeaveGuest({ settings, onSignIn, onLeave, onClose }) {
  const btnRef = useRef(null);
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    const tm = setTimeout(() => btnRef.current?.focus({ preventScroll: true }), 50);
    return () => { window.removeEventListener("keydown", onKey); clearTimeout(tm); };
  }, [onClose]);
  return (
    <div className="bdg-wrap" role="alertdialog" aria-modal="true" aria-labelledby="leave-title" aria-describedby="leave-text">
      <div className="bdg-card">
        <h2 id="leave-title" className="bdg-name">{t(settings, "leaveGuestTitle")}</h2>
        <p id="leave-text" className="bdg-text">{t(settings, "leaveGuestBody")}</p>
        <div className="bdg-actions inv-actions">
          <button ref={btnRef} type="button" className="bdg-btn primary" onClick={onSignIn}>{t(settings, "leaveGuestSignIn")}</button>
          <button type="button" className="bdg-btn ghost" onClick={onClose}>{t(settings, "leaveGuestStay")}</button>
          <button type="button" className="bdg-btn ghost" onClick={onLeave}>{t(settings, "leaveGuestLeave")}</button>
        </div>
      </div>
    </div>
  );
}
