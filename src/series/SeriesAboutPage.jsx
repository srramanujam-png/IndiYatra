// src/series/SeriesAboutPage.jsx — background on the series: what it is, sources, disclaimers, further reading.
// The text lives in site_settings 'pilot_about' so it can be edited in Supabase without a new build; until that
// row has text, the draft in strings.js shows. Simple format: "## " starts a heading, "- " a bullet, a blank line
// starts a new paragraph, web addresses become links, and [label](https://…) shows a link as its label.
// A line that is only ![description](https://…) shows a picture; [![description](https://…)](https://…) makes it a link.
// Nothing is read as HTML.
import { t } from "./strings";
import { SeriesFrame } from "./SeriesParts";
import { parseAbout, splitLinks } from "./about";

function Linkified({ text }) {
  return splitLinks(text).map((p, i) =>
    p.href ? <a key={i} href={p.href} target="_blank" rel="noopener noreferrer">{p.text}</a> : p.text);
}

function AboutPicture({ src, alt, href }) {
  const img = <img src={src} alt={alt} loading="lazy" />;
  return (
    <figure className="pl-about-pic">
      {href ? <a href={href} target="_blank" rel="noopener noreferrer">{img}</a> : img}
    </figure>
  );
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
          : b.type === "img" ? <AboutPicture key={i} {...b} />
          : b.type === "ul" ? <ul key={i}>{b.items.map((it, j) => <li key={j}><Linkified text={it} /></li>)}</ul>
          : <p key={i}><Linkified text={b.text} /></p>)}
      </article>
    </SeriesFrame>
  );
}
