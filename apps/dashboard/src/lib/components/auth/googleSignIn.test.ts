import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GOOGLE_CONNECT_INVITE_STORAGE_KEY,
  GOOGLE_CONTINUE_TO_STORAGE_KEY,
  GOOGLE_INVITE_ID_STORAGE_KEY,
  resolveGoogleCallbackOutcome,
  stashGoogleSignInContext,
  takeGoogleSignInContext,
} from "$lib/components/auth/googleSignIn";

const createStorage = () => {
  const entries = new Map<string, string>();

  return {
    entries,
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => entries.set(key, value),
    removeItem: (key: string) => entries.delete(key),
  };
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("resolveGoogleCallbackOutcome", () => {
  it("proceeds when the callback carries no error", () => {
    expect(resolveGoogleCallbackOutcome(null)).toBe("proceed");
  });

  it("passes known error codes through", () => {
    expect(resolveGoogleCallbackOutcome("waitlist_required")).toBe("waitlist_required");
    expect(resolveGoogleCallbackOutcome("unverified_google_email")).toBe("unverified_google_email");
  });

  it("treats unknown error codes as a failed sign-in", () => {
    expect(resolveGoogleCallbackOutcome("access_denied")).toBe("failed");
  });
});

describe("Google sign-in context", () => {
  it("round trips the invite and continue target, then clears them", () => {
    const storage = createStorage();
    vi.stubGlobal("sessionStorage", storage);

    stashGoogleSignInContext({ inviteId: "invite-1", continueTo: "https://example.com/next" });

    expect(takeGoogleSignInContext()).toEqual({
      inviteId: "invite-1",
      continueTo: "https://example.com/next",
      connectInvite: null,
    });
    expect(storage.entries.size).toBe(0);
  });

  it("round trips a connect invite through the Google redirect", () => {
    const storage = createStorage();
    vi.stubGlobal("sessionStorage", storage);

    stashGoogleSignInContext({ connectInvite: "connect-token" });

    expect(storage.entries.get(GOOGLE_CONNECT_INVITE_STORAGE_KEY)).toBe("connect-token");
    expect(takeGoogleSignInContext()).toEqual({
      inviteId: null,
      continueTo: null,
      connectInvite: "connect-token",
    });
    expect(storage.entries.size).toBe(0);
  });

  it("drops a stale context when a new sign-in starts without one", () => {
    const storage = createStorage();
    vi.stubGlobal("sessionStorage", storage);
    storage.setItem(GOOGLE_INVITE_ID_STORAGE_KEY, "stale-invite");
    storage.setItem(GOOGLE_CONTINUE_TO_STORAGE_KEY, "https://example.com/stale");
    storage.setItem(GOOGLE_CONNECT_INVITE_STORAGE_KEY, "stale-connect");

    stashGoogleSignInContext({});

    expect(takeGoogleSignInContext()).toEqual({
      inviteId: null,
      continueTo: null,
      connectInvite: null,
    });
  });
});
