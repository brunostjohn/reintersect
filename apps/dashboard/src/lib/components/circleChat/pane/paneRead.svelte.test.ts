import { NotificationKeys } from "@reintersect/effect/schema";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import PaneReadHarness from "./PaneReadHarness.test.svelte";

interface ReadArgs {
  readonly readKey: string;
}

const mocks = vi.hoisted(() => ({
  mutate: vi.fn((_args: ReadArgs) => Promise.resolve()),
  viewing: [] as string[],
}));

vi.mock("@reintersect/zero", () => ({
  CIRCLE_CHAT_PANE_PAGE_SIZE: 50,
  getCircleChatPaneEventsPageQuery: () => undefined,
  mutators: { notifications: { markReadByReadKey: () => undefined } },
  queries: { circleChat: { card: () => undefined }, posts: { reference: () => undefined } },
}));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ connected: true }),
  useZeroMutation: () => ({ mutate: mocks.mutate }),
  useZeroQuery: () => ({
    stale: false,
    complete: false,
    current: undefined,
    error: undefined,
    refetch: () => undefined,
  }),
}));

vi.mock("$lib/hooks", async () => ({
  useNotificationRead: (await import("$lib/hooks/useNotificationRead.svelte")).useNotificationRead,
  usePermalinkHash: () => ({ id: null }),
  usePostPresence: (await import("$lib/hooks/usePostPresence.svelte")).usePostPresence,
}));

vi.mock("$lib/realtimeActivity", () => ({
  useRealtimeActivity: () => ({
    getPostViewerMemberIds: () => [],
    registerObservedPost: () => () => undefined,
    registerViewingPost: (postId: string) => {
      mocks.viewing.push(postId);

      return () => {
        mocks.viewing.splice(mocks.viewing.indexOf(postId), 1);
      };
    },
  }),
}));

vi.mock("$lib/stores/appStartup.svelte", () => ({
  useAppStartup: () => undefined,
  useAppStartupReady: () => undefined,
}));

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: "member-theo" }),
}));

vi.mock("$lib/components/circleChat/chat/chatInteraction.svelte", () => ({
  provideChatInteraction: () => ({
    replyTarget: null,
    clearReply: () => undefined,
    editLastOwnMessage: () => false,
    bindComposer: () => () => undefined,
  }),
}));

vi.mock("./PaneComposer.svelte", () => ({ default: () => undefined }));

vi.mock("$lib/components/circleChat/quotes/ChatSelectionHost.svelte", () => ({
  default: () => undefined,
}));

vi.mock("./PaneEventList.svelte", () => ({ default: () => undefined }));

vi.mock("./PaneHeader.svelte", () => ({ default: () => undefined }));

vi.mock("./PaneUnavailable.svelte", () => ({ default: () => undefined }));

interface HarnessOptions {
  readonly initialPostId?: string;
  readonly keyed?: boolean;
}

const mountHarness = (props: HarnessOptions = {}) => {
  const harness = mount(PaneReadHarness, { props, target: document.body });
  flushSync();

  return harness;
};

const settle = async () => {
  flushSync();
  await new Promise((resolve) => setTimeout(resolve, 0));
  flushSync();
};

const sentKeys = () => mocks.mutate.mock.calls.map(([args]) => args);

afterEach(() => {
  document.body.replaceChildren();
  mocks.viewing.splice(0);
});

describe("conversation pane read mark", () => {
  it("sends the conversation's key once the opened pane settles", async () => {
    const harness = mountHarness({ initialPostId: "post-launch" });

    expect(mocks.mutate).not.toHaveBeenCalled();

    await settle();

    expect(sentKeys()).toStrictEqual([{ readKey: NotificationKeys.post("post-launch") }]);

    await unmount(harness);
  });

  it("sends nothing while no pane is open", async () => {
    const harness = mountHarness();

    await settle();

    expect(mocks.mutate).not.toHaveBeenCalled();

    await unmount(harness);
  });

  it("sends the new key when the pane switches to another conversation", async () => {
    const harness = mountHarness({ initialPostId: "post-launch" });

    await settle();
    harness.open("post-offsite");
    await settle();

    expect(sentKeys()).toStrictEqual([
      { readKey: NotificationKeys.post("post-launch") },
      { readKey: NotificationKeys.post("post-offsite") },
    ]);

    await unmount(harness);
  });

  it("sends the new key when a host swaps the conversation without remounting the pane", async () => {
    const harness = mountHarness({ initialPostId: "post-launch", keyed: false });

    await settle();
    harness.open("post-offsite");
    flushSync();

    expect(sentKeys()).toStrictEqual([
      { readKey: NotificationKeys.post("post-launch") },
      { readKey: NotificationKeys.post("post-offsite") },
    ]);

    await unmount(harness);
  });

  it("sends nothing when the pane closes, or when the same conversation stays open", async () => {
    const harness = mountHarness({ initialPostId: "post-launch" });

    await settle();
    harness.open("post-launch");
    flushSync();
    harness.close();
    await settle();

    expect(sentKeys()).toStrictEqual([{ readKey: NotificationKeys.post("post-launch") }]);

    await unmount(harness);

    expect(mocks.mutate).toHaveBeenCalledTimes(1);
  });

  it("sends the key again when the same conversation is opened after closing", async () => {
    const harness = mountHarness({ initialPostId: "post-launch" });

    await settle();
    harness.close();
    flushSync();
    harness.open("post-launch");
    await settle();

    expect(mocks.mutate).toHaveBeenCalledTimes(2);

    await unmount(harness);
  });
});

describe("conversation pane viewing", () => {
  it("reports the open conversation as viewed until the pane closes", async () => {
    const harness = mountHarness({ initialPostId: "post-launch" });

    expect(mocks.viewing).toStrictEqual(["post-launch"]);

    harness.close();
    flushSync();

    expect(mocks.viewing).toStrictEqual([]);

    await unmount(harness);
  });

  it.each([true, false])(
    "moves viewing to the conversation the pane switches to (keyed: %s)",
    async (keyed) => {
      const harness = mountHarness({ initialPostId: "post-launch", keyed });

      harness.open("post-offsite");
      flushSync();

      expect(mocks.viewing).toStrictEqual(["post-offsite"]);

      await unmount(harness);

      expect(mocks.viewing).toStrictEqual([]);
    },
  );

  it("reports nothing while no pane is open", async () => {
    const harness = mountHarness();

    expect(mocks.viewing).toStrictEqual([]);

    await unmount(harness);
  });
});
