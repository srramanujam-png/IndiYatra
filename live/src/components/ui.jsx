import { useEffect, useState } from "react";
import QRCode from "qrcode";

export const LOGO = "https://indiyatra.in/wp-content/uploads/2023/02/My-project.png";

// Four answer tiles: brand colours plus a shape, so colour is never the only cue.
export const TILE = [
  { cls: "t0", shape: "▲" },
  { cls: "t1", shape: "◆" },
  { cls: "t2", shape: "●" },
  { cls: "t3", shape: "■" },
];

export function Brand({ small = false, right = null }) {
  return (
    <header className={"brand" + (small ? " small" : "")}>
      <a href="#/" className="brand-home">
        <img src={LOGO} alt="" onError={e => { e.currentTarget.style.display = "none"; }} />
        <span><b>IndiYatra</b> Live</span>
      </a>
      {right}
    </header>
  );
}

export function QR({ text, size = 240 }) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    QRCode.toDataURL(text, { margin: 1, width: size * 2, color: { dark: "#101828", light: "#FFFFFF" } })
      .then(setSrc).catch(() => setSrc(null));
  }, [text, size]);
  return src ? <img className="qr" src={src} width={size} height={size} alt={`QR code for ${text}`} /> : <div className="qr" style={{ width: size, height: size }} />;
}

export function TimerRing({ ms, total, size = 72 }) {
  if (ms == null) return null;
  const secs = Math.ceil(ms / 1000);
  const frac = total ? Math.max(0, Math.min(1, ms / (total * 1000))) : 1;
  const r = size / 2 - 5, c = 2 * Math.PI * r;
  return (
    <div className={"timer" + (secs <= 5 ? " low" : "")} style={{ width: size, height: size }} aria-label={`${secs} seconds left`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} className="timer-track" />
        <circle cx={size / 2} cy={size / 2} r={r} className="timer-arc" strokeDasharray={c} strokeDashoffset={c * (1 - frac)}
                transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <span>{secs}</span>
    </div>
  );
}

export function Podium({ top = [], size = 3 }) {
  const list = top.slice(0, size);
  return (
    <ol className="podium">
      {list.map((p, i) => (
        <li key={p.id || p.nickname} className={"place p" + (i + 1)}>
          <span className="medal">{i + 1}</span>
          <span className="name">{p.nickname}</span>
          <span className="pts">{p.score.toLocaleString("en-IN")}</span>
        </li>
      ))}
    </ol>
  );
}

export function Board({ top = [], highlight = null }) {
  return (
    <ol className="board">
      {top.map((p, i) => (
        <li key={p.id || p.nickname} className={p.nickname === highlight ? "me" : ""}>
          <span className="rank">{i + 1}</span>
          <span className="name">{p.nickname}</span>
          <span className="pts">{p.score.toLocaleString("en-IN")}</span>
        </li>
      ))}
    </ol>
  );
}

export function Message({ title, children, action = null }) {
  return (
    <div className="message">
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

/** Plays a short tone (Web Audio, no files). kind: 'tick' | 'good' | 'start' */
export function beep(kind = "tick") {
  try {
    const ctx = beep.ctx || (beep.ctx = new (window.AudioContext || window.webkitAudioContext)());
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = kind === "good" ? 880 : kind === "start" ? 660 : 440;
    g.gain.setValueAtTime(0.08, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.25);
    o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.26);
  } catch { /* no audio */ }
}
