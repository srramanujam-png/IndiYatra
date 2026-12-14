// src/series/PromoCard.jsx — the series promo video and a short line about it, shown on Today to
// learners who haven't finished a day yet (everyone before Day 1 opens, and first-time visitors after).
import { t } from "./strings";

const VIDEO = "/promo/mahabharata-promo.mp4";
const POSTER = "/promo/mahabharata-promo-poster.jpg";

export default function PromoCard({ settings, total }) {
  return (
    <section className="pl-card pl-promo" aria-label={t(settings, "promoVideoLabel")}>
      <video className="pl-promo-video" src={VIDEO} poster={POSTER} controls preload="metadata"
        aria-label={t(settings, "promoVideoLabel")} />
      <div className="pl-promo-text">
        <p className="pl-promo-sub">{t(settings, "promoSub", { n: total || 18 })}</p>
        <p className="pl-body">{t(settings, "promoBody")}</p>
        <p className="pl-meta">{t(settings, "promoBook")}</p>
      </div>
    </section>
  );
}
