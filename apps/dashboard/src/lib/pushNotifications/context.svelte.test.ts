import { describe, expect, it, vi } from "vitest";

const context = vi.hoisted(() => new Map<unknown, unknown>());

vi.mock("svelte", () => ({
  getContext: (key: unknown) => context.get(key),
  setContext: (key: unknown, value: unknown) => context.set(key, value),
}));

vi.mock("$lib/pushNotifications/store.svelte", () => ({
  PushNotificationsStore: class MockPushNotificationsStore {},
}));

describe("push notification context", () => {
  it("retains the mounted provider store when the context module reloads", async () => {
    const provider = await import("$lib/pushNotifications/context");
    const store = provider.setPushNotificationsContext();

    vi.resetModules();
    const consumer = await import("$lib/pushNotifications/context");

    expect(consumer.usePushNotifications()).toBe(store);
    expect(context.size).toBe(1);
    context.clear();
  });
});
