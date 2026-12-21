import { describe, it, expect } from "vitest";
import { parseSeriesSettings } from "./settings";

describe("series settings", () => {
  it("guests are allowed only when the switch says exactly true", () => {
    expect(parseSeriesSettings([{ key: "pilot_guests_can_play_quizzes", value: "true" }]).guestsCanPlay).toBe(true);
    expect(parseSeriesSettings([{ key: "pilot_guests_can_play_quizzes", value: " TRUE " }]).guestsCanPlay).toBe(true);
    expect(parseSeriesSettings([{ key: "pilot_guests_can_play_quizzes", value: "false" }]).guestsCanPlay).toBe(false);
    expect(parseSeriesSettings([{ key: "pilot_guests_can_play_quizzes", value: "yes" }]).guestsCanPlay).toBe(false);
    expect(parseSeriesSettings([{ key: "pilot_guests_can_play_quizzes", value: null }]).guestsCanPlay).toBe(false);
    expect(parseSeriesSettings([]).guestsCanPlay).toBe(false);          // the row is missing (migration not run): closed
    expect(parseSeriesSettings(null).guestsCanPlay).toBe(false);
  });
  it("the nudge text is trimmed; empty means use the built-in wording", () => {
    expect(parseSeriesSettings([{ key: "pilot_guest_nudge", value: "  Sign in to keep going  " }]).guestNudge).toBe("Sign in to keep going");
    expect(parseSeriesSettings([{ key: "pilot_guest_nudge", value: "" }]).guestNudge).toBe("");
    expect(parseSeriesSettings([]).guestNudge).toBe("");
  });
  it("only a WhatsApp group or channel link makes a join button", () => {
    const url = (value) => parseSeriesSettings([{ key: "pilot_whatsapp_url", value }]).whatsappUrl;
    expect(url(" https://chat.whatsapp.com/AbC123 ")).toBe("https://chat.whatsapp.com/AbC123");
    expect(url("https://whatsapp.com/channel/0029Va")).toBe("https://whatsapp.com/channel/0029Va");
    expect(url("https://chat.whatsapp.com.evil.example/x")).toBe("");
    expect(url("https://indiyatra.in/whatsapp-links/")).toBe("https://indiyatra.in/whatsapp-links/");
    expect(url("https://www.indiyatra.in/whatsapp-links/")).toBe("https://www.indiyatra.in/whatsapp-links/");
    expect(url("https://indiyatra.in.evil.example/x")).toBe("");
    expect(url("http://indiyatra.in/whatsapp-links/")).toBe("");
    expect(url("javascript:alert(1)")).toBe("");
    expect(parseSeriesSettings([]).whatsappUrl).toBe("");
  });
  it("the About text is trimmed; empty means use the built-in draft", () => {
    expect(parseSeriesSettings([{ key: "pilot_about", value: "\n## About\nText\n" }]).aboutText).toBe("## About\nText");
    expect(parseSeriesSettings([]).aboutText).toBe("");
  });
});
