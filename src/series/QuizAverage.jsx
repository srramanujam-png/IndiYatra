// src/series/QuizAverage.jsx — "Average score of all players: 9.4 / 13" on the score screen. Shows nothing until it is known.
import { t } from "./strings";
import useQuizStats, { averageOf } from "./useQuizStats";

export default function QuizAverage({ settings, courseId, quizId, max }) {
  const avg = averageOf(useQuizStats(courseId)[quizId], max);
  return avg ? <p className="qp-score-avg"><i className="ti ti-users" aria-hidden="true" /> {t(settings, "averageScoreLong", { avg, max })}</p> : null;
}
