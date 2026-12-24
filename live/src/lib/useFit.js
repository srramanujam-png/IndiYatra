import { useLayoutEffect, useRef } from "react";

/**
 * Makes content use the height it has without scrolling: sets --fit on the element to the largest value between `min`
 * and `max` at which nothing overflows. The styles multiply text sizes and spacing by it. `key` changes when the
 * content does. By default the element must fit the window; with `box`, its content must fit the element's own height.
 * While `hold` stays the same, the size never goes above the first one found, so the text doesn't jump at the reveal.
 */
export function useFit(key, { min = 0.6, max = 1, box = false, hold = null } = {}) {
  const ref = useRef(null);
  const held = useRef({ hold: null, value: max });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    let alive = true;
    const fits = f => {
      el.style.setProperty("--fit", f.toFixed(3));
      return el.scrollHeight <= (box ? el.clientHeight + 1 : window.innerHeight);
    };
    const fit = (fresh) => {
      if (!alive) return;
      const top = window.innerWidth <= 640 ? Math.min(1, max) : max;
      const same = !fresh && hold !== null && held.current.hold === hold;
      let hi = same ? Math.min(top, held.current.value) : top;
      if (!fits(hi)) {
        let lo = min;
        for (let i = 0; i < 6; i++) {   // halve the range each time: at most 8 measurements
          const mid = (lo + hi) / 2;
          if (fits(mid)) lo = mid; else hi = mid;
        }
        fits(lo);
        hi = lo;
      }
      if (hold !== null && !same) held.current = { hold, value: hi };
    };
    const refit = () => fit(true);
    fit(false);
    if (document.fonts && document.fonts.status !== "loaded") document.fonts.ready.then(refit);
    window.addEventListener("resize", refit);
    const watch = box && el.parentElement ? new ResizeObserver(refit) : null;   // the space around a box can change by itself
    watch?.observe(el.parentElement);
    return () => { alive = false; window.removeEventListener("resize", refit); watch?.disconnect(); };
  }, [key, min, max, box, hold]);
  return ref;
}
