import { describe, it, expect, vi, beforeEach } from "vitest";

const inserted = [];
vi.mock("./api/client", () => ({
  supabaseClient: { from: () => ({ insert: (row) => { inserted.push(row); return Promise.resolve({ error: null }); } }) },
}));

beforeEach(() => {
  globalThis.window = { location: { hash: "#/today" } };
  globalThis.document = { querySelector: () => null };
  vi.stubGlobal("navigator", { userAgent: "test-agent" });
});

describe("errorReport", () => {
  it("reports each message once, skips noise, and stops at 15", async () => {
    const { reportError } = await import("./errorReport");
    reportError("Boom", "stack");
    reportError("Boom", "stack");
    reportError("ResizeObserver loop limit exceeded");
    reportError("ReferenceError: Can't find variable: __firefox__");
    reportError("Invalid call to runtime.sendMessage(). Tab not found.");
    expect(inserted.map((r) => r.message)).toEqual(["Boom"]);
    expect(inserted[0]).toMatchObject({ page: "#/today", user_agent: "test-agent", detail: "stack" });
    for (let i = 0; i < 30; i++) reportError(`E${i}`);
    expect(inserted.length).toBe(15);
  });
  it("recognises a missing file after a new version", async () => {
    const { isChunkLoadError } = await import("./errorReport");
    expect(isChunkLoadError(new TypeError("Failed to fetch dynamically imported module: https://x/assets/a.js"))).toBe(true);
    expect(isChunkLoadError(new TypeError("Importing a module script failed."))).toBe(true);
    expect(isChunkLoadError(new Error("x is undefined"))).toBe(false);
  });
});
