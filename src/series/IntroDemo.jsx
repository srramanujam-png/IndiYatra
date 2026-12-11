// src/series/IntroDemo.jsx — the moving example on the second intro screen, using the real question 2.7: the
// question and its picture, the options sliding up, a tap, right / wrong colours, the note scrolling, then a
// swipe to start again. It only runs while
// its screen is on show; the parent remounts it (key) each time, so it always starts from the beginning.
import { useEffect, useState } from "react";
import { t } from "./strings";
import { DEMO_PICTURE_URL } from "./config";

// how long each step stays: look, options up, finger down, colours, note, swipe away
const STEPS_MS = [1800, 2400, 700, 1300, 7000, 700];
const NOTE = 4, SWIPE = 5;
const OPTIONS = ["demoOptionA", "demoOptionB", "demoOptionC", "demoOptionD"];
const RIGHT = 1;   // demoOptionB
const WRONG = 0;

export default function IntroDemo({ settings, active, onDone }) {
  const [still] = useState(() => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  const [[step, round], setAt] = useState([still ? NOTE : 0, 0]);

  useEffect(() => {
    if (!active) return undefined;
    if (still) { onDone?.(); return undefined; }
    const id = setTimeout(() => {
      if (step === NOTE) onDone?.();                // seen all of it: the page lights up Next
      setAt(step === SWIPE ? [0, round + 1] : [step + 1, round]);
    }, STEPS_MS[step]);
    return () => clearTimeout(id);
  }, [active, still, step, round, onDone]);

  const pick = round % 2 === 0 ? WRONG : RIGHT;     // first a miss (shows both colours), then a hit
  const answered = step >= 3;

  return (
    <div className="ob-demo" data-step={step} aria-hidden="true">
      <div key={round} className={`ob-demo-screen${step === SWIPE ? " away" : ""}`}>
        <p className="ob-demo-q">{t(settings, "demoQuestion")}</p>
        <div className="ob-demo-pic"><img src={DEMO_PICTURE_URL} alt="" /></div>
        <div className={`ob-demo-opts${step >= 1 ? " up" : ""}`}>
          {OPTIONS.map((key, i) => {
            const mark = answered && i === RIGHT ? " right" : answered && i === pick ? " wrong" : "";
            return (
              <div key={key} className={`ob-demo-opt${mark}`}>
                <b>{mark ? <span className={`ti ${mark === " right" ? "ti-check" : "ti-x"}`} /> : "ABCD"[i]}</b>
                {t(settings, key)}
                {(step === 2 || step === 3) && i === pick && <span className="ob-demo-finger ti ti-hand-finger" />}
              </div>
            );
          })}
        </div>
        <div className={`ob-demo-note${step >= NOTE ? " up" : ""}`}>
          <strong className={pick === RIGHT ? "right" : "wrong"}>
            {pick === RIGHT ? t(settings, "demoRight") : t(settings, "demoWrong", { answer: t(settings, OPTIONS[RIGHT]) })}
          </strong>
          <div className="ob-demo-notebody"><p>{t(settings, "demoNote")}</p></div>
        </div>
      </div>
      {step === SWIPE && <span className="ob-demo-swipe"><span className="ti ti-arrow-narrow-left" /><span className="ti ti-hand-finger" /></span>}
    </div>
  );
}
