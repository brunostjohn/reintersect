/// <reference types="jest" />

import {
  cacheMemberId,
  cacheSubscription,
  isOfflineRequestError,
  readCachedMemberId,
  readCachedSubscription,
} from "./offlineAccess";

// biome-ignore lint/correctness/noUndeclaredVariables: Jest provides the native test runner mock API.
jest.mock("@sentry/react-native", () => ({ captureException: () => undefined }));

// biome-ignore lint/correctness/noUndeclaredVariables: Jest provides the native test runner mock API.
jest.mock("expo-secure-store", () => {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
  };
});

describe("offline access", () => {
  it("keeps member and paid status scoped to one user and workspace", () => {
    cacheMemberId("user-a", "org-a", "member-a");
    cacheSubscription("user-a", "org-a", "active");

    expect(readCachedMemberId("user-a", "org-a")).toBe("member-a");
    expect(readCachedSubscription("user-a", "org-a")).toBe("active");
    expect(readCachedMemberId("user-b", "org-a")).toBeNull();
    expect(readCachedSubscription("user-a", "org-b")).toBeNull();

    cacheMemberId("user-a", "org-a", null);
    cacheSubscription("user-a", "org-a", null);
    expect(readCachedMemberId("user-a", "org-a")).toBeNull();
    expect(readCachedSubscription("user-a", "org-a")).toBeNull();
  });

  it("accepts network failures but not authorization failures as offline", () => {
    expect(isOfflineRequestError(new TypeError("Network request failed"))).toBe(true);
    expect(isOfflineRequestError(Object.assign(new Error("offline"), { status: 0 }))).toBe(true);
    expect(isOfflineRequestError(Object.assign(new Error("Unauthorized"), { status: 401 }))).toBe(
      false,
    );
  });

  it("uses a cached trial only until its actual end", () => {
    const trialEnd = Date.now() + 60_000;
    cacheSubscription("trial-user", "trial-org", "trialing", trialEnd);
    expect(readCachedSubscription("trial-user", "trial-org")).toBe("trialing");

    jest.useFakeTimers().setSystemTime(trialEnd);
    try {
      expect(readCachedSubscription("trial-user", "trial-org")).toBeNull();
    } finally {
      jest.useRealTimers();
    }

    cacheSubscription("trial-user", "trial-org", "trialing", Date.now() - 1);
    expect(readCachedSubscription("trial-user", "trial-org")).toBeNull();
  });
});
