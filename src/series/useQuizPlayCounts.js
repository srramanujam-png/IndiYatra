// src/series/useQuizPlayCounts.js — finished attempts per quiz of the course, everyone's, retakes included
// ({ [quizId]: n }), for the "128 played" line on Today and Journey. Empty until loaded or if it fails.
import { useEffect, useState } from "react";
import { getQuizPlayCounts } from "../lib/api/quiz";

export default function useQuizPlayCounts(courseId, refreshKey = 0) {
  const [counts, setCounts] = useState({});
  useEffect(() => {
    if (!courseId) return undefined;
    let live = true;
    getQuizPlayCounts(courseId).then((c) => { if (live) setCounts(c || {}); }).catch(() => {});
    return () => { live = false; };
  }, [courseId, refreshKey]);
  return counts;
}
