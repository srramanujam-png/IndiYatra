// src/series/useQuizStats.js — everyone's numbers per quiz of the course ({ [quizId]: { n, avg, max } }, see getQuizStats),
// for "2,791 played" and "Average 9.4/13". Empty until loaded or if it fails, so nothing waits for it.
import { useEffect, useState } from "react";
import { getQuizStats } from "../lib/api/quiz";

export default function useQuizStats(courseId, refreshKey = 0) {
  const [stats, setStats] = useState({});
  useEffect(() => {
    if (!courseId) return undefined;
    let live = true;
    getQuizStats(courseId).then((s) => { if (live) setStats(s || {}); }).catch(() => {});
    return () => { live = false; };
  }, [courseId, refreshKey]);
  return stats;
}

/** The average as points out of max, one decimal ("9.4", "9"); null when there is none yet. */
export function averageOf(stat, max) {
  if (stat?.avg == null || !(max > 0)) return null;
  return String(Math.round(stat.avg * max * 10) / 10);
}
