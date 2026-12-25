import { useState, useEffect, useRef } from "react";
import { logoUrl } from "../lib/supabase";
import { useAuthContext } from "../contexts/AuthContext";
import { useNavContext } from "../contexts/NavContext";
import { APP_NAME } from "../config/appStrings";
import headerStyles from "./PageHeader.css?raw";


/* ── Base SVG props for stroke icons ─────────────────────────── */
const S = {
  width: 20, height: 20, viewBox: "0 0 24 24",
  fill: "none", stroke: "currentColor",
  strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round",
};

/* ── Tabler icon wrappers (for bottom nav + top nav) ─────────── */
const IcBooks  = () => <i className="ti ti-books"    style={{fontSize:20,lineHeight:1,display:'flex'}} />;
const IcForYou = () => <i className="ti ti-sparkles" style={{fontSize:20,lineHeight:1,display:'flex'}} />;

/* ── Individual SVG icons ─────────────────────────────────────── */
const IcHome = () => (
  <svg {...S}>
    <path d="M3 9.5l9-7.5 9 7.5V20a1 1 0 01-1 1H5a1 1 0 01-1-1V9.5z M9 21v-8h6v8" />
  </svg>
);
const IcSearch = () => (
  <svg {...S}>
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="M20 20l-5-5" />
  </svg>
);
const IcChart = () => (
  <svg width={20} height={20} viewBox="0 0 24 24">
    <rect x="3"    y="12" width="4.5" height="9"  rx="1" fill="currentColor" />
    <rect x="9.75" y="7"  width="4.5" height="14" rx="1" fill="currentColor" />
    <rect x="16.5" y="3"  width="4.5" height="18" rx="1" fill="currentColor" />
  </svg>
);
const IcHeart = () => (
  <svg {...S}>
    <path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" />
  </svg>
);
const IcBookmark = () => (
  <svg {...S}>
    <path d="M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2z" />
  </svg>
);
const IcPlay = () => (
  <svg {...S}>
    <polygon points="5 3 19 12 5 21 5 3" fill="currentColor" stroke="none" />
  </svg>
);

/* Label -> icon component */
const LABEL_IC = {
  Home:          IcHome,
  "Courses":     IcBooks,
  "For You":     IcForYou,
  Discover:      IcSearch,
  Dashboard:     IcChart,
  Likes:         IcHeart,
  Bookmarks:     IcBookmark,
};

const FONT_OPTIONS = [
  { key: "sm", label: "Small" },
  { key: "md", label: "Medium" },
  { key: "lg", label: "Large" },
];

/* ── Styles ──────────────────────────────────────────────────── */

/* ── Page -> active tab map ───────────────────────────────────── */
const PAGE_TO_TAB = {
  home: "Home", course: "Home", modules: "Home", lessons: "Home", player: "Home",
  "for-you":      "For You",
  "all-courses":  "Courses",
  navigator:      "Courses",
  discover:       "Discover",
  dashboard:      "Dashboard",
  likes:          "Likes",
  bookmarks:      "Bookmarks",
};

/* ── Shared profile dropdown content ─────────────────────────── */
function ProfileDropdown({ onClose, auth, settings, onSaveSettings, languages, onOpenSettings, isGuest, rawLabel }) {
  const s = settings || {};
  const langs = languages || [];

  const handleFont = (key) => {
    onSaveSettings && onSaveSettings({ ...s, fontSize: key });
  };
  const handleLang = (l) => {
    onSaveSettings && onSaveSettings({ ...s, languageId: l.language_id, languageCode: l.language_code, languageName: l.language });
  };

  return (
    <div className="prof-dropdown">
      {/* ── Name ── */}
      <div className="prof-dd-name">
        <span>{isGuest ? "Guest" : "Signed in as"}</span>
        {isGuest ? "Browsing as Guest" : rawLabel}
      </div>
      {!isGuest && (
        <button className="prof-dd-item"
          onClick={() => { onClose(); auth.onProfile(); }}>
          Edit Profile
        </button>
      )}

      <div className="prof-dd-divider" />

      {/* ── Font Size ── */}
      <div className="prof-dd-section">
        <span className="prof-dd-section-label">Text Size</span>
        <div className="prof-font-btns">
          {FONT_OPTIONS.map(f => (
            <button key={f.key}
              className={"prof-font-btn" + (s.fontSize === f.key ? " active" : "")}
              onClick={() => handleFont(f.key)}>
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="prof-dd-divider" />

      {/* ── Language ── */}
      {langs.length > 0 && (
        <>
          <div className="prof-dd-section">
            <span className="prof-dd-section-label">Language</span>
            <div className="prof-lang-list">
              {langs.map(l => (
                <button key={l.language_id}
                  className={"prof-lang-btn" + (s.languageId === l.language_id ? " active" : "")}
                  onClick={() => handleLang(l)}>
                  <span className="prof-lang-check">{s.languageId === l.language_id ? "✓" : ""}</span>
                  {l.language}
                </button>
              ))}
            </div>
          </div>
          <div className="prof-dd-divider" />
        </>
      )}

      {/* ── Settings ── */}
      <button className="prof-dd-item"
        onClick={() => { onClose(); onOpenSettings && onOpenSettings(); }}>
        Settings
      </button>

      <div className="prof-dd-divider" />

      {/* ── Sign out / Guest actions ── */}
      {isGuest ? (
        <>
          <button className="prof-dd-item highlight"
            onClick={() => { onClose(); auth.onSignIn(); }}>
            &#x2728; Create Account / Sign In
          </button>
          <button className="prof-dd-item danger"
            onClick={() => { onClose(); auth.onSignOut(); }}>
            Leave Guest Session
          </button>
        </>
      ) : (
        <button className="prof-dd-item danger"
          onClick={() => { onClose(); auth.onSignOut(); }}>
          Sign Out
        </button>
      )}
    </div>
  );
}

/* ── Component ───────────────────────────────────────────────── */
export default function PageHeader(props) {
  // Values come from NavContext (set once in App.jsx); a prop, when given, wins.
  const nav = useNavContext() || {};
  const merged = { ...nav };
  for (const k in props) if (props[k] !== undefined) merged[k] = props[k];
  const {
    onHome, onOpenSettings, onResume,
    onAllCourses, onForYou, onDashboard, onDiscover,
    isAdmin, onAdmin, userEditorialRole, onEditor,
    activePage = "",
    settings, onSaveSettings, languages = [],
    whatsappUrl = "", whatsappLabel = "WhatsApp",
  } = merged;
  const navLinks = merged.navLinks || [
    { label: "Home",      onClick: onHome },
    { label: "Courses",   onClick: onAllCourses },
    { label: "For You",   onClick: onForYou },
    { label: "Dashboard", onClick: onDashboard },
    { label: "Discover",  onClick: onDiscover },
  ];
  const auth = useAuthContext();
  const [avatarOpen,   setAvatarOpen]   = useState(false);
  const [mobDdOpen,    setMobDdOpen]    = useState(false);
  const [imgError,     setImgError]     = useState(false);
  const [dLangOpen,    setDLangOpen]    = useState(false);
  const [dFontOpen,    setDFontOpen]    = useState(false);
  const [mLangOpen,    setMLangOpen]    = useState(false);
  const [mFontOpen,    setMFontOpen]    = useState(false);
  const avatarWrapRef  = useRef(null);
  const mobAvatarRef   = useRef(null);
  const dLangRef       = useRef(null);
  const dFontRef       = useRef(null);
  const mLangRef       = useRef(null);
  const mFontRef       = useRef(null);

  const user    = auth?.user;
  const profile = auth?.profile;
  const isGuest = user?.is_anonymous === true;

  const avatarUrl   = (!imgError && !isGuest && profile?.avatar_url) ? profile.avatar_url : null;
  const rawLabel    = isGuest
    ? "Guest"
    : (profile?.display_name || (user?.email ? user.email.split("@")[0] : ""));
  const avatarLabel = isGuest ? "G" : (rawLabel.slice(0, 2).toUpperCase() || "?");
  // A caller-supplied tab list (the series) marks its links with `key` and picks the active one itself.
  const activeTab   = merged.activeTabKey ?? (PAGE_TO_TAB[activePage] || "");

  /* hasResume: only for logged-in users with a saved route */
  const hasResume = !!(onResume && !isGuest && profile?.last_visited_route);

  useEffect(() => { setImgError(false); }, [profile?.avatar_url]);

  /* Desktop dropdown: close on outside click */
  useEffect(() => {
    if (!avatarOpen) return;
    const onDown = e => {
      if (avatarWrapRef.current && !avatarWrapRef.current.contains(e.target))
        setAvatarOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [avatarOpen]);

  /* Mobile dropdown: close on outside click */
  useEffect(() => {
    if (!mobDdOpen) return;
    const onDown = e => {
      if (mobAvatarRef.current && !mobAvatarRef.current.contains(e.target))
        setMobDdOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [mobDdOpen]);

  /* Close mini-dropdowns on outside click */
  useEffect(() => {
    if (!dLangOpen) return;
    const h = e => { if (dLangRef.current && !dLangRef.current.contains(e.target)) setDLangOpen(false); };
    document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h);
  }, [dLangOpen]);
  useEffect(() => {
    if (!dFontOpen) return;
    const h = e => { if (dFontRef.current && !dFontRef.current.contains(e.target)) setDFontOpen(false); };
    document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h);
  }, [dFontOpen]);
  useEffect(() => {
    if (!mLangOpen) return;
    const h = e => { if (mLangRef.current && !mLangRef.current.contains(e.target)) setMLangOpen(false); };
    document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h);
  }, [mLangOpen]);
  useEffect(() => {
    if (!mFontOpen) return;
    const h = e => { if (mFontRef.current && !mFontRef.current.contains(e.target)) setMFontOpen(false); };
    document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h);
  }, [mFontOpen]);

  // Language button: shows the current language as a short code ("EN"), the way many Indian apps label it,
  // rather than an icon. Hidden while there is only one language to choose.
  const showLang = (languages || []).length > 1;
  const langCode = String(settings?.languageCode || "en").slice(0, 2).toUpperCase();

  const LangDD = ({ setter }) => (
    <div className="hdr-mini-dd">
      <span className="hdr-mini-dd-title">Language</span>
      <div className="hdr-mini-lang-list">
        {(languages || []).map(l => (
          <button key={l.language_id}
            className={"hdr-mini-lang-btn" + (settings?.languageId === l.language_id ? " active" : "")}
            onClick={() => {
              onSaveSettings && onSaveSettings({ ...settings, languageId: l.language_id, languageCode: l.language_code, languageName: l.language });
              setter(false);
            }}>
            <span style={{width:14,flexShrink:0}}>{settings?.languageId === l.language_id ? "\u2713" : ""}</span>
            {l.language}
          </button>
        ))}
      </div>
    </div>
  );

  const FontDD = ({ setter }) => (
    <div className="hdr-mini-dd" style={{minWidth:180}}>
      <span className="hdr-mini-dd-title">Text Size</span>
      <div className="hdr-mini-font-btns">
        {FONT_OPTIONS.map(f => (
          <button key={f.key}
            className={"prof-font-btn" + (settings?.fontSize === f.key ? " active" : "")}
            onClick={() => { onSaveSettings && onSaveSettings({ ...settings, fontSize: f.key }); setter(false); }}>
            {f.label}
          </button>
        ))}
      </div>
    </div>
  );

  const dropdownProps = { auth, settings, onSaveSettings, languages, onOpenSettings, isGuest, rawLabel };

  return (
    <>
      <style>{headerStyles}</style>

      <header className="app-header">

        {/* Logo */}
        <div className="header-logo" onClick={onHome} style={{ cursor: "pointer" }}>
          <img src={logoUrl} alt={APP_NAME}
            onError={e => { e.target.style.display = "none"; }} />
        </div>

        {/* ── Desktop: icon+text nav links ───────────────────── */}
        <nav className="header-nav hdr-desktop" style={{ display: "flex", alignItems: "center", gap: "2px", flex: 1, overflowX: "hidden" }}>
          {navLinks.map((l, i) => {
            const Ic = l.icon || LABEL_IC[l.label];
            const isActive = (l.key ?? l.label) === activeTab;
            return (
              <button key={i}
                className={"hdr-nav-link" + (isActive ? " active" : "")}
                onClick={l.onClick}
                type="button"
                title={l.label}
              >
                {Ic && <Ic />}
                <span className="hdr-nav-text">{l.label}</span>
              </button>
            );
          })}

          {/* Divider + conditional action links */}
          {(hasResume || (isAdmin && onAdmin) || (userEditorialRole && onEditor)) && (
            <span className="hdr-nav-sep" />
          )}

          {hasResume && (
            <button className="hdr-nav-resume" onClick={onResume} type="button" title="Resume Yatra">
              <IcPlay />
              <span className="hdr-nav-text">Resume Yatra</span>
            </button>
          )}

          {isAdmin && onAdmin && (
            <button className="hdr-nav-admin" onClick={onAdmin} type="button" title="Admin">
              <i className="ti ti-key" style={{fontSize:20}} />
              <span className="hdr-nav-text">Admin</span>
            </button>
          )}

          {userEditorialRole && onEditor && (
            <button className="hdr-nav-editor" onClick={onEditor} type="button" title="Editor">
              <i className="ti ti-pencil" style={{fontSize:20}} />
            </button>
          )}
        </nav>

        {/* ── Desktop: language + font + avatar ───────────────── */}
        <div className="header-right hdr-desktop" style={{display:"flex",alignItems:"center",gap:"4px"}}>
          {whatsappUrl && (
            <a className="mob-icon-btn hdr-wa" href={whatsappUrl} target="_blank" rel="noopener noreferrer"
              title={whatsappLabel} aria-label={whatsappLabel}>
              <i className="ti ti-brand-whatsapp" aria-hidden="true" />
            </a>
          )}
          {showLang && <div className="hdr-mini-wrap" ref={dLangRef}>
            <button className="mob-icon-btn" type="button" title="Language" aria-label={`Language: ${settings?.languageName || "English"}`}
              onClick={() => { setDLangOpen(o => !o); setDFontOpen(false); }}>
              <span className="hdr-lang-code">{langCode}</span>
            </button>
            {dLangOpen && <LangDD setter={setDLangOpen} />}
          </div>}
          <div className="hdr-mini-wrap" ref={dFontRef}>
            <button className="mob-icon-btn" type="button" title="Text Size"
              onClick={() => { setDFontOpen(o => !o); setDLangOpen(false); }}
              style={{fontFamily:"'Alumni Sans',serif",fontWeight:700,fontSize:15}}>
              Aa
            </button>
            {dFontOpen && <FontDD setter={setDFontOpen} />}
          </div>
          {user ? (
            <div className="auth-avatar-wrap" ref={avatarWrapRef}>
              <button
                className={"auth-avatar-btn" + (isGuest ? " guest" : "")}
                onClick={() => setAvatarOpen(o => !o)}
                title={isGuest ? "Guest" : (profile?.display_name || user.email)}
              >
                {avatarUrl
                  ? <img src={avatarUrl} alt={avatarLabel}
                      onError={() => setImgError(true)} />
                  : avatarLabel}
              </button>
              {avatarOpen && (
                <ProfileDropdown {...dropdownProps} onClose={() => setAvatarOpen(false)} />
              )}
            </div>
          ) : (
            <button className="register-btn"
              onClick={() => auth?.onSignIn?.()}>
              Sign In
            </button>
          )}
        </div>

        {/* ── Mobile center: Resume / Admin / Edit ────────────────── */}
        <div className="hdr-mobile hdr-mob-center">
          {hasResume && (
            <button className="mob-icon-btn saffron" onClick={onResume} type="button" title="Resume Yatra">
              <IcPlay />
            </button>
          )}
          {isAdmin && onAdmin && (
            <button className="mob-icon-btn blue" onClick={onAdmin} type="button" title="Admin">
              <i className="ti ti-key" style={{fontSize:20}} />
            </button>
          )}
          {userEditorialRole && onEditor && (
            <button className="mob-icon-btn purple" onClick={onEditor} type="button" title="Editor">
              <i className="ti ti-pencil" style={{fontSize:20}} />
            </button>
          )}
        </div>

        {/* ── Mobile right: Language / Font / Avatar ───────────────── */}
        <div className="hdr-mobile hdr-mob-right">

          {/* WhatsApp group */}
          {whatsappUrl && (
            <a className="mob-icon-btn hdr-wa" href={whatsappUrl} target="_blank" rel="noopener noreferrer"
              title={whatsappLabel} aria-label={whatsappLabel}>
              <i className="ti ti-brand-whatsapp" aria-hidden="true" />
            </a>
          )}

          {/* Language button */}
          {showLang && <div className="hdr-mini-wrap" ref={mLangRef}>
            <button className="mob-icon-btn" type="button" title="Language" aria-label={`Language: ${settings?.languageName || "English"}`}
              onClick={() => { setMLangOpen(o => !o); setMFontOpen(false); }}>
              <span className="hdr-lang-code">{langCode}</span>
            </button>
            {mLangOpen && <LangDD setter={setMLangOpen} />}
          </div>}

          {/* Font Size button */}
          <div className="hdr-mini-wrap" ref={mFontRef}>
            <button className="mob-icon-btn" type="button" title="Text Size"
              onClick={() => { setMFontOpen(o => !o); setMLangOpen(false); }}
              style={{fontFamily:"'Alumni Sans',serif",fontWeight:700,fontSize:15}}>
              Aa
            </button>
            {mFontOpen && <FontDD setter={setMFontOpen} />}
          </div>

          {/* Avatar chip */}
          <div className="mob-av-wrap" ref={mobAvatarRef}>
            {user ? (
              <button
                className={"mob-av" + (isGuest ? " guest" : "")}
                onClick={() => setMobDdOpen(o => !o)}
                title={isGuest ? "Guest" : rawLabel}
                type="button"
              >
                {avatarUrl
                  ? <img src={avatarUrl} alt={avatarLabel}
                      onError={() => setImgError(true)} />
                  : avatarLabel}
              </button>
            ) : (
              <button className="mob-av guest"
                onClick={() => auth?.onSignIn?.()}
                title="Sign In" type="button">
                ?
              </button>
            )}
            {mobDdOpen && (
              <ProfileDropdown {...dropdownProps} onClose={() => setMobDdOpen(false)} />
            )}
          </div>
        </div>

      </header>

      {/* ── Bottom tab bar — mobile/tablet only ──────────────── */}
      <nav className={"btm-nav hdr-mobile" + (merged.activeTabKey !== undefined ? " btm-nav-series" : "")} aria-label="Main navigation">
        {navLinks.map((l, i) => {
          const Ic = l.icon || LABEL_IC[l.label];
          if (!Ic) return null;
          const isActive = (l.key ?? l.label) === activeTab;
          return (
            <button key={i} className="btm-tab" onClick={l.onClick}
              type="button" aria-label={l.label}>
              <span className={"btm-tab-inner" + (isActive ? " active" : "")}>
                <Ic />
                <span className="btm-label">{l.label}</span>
              </span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
