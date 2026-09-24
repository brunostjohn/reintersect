import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DISMISSED_REPLY_HINTS_LIMIT,
  DISMISSED_REPLY_HINTS_STORAGE_PREFIX,
  dismissedReplyHintsStorageKey,
  useDismissedReplyHints,
} from "./dismissedReplyHints.svelte";

const backing = new Map<string, string>();

const storedFor = (userId: string): unknown =>
  JSON.parse(backing.get(dismissedReplyHintsStorageKey(userId)) ?? "null");

beforeEach(() => {
  backing.clear();
  vi.mocked(localStorage.getItem).mockImplementation((key) => backing.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key, value) => {
    backing.set(key, String(value));
  });
});

describe("dismissedReplyHintsStorageKey", () => {
  it("scopes the key to the user so a shared browser keeps dismissals apart", () => {
    expect(dismissedReplyHintsStorageKey("user_abc")).toBe(
      `${DISMISSED_REPLY_HINTS_STORAGE_PREFIX}::user_abc`,
    );
  });
});

describe("useDismissedReplyHints", () => {
  it("hands every caller the same store and dismisses nothing before a reader dismisses", () => {
    const store = useDismissedReplyHints();

    store.bindUser("user_fresh");

    expect(store).toBe(useDismissedReplyHints());
    expect(store.isDismissed("reply-1")).toBe(false);
  });

  it("persists a dismissal for the bound user only", () => {
    const store = useDismissedReplyHints();

    store.bindUser("user_abc");
    store.dismiss("reply-1");

    expect(store.isDismissed("reply-1")).toBe(true);
    expect(store.isDismissed("reply-2")).toBe(false);
    expect(storedFor("user_abc")).toStrictEqual(["reply-1"]);

    store.bindUser("user_xyz");

    expect(store.isDismissed("reply-1")).toBe(false);
  });

  it("keeps the newest dismissals and drops the oldest past the cap", () => {
    const store = useDismissedReplyHints();
    const existing = Array.from(
      { length: DISMISSED_REPLY_HINTS_LIMIT },
      (_, index) => `reply-${index}`,
    );

    backing.set(dismissedReplyHintsStorageKey("user_capped"), JSON.stringify(existing));
    store.bindUser("user_capped");
    store.dismiss("reply-new");

    expect(storedFor("user_capped")).toStrictEqual([
      "reply-new",
      ...existing.slice(0, DISMISSED_REPLY_HINTS_LIMIT - 1),
    ]);
    expect(store.isDismissed("reply-new")).toBe(true);
    expect(store.isDismissed(`reply-${DISMISSED_REPLY_HINTS_LIMIT - 1}`)).toBe(false);
  });

  it("ignores a stored value that does not match the schema", () => {
    const store = useDismissedReplyHints();

    backing.set(dismissedReplyHintsStorageKey("user_broken"), JSON.stringify({ "reply-1": true }));
    store.bindUser("user_broken");

    expect(store.isDismissed("reply-1")).toBe(false);

    store.dismiss("reply-1");

    expect(storedFor("user_broken")).toStrictEqual(["reply-1"]);
  });
});
