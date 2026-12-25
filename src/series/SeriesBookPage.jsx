// src/series/SeriesBookPage.jsx — the Book tab: the book behind the quizzes, and where to buy it.
// It repeats the "The book" part of the About text (site_settings 'pilot_about'), so one edit there changes both places.
import { t } from "./strings";
import { SeriesFrame } from "./SeriesParts";
import { AboutPicture, Linkified } from "./SeriesAboutPage";
import { bookBlocks, splitLinks } from "./about";

// A paragraph that is only a link (the buy link) shows as a full-width button.
function Para({ text }) {
  const parts = splitLinks(text);
  if (parts.length === 1 && parts[0].href) {
    return <a className="pl-btn primary block" href={parts[0].href} target="_blank" rel="noopener noreferrer">{parts[0].text}</a>;
  }
  return <p><Linkified text={text} /></p>;
}

export default function SeriesBookPage({ settings, aboutText = "" }) {
  const live = bookBlocks(aboutText);
  const blocks = live.length ? live : bookBlocks(t(settings, "bookDraft"));
  return (
    <SeriesFrame>
      <h1 className="pl-title">{t(settings, "bookTitle")}</h1>
      <article className="pl-about pl-book">
        {blocks.map((b, i) => b.type === "img" ? <AboutPicture key={i} {...b} />
          : b.type === "ul" ? <ul key={i}>{b.items.map((it, j) => <li key={j}><Linkified text={it} /></li>)}</ul>
          : <Para key={i} text={b.text} />)}
      </article>
    </SeriesFrame>
  );
}
