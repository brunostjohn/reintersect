import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DISMISSED_CATCH_UP_LIMIT,
  DISMISSED_CATCH_UP_STORAGE_PREFIX,
  dismissedCatchUpStorageKey,
  useDismissedCatchUp,
} from "./dismissedCatchUp.svelte";

const backing = new Map<string, string>();

const storedFor = (userId: string): unknown =>
  JSON.parse(backing.get(dismissedCatchUpStorageKey(userId)) ?? "null");

beforeEach(() => {
  backing.clear();
  vi.mocked(localStorage.getItem).mockImplementation((key) => backing.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key, value) => {
    backing.set(key, String(value));
  });
});

describe("dismissedCatchUpStorageKey", () => {
  it("scopes the key to the user so a shared browser keeps dismissals apart", () => {
    expect(dismissedCatchUpStorageKey("user_abc")).toBe(
      `${DISMISSED_CATCH_UP_STORAGE_PREFIX}::user_abc`,
    );
  });
});

describe("useDismissedCatchUp", () => {
  it("hands every caller the same store and dismisses nothing before a reader dismisses", () => {
    const store = useDismissedCatchUp();

    store.bindUser("user_fresh");

    expect(store).toBe(useDismissedCatchUp());
    expect(store.isDismissed("team-1", "decision:post-1")).toBe(false);
  });

  it("hides only the fingerprint that was dismissed for that circle", () => {
    const store = useDismissedCatchUp();

    store.bindUser("user_abc");
    store.dismiss("team-1", "decision:post-1");

    expect(store.isDismissed("team-1", "decision:post-1")).toBe(true);
    expect(store.isDismissed("team-1", "decision:post-2")).toBe(false);
    expect(store.isDismissed("team-2", "decision:post-1")).toBe(false);
    expect(storedFor("user_abc")).toStrictEqual([
      { circleId: "team-1", fingerprint: "decision:post-1" },
    ]);

    store.bindUser("user_xyz");

    expect(store.isDismissed("team-1", "decision:post-1")).toBe(false);
  });

  it("replaces a circle's earlier dismissal rather than stacking one per line set", () => {
    const store = useDismissedCatchUp();

    store.bindUser("user_replaced");
    store.dismiss("team-1", "decision:post-1");
    store.dismiss("team-1", "decision:post-2");

    expect(storedFor("user_replaced")).toStrictEqual([
      { circleId: "team-1", fingerprint: "decision:post-2" },
    ]);
    expect(store.isDismissed("team-1", "decision:post-1")).toBe(false);
  });

  it("keeps the newest dismissals and drops the oldest past the cap", () => {
    const store = useDismissedCatchUp();
    const existing = Array.from({ length: DISMISSED_CATCH_UP_LIMIT }, (_, index) => ({
      circleId: `team-${index}`,
      fingerprint: "decision:post-1",
    }));

    backing.set(dismissedCatchUpStorageKey("user_capped"), JSON.stringify(existing));
    store.bindUser("user_capped");
    store.dismiss("team-new", "decision:post-new");

    expect(storedFor("user_capped")).toStrictEqual([
      { circleId: "team-new", fingerprint: "decision:post-new" },
      ...existing.slice(0, DISMISSED_CATCH_UP_LIMIT - 1),
    ]);
    expect(store.isDismissed("team-new", "decision:post-new")).toBe(true);
    expect(store.isDismissed(`team-${DISMISSED_CATCH_UP_LIMIT - 1}`, "decision:post-1")).toBe(
      false,
    );
  });

  it("ignores a stored value that does not match the schema", () => {
    const store = useDismissedCatchUp();

    backing.set(dismissedCatchUpStorageKey("user_broken"), JSON.stringify({ "team-1": true }));
    store.bindUser("user_broken");

    expect(store.isDismissed("team-1", "decision:post-1")).toBe(false);

    store.dismiss("team-1", "decision:post-1");

    expect(storedFor("user_broken")).toStrictEqual([
      { circleId: "team-1", fingerprint: "decision:post-1" },
    ]);
  });

  it("shows the strip rather than throwing when storage is unavailable", () => {
    const store = useDismissedCatchUp();

    vi.mocked(localStorage.getItem).mockImplementation(() => {
      throw new Error("storage is blocked");
    });

    store.bindUser("user_blocked");

    expect(store.isDismissed("team-1", "decision:post-1")).toBe(false);
    expect(() => store.dismiss("team-1", "decision:post-1")).not.toThrow();
  });
});
