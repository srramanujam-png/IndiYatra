import { describe, it, expect } from "vitest";
import { parseTeam } from "./about";

describe("parseTeam", () => {
  it("sorts by name, ignoring titles, and keeps names without a profile", () => {
    const team = parseTeam("## Zoya B\nWrites.\n\nSecond para.\n\n## Dr. Meera C\n## anil D\nDraws.");
    expect(team).toEqual([
      { name: "anil D", profile: ["Draws."] },
      { name: "Dr. Meera C", profile: [] },
      { name: "Zoya B", profile: ["Writes.", "Second para."] },
    ]);
  });
  it("is empty without names", () => {
    expect(parseTeam("")).toEqual([]);
    expect(parseTeam("just text")).toEqual([]);
  });
});
