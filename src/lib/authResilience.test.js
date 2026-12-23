import { describe, it, expect, vi } from "vitest";
import { patientLock, fetchWithAuthTimeout } from "./authResilience";

const freeLocks = { request: (_n, _o, cb) => Promise.resolve(cb({})) };
const stuckLocks = { request: () => new Promise(() => {}) };

describe("patientLock", () => {
  it("runs under a free lock and passes the result and errors on", async () => {
    await expect(patientLock("a", 5000, async () => 7, { locks: freeLocks })).resolves.toBe(7);
    await expect(patientLock("a", 5000, async () => { throw new Error("x"); }, { locks: freeLocks })).rejects.toThrow("x");
  });
  it("goes ahead once when the lock never comes", async () => {
    const fn = vi.fn(async () => "ok");
    await expect(patientLock("a", 5000, fn, { locks: stuckLocks, waitMs: 20 })).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it("does not run twice when the lock arrives late", async () => {
    let grant; const late = { request: (_n, _o, cb) => new Promise((r) => { grant = () => r(cb({})); }) };
    const fn = vi.fn(async () => 1);
    await patientLock("a", 5000, fn, { locks: late, waitMs: 10 });
    grant(); await Promise.resolve();
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it("still works without lock support or when the request fails", async () => {
    await expect(patientLock("a", 5000, async () => 2, { locks: null })).resolves.toBe(2);
    await expect(patientLock("a", 5000, async () => 3, { locks: { request: () => { throw new Error("no"); } } })).resolves.toBe(3);
  });
  it("tells the background refresh to skip its turn when busy", async () => {
    const busy = { request: async (_n, _o, cb) => cb(null) };
    await expect(patientLock("a", 0, async () => 1, { locks: busy })).rejects.toMatchObject({ isAcquireTimeout: true });
  });
});

describe("fetchWithAuthTimeout", () => {
  const hang = (_u, init) => new Promise((_, rej) => init.signal?.addEventListener("abort", () => rej(new Error("aborted"))));
  it("gives up on a sign-in request that never answers", async () => {
    await expect(fetchWithAuthTimeout("https://x/auth/v1/token", {}, { fetchFn: hang, timeoutMs: 10 })).rejects.toThrow("aborted");
  });
  it("leaves other requests alone", async () => {
    const f = vi.fn(async () => "r");
    await fetchWithAuthTimeout("https://x/rest/v1/a", { method: "GET" }, { fetchFn: f });
    expect(f).toHaveBeenCalledWith("https://x/rest/v1/a", { method: "GET" });
  });
});
