// "Play this quiz live" buttons on the quiz score screen (IYMenti, live.indiyatra.in).
// Host live: admins and live hosts run a full game (up to 10,000 players, every setting).
// Play with friends: any signed-in learner runs a small game (up to 20 players); the live site asks
// visitors and guests to sign in first. The live site and its database decide who may do what.
import "./LiveQuizButtons.css";

const LIVE_URL = (import.meta.env.VITE_LIVE_URL || "https://live.indiyatra.in").replace(/\/$/, "");

export default function LiveQuizButtons({ quiz, user, isAdmin = false }) {
  if (!quiz?.quiz_id) return null;
  const id = encodeURIComponent(quiz.quiz_id);
  const guest = !user || user.is_anonymous;
  return (
    <div className="live-quiz">
      <p className="live-quiz-title">Play this quiz live, together</p>
      <div className="live-quiz-actions">
        {isAdmin && (
          <a className="qp-score-btn primary" href={`${LIVE_URL}/#/launch/${id}?mode=admin`} target="_blank" rel="noopener noreferrer">
            <span className="ti ti-broadcast" aria-hidden="true" /> Host live
          </a>
        )}
        <a className={"qp-score-btn " + (isAdmin ? "secondary" : "primary")} href={`${LIVE_URL}/#/launch/${id}?mode=friends`} target="_blank" rel="noopener noreferrer">
          <span className="ti ti-users" aria-hidden="true" /> Play with friends
        </a>
      </div>
      {guest && <p className="live-quiz-note">You'll be asked to sign in to host. Friends join with a code, no account needed.</p>}
    </div>
  );
}
