import { useLayoutEffect, useRef } from "react";

/**
 * Makes a screen fit the phone: sets --fit on the element, from 1 down to 0.6, to the largest value at which nothing
 * needs scrolling. The styles multiply text sizes and spacing by it. `key` changes when the content does.
 */
export function useFit(key) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    let alive = true;
    const fit = () => {
      if (!alive) return;
      for (let f = 1; f >= 0.6; f -= 0.04) {
        el.style.setProperty("--fit", f.toFixed(2));
        if (el.scrollHeight <= window.innerHeight) break;
      }
    };
    fit();
    document.fonts?.ready.then(fit);
    window.addEventListener("resize", fit);
    return () => { alive = false; window.removeEventListener("resize", fit); };
  }, [key]);
  return ref;
}
