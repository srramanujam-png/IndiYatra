import { describe, it, expect } from "vitest";
import { parsePilotSettings } from "./settings";

describe("pilot settings", () => {
  it("guests are allowed only when the switch says exactly true", () => {
    expect(parsePilotSettings([{ key: "pilot_guests_can_play_quizzes", value: "true" }]).guestsCanPlay).toBe(true);
    expect(parsePilotSettings([{ key: "pilot_guests_can_play_quizzes", value: " TRUE " }]).guestsCanPlay).toBe(true);
    expect(parsePilotSettings([{ key: "pilot_guests_can_play_quizzes", value: "false" }]).guestsCanPlay).toBe(false);
    expect(parsePilotSettings([{ key: "pilot_guests_can_play_quizzes", value: "yes" }]).guestsCanPlay).toBe(false);
    expect(parsePilotSettings([{ key: "pilot_guests_can_play_quizzes", value: null }]).guestsCanPlay).toBe(false);
    expect(parsePilotSettings([]).guestsCanPlay).toBe(false);          // the row is missing (migration not run): closed
    expect(parsePilotSettings(null).guestsCanPlay).toBe(false);
  });
  it("the nudge text is trimmed; empty means use the built-in wording", () => {
    expect(parsePilotSettings([{ key: "pilot_guest_nudge", value: "  Sign in to keep going  " }]).guestNudge).toBe("Sign in to keep going");
    expect(parsePilotSettings([{ key: "pilot_guest_nudge", value: "" }]).guestNudge).toBe("");
    expect(parsePilotSettings([]).guestNudge).toBe("");
  });
  it("the About text is trimmed; empty means use the built-in draft", () => {
    expect(parsePilotSettings([{ key: "pilot_about", value: "\n## About\nText\n" }]).aboutText).toBe("## About\nText");
    expect(parsePilotSettings([]).aboutText).toBe("");
  });
});
