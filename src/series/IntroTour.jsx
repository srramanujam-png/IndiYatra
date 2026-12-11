// src/series/IntroTour.jsx — third intro screen: pictures of the Today, Journey and Me screens take turns, and the
// map on Me greens up. The pictures in public/intro/ are captures of the real screens with sample progress, so
// retake them if those screens change a lot.
import { useEffect, useState } from "react";
import { t } from "./strings";

const FRAMES = [
  { file: "today", tab: "tabToday", caption: "obToday", ms: 3000 },
  { file: "journey", tab: "tabJourney", caption: "obJourney", ms: 3500 },
  { file: "me-1", tab: "tabMe", caption: "obMe", ms: 1600 },
  { file: "me-2", tab: "tabMe", caption: "obMe", ms: 3000 },
];
const TABS = [0, 1, 2];   // the first frame of Today, Journey and Me

export default function IntroTour({ settings, active, load, onDone }) {
  const [i, setI] = useState(0);
  const [still] = useState(() => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

  useEffect(() => {
    if (!active) return undefined;
    if (still) { onDone?.(); return undefined; }
    const id = setTimeout(() => {
      if (i === FRAMES.length - 1) onDone?.();      // seen all of it: the page lights up Next
      setI((i + 1) % FRAMES.length);
    }, FRAMES[i].ms);
    return () => clearTimeout(id);
  }, [active, still, i, onDone]);

  const frame = FRAMES[i];
  return (
    <div className="ob-tour" data-frame={frame.file}>
      <div className="ob-tour-stage" aria-hidden="true">
        <div className="ob-tour-phone">
          {load && FRAMES.map((f, n) => <img key={f.file} src={`/intro/${f.file}.jpg`} alt="" className={n === i ? "on" : ""} />)}
        </div>
      </div>
      <div className="ob-tour-tabs">
        {TABS.map((n) => (
          <button key={n} type="button" className={FRAMES[n].tab === frame.tab ? "on" : ""} aria-pressed={FRAMES[n].tab === frame.tab} onClick={() => setI(n)}>
            {t(settings, FRAMES[n].tab)}
          </button>
        ))}
      </div>
      <p className="ob-tour-caption">{t(settings, frame.caption)}</p>
    </div>
  );
}
