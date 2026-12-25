import { describe, it, expect } from "vitest";
import { isRateLimitError, friendlyAuthError, BUSY_MESSAGE, emailSignInError, NOT_RECOGNISED_MESSAGE, resetPasswordError, isAlreadyRegistered } from "./authErrors";

describe("friendlyAuthError", () => {
  it("spots rate limits by status, code or message", () => {
    expect(isRateLimitError({ status: 429, message: "x" })).toBe(true);
    expect(isRateLimitError({ code: "over_request_rate_limit" })).toBe(true);
    expect(isRateLimitError({ message: "Request rate limit reached" })).toBe(true);
    expect(isRateLimitError({ status: 400, message: "Invalid login credentials" })).toBe(false);
    expect(isRateLimitError(null)).toBe(false);
  });
  it("gives the busy message for rate limits and the raw text otherwise", () => {
    expect(friendlyAuthError({ status: 429 })).toBe(BUSY_MESSAGE);
    expect(friendlyAuthError({ message: "Anonymous sign-ins are disabled" })).toBe("Anonymous sign-ins are disabled");
    expect(friendlyAuthError({})).toBe("Could not start. Please try again.");
  });
});

describe("emailSignInError", () => {
  it("explains an email or password that is not recognised, by code or message", () => {
    expect(emailSignInError({ code: "invalid_credentials" })).toBe(NOT_RECOGNISED_MESSAGE);
    expect(emailSignInError({ message: "Invalid login credentials" })).toBe(NOT_RECOGNISED_MESSAGE);
  });
  it("leaves other errors as they were", () => {
    expect(emailSignInError({ status: 429 })).toBe(BUSY_MESSAGE);
    expect(emailSignInError({ message: "Failed to fetch" })).toBe("Failed to fetch");
  });
});

describe("resetPasswordError", () => {
  it("has words for each step", () => {
    expect(resetPasswordError({ status: 429 }, "send")).toMatch(/moment ago/);
    expect(resetPasswordError({ status: 403, code: "otp_expired" }, "code")).toMatch(/wrong or too old/);
    expect(resetPasswordError({ message: "Failed to fetch", status: 0 }, "code")).toMatch(/connection/);
    expect(resetPasswordError({ code: "weak_password", status: 422 }, "password")).toMatch(/longer/);
  });
});

describe("isAlreadyRegistered", () => {
  it("spots a sign-up with an email that has an account", () => {
    expect(isAlreadyRegistered({ code: "user_already_exists" })).toBe(true);
    expect(isAlreadyRegistered({ message: "User already registered" })).toBe(true);
    expect(isAlreadyRegistered({ message: "Failed to fetch" })).toBe(false);
  });
});
