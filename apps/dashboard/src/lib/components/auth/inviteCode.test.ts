import { afterEach, describe, expect, it, vi } from "vitest";
import {
  forgetInviteCode,
  INVITE_CODE_STORAGE_KEY,
  rememberInviteCode,
  storedInviteCode,
} from "$lib/components/auth/inviteCode";

const createStorage = () => {
  const entries = new Map<string, string>();

  return {
    entries,
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => entries.set(key, value),
    removeItem: (key: string) => entries.delete(key),
  };
};

const blockedStorage = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
  removeItem: () => {
    throw new Error("blocked");
  },
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("invite code storage", () => {
  it("keeps the trimmed code from the sign-in link", () => {
    const storage = createStorage();
    vi.stubGlobal("localStorage", storage);

    rememberInviteCode(new URL("https://app.reintersect.com/auth?code=%20k7qf-2mxp%20"));

    expect(storage.entries.get(INVITE_CODE_STORAGE_KEY)).toBe("k7qf-2mxp");
    expect(storedInviteCode()).toBe("k7qf-2mxp");
  });

  it("leaves a stored code alone when the link carries none", () => {
    const storage = createStorage();
    vi.stubGlobal("localStorage", storage);
    storage.setItem(INVITE_CODE_STORAGE_KEY, "K7QF2MXP");

    rememberInviteCode(new URL("https://app.reintersect.com/auth?code=%20%20"));
    rememberInviteCode(new URL("https://app.reintersect.com/auth"));

    expect(storedInviteCode()).toBe("K7QF2MXP");
  });

  it("forgets the code after a workspace is created", () => {
    const storage = createStorage();
    vi.stubGlobal("localStorage", storage);
    storage.setItem(INVITE_CODE_STORAGE_KEY, "K7QF2MXP");

    forgetInviteCode();

    expect(storedInviteCode()).toBe("");
  });

  it("falls back to an empty field when storage is blocked", () => {
    vi.stubGlobal("localStorage", blockedStorage);

    expect(() =>
      rememberInviteCode(new URL("https://app.reintersect.com/auth?code=K7QF2MXP")),
    ).not.toThrow();
    expect(storedInviteCode()).toBe("");
    expect(() => forgetInviteCode()).not.toThrow();
  });
});
