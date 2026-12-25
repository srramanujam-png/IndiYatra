// src/series/SeriesAboutPage.jsx — background on the series: what it is, sources, disclaimers, further reading.
// The text lives in site_settings 'pilot_about' so it can be edited in Supabase without a new build; until that
// row has text, the draft in strings.js shows. Simple format: "## " starts a heading, "- " a bullet, a blank line
// starts a new paragraph, web addresses become links, and [label](https://…) shows a link as its label.
// A line that is only ![description](https://…) shows a picture; [![description](https://…)](https://…) makes it a link.
// Nothing is read as HTML.
import { useLayoutEffect, useRef, useState } from "react";
import { t } from "./strings";
import { SeriesFrame } from "./SeriesParts";
import { parseAbout, parseTeam, splitLinks } from "./about";

export function Linkified({ text }) {
  return splitLinks(text).map((p, i) =>
    p.href ? <a key={i} href={p.href} target="_blank" rel="noopener noreferrer">{p.text}</a> : p.text);
}

export function AboutPicture({ src, alt, href }) {
  const img = <img src={src} alt={alt} loading="lazy" />;
  return (
    <figure className="pl-about-pic">
      {href ? <a href={href} target="_blank" rel="noopener noreferrer">{img}</a> : img}
    </figure>
  );
}

function AboutBlocks({ blocks }) {
  return (
    <article className="pl-about">
      {blocks.map((b, i) => b.type === "h" ? <h3 key={i}>{b.text}</h3>
        : b.type === "img" ? <AboutPicture key={i} {...b} />
        : b.type === "ul" ? <ul key={i}>{b.items.map((it, j) => <li key={j}><Linkified text={it} /></li>)}</ul>
        : <p key={i}><Linkified text={b.text} /></p>)}
    </article>
  );
}

// A tile that opens on a tap. While it is open the tile stays fixed at the top of the screen, so it can be closed from
// anywhere in a long list; closing brings the tile itself back into view.
function Fold({ id, icon, title, children }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const closing = useRef(false);
  useLayoutEffect(() => {
    if (open || !closing.current) return;
    closing.current = false;
    const above = ref.current.getBoundingClientRect().top - 12;
    if (above < 0) window.scrollBy({ top: above, behavior: "instant" });
  }, [open]);
  function toggle() {
    closing.current = open;
    setOpen(!open);
  }
  return (
    <section ref={ref} className={`pl-fold${open ? " open" : ""}`}>
      <h2 className="pl-fold-h">
        <button type="button" className="pl-tile" aria-expanded={open} aria-controls={id} onClick={toggle}>
          <i className={`ti ${icon}`} aria-hidden="true" />
          <div><b>{title}</b></div>
          <i className="ti ti-chevron-down pl-tile-go" aria-hidden="true" />
        </button>
      </h2>
      <div id={id} className="pl-fold-body" hidden={!open}>{children}</div>
    </section>
  );
}

// One name in "Team Mahabharata"; a tap opens the profile. A name without a profile yet is plain text.
function Member({ id, name, profile }) {
  const [open, setOpen] = useState(false);
  if (!profile.length) return <li><h3 className="pl-member">{name}</h3></li>;
  return (
    <li className={open ? "open" : ""}>
      <h3>
        <button type="button" className="pl-member" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          <span>{name}</span><i className="ti ti-chevron-down pl-tile-go" aria-hidden="true" />
        </button>
      </h3>
      <div id={id} className="pl-member-text" hidden={!open}>{profile.map((p, i) => <p key={i}><Linkified text={p} /></p>)}</div>
    </li>
  );
}

export default function SeriesAboutPage({ settings, aboutText = "", teamText = "", onHowItWorks }) {
  const title = t(settings, "aboutSeries");
  const all = parseAbout(aboutText || t(settings, "aboutDraft"));
  const blocks = all[0]?.type === "h" && all[0].text === title ? all.slice(1) : all;   // the tile already says it
  const team = parseTeam(teamText);          // site_settings 'pilot_team'; no tile while it is empty
  return (
    <SeriesFrame>
      <h1 className="pl-title">{t(settings, "aboutTitle")}</h1>
      <Fold id="pl-gratitude" icon="ti-heart" title={t(settings, "gratitudeTitle")}>
        <AboutBlocks blocks={parseAbout(t(settings, "gratitudeText"))} />
      </Fold>
      {onHowItWorks && (
        <button type="button" className="pl-tile" onClick={onHowItWorks}>
          <i className="ti ti-help-circle" aria-hidden="true" />
          <div><b>{t(settings, "howItWorks")}</b></div>
          <i className="ti ti-chevron-right pl-tile-go" aria-hidden="true" />
        </button>
      )}
      <Fold id="pl-about-text" icon="ti-book" title={title}>
        <AboutBlocks blocks={blocks} />
      </Fold>
      {team.length > 0 && (
        <Fold id="pl-team-list" icon="ti-users" title={t(settings, "teamTitle")}>
          <p className="pl-team-intro">{t(settings, "teamIntro")}</p>
          <ul className="pl-team-list">{team.map((m, i) => <Member key={i} id={`pl-member-${i}`} {...m} />)}</ul>
        </Fold>
      )}
    </SeriesFrame>
  );
}
