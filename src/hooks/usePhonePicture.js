// Phone quiz layout (Gopal, 11 Dec): question, picture, options.
// A picture that fits above the options keeps that plain layout. A tall one is
// shown large, and the options slide up over it after a pause (or on "Show options").
import { useState, useEffect, useRef, useCallback } from "react";

const PHONE      = "(max-width: 899px)";
const LAG_MS     = 3000;  // tall picture: pause after it appears
const GIVE_UP_MS = 6000;  // picture slow to arrive: bring the options up anyway
const MAX_SHRINK = 1.25;  // shrinking by up to a fifth still counts as "fits"
const MIN_ROOM   = 150;
const BUTTON_ROOM = 70;   // space kept under a tall picture for the button
const SETTLE_MS  = 450;   // taps ignored while the options arrive, so a late tap cannot pick an answer

const fresh = (i) => ({ i, mode: "loading", maxH: null, open: false, touched: false });

export default function usePhonePicture({ current, hasPicture, showAtOnce, onScreen }) {
  const [isPhone, setIsPhone] = useState(() => window.matchMedia(PHONE).matches);
  useEffect(() => {
    const mq = window.matchMedia(PHONE);
    const onChange = () => setIsPhone(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const active = isPhone && hasPicture;
  const imgRef = useRef(null);
  const optionsRef = useRef(null);
  const openRef = useRef(false);   // the options are up in the panel right now
  const [state, setState] = useState(() => fresh(current));
  const s = state.i === current ? state : fresh(current);
  const update = useCallback(
    (patch) => setState((prev) => ({ ...(prev.i === current ? prev : fresh(current)), ...patch })),
    [current]
  );

  // Decide from the picture's own shape and the room left on this screen
  const measure = useCallback(() => {
    const img = imgRef.current, opts = optionsRef.current;
    if (!img || !opts || !img.naturalWidth) return;
    const fullH = img.clientWidth * (img.naturalHeight / img.naturalWidth);
    const top   = img.getBoundingClientRect().top + window.scrollY;
    const room  = window.innerHeight - top - opts.offsetHeight - 10;
    // Slow picture: the options already came up in the panel without it. Leave them there; moving them now would
    // put another answer under a finger that is about to tap.
    if (!openRef.current && room >= MIN_ROOM && fullH <= room * MAX_SHRINK) update({ mode: "fits", maxH: Math.min(fullH, room) });
    else update({ mode: "tall", maxH: Math.max(220, window.innerHeight - top - BUTTON_ROOM) });
  }, [update]);

  const onError = useCallback(() => update({ mode: "fits", maxH: null }), [update]);

  // Each new question starts at the top of the screen
  useEffect(() => {
    if (window.matchMedia(PHONE).matches) window.scrollTo(0, 0);
  }, [current]);

  // Turning the phone changes the room available (the address bar hiding does not change the width)
  useEffect(() => {
    if (!active) return;
    let width = window.innerWidth;
    const onResize = () => { if (window.innerWidth !== width) { width = window.innerWidth; measure(); } };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [active, measure]);

  useEffect(() => {
    if (!active || !onScreen) return;
    const t = setTimeout(() => {
      setState((prev) => {
        const cur = prev.i === current ? prev : fresh(current);
        return cur.mode === "loading" && !cur.touched ? { ...cur, open: true } : cur;
      });
    }, GIVE_UP_MS);
    return () => clearTimeout(t);
  }, [active, onScreen, current]);

  const open = s.touched ? s.open : s.open || showAtOnce;

  useEffect(() => {
    if (!active || !onScreen || s.mode !== "tall" || s.touched || open) return;
    const t = setTimeout(() => update({ open: true }), LAG_MS);
    return () => clearTimeout(t);
  }, [active, onScreen, s.mode, s.touched, open, update]);

  useEffect(() => { openRef.current = active && s.mode !== "fits" && open; });

  const toggle = () => update({ open: !open, touched: true });

  const visible = !active || s.mode === "fits" || open;
  const [readyFor, setReadyFor] = useState(null);
  useEffect(() => {
    if (!isPhone || !onScreen || !visible) return;
    const t = setTimeout(() => setReadyFor(current), SETTLE_MS);
    return () => { clearTimeout(t); setReadyFor(null); };
  }, [isPhone, onScreen, visible, current]);

  return {
    isPhone,
    imgRef,
    optionsRef,
    measure,
    onError,
    maxH: s.maxH,
    tall: active && s.mode === "tall",
    inPanel: active && s.mode !== "fits",   // options live in the slide-up panel
    open,
    toggle,
    ready: !isPhone || readyFor === current,
  };
}
