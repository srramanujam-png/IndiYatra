// "Host live" on the quiz score screen (IYMenti, live.indiyatra.in): admins only, they run a full game
// (up to 10,000 players, every setting). Learners and guests see nothing here.
// No "Play with friends" button in this app (Gopal, 25 Dec).
import "./LiveQuizButtons.css";

const LIVE_URL = (import.meta.env.VITE_LIVE_URL || "https://live.indiyatra.in").replace(/\/$/, "");

export default function LiveQuizButtons({ quiz, isAdmin = false }) {
  if (!isAdmin || !quiz?.quiz_id) return null;
  return (
    <div className="live-quiz">
      <p className="live-quiz-title">Play this quiz live, together</p>
      <div className="live-quiz-actions">
        <a className="qp-score-btn primary" href={`${LIVE_URL}/#/launch/${encodeURIComponent(quiz.quiz_id)}?mode=admin`} target="_blank" rel="noopener noreferrer">
          <span className="ti ti-broadcast" aria-hidden="true" /> Host live
        </a>
      </div>
    </div>
  );
}
