// src/series/ScorePage.jsx — the score and answers page of a series quiz (after the "You scored" moment).
// It is the last page most learners see, so one main button stays at the bottom: the next quiz or, when they are up to
// date, tomorrow's link on WhatsApp. The answers follow the score at once: wrong and skipped ones first, one line each;
// a tap opens the note. The first one starts open, so nobody misses that there are notes. (Gopal, 25 Dec)
import { useState } from "react";
import LineIcon from "../components/LineIcon";
import { t } from "./strings";
import { answerOrder, isUpToDateText } from "./scorePage";
import "./scorePage.css";

function Answer({ id, n, question, answer, note, open, short, settings, onToggle, onMore }) {
  const kind = answer.is_correct === true ? "right" : answer.is_correct === false ? "wrong" : "skipped";
  const icon = { right: "ti-check", wrong: "ti-x", skipped: "ti-minus" }[kind];
  return (
    <li className={`sc-item ${kind}${open ? " open" : ""}`}>
      <h3>
        <button type="button" className="sc-q" aria-expanded={open} aria-controls={id} onClick={onToggle}>
          <i className={`ti ${icon} sc-mark`} role="img" aria-label={t(settings, `score_${kind}`)} />
          <span className="sc-text">{n}. {question}</span>
          {!open && <span className="sc-note-tag">{t(settings, "scoreNote")}</span>}
          <i className={`ti ${open ? "ti-chevron-up" : "ti-chevron-down"} sc-arrow`} aria-hidden="true" />
        </button>
      </h3>
      {open && (
        <div id={id} className="sc-body">
          <p>{kind === "skipped" ? <b>{t(settings, "scoreNotAnswered")}</b>
            : <>{t(settings, "scoreYours")} <b>{answer.chosen_option}</b></>}</p>
          {kind !== "right" && answer.correct_option != null && <p>{t(settings, "scoreCorrect")} <b>{answer.correct_option}</b></p>}
          {note && <div className={"sc-note" + (short ? " short" : "")}>{note}</div>}
          {note && short && <button type="button" className="sc-more" onClick={onMore}>{t(settings, "scoreReadAll")}</button>}
        </div>
      )}
    </li>
  );
}

export default function ScorePage({ settings, scoreData, questions, average, onShare, guestText = "", onSignIn, whatsapp,
  nextLabel = "", onNext, nextBusy = false, upNext = null, live, onRetake, onMap, renderNote }) {
  const { again, right } = answerOrder(scoreData.answersArr);
  const first = again[0] ?? right[0];
  const [open, setOpen] = useState(() => new Set(first == null ? [] : [first]));
  const [firstShort, setFirstShort] = useState(true);     // the note that starts open is cut short, so the list stays in view
  function toggle(i) {
    if (i === first) setFirstShort(false);
    setOpen((prev) => { const s = new Set(prev); if (s.has(i)) s.delete(i); else s.add(i); return s; });
  }
  const list = (ids) => (
    <ul className="sc-list">
      {ids.map((i) => {
        const note = renderNote(questions[i]);
        return (
          <Answer key={questions[i].question_id || i} id={`sc-a${i}`} n={i + 1} question={questions[i].question} answer={scoreData.answersArr[i]}
            note={note} open={open.has(i)} short={i === first && firstShort && String(questions[i].explanation || "").length > 260}
            settings={settings} onToggle={() => toggle(i)} onMore={() => setFirstShort(false)} />
        );
      })}
    </ul>
  );
  const group = whatsapp?.groupUrl;
  const next = !!nextLabel && !!onNext;
  const caughtUp = next ? "" : isUpToDateText(settings, upNext);
  return (
    <>
      <main className="sc-page">
        <section className="sc-card sc-score">
          <div>
            <p className="sc-num" aria-label={`${t(settings, "celebrateScored")} ${scoreData.correct} / ${scoreData.total}`}>{scoreData.correct} / {scoreData.total}</p>
            {average}
          </div>
          <button type="button" className="sc-btn line" onClick={onShare}><i className="ti ti-share" aria-hidden="true" />{t(settings, "celebrateShare")}</button>
        </section>

        {guestText && (
          <section className="sc-card sc-strip guest">
            <p>{guestText}</p>
            <button type="button" className="sc-btn line" onClick={onSignIn}>{t(settings, "signIn")}</button>
          </section>
        )}
        {whatsapp?.drawUrl && (
          <section className="sc-card sc-strip draw">
            <LineIcon name="book" size={38} weight={1.2} />
            <p><b>{t(settings, "scoreDrawTitle")}</b>{t(settings, "scoreDrawBody")}</p>
            <a className="sc-btn line" href={whatsapp.drawUrl} target="_blank" rel="noopener noreferrer" aria-label={t(settings, "luckyDrawBtn")}>{t(settings, "scoreDrawBtn")}</a>
          </section>
        )}

        <p className="sc-hint"><LineIcon name="diya" size={28} />{t(settings, "scoreHint")}</p>
        {again.length > 0 && <><h2 className="sc-h">{t(settings, again.length === 1 ? "scoreAgainOne" : "scoreAgain", { n: again.length })}</h2>{list(again)}</>}
        {right.length > 0 && <><h2 className="sc-h">{t(settings, again.length ? "scoreRight" : "scoreAllRight", { n: right.length })}</h2>{list(right)}</>}

        <div className="sc-foot">
          {live}
          <div className="sc-foot-row">
            {onRetake && <button type="button" className="sc-btn line" onClick={onRetake}>{t(settings, "retakeQuiz")}</button>}
            {onMap && <button type="button" className="sc-btn line" onClick={onMap}>{t(settings, "seeMyMap")}</button>}
          </div>
          {next && group && (
            <a className="sc-btn line" href={group} target="_blank" rel="noopener noreferrer"><i className="ti ti-brand-whatsapp" aria-hidden="true" />{whatsapp.text.groupBtn}</a>
          )}
        </div>
      </main>

      {(next || caughtUp) && (
        <div className="sc-bar">
          {next ? <button type="button" className="sc-main" onClick={onNext} disabled={nextBusy} aria-busy={nextBusy || undefined}>{nextBusy ? t(settings, "opening") : nextLabel}</button>
            : <>
              <p>{caughtUp}</p>
              {group && <a className="sc-main green" href={group} target="_blank" rel="noopener noreferrer"><i className="ti ti-brand-whatsapp" aria-hidden="true" />{t(settings, "scoreGetLink")}</a>}
            </>}
        </div>
      )}
    </>
  );
}
