import { describe, it, expect, vi } from "vitest";
vi.mock("./client", () => ({ supabaseClient: {} }));
vi.mock("./account", () => ({ signInWithEmail: vi.fn() }));
vi.mock("../supabase", () => ({ SUPABASE_URL: "https://x.supabase.co", SUPABASE_KEY: "k" }));
import { createPasswordReset, rememberReset, pendingResetEmail, forgetReset } from "./passwordReset";

function setup({ verify = {}, update = [{}] } = {}) {
  const auth = { verifyOtp: vi.fn(async () => ({ error: null, ...verify })), updateUser: vi.fn(async () => ({ error: null, ...(update.shift() || {}) })) };
  const signIn = vi.fn(async () => ({ error: null }));
  return { auth, signIn, reset: createPasswordReset({ makeClient: () => ({ auth }), signIn }) };
}
const input = { email: " A@b.in ", code: "123 456", password: "new-pass" };

describe("password reset", () => {
  it("checks the code, stores the password, then signs in", async () => {
    const { auth, signIn, reset } = setup();
    expect((await reset(input)).error).toBeNull();
    expect(auth.verifyOtp).toHaveBeenCalledWith({ email: "a@b.in", token: "123456", type: "recovery" });
    expect(signIn).toHaveBeenCalledWith("a@b.in", "new-pass");
  });
  it("stops at a wrong code", async () => {
    const { auth, signIn, reset } = setup({ verify: { error: { code: "otp_expired" } } });
    expect((await reset(input)).step).toBe("code");
    expect(auth.updateUser).not.toHaveBeenCalled();
    expect(signIn).not.toHaveBeenCalled();
  });
  it("does not use the code twice when the password was refused", async () => {
    const { auth, signIn, reset } = setup({ update: [{ error: { code: "weak_password" } }, {}] });
    expect((await reset(input)).step).toBe("password");
    expect((await reset({ ...input, password: "better-pass" })).error).toBeNull();
    expect(auth.verifyOtp).toHaveBeenCalledTimes(1);
    expect(signIn).toHaveBeenCalledTimes(1);
  });
  it("accepts the old password chosen again", async () => {
    const { signIn, reset } = setup({ update: [{ error: { code: "same_password" } }] });
    expect((await reset(input)).error).toBeNull();
    expect(signIn).toHaveBeenCalled();
  });
});

describe("a code asked for", () => {
  it("is remembered for an hour, then forgotten", () => {
    const m = new Map();
    const st = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
    rememberReset(st, "a@b.in", 1000);
    expect(pendingResetEmail(st, 1000 + 59 * 60000)).toBe("a@b.in");
    expect(pendingResetEmail(st, 1000 + 61 * 60000)).toBe("");
    forgetReset(st);
    expect(pendingResetEmail(st, 1000)).toBe("");
    expect(pendingResetEmail(null)).toBe("");
  });
});
