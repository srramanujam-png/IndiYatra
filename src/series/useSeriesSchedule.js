// src/series/useSeriesSchedule.js — loads the series course's day list (get_course_schedule) in the learner's
// language, keeps a clock that follows the SERVER's time (so a wrong phone clock can't open a day early
// or hide one), and re-checks when a day opens or the tab comes back into view.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabaseClient } from "../lib/api/client";
import { withLocalProgress, nextLockedDay } from "./schedule";

// No answer after this long: say so instead of showing grey blocks for ever (23 Dec: a phone whose network couldn't
// reach the database). The request is left running, so a slow phone still gets its page if the answer comes later.
export const SLOW_MS = 12000;

export async function fetchCourseSchedule(courseId, languageId) {
  const { data, error } = await supabaseClient.rpc("get_course_schedule", { p_course_id: courseId, p_language_id: languageId || null });
  if (error) throw new Error(error.message || "Could not load the course");
  return data;
}

export function useSeriesSchedule({ courseId, languageId, userId, completedLessons, lessonProgress, refreshKey = 0 }) {
  const [res, setRes] = useState({ key: null, data: null, error: null });
  const [tick, setTick] = useState(0);
  const offsetRef = useRef(0);                 // serverNow − localNow, ms
  const [now, setNow] = useState(() => Date.now());
  const key = courseId ? `${courseId}|${languageId || ""}|${userId || ""}|${refreshKey}|${tick}` : null;

  useEffect(() => {
    if (!key) return undefined;
    let live = true;
    const sent = Date.now();
    const slow = setTimeout(() => setRes((r) => ({ key, data: r.data, error: Object.assign(new Error("No answer from the server"), { slow: true }) })), SLOW_MS);
    fetchCourseSchedule(courseId, languageId)
      .then((d) => {
        clearTimeout(slow);
        if (!live) return;
        const got = Date.now();
        if (d?.serverNow) offsetRef.current = Date.parse(d.serverNow) - Math.round((sent + got) / 2);
        setRes({ key, data: d, error: null });
        setNow(Date.now() + offsetRef.current);
      })
      .catch((e) => { clearTimeout(slow); if (live) setRes((r) => ({ key, data: r.data, error: e })); });
    return () => { live = false; clearTimeout(slow); };
  }, [key, courseId, languageId]);

  const reload = useCallback(() => setTick((x) => x + 1), []);
  const loading = !!key && res.key !== key;

  // clock: every 30 s, a re-check when the tab comes back, and a reload the moment the next day opens
  const days = useMemo(() => withLocalProgress(res.data?.days, completedLessons, lessonProgress), [res.data, completedLessons, lessonProgress]);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() + offsetRef.current), 30000);
    const onVis = () => { if (document.visibilityState === "visible") setTick((x) => x + 1); };
    document.addEventListener("visibilitychange", onVis);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", onVis); };
  }, []);
  useEffect(() => {
    const next = nextLockedDay(days, now);
    if (!next?.releaseAt) return undefined;
    const wait = Date.parse(next.releaseAt) - now + 1500;
    if (wait > 2147483000) return undefined;
    const id = setTimeout(() => setTick((x) => x + 1), Math.max(1000, wait));
    return () => clearTimeout(id);
  }, [days, now]);

  return { course: res.data?.course || null, days, now, loading, error: res.key === key ? res.error : null, reload };
}
