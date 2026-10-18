import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ChatMessageBody from "./ChatMessageBody.svelte";

const mocks = vi.hoisted(() => ({
  live: false,
  attached: [] as HTMLElement[],
}));

vi.mock("@reintersect/tiptap-svelte", async () => ({
  MaybeStaticContent: (await import("./MaybeStaticContentFixture.test.svelte")).default,
  READ_ONLY_COMPACT_CONFIG: {},
  useRichContentInteractive: () => ({
    get current() {
      return mocks.live;
    },
  }),
}));

vi.mock("@reintersect/tiptap-svelte/imageColumns", () => ({ REPLY_IMAGE_COLUMN: "reply" }));

vi.mock("$lib/components/circleChat/chat/chatInteraction.svelte", () => ({
  useChatInteraction: () => ({ surface: { reactionTeamId: "team-launch" } }),
}));

vi.mock("$lib/components/textReactions/quoteFromSelection", () => ({
  buildQuoteFromSelection: () => ({ type: "paragraph" }),
}));

vi.mock("$lib/components/textReactions/anchoredReactionSurface.svelte", () => ({
  useAnchoredReactionSurface: () => ({
    attachment: (element: HTMLElement) => {
      mocks.attached.push(element);

      return () => {
        mocks.attached = mocks.attached.filter((attached) => attached !== element);
      };
    },
  }),
}));

const CONTENT = { type: "doc", content: [{ type: "paragraph" }] };

const mountBody = () => {
  render(ChatMessageBody, { messageId: "m-1", content: CONTENT, memoKey: "m-1:1" });
  flushSync();

  return screen.getByTestId("chat-body");
};

afterEach(() => {
  cleanup();
  mocks.live = false;
  mocks.attached = [];
});

describe("ChatMessageBody quote surface", () => {
  it("leaves a static row's body unregistered", () => {
    const body = mountBody();

    expect(mocks.attached).toHaveLength(0);
    expect(body.dataset.anchorKind).toBe("reply");
    expect(body.dataset.anchorId).toBe("m-1");
  });

  it("leaves a live row's body unregistered until it is engaged", () => {
    mocks.live = true;
    mountBody();

    expect(mocks.attached).toHaveLength(0);
  });

  it("registers a static body as soon as a selection drag presses on it", async () => {
    const body = mountBody();

    await fireEvent.pointerDown(body);
    flushSync();

    expect(mocks.attached).toEqual([body]);
  });

  it("registers the body when a keyboard selection starts inside it", async () => {
    const body = mountBody();

    await fireEvent(body, new Event("selectstart", { bubbles: true }));
    flushSync();

    expect(mocks.attached).toEqual([body]);
  });

  it("registers the body once across repeated presses", async () => {
    const body = mountBody();

    await fireEvent.pointerDown(body);
    await fireEvent.pointerDown(body);
    flushSync();

    expect(mocks.attached).toEqual([body]);
  });
});
