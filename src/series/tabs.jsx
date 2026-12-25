// src/series/tabs.jsx — the series's tabs (Today, Journey, Explore, Me, Book, About), in the shape PageHeader's navLinks expects
// ({ key, label, icon, onClick }). PageHeader shows them in the top bar on desktop and the bottom bar on phones.
import { t } from "./strings";

const icon = (name) => {
  const Ic = () => <i className={`ti ${name}`} style={{ fontSize: 20, lineHeight: 1, display: "flex" }} aria-hidden="true" />;
  return Ic;
};
const IC = { today: icon("ti-sun"), journey: icon("ti-route"), explore: icon("ti-compass"), me: icon("ti-user-circle"), book: icon("ti-book"), about: icon("ti-info-circle") };

export function seriesNavLinks(settings, go, { quizOnly = false } = {}) {
  return [
    { key: "today",   label: t(settings, "tabToday"),   icon: IC.today,   onClick: () => go("today") },
    { key: "journey", label: t(settings, "tabJourney"), icon: IC.journey, onClick: () => go("journey") },
    { key: "explore", label: t(settings, "tabExplore"), icon: IC.explore, onClick: () => go("explore") },
    { key: "me",      label: t(settings, "tabMe"),      icon: IC.me,      onClick: () => go("me") },
    { key: "book",    label: t(settings, "tabBook"),    icon: IC.book,    onClick: () => go("book") },
    { key: "about",   label: t(settings, "tabAbout"),   icon: IC.about,   onClick: () => go("about") },
  ].filter((l) => !(quizOnly && l.key === "explore"));   // no snippets to explore in a quiz-only course
}

/** Which tab is lit for a page. The player and quiz light the tab the learner came from. */
export function seriesActiveTab(page, returnPage) {
  if (["today", "journey", "explore", "me", "book", "about"].includes(page)) return page;
  if (page === "player" || page === "quiz") return ["today", "journey", "explore", "me"].includes(returnPage) ? returnPage : "today";
  if (["likes", "bookmarks", "settings"].includes(page)) return "me";
  return "";
}
