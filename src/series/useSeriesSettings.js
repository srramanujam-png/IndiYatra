// src/series/useSeriesSettings.js — the two series switches that live in the database (table site_settings),
// so they can be changed without a new build:
//   pilot_guests_can_play_quizzes  'true' = guests may take quizzes (anything else, or missing = sign-in needed)
//   pilot_guest_nudge              text that invites a guest to sign in; empty = the built-in wording (strings.js)
//   pilot_about                    the About page text (## headings, - bullets, blank line between paragraphs);
//                                  empty = the built-in draft (strings.js)
//   pilot_team                     "Team Mahabharata" on About: "## Name", then the profile; shown alphabetically; empty = not shown
//   pilot_whatsapp_url             WhatsApp group invite or channel link, or an indiyatra.in page (e.g. /whatsapp-links/), for the join buttons;
//                                  empty or missing = no button
// The database enforces the first one as well; this only decides what the screens offer.
import { useEffect, useState } from "react";
import { supabaseClient } from "../lib/api/client";
import { SERIES_SETTING_KEYS as KEYS, parseSeriesSettings } from "./settings";

export function useSeriesSettings(enabled) {
  const [s, setS] = useState({ guestsCanPlay: false, guestNudge: "", aboutText: "", teamText: "", whatsappUrl: "" });   // closed until the database says otherwise
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    supabaseClient.from("site_settings").select("key, value").in("key", KEYS)
      .then(({ data }) => { if (live && data) setS(parseSeriesSettings(data)); })
      .catch(() => {});
    return () => { live = false; };
  }, [enabled]);
  return s;
}
