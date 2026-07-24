import { afterEach, describe, expect, it, vi } from "vitest";
import { clearBadge, setBadge } from "$lib/pwa/badge";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("setBadge", () => {
  it("sets the exact unread count", async () => {
    const setAppBadge = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { setAppBadge });

    await setBadge(7);

    expect(setAppBadge).toHaveBeenCalledExactlyOnceWith(7);
  });

  it("shows a generic badge without a count", async () => {
    const setAppBadge = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { setAppBadge });

    await setBadge();

    expect(setAppBadge).toHaveBeenCalledExactlyOnceWith(undefined);
  });

  it("clears the badge for a zero count", async () => {
    const setAppBadge = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { setAppBadge });

    await clearBadge();

    expect(setAppBadge).toHaveBeenCalledExactlyOnceWith(0);
  });

  it("is a no-op when the Badging API is unavailable", async () => {
    vi.stubGlobal("navigator", {});

    await expect(setBadge(4)).resolves.toBeUndefined();
    await expect(clearBadge()).resolves.toBeUndefined();
  });

  it("treats badging failures as best effort", async () => {
    const setAppBadge = vi.fn(() => Promise.reject(new Error("not allowed")));
    vi.stubGlobal("navigator", { setAppBadge });

    await expect(setBadge(4)).resolves.toBeUndefined();
  });
});
