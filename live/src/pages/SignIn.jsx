import { useState } from "react";
import { supabase, errorText } from "../lib/supabase";
import { Brand } from "../components/ui.jsx";

export default function SignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function google() {
    setError("");
    const { error: err } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: window.location.origin + "/#/signin" } });
    if (err) setError(errorText(err));
  }
  async function withEmail(e) {
    e.preventDefault();
    setBusy(true); setError("");
    const { error: err } = await supabase.auth.signInWithPassword({ email, password });
    if (err) setError(errorText(err));
    setBusy(false);
  }

  return (
    <div className="page">
      <Brand />
      <main className="join-card">
        <h1>Sign in to host</h1>
        <p className="muted">Use the same account as IndiYatra.</p>
        <button className="btn google big" onClick={google}>Continue with Google</button>
        <div className="or"><span>or</span></div>
        <form onSubmit={withEmail}>
          <label htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} />
          <label htmlFor="pw">Password</label>
          <input id="pw" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} />
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn primary big" disabled={busy || !email || !password}>{busy ? "Signing in…" : "Sign in"}</button>
        </form>
        <p className="muted small">Players don't need an account. <a href="#/">Join a game</a></p>
      </main>
    </div>
  );
}
