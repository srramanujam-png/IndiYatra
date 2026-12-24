import { useLayoutEffect, useRef } from "react";

/**
 * Makes content fit without scrolling: sets --fit on the element, from 1 down to `min`, to the largest value at which
 * nothing overflows. The styles multiply text sizes and spacing by it. `key` changes when the content does.
 * By default the element must fit the window; with `box`, its content must fit the element's own height.
 */
export function useFit(key, { min = 0.6, box = false } = {}) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    let alive = true;
    const fit = () => {
      if (!alive) return;
      for (let f = 1; f >= min - 0.001; f -= 0.04) {
        el.style.setProperty("--fit", f.toFixed(2));
        if (el.scrollHeight <= (box ? el.clientHeight + 1 : window.innerHeight)) break;
      }
    };
    fit();
    document.fonts?.ready.then(fit);
    window.addEventListener("resize", fit);
    const watch = box && el.parentElement ? new ResizeObserver(fit) : null;   // the space around a box can change by itself
    watch?.observe(el.parentElement);
    return () => { alive = false; window.removeEventListener("resize", fit); watch?.disconnect(); };
  }, [key, min, box]);
  return ref;
}
