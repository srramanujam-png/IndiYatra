import { useState } from "react";
import { joinGame, loadSeat, saveSeat } from "../lib/api";
import { errorText } from "../lib/supabase";
import { go } from "../lib/router";
import { Brand } from "../components/ui.jsx";

const NICK_KEY = "iylive-nick";

export default function Join({ code: initialCode = "", auth }) {
  const seat = loadSeat();
  const [code, setCode] = useState((initialCode || "").replace(/\D/g, "").slice(0, 6));
  const [nick, setNick] = useState(() => localStorage.getItem(NICK_KEY) || "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (code.length !== 6) { setError("The game code has 6 digits."); return; }
    if (!nick.trim()) { setError("Choose a nickname."); return; }
    setBusy(true);
    try {
      const s = await joinGame(code, nick.trim());
      saveSeat({ ...s, code });
      localStorage.setItem(NICK_KEY, nick.trim());
      go("/play");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const signedIn = !!(auth.user && !auth.user.is_anonymous);
  return (
    <div className="page join-page">
      <Brand />
      <main className="join-split">
        <section className="join-part">
          <h1>Join a live quiz</h1>
          <form onSubmit={submit} noValidate>
            <label htmlFor="code">Game code</label>
            <input id="code" className="code-input" inputMode="numeric" autoComplete="off" placeholder="123 456"
                   value={code.replace(/(\d{3})(?=\d)/, "$1 ")} onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} />
            <label htmlFor="nick">Nickname</label>
            <input id="nick" maxLength={20} autoComplete="nickname" placeholder="e.g. Brave Peacock"
                   value={nick} onChange={e => setNick(e.target.value)} />
            {error && <p className="error" role="alert">{error}</p>}
            <button className="btn primary big" disabled={busy}>{busy ? "Joining…" : "Join"}</button>
          </form>
          {seat && (
            <button className="btn ghost back-seat" onClick={() => go("/play")}>Back to my game ({seat.nickname})</button>
          )}
          <p className="muted small">No app or account needed.</p>
        </section>

        <section className="join-part host-part">
          <h1>Host your own quiz</h1>
          <p>
            {signedIn
              ? "You're signed in to IndiYatra, so you can host a quiz."
              : "If you want to host a quiz, you need to be signed in to IndiYatra."}
          </p>
          <a className="btn primary big" href="#/host">
            {signedIn ? "Host your own quiz" : "Sign in and host your own quiz"}
          </a>
        </section>
      </main>
    </div>
  );
}
