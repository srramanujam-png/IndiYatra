import { useEffect, useMemo, useState } from "react";
import { createCustomSession, createSession, customQuiz, nextQuiz, quizCatalog } from "../lib/api";
import { errorText } from "../lib/supabase";
import { go } from "../lib/router";
import { poke } from "../lib/realtime";
import { DEFAULTS, FIELDS, GROUPS, PRESETS, QUICK } from "../lib/settings";
import { Brand, Message } from "../components/ui.jsx";

const PREF_KEY = "iylive-launch-prefs";   // the host's last settings and preset, on this device

function loadPrefs() {
  try { return JSON.parse(localStorage.getItem(PREF_KEY) || "null") || {}; } catch { return {}; }
}

export default function Launch({ auth, quizId, mode: askedMode, after = null }) {
  const { me } = auth;
  const customId = quizId?.startsWith("c-") ? quizId.slice(2) : null;   // a quiz imported from Google Sheets
  const mode = customId ? "admin" : askedMode === "friends" || !me?.admin_host ? "friends" : "admin";
  const [quiz, setQuiz] = useState(undefined);
  const prefs = useMemo(loadPrefs, []);
  const [preset, setPreset] = useState(prefs.preset || "default");
  const [values, setValues] = useState(() => ({ ...DEFAULTS, ...(prefs.values || {}) }));
  const [tab, setTab] = useState("quick");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (customId) {
      customQuiz(customId)
        .then(q => setQuiz(q && !q.disabled ? { quiz_id: quizId, title: q.title, question_count: q.question_count, custom: true } : null))
        .catch(e => { setError(errorText(e)); setQuiz(null); });
      return;
    }
    quizCatalog(quizId, 50)
      .then(list => setQuiz(list.find(q => q.quiz_id === quizId) || null))
      .catch(e => { setError(errorText(e)); setQuiz(null); });
  }, [quizId, customId]);

  function applyPreset(key) {
    setPreset(key);
    setValues({ ...DEFAULTS, ...PRESETS[key].values });
  }
  function set(key, v) { setValues(prev => ({ ...prev, [key]: v })); }

  async function open() {
    setBusy(true); setError("");
    const allowed = mode === "admin" ? Object.keys(FIELDS) : [...QUICK, "random_n", "late_join_until"];
    const settings = Object.fromEntries(allowed.map(k => [k, values[k]]));
    try {
      const s = after ? await nextQuiz(after, customId ? null : quizId, customId, settings)
        : customId ? await createCustomSession(customId, settings) : await createSession(quizId, mode, settings);
      try { localStorage.setItem(PREF_KEY, JSON.stringify({ preset, values })); } catch { /* ignore */ }
      if (after) poke(after);   // tells the participants still in the last quiz to move across
      go(`/present/${s.session_id}`);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  if (quiz === undefined) return <><Brand /><div className="spinner" /></>;
  if (quiz === null) return <><Brand /><Message title="Quiz not available" action={<button className="btn primary" onClick={() => go("/host")}>Pick another quiz</button>}>{error || "This quiz isn't open for live games yet."}</Message></>;

  const keys = tab === "quick" ? QUICK : null;
  const shown = (k) => !(k === "random_n" && values.questions !== "random") && !(k === "late_join_until" && values.late_join !== "until");

  return (
    <div className="page">
      <Brand right={<a className="link" href={after ? `#/host?after=${after}&mode=${mode}` : "#/host"}>All quizzes</a>} />
      <main className="sheet">
        <div className="sheet-head">
          <div>
            <p className="eyebrow">{after ? "Next quiz · same participants" : quiz.custom ? "Host live · your quiz" : mode === "admin" ? "Host live" : "Play with friends"}</p>
            <h1>{quiz.title}</h1>
            <p className="muted">{quiz.question_count} questions · about {Math.max(1, Math.round(quiz.question_count * ((values.time_limit || 30) + 12) / 60))} minutes{mode === "friends" ? ` · up to ${me?.friends_max_players ?? 20} players` : ""}</p>
          </div>
          {mode === "admin" && (
            <label className="preset">Preset
              <select value={preset} onChange={e => applyPreset(e.target.value)}>
                {Object.entries(PRESETS).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
              </select>
            </label>
          )}
        </div>

        {mode === "admin" && (
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === "quick"} className={tab === "quick" ? "on" : ""} onClick={() => setTab("quick")}>Quick</button>
            <button role="tab" aria-selected={tab === "all"} className={tab === "all" ? "on" : ""} onClick={() => setTab("all")}>All settings</button>
          </div>
        )}

        {keys ? (
          <div className="fields">{[...keys, "random_n", "late_join_until"].filter(shown).map(k => <Field key={k} k={k} value={values[k]} onChange={v => set(k, v)} />)}</div>
        ) : (
          GROUPS.map(g => (
            <fieldset key={g} className="fields">
              <legend>{g}</legend>
              {Object.keys(FIELDS).filter(k => FIELDS[k].group === g && shown(k)).map(k => <Field key={k} k={k} value={values[k]} onChange={v => set(k, v)} />)}
            </fieldset>
          ))
        )}

        {error && <p className="error" role="alert">{error}</p>}
        <div className="sheet-foot">
          <button className="btn ghost" onClick={() => go(after ? `/present/${after}` : "/host")}>Cancel</button>
          <button className="btn primary big" disabled={busy} onClick={open}>{busy ? "Opening…" : "Open lobby"}</button>
        </div>
      </main>
    </div>
  );
}

function Field({ k, value, onChange }) {
  const f = FIELDS[k];
  const id = `f-${k}`;
  if (f.type === "toggle") {
    return (
      <div className="field">
        <label htmlFor={id}>{f.label}</label>
        <input id={id} type="checkbox" className="switch" checked={!!value} onChange={e => onChange(e.target.checked)} />
      </div>
    );
  }
  if (f.type === "number") {
    return (
      <div className="field">
        <label htmlFor={id}>{f.label}</label>
        <input id={id} type="number" min={f.min} max={f.max} value={value ?? ""} onChange={e => onChange(e.target.value === "" ? null : Math.max(f.min, Math.min(f.max, Number(e.target.value))))} />
      </div>
    );
  }
  return (
    <div className="field">
      <label htmlFor={id}>{f.label}</label>
      <select id={id} value={JSON.stringify(value)} onChange={e => onChange(JSON.parse(e.target.value))}>
        {f.options.map(([v, l]) => <option key={String(v)} value={JSON.stringify(v)}>{l}</option>)}
      </select>
    </div>
  );
}
