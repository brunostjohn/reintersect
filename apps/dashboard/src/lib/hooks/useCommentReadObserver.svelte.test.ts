import type { ConversationEventReply } from "$lib/components/teams/postView/types";
import { flushSync } from "svelte";
import { describe, expect, it, vi } from "vitest";
import { useCommentReadObserver } from "./useCommentReadObserver.svelte";

const watermark = vi.hoisted(() => ({ lastSeenTime: 0, complete: true }));

vi.mock("$lib/components/teams/postView/commentSubscriptionState.svelte", () => ({
  useCommentSubscriptionState: () => ({
    get postWatermark() {
      return { lastSeenTime: watermark.lastSeenTime, complete: watermark.complete };
    },
    threadSubscriber: () => undefined,
    get complete() {
      return watermark.complete;
    },
  }),
}));

vi.mock("$lib/components/teams/postView/readMarkQueue.svelte", () => ({
  useReadMarkQueue: () => ({ report: vi.fn() }),
}));

vi.mock("$lib/components/zero", () => ({
  useRowVisibility: () => undefined,
}));

const asReply = (reply: { id: string; createdAt: number }) =>
  ({ ...reply, repliesToId: null }) as unknown as ConversationEventReply;

const mountObserver = (reply: { id: string; createdAt: number }) => {
  const holder: { observer?: ReturnType<typeof useCommentReadObserver> } = {};
  const cleanup = $effect.root(() => {
    holder.observer = useCommentReadObserver(() => ({ reply: asReply(reply) }));
  });

  flushSync();
  const { observer } = holder;
  if (!observer) throw new Error("Expected comment read observer");
  return { cleanup, observer };
};

describe("useCommentReadObserver", () => {
  it("marks a reply seen when the watermark already covers it", () => {
    watermark.lastSeenTime = 200;
    const { cleanup, observer } = mountObserver({ id: "seen-on-load", createdAt: 100 });

    expect(observer.hasSeenReply).toBe(true);

    cleanup();
  });

  it("keeps an unseen reply unseen across remounts after the watermark advances", () => {
    watermark.lastSeenTime = 50;
    const first = mountObserver({ id: "latched-unseen", createdAt: 100 });

    expect(first.observer.hasSeenReply).toBe(false);

    first.cleanup();
    watermark.lastSeenTime = 500;
    const second = mountObserver({ id: "latched-unseen", createdAt: 100 });

    expect(second.observer.hasSeenReply).toBe(false);

    second.cleanup();
  });

  it("evaluates an unlatched reply against the current watermark", () => {
    watermark.lastSeenTime = 500;
    const { cleanup, observer } = mountObserver({ id: "fresh-under-watermark", createdAt: 100 });

    expect(observer.hasSeenReply).toBe(true);

    cleanup();
  });
});
