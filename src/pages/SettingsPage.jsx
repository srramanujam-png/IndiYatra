import { useState, useEffect } from "react";
import { APP_NAME, DEFAULT_SHARE_MSG, DEFAULT_SNIPPET_SHARE_MSG, SIGNIN } from "../config/appStrings";
import { updateDisplayName, updateShareMessage, updateSnippetShareMessage } from "../lib/auth";
import { globalStyles } from "../styles/global";
import PageHeader from "../components/PageHeader";
import styles from "./SettingsPage.css?raw";

// DEFAULT_SHARE_MSG from appStrings
// DEFAULT_SNIPPET_SHARE_MSG from appStrings

export default function SettingsPage({
  settings,
  onSaveSettings,
  onHome,
  languages,
  refreshProfile,
  user,
  profile,
}) {
  /* ── Local state ──────────────────────────────────────────────── */
  const [displayName,        setDisplayName]        = useState("");
  const [shareMsg,           setShareMsg]           = useState("");
  const [snippetShareMsg,    setSnippetShareMsg]    = useState("");
  const [nameStatus,         setNameStatus]         = useState(null);
  const [msgStatus,          setMsgStatus]          = useState(null);
  const [snippetMsgStatus,   setSnippetMsgStatus]   = useState(null);
  const [shareMsgLoaded,     setShareMsgLoaded]     = useState(false);
  const [snippetMsgLoaded,   setSnippetMsgLoaded]   = useState(false);

  /* ── Hydrate ──────────────────────────────────────────────────── */
  useEffect(() => {
    setDisplayName(profile?.display_name || user?.email?.split("@")[0] || "");
  }, [profile, user]);

  useEffect(() => {
    if (shareMsgLoaded) return;
    const fromProfile = profile?.share_message;
    const fromStorage = localStorage.getItem("indiyatra_share_message");
    setShareMsg(fromProfile || fromStorage || DEFAULT_SHARE_MSG);
    setShareMsgLoaded(true);
  }, [profile, shareMsgLoaded]);

  useEffect(() => {
    if (snippetMsgLoaded) return;
    const fromProfile = profile?.snippet_share_message;
    const fromStorage = localStorage.getItem("indiyatra_snippet_share_message");
    setSnippetShareMsg(fromProfile || fromStorage || DEFAULT_SNIPPET_SHARE_MSG);
    setSnippetMsgLoaded(true);
  }, [profile, snippetMsgLoaded]);

  /* ── Handlers ─────────────────────────────────────────────────── */
  function selectLanguage(lang) {
    onSaveSettings({
      languageId:   lang.language_id,
      languageCode: lang.language_code,
      languageName: lang.language,
    });
  }

  function selectFontSize(size) {
    onSaveSettings({ fontSize: size });
  }

  async function saveDisplayName() {
    if (!user?.id) return;
    setNameStatus("saving");
    const { error } = await updateDisplayName(user.id, displayName.trim());
    if (error) {
      setNameStatus("error");
    } else {
      setNameStatus("saved");
      if (refreshProfile) refreshProfile();
      setTimeout(() => setNameStatus(null), 2500);
    }
  }

  async function saveShareMessage() {
    const trimmed = shareMsg.trim() || DEFAULT_SHARE_MSG;
    setMsgStatus("saving");
    localStorage.setItem("indiyatra_share_message", trimmed);
    if (user?.id) {
      const { error } = await updateShareMessage(user.id, trimmed);
      if (error) { setMsgStatus("error"); return; }
      if (refreshProfile) refreshProfile();
    }
    setMsgStatus("saved");
    setTimeout(() => setMsgStatus(null), 2500);
  }

  async function saveSnippetShareMessage() {
    const trimmed = snippetShareMsg.trim() || DEFAULT_SNIPPET_SHARE_MSG;
    setSnippetMsgStatus("saving");
    localStorage.setItem("indiyatra_snippet_share_message", trimmed);
    if (user?.id) {
      const { error } = await updateSnippetShareMessage(user.id, trimmed);
      if (error) { setSnippetMsgStatus("error"); return; }
      if (refreshProfile) refreshProfile();
    }
    setSnippetMsgStatus("saved");
    setTimeout(() => setSnippetMsgStatus(null), 2500);
  }

  /* ── Derived ──────────────────────────────────────────────────── */
  const isGuest    = !user?.id || user?.is_anonymous;
  const activeSize = settings?.fontSize || "medium";
  const activeLang = settings?.languageId;


  return (
    <>
      <style>{globalStyles + styles}</style>

      <PageHeader />

      {/* Breadcrumb */}
      <div className="breadcrumb">
        <a onClick={onHome}>Home</a>
        <span className="sep">/</span>
        <span className="current">Settings</span>
      </div>

      {/* Hero */}
      <div className="page-hero">
        <div className="page-title">Settings</div>
        <div className="page-subtitle">Personalise your {APP_NAME} experience.</div>
      </div>

      <div className="settings-body">

        {/* ── Your Profile ── */}
        <div className="settings-card">
          <div className="settings-card-label">Your Profile</div>
          {isGuest && (
            <div className="settings-guest-note">
              👤 {SIGNIN.guest}
            </div>
          )}
          <label className="settings-field-label">Display Name</label>
          <input
            className="settings-input"
            type="text"
            value={displayName}
            onChange={e => setDisplayName(e.target.value)}
            placeholder="Your name"
            maxLength={60}
            disabled={isGuest}
          />
          {!isGuest && (
            <div className="settings-save-row">
              <button
                className="settings-save-btn"
                onClick={saveDisplayName}
                disabled={nameStatus === "saving"}
              >
                {nameStatus === "saving" ? "Saving…" : "Save Name"}
              </button>
              {nameStatus === "saved" && <span className="settings-status saved">✓ Saved</span>}
              {nameStatus === "error"  && <span className="settings-status error">Error — try again</span>}
            </div>
          )}
        </div>

        {/* ── Language ── */}
        <div className="settings-card">
          <div className="settings-card-label">Language</div>
          <div className="settings-lang-grid">
            {(languages || []).map(lang => (
              <button
                key={lang.language_id}
                className={"settings-lang-btn" + (activeLang === lang.language_id ? " active" : "")}
                onClick={() => selectLanguage(lang)}
              >
                <span>{lang.language}</span>
                {lang.native_name && (
                  <span className="settings-lang-native">{lang.native_name}</span>
                )}
              </button>
            ))}
          </div>
          <p className="settings-hint">Language saves automatically. Content will reload in your chosen language.</p>
        </div>

        {/* ── Text Size ── */}
        <div className="settings-card">
          <div className="settings-card-label">Text Size</div>
          <div className="settings-fs-row">
            {[
              { key: "small",  label: "A",  style: { fontSize: "0.875rem" } },
              { key: "medium", label: "A",  style: { fontSize: "1rem"     } },
              { key: "large",  label: "A",  style: { fontSize: "1.25rem"  } },
            ].map(({ key, label, style }) => (
              <button
                key={key}
                className={"settings-fs-btn" + (activeSize === key ? " active" : "")}
                style={style}
                onClick={() => selectFontSize(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="settings-hint">Text size saves automatically and applies to snippet content.</p>
        </div>

        {/* ── Share Message ── */}
        <div className="settings-card">
          <div className="settings-card-label">Share Message</div>
          <p style={{ fontSize: "0.875rem", color: "#555", marginBottom: 10, lineHeight: 1.5 }}>
            Customise the message shared when you invite friends. Use{" "}
            <code className="settings-code">{"{dharma}"}</code>{" "}
            and{" "}
            <code className="settings-code">{"{lessons}"}</code>{" "}
            as placeholders.
          </p>
          <textarea
            className="settings-textarea"
            value={shareMsg}
            onChange={e => setShareMsg(e.target.value)}
            rows={4}
            maxLength={300}
          />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 4 }}>
            <span className="settings-hint" style={{ margin: 0 }}>{shareMsg.length}/300 characters</span>
            <button
              className="settings-reset-btn"
              onClick={() => setShareMsg(DEFAULT_SHARE_MSG)}
            >
              Reset to default
            </button>
          </div>
          <div className="settings-save-row">
            <button
              className="settings-save-btn"
              onClick={saveShareMessage}
              disabled={msgStatus === "saving"}
            >
              {msgStatus === "saving" ? "Saving…" : "Save Message"}
            </button>
            {msgStatus === "saved" && <span className="settings-status saved">✓ Saved</span>}
            {msgStatus === "error"  && <span className="settings-status error">Error — try again</span>}
          </div>
          {isGuest && (
            <p className="settings-hint" style={{ marginTop: 10 }}>
              {SIGNIN.settingsSync}
            </p>
          )}
        </div>

        {/* ── Snippet Share Message ── */}
        <div className="settings-card">
          <div className="settings-card-label">Snippet Share Message</div>
          <p style={{ fontSize: "0.875rem", color: "#555", marginBottom: 10, lineHeight: 1.5 }}>
            Customise the message shared when you share a snippet with friends.
          </p>
          <textarea
            className="settings-textarea"
            value={snippetShareMsg}
            onChange={e => setSnippetShareMsg(e.target.value)}
            rows={4}
            maxLength={300}
          />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 4 }}>
            <span className="settings-hint" style={{ margin: 0 }}>{snippetShareMsg.length}/300 characters</span>
            <button
              className="settings-reset-btn"
              onClick={() => setSnippetShareMsg(DEFAULT_SNIPPET_SHARE_MSG)}
            >
              Reset to default
            </button>
          </div>
          <div className="settings-save-row">
            <button
              className="settings-save-btn"
              onClick={saveSnippetShareMessage}
              disabled={snippetMsgStatus === "saving"}
            >
              {snippetMsgStatus === "saving" ? "Saving…" : "Save Message"}
            </button>
            {snippetMsgStatus === "saved" && <span className="settings-status saved">✓ Saved</span>}
            {snippetMsgStatus === "error"  && <span className="settings-status error">Error — try again</span>}
          </div>
          {isGuest && (
            <p className="settings-hint" style={{ marginTop: 10 }}>
              {SIGNIN.settingsSync}
            </p>
          )}
        </div>

      </div>
    </>
  );
}
