import { useRef, useState } from "react";
import { signInWithProvider, signInWithEmail, signUpWithEmail, signInAnonymously, sendResetCode, createPasswordReset, rememberReset, pendingResetEmail, forgetReset, resetStorage } from "../lib/auth";
import { APP_NAME, AUTH } from "../config/appStrings";
import styles from "./AuthModal.css?raw";
import { friendlyAuthError, emailSignInError, resetPasswordError, isAlreadyRegistered, ALREADY_REGISTERED_MESSAGE } from "../lib/authErrors";



function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" xmlns="http://www.w3.org/2000/svg">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
    </svg>
  );
}

// Two tabs, Sign in and Create account; opens on Sign in (Gopal, 25 Dec).
// initialMode="code": a password code was asked for before the page reloaded.
export default function AuthModal({ onClose: closeBox, initialMode = "signin" }) {
  const [mode, setMode]       = useState(["signup", "code"].includes(initialMode) ? initialMode : "signin");
  const [email, setEmail]     = useState(() => (initialMode === "code" ? pendingResetEmail(resetStorage()) : ""));
  const [password, setPassword] = useState("");
  const [code, setCode]       = useState("");
  const resetRef              = useRef(null);      // one reset in progress (remembers a code already accepted)
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState("");
  const [success, setSuccess] = useState("");

  function onClose() { forgetReset(resetStorage()); closeBox(); }

  function clearMessages() { setError(""); setSuccess(""); }

  async function handleGuest() {
    setLoading(true);
    clearMessages();
    const { error: err } = await signInAnonymously();
    if (err) { setError(friendlyAuthError(err)); setLoading(false); }
    else { onClose(); }
  }

  async function handleSocial(provider) {
    setLoading(true);
    clearMessages();
    const { error: err } = await signInWithProvider(provider);
    if (err) { setError(err.message); setLoading(false); }
    // On success: browser redirects to OAuth provider
  }

  async function handleEmail(e) {
    e.preventDefault();
    if (!email || !password) { setError("Please fill in all fields."); return; }
    setLoading(true);
    clearMessages();
    if (mode === "signin") {
      const { error: err } = await signInWithEmail(email, password);
      if (err) { setError(emailSignInError(err)); setLoading(false); }
      else { onClose(); }
    } else {
      const { data, error: err } = await signUpWithEmail(email, password);
      if (isAlreadyRegistered(err)) { setMode("signin"); setError(ALREADY_REGISTERED_MESSAGE); setLoading(false); }
      else if (err) { setError(friendlyAuthError(err)); setLoading(false); }
      else if (data?.session) { onClose(); }     // no confirmation email is asked for: already signed in
      else { setSuccess("Check your email for a confirmation link!"); setLoading(false); }
    }
  }

  function switchMode(m) { setMode(m); clearMessages(); }

  // Forgot password: "forgot" asks for the email, "code" for the code and a new password
  async function handleSendCode(e) {
    e?.preventDefault();
    if (!email) { setError("Please enter your email."); return; }
    setLoading(true);
    clearMessages();
    let err;
    try { ({ error: err } = await sendResetCode(email)); } catch (x) { err = x; }
    setLoading(false);
    if (err) { setError(resetPasswordError(err, "send")); return; }
    resetRef.current = null;
    rememberReset(resetStorage(), email.trim());
    setCode(""); setPassword(""); setMode("code"); setSuccess(AUTH.codeSent);
  }

  function goToCode() {
    if (!email) { setError("Please enter your email."); return; }
    setPassword(""); switchMode("code");
  }

  async function handleNewPassword(e) {
    e.preventDefault();
    if (!/^\d{6,10}$/.test(code.replace(/\s/g, ""))) { setError("Please enter the code from the email (numbers only)."); return; }
    if (password.length < 6) { setError("The password needs at least 6 characters."); return; }
    setLoading(true);
    clearMessages();
    resetRef.current ||= createPasswordReset();
    let res;
    try { res = await resetRef.current({ email, code, password }); } catch (x) { res = { error: x, step: "password" }; }
    if (res.error) { setError(resetPasswordError(res.error, res.step)); setLoading(false); }
    else { onClose(); }
  }

  const resetting = mode === "forgot" || mode === "code";

  return (
    <>
      <style>{styles}</style>
      <div className="auth-overlay" onClick={e => { if (e.target === e.currentTarget && !resetting) onClose(); }}>
        <div className="auth-modal">
          <button className="auth-close" onClick={onClose} aria-label="Close">&#x2715;</button>
          <div className="auth-title">{APP_NAME}</div>
          <div className="auth-subtitle">
            {{ signin: AUTH.signinSubtitle, signup: AUTH.signupSubtitle, forgot: AUTH.forgotSubtitle, code: AUTH.codeSubtitle }[mode]}
          </div>

          {!resetting && (
            <div className="auth-tabs" role="group" aria-label="Sign in or create an account">
              {[["signin", AUTH.tabSignIn], ["signup", AUTH.tabCreate]].map(([m, label]) => (
                <button key={m} type="button" className={"auth-tab" + (mode === m ? " active" : "")} aria-pressed={mode === m}
                  disabled={loading} onClick={() => { if (mode !== m) switchMode(m); }}>{label}</button>
              ))}
            </div>
          )}

          {error   && <div className="auth-error">{error}</div>}
          {success && <div className="auth-success">{success}</div>}

          {resetting && (
            <>
              <form onSubmit={mode === "forgot" ? handleSendCode : handleNewPassword}>
                <div className="auth-input-group">
                  <label className="auth-input-label" htmlFor="auth-reset-email">Email</label>
                  <input id="auth-reset-email" className="auth-input" type="email" value={email} readOnly={mode === "code"}
                    onChange={e => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="username" />
                </div>
                {mode === "code" && (
                  <>
                    <div className="auth-input-group">
                      <label className="auth-input-label" htmlFor="auth-reset-code">{AUTH.codeLabel}</label>
                      <input id="auth-reset-code" className="auth-input" type="text" inputMode="numeric" value={code}
                        onChange={e => setCode(e.target.value)} autoComplete="one-time-code" />
                    </div>
                    <div className="auth-input-group">
                      <label className="auth-input-label" htmlFor="auth-reset-password">{AUTH.newPassword}</label>
                      <input id="auth-reset-password" className="auth-input" type="password" value={password}
                        onChange={e => setPassword(e.target.value)} autoComplete="new-password" />
                    </div>
                  </>
                )}
                <button className="auth-submit" type="submit" disabled={loading}>
                  {loading ? AUTH.pleaseWait : mode === "forgot" ? AUTH.sendCode : AUTH.savePassword}
                </button>
              </form>
              <div className="auth-toggle">
                {mode === "forgot"
                  ? <button type="button" onClick={goToCode} disabled={loading}>{AUTH.haveCode}</button>
                  : <button type="button" onClick={handleSendCode} disabled={loading}>{AUTH.resendCode}</button>}
              </div>
              <div className="auth-toggle">
                <button type="button" onClick={() => { forgetReset(resetStorage()); setPassword(""); switchMode("signin"); }} disabled={loading}>{AUTH.backToSignIn}</button>
              </div>
            </>
          )}

          {!resetting && (<>
          <button className="auth-social-btn" onClick={() => handleSocial("google")} disabled={loading}>
            <GoogleIcon /> {AUTH.continueGoogle}
          </button>


          <div className="auth-divider">or</div>

          <form onSubmit={handleEmail}>
            <div className="auth-input-group">
              <label className="auth-input-label">Email</label>
              <input
                className="auth-input"
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
              />
            </div>
            <div className="auth-input-group">
              <label className="auth-input-label">Password</label>
              <input
                className="auth-input"
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="&#x2022;&#x2022;&#x2022;&#x2022;&#x2022;&#x2022;&#x2022;&#x2022;"
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
              />
              {mode === "signin" && (
                <div className="auth-toggle auth-forgot">
                  <button type="button" onClick={() => switchMode("forgot")} disabled={loading}>{AUTH.forgot}</button>
                </div>
              )}
            </div>
            <button className="auth-submit" type="submit" disabled={loading}>
              {loading ? AUTH.pleaseWait : mode === "signin" ? AUTH.signIn : AUTH.createAccountCta}
            </button>
          </form>

          <button className="auth-guest-btn" onClick={handleGuest} disabled={loading}>
            &#x1F465; {AUTH.continueGuest}
          </button>
          </>)}
        </div>
      </div>
    </>
  );
}
