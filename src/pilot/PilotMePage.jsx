// src/pilot/PilotMePage.jsx — the learner's own view: the India map for this course only,
// plus days done, streak, questions answered and dharma seeds.
import { useEffect, useState } from "react";
import DashboardMap from "../components/map/DashboardMap";
import { supabaseClient } from "../lib/api/client";
import { t } from "./strings";
import { PilotFrame } from "./PilotParts";
import { doneCount, streak } from "./schedule";

function Stat({ label, value }) {
  return <div className="pl-stat"><span className="pl-stat-v">{value}</span><span className="pl-stat-l">{label}</span></div>;
}

export default function PilotMePage({ settings, user, courseId, days, now, refreshKey = 0, onSignIn, onLikes, onBookmarks, onSettings }) {
  const signedIn = !!user && !user.is_anonymous;
  const [qp, setQp] = useState(null);
  const [dharma, setDharma] = useState(null);

  useEffect(() => {
    if (!signedIn || !courseId) return undefined;
    let live = true;
    supabaseClient.rpc("course_quiz_progress", { p_course_id: courseId }).then(({ data }) => { if (live) setQp(data || null); });
    supabaseClient.from("lesson_completions").select("points_earned").eq("profile_id", user.id).eq("course_id", courseId)
      .then(({ data }) => { if (live) setDharma((data || []).reduce((a, r) => a + (r.points_earned || 0), 0)); });
    return () => { live = false; };
  }, [signedIn, courseId, user?.id, refreshKey]);

  const total = days?.length || 0;
  return (
    <PilotFrame wide>
        <h1 className="pl-title">{t(settings, "meTitle")}</h1>
        <div className="pl-stats">
          <Stat label={t(settings, "statDays")} value={`${doneCount(days)}/${total}`} />
          <Stat label={t(settings, "statStreak")} value={streak(days, now)} />
          {signedIn && <Stat label={t(settings, "statQuestions")} value={qp ? `${qp.answered}/${qp.total}` : "–"} />}
          {signedIn && <Stat label={t(settings, "statDharma")} value={dharma ?? "–"} />}
        </div>

        {signedIn ? (
          <div className="pl-map"><DashboardMap courseId={courseId} refreshKey={refreshKey} seenKey={user.id} /></div>
        ) : (
          <section className="pl-card">
            <p className="pl-done-h"><i className="ti ti-map-2" aria-hidden="true" /> {t(settings, "signInForMap")}</p>
            <p className="pl-body">{t(settings, "signInForMapBody")}</p>
            <button type="button" className="pl-btn primary" onClick={onSignIn}>{t(settings, "signIn")}</button>
          </section>
        )}

        <nav className="pl-links" aria-label={t(settings, "meTitle")}>
          <button type="button" className="pl-tile" onClick={onLikes}><i className="ti ti-heart" aria-hidden="true" /><div><b>{t(settings, "likes")}</b></div><i className="ti ti-chevron-right pl-tile-go" aria-hidden="true" /></button>
          <button type="button" className="pl-tile" onClick={onBookmarks}><i className="ti ti-bookmark" aria-hidden="true" /><div><b>{t(settings, "bookmarks")}</b></div><i className="ti ti-chevron-right pl-tile-go" aria-hidden="true" /></button>
          <button type="button" className="pl-tile" onClick={onSettings}><i className="ti ti-settings" aria-hidden="true" /><div><b>{t(settings, "settings")}</b></div><i className="ti ti-chevron-right pl-tile-go" aria-hidden="true" /></button>
        </nav>
    </PilotFrame>
  );
}
