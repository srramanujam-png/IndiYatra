import { describe, it, expect } from "vitest";
import { prepareHandoff, claimHandoff, readHandoff } from "./guestHandoff";

const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const client = (user, rpc) => ({ auth: { getSession: async () => ({ data: { session: user ? { user } : null } }) }, rpc });
const guest = { id: "g1", is_anonymous: true };

describe("guest handoff", () => {
  it("keeps a code for a guest and hands it in once after signing in", async () => {
    const s = store(); const calls = [];
    await prepareHandoff(client(guest, async () => ({ data: "code1" })), s);
    expect(readHandoff(s).code).toBe("code1");
    const signedIn = client({ id: "u1" }, async (n, a) => { calls.push([n, a]); return { data: { status: "moved", quizzes: 2 } }; });
    expect(await claimHandoff(signedIn, s, "u1")).toEqual({ status: "moved", quizzes: 2 });
    expect(await claimHandoff(signedIn, s, "u1")).toBe(null);
    expect(calls).toEqual([["claim_guest_progress", { p_code: "code1" }]]);
  });
  it("does nothing for people who are not guests", async () => {
    const s = store();
    await prepareHandoff(client({ id: "u1" }, async () => { throw new Error("must not be called"); }), s);
    expect(readHandoff(s)).toBe(null);
  });
  it("never blocks a sign-in: errors and slow answers are ignored", async () => {
    const s = store();
    await prepareHandoff(client(guest, async () => ({ data: null, error: { message: "no such function" } })), s);
    await prepareHandoff(client(guest, () => Promise.reject(new Error("offline"))), s);
    await prepareHandoff(client(guest, () => new Promise(() => {})), s, 5);
    expect(readHandoff(s)).toBe(null);
  });
  it("keeps the code when the network fails, and skips the call when the guest account became the account", async () => {
    const s = store();
    await prepareHandoff(client(guest, async () => ({ data: "code1" })), s);
    expect(await claimHandoff(client(null, async () => ({ error: { message: "offline" } })), s, "u1")).toBe(null);
    expect(readHandoff(s).code).toBe("code1");
    expect(await claimHandoff(client(null, async () => { throw new Error("must not be called"); }), s, "g1")).toBe(null);
    expect(readHandoff(s)).toBe(null);
  });
});
