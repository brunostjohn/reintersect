import type { PostNotificationPreference } from "@reintersect/zero/mutations";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usePostNotificationPreference } from "./usePostNotificationPreference.svelte";

interface SubscriberState {
  notificationPreference: PostNotificationPreference | null;
  receiveNotifications: boolean;
}

const notificationMock = vi.hoisted(() => ({
  mutate: vi.fn(),
  notificationMode: "relevant" as "all" | "relevant" | undefined,
  setNotificationPreference: vi.fn((args: Record<string, unknown>) => args),
  standardErrorHandler: vi.fn(),
}));

vi.mock("@reintersect/zero", () => ({
  mutators: {
    post: { setNotificationPreference: notificationMock.setNotificationPreference },
  },
}));

vi.mock("$lib/utils", () => ({
  invariant: (condition: unknown, message: string) => {
    if (!condition) throw new Error(message);
  },
  standardErrorHandler: notificationMock.standardErrorHandler,
}));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ mutate: notificationMock.mutate }),
}));

vi.mock("$lib/components/teams/circleNotificationState.svelte", () => ({
  useCircleNotificationState: () => ({
    get notificationMode() {
      return notificationMock.notificationMode;
    },
  }),
}));

const createPreference = () => {
  const state = $state<{
    preference?: ReturnType<typeof usePostNotificationPreference>;
    subscriber: SubscriberState | null;
  }>({ subscriber: null });
  const cleanup = $effect.root(() => {
    state.preference = usePostNotificationPreference(() => ({
      postId: "post-id",
      subscriber: state.subscriber,
    }));
  });

  flushSync();
  const { preference } = state;
  if (!preference) throw new Error("Expected post notification preference store");
  return {
    cleanup,
    preference,
    setSubscriber: (subscriber: SubscriberState | null) => {
      state.subscriber = subscriber;
    },
  };
};

afterEach(() => {
  notificationMock.notificationMode = "relevant";
  vi.clearAllMocks();
});

describe("usePostNotificationPreference", () => {
  it("prefers the canonical value and falls back to the legacy boolean", () => {
    const { cleanup, preference, setSubscriber } = createPreference();

    expect(preference.preference).toBe("default");

    setSubscriber({
      notificationPreference: null,
      receiveNotifications: true,
    });
    flushSync();
    expect(preference.preference).toBe("following");

    setSubscriber({
      notificationPreference: "muted",
      receiveNotifications: true,
    });
    flushSync();
    expect(preference.preference).toBe("muted");
    expect(preference.hasExplicitPreference).toBe(true);
    cleanup();
  });

  it("toggles between following and muted through the canonical mutator", async () => {
    const { cleanup, preference, setSubscriber } = createPreference();
    setSubscriber({
      notificationPreference: "following",
      receiveNotifications: true,
    });
    flushSync();
    notificationMock.mutate.mockReturnValue({
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve({ type: "success" }),
    });
    expect(await preference.toggle()).toBe(true);
    expect(notificationMock.setNotificationPreference).toHaveBeenLastCalledWith(
      expect.objectContaining({
        postId: "post-id",
        notificationPreference: "muted",
      }),
    );

    setSubscriber({
      notificationPreference: "muted",
      receiveNotifications: false,
    });
    flushSync();

    expect(await preference.toggle()).toBe(true);
    expect(notificationMock.setNotificationPreference).toHaveBeenLastCalledWith(
      expect.objectContaining({
        postId: "post-id",
        notificationPreference: "following",
      }),
    );
    cleanup();
  });

  it("mutes a default post when all activity supplies inherited notifications", async () => {
    notificationMock.notificationMode = "all";
    notificationMock.mutate.mockReturnValue({
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve({ type: "success" }),
    });
    const { cleanup, preference } = createPreference();

    expect(preference.preference).toBe("default");
    expect(preference.isReceivingNotifications).toBe(true);
    expect(await preference.toggle()).toBe(true);
    expect(notificationMock.setNotificationPreference).toHaveBeenLastCalledWith(
      expect.objectContaining({ notificationPreference: "muted" }),
    );
    cleanup();
  });

  it("waits for the circle mode before changing a default post", async () => {
    notificationMock.notificationMode = undefined;
    const { cleanup, preference } = createPreference();

    expect(preference.isReady).toBe(false);
    expect(await preference.toggle()).toBe(false);
    expect(notificationMock.mutate).not.toHaveBeenCalled();
    cleanup();
  });

  it("only reports server failures", async () => {
    const errorResult = {
      type: "error" as const,
      error: { type: "zero" as const, message: "Offline" },
    };
    notificationMock.mutate.mockReturnValueOnce({
      client: Promise.resolve(errorResult),
      server: Promise.resolve({ type: "success" }),
    });
    const { cleanup, preference } = createPreference();

    expect(await preference.setPreference("following")).toBe(false);
    await vi.waitFor(() => expect(notificationMock.standardErrorHandler).not.toHaveBeenCalled());

    notificationMock.mutate.mockReturnValueOnce({
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve(errorResult),
    });
    expect(await preference.setPreference("following")).toBe(true);
    await vi.waitFor(() =>
      expect(notificationMock.standardErrorHandler).toHaveBeenCalledWith(
        "Failed to update post notifications",
        errorResult.error,
      ),
    );
    cleanup();
  });
});
