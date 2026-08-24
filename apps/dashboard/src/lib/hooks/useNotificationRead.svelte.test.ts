import { NotificationKeys } from "@reintersect/effect/schema";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useNotificationRead } from "./useNotificationRead.svelte";

const mocks = vi.hoisted(() => ({
  clearActiveReadKey: vi.fn(),
  markReadByReadKey: vi.fn((args: { readKey: string }) => args),
  mutate: vi.fn(),
  setActiveReadKey: vi.fn(),
}));

vi.mock("@reintersect/zero", () => ({
  mutators: {
    notifications: {
      markReadByReadKey: mocks.markReadByReadKey,
    },
  },
}));

vi.mock("$lib/components/notifications/readContext.svelte", () => ({
  useNotificationReadContext: () => ({
    clearActiveReadKey: mocks.clearActiveReadKey,
    setActiveReadKey: mocks.setActiveReadKey,
  }),
}));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ mutate: mocks.mutate }),
}));

const mount = (readKey: () => ReturnType<typeof NotificationKeys.post> | undefined) => {
  const cleanup = $effect.root(() => useNotificationRead(readKey));

  flushSync();
  return cleanup;
};

afterEach(() => {
  vi.clearAllMocks();
});

describe("useNotificationRead", () => {
  it("marks a route read key without waiting for a notification query", () => {
    const readKey = NotificationKeys.post("post-id");
    const cleanup = mount(() => readKey);

    expect(mocks.setActiveReadKey).toHaveBeenCalledExactlyOnceWith(readKey);
    expect(mocks.markReadByReadKey).toHaveBeenCalledExactlyOnceWith({ readKey });
    expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith({ readKey });

    cleanup();
    expect(mocks.clearActiveReadKey).toHaveBeenCalledExactlyOnceWith(readKey);
  });

  it("does not mutate when the route has no read key", () => {
    const cleanup = mount(() => undefined);

    expect(mocks.setActiveReadKey).toHaveBeenCalledExactlyOnceWith(undefined);
    expect(mocks.markReadByReadKey).not.toHaveBeenCalled();
    expect(mocks.mutate).not.toHaveBeenCalled();

    cleanup();
    expect(mocks.clearActiveReadKey).toHaveBeenCalledExactlyOnceWith(undefined);
  });
});
