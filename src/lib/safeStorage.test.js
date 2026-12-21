import { describe, it, expect } from "vitest";
import { ensureStorage } from "./safeStorage";

describe("safeStorage", () => {
  it("replaces storage that throws or is missing", () => {
    const win = {};
    Object.defineProperty(win, "localStorage", { configurable: true, get() { throw new Error("The operation is insecure."); } });
    win.sessionStorage = null;
    ensureStorage(win);
    for (const s of [win.localStorage, win.sessionStorage]) {
      expect(s.getItem("a")).toBe(null);
      s.setItem("a", 1);
      expect(s.getItem("a")).toBe("1");
      s.removeItem("a");
      expect(s.length).toBe(0);
    }
  });
  it("leaves working storage alone", () => {
    const real = { getItem: () => null };
    const win = { localStorage: real, sessionStorage: real };
    ensureStorage(win);
    expect(win.localStorage).toBe(real);
  });
});
