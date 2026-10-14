import { replyPath } from "@reintersect/effect/schema";
import { cleanup, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
import CirclePage from "./+page.svelte";

interface LinkedReply {
  readonly id: string;
  readonly postId: string;
  readonly repliesToId: string | null;
}

const mocks = vi.hoisted(() => ({
  goto: vi.fn(),
  page: { url: new URL("http://localhost/circles/product"), state: {} },
  surface: { state: "legacy" as "chat" | "legacy" | "pending" },
  replies: new Map<string, LinkedReply>(),
}));

vi.mock("$app/navigation", () => ({ goto: mocks.goto }));
vi.mock("$app/state", () => ({ page: mocks.page }));
vi.mock("./CircleFeed.svelte", async () => ({
  default: (await import("$lib/components/circleChat/shell/PassthroughProbe.test.svelte")).default,
}));
vi.mock("$lib/components/circleChat/shell", () => ({
  CircleChatViewSlot: () => undefined,
  useCircleChatSurface: () => mocks.surface,
}));

const SESSION = { memberId: "member-me", orgId: "org-1", userId: "user-me" };

const fakeZero = {
  clientID: "test",
  context: SESSION,
  current: { preload: vi.fn(() => ({ cleanup: vi.fn(), complete: Promise.resolve() })) },
  destroyView: vi.fn(),
  materialize: (
    _query: unknown,
    _refetch: unknown,
    _options: unknown,
    args: unknown,
    queryName: string | undefined,
  ) => ({
    current:
      queryName === "replies.location" ? mocks.replies.get((args as { id: string }).id) : undefined,
    details: { type: "complete" },
    destroy: vi.fn(),
    updateTTL: vi.fn(),
  }),
};

const renderAt = async (hash: string) => {
  mocks.page.url = new URL(`http://localhost/circles/product${hash}`);

  render(CirclePage, {
    props: { data: { slug: "product" }, params: { slug: "product" } },
    context: new Map([[ZERO_CONTEXT_KEY, fakeZero]]),
  });
  await tick();
};

const legacyBoard = () => screen.queryByTestId("passthrough");

beforeEach(() => {
  mocks.surface.state = "legacy";
  mocks.replies.clear();
});

afterEach(() => {
  cleanup();
});

describe("circle root once chat is off", () => {
  it("opens a chat link to a filed message at its reply in the conversation", async () => {
    mocks.replies.set("message-1", { id: "message-1", postId: "post-1", repliesToId: "reply-0" });

    await renderAt("#chat-message-1");

    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith(
      replyPath({
        teamSlug: "product",
        postId: "post-1",
        replyId: "message-1",
        parentReplyId: "reply-0",
      }),
      { replaceState: true },
    );
    expect(legacyBoard()).toBeNull();
  });

  it("stays on the board for a chat link to a message that isn't in a conversation", async () => {
    await renderAt("#chat-message-2");

    expect(mocks.goto).not.toHaveBeenCalled();
    expect(legacyBoard()).not.toBeNull();
  });

  it("shows the board without a lookup when there's no chat link", async () => {
    await renderAt("");

    expect(mocks.goto).not.toHaveBeenCalled();
    expect(legacyBoard()).not.toBeNull();
  });

  it("leaves chat links to the chat while chat is on", async () => {
    mocks.surface.state = "chat";
    mocks.replies.set("message-1", { id: "message-1", postId: "post-1", repliesToId: null });

    await renderAt("#chat-message-1");

    expect(mocks.goto).not.toHaveBeenCalled();
    expect(legacyBoard()).toBeNull();
  });
});
