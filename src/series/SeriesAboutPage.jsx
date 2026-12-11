// src/series/SeriesAboutPage.jsx — background on the series: what it is, sources, disclaimers, further reading.
// The text lives in site_settings 'pilot_about' so it can be edited in Supabase without a new build; until that
// row has text, the draft in strings.js shows. Simple format: "## " starts a heading, "- " a bullet, a blank line
// starts a new paragraph, and web addresses become links. Nothing is read as HTML.
import { t } from "./strings";
import { SeriesFrame } from "./SeriesParts";
import { parseAbout } from "./about";

const URL_RE = /(https?:\/\/[^\s)]+)/g;

function Linkified({ text }) {
  return text.split(URL_RE).map((part, i) =>
    i % 2 === 1 ? <a key={i} href={part} target="_blank" rel="noopener noreferrer">{part.replace(/^https?:\/\//, "")}</a> : part);
}

export default function SeriesAboutPage({ settings, aboutText = "", onHowItWorks }) {
  const blocks = parseAbout(aboutText || t(settings, "aboutDraft"));
  return (
    <SeriesFrame>
      <h1 className="pl-title">{t(settings, "aboutTitle")}</h1>
      {onHowItWorks && (
        <button type="button" className="pl-tile" onClick={onHowItWorks}>
          <i className="ti ti-help-circle" aria-hidden="true" />
          <div><b>{t(settings, "howItWorks")}</b></div>
          <i className="ti ti-chevron-right pl-tile-go" aria-hidden="true" />
        </button>
      )}
      <article className="pl-about">
        {blocks.map((b, i) => b.type === "h" ? <h2 key={i}>{b.text}</h2>
          : b.type === "ul" ? <ul key={i}>{b.items.map((it, j) => <li key={j}><Linkified text={it} /></li>)}</ul>
          : <p key={i}><Linkified text={b.text} /></p>)}
      </article>
    </SeriesFrame>
  );
}
