import { CIRCLE_AGENT_ACTOR_ID, TYPING_TTL } from "@reintersect/effect/schema";
import { Duration } from "effect";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ChatTypingSlotHarness from "./ChatTypingSlotHarness.test.svelte";

const KAI = "member-kai";

const mocks = vi.hoisted(() => ({
  profiles: [
    {
      id: "member-kai",
      user: { firstName: "Kai", lastName: "Brennan", image: null, imageTransformedAt: null },
    },
  ],
}));

vi.mock("$lib/hooks", async () => {
  const { getContext } = await import("svelte");

  return { useTyping: () => getContext("chat-typing-slot-harness") };
});

vi.mock("./chatInteraction.svelte", () => ({
  useChatInteraction: () => ({ surface: { typingScope: { kind: "circle", teamId: "team-1" } } }),
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => ({ current: mocks.profiles, complete: true, stale: false }),
}));

vi.mock("$lib/utils", () => ({
  dev: false,
  wrapApollo: (key: string | null | undefined) => (key ? `https://apollo.test/${key}` : undefined),
}));

interface HarnessOptions {
  readonly typers: ReadonlyArray<string>;
  readonly latestAgentMessageId: string | null;
  readonly shown?: boolean;
}

const finishedAnimation = () => {
  const animation = {
    currentTime: 0,
    playState: "finished",
    effect: null,
    cancel: () => undefined,
    onfinish: null as (() => void) | null,
  };

  queueMicrotask(() => animation.onfinish?.());

  return animation as unknown as Animation;
};

const mountSlot = ({ typers, latestAgentMessageId, shown = true }: HarnessOptions) => {
  const harness = mount(ChatTypingSlotHarness, {
    props: {
      initialTypers: typers,
      initialLatestAgentMessageId: latestAgentMessageId,
      initialShown: shown,
    },
    target: document.body,
    intro: false,
  });
  flushSync();

  return harness;
};

const typingRow = () => document.body.querySelector("[data-typing-row]");

const typingText = () => document.body.querySelector("[data-chat-typing-slot]")?.textContent ?? "";

const avatarCount = () => document.body.querySelectorAll("[data-typing-avatar]").length;

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverStub {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Object.defineProperty(Element.prototype, "getAnimations", {
    configurable: true,
    value: () => [],
  });
  Object.defineProperty(Element.prototype, "animate", {
    configurable: true,
    writable: true,
    value: finishedAnimation,
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("ChatTypingSlot", () => {
  it("shows Reintersect by name with its mark while it composes a reply", async () => {
    const harness = mountSlot({
      typers: [CIRCLE_AGENT_ACTOR_ID],
      latestAgentMessageId: "agent-reply-1",
    });

    expect(typingText()).toContain("Reintersect is typing…");
    expect(typingText()).not.toMatch(/\bRei\b/);
    expect(avatarCount()).toBe(1);
    expect(document.body.querySelector("[data-typing-avatar] svg")).not.toBeNull();

    await unmount(harness);
  });

  it("shows Reintersect beside a person typing at the same time", async () => {
    const harness = mountSlot({
      typers: [KAI, CIRCLE_AGENT_ACTOR_ID],
      latestAgentMessageId: null,
    });

    expect(typingText()).toContain("Kai Brennan and Reintersect are typing…");
    expect(avatarCount()).toBe(2);

    await unmount(harness);
  });

  it("drops Reintersect in the same update its reply lands, before its typing clears", async () => {
    const harness = mountSlot({
      typers: [KAI, CIRCLE_AGENT_ACTOR_ID],
      latestAgentMessageId: "agent-reply-1",
    });

    harness.setLatestAgentMessageId("agent-reply-2");
    flushSync();

    expect(typingText()).toContain("Kai Brennan is typing…");
    expect(typingText()).not.toContain("Reintersect");
    expect(avatarCount()).toBe(1);

    await unmount(harness);
  });

  it("clears the typing line when Reintersect was the only one typing and its reply lands", async () => {
    const harness = mountSlot({
      typers: [CIRCLE_AGENT_ACTOR_ID],
      latestAgentMessageId: "agent-reply-1",
    });

    harness.setLatestAgentMessageId("agent-reply-2");
    flushSync();

    await vi.waitFor(() => expect(typingRow()).toBeNull());

    await unmount(harness);
  });

  it("shows Reintersect again when it starts composing its next reply", async () => {
    const harness = mountSlot({
      typers: [KAI, CIRCLE_AGENT_ACTOR_ID],
      latestAgentMessageId: "agent-reply-1",
    });

    harness.setLatestAgentMessageId("agent-reply-2");
    flushSync();
    harness.setTypers([KAI]);
    flushSync();
    harness.setTypers([KAI, CIRCLE_AGENT_ACTOR_ID]);
    flushSync();

    expect(typingText()).toContain("Kai Brennan and Reintersect are typing…");

    await unmount(harness);
  });

  it("shows Reintersect again when it is still typing a typing window after a reply landed", async () => {
    vi.useFakeTimers();

    const harness = mountSlot({
      typers: [KAI, CIRCLE_AGENT_ACTOR_ID],
      latestAgentMessageId: "agent-reply-1",
    });

    harness.setLatestAgentMessageId("agent-reply-2");
    flushSync();

    expect(typingText()).not.toContain("Reintersect");

    vi.advanceTimersByTime(Duration.toMillis(TYPING_TTL));
    flushSync();

    expect(typingText()).toContain("Kai Brennan and Reintersect are typing…");

    await unmount(harness);
  });

  it("keeps Reintersect when an older reply of its appears as the chat finishes loading", async () => {
    const harness = mountSlot({
      typers: [KAI, CIRCLE_AGENT_ACTOR_ID],
      latestAgentMessageId: null,
      shown: false,
    });

    expect(typingRow()).toBeNull();

    harness.setShown(true);
    harness.setLatestAgentMessageId("agent-reply-1");
    flushSync();

    expect(typingText()).toContain("Kai Brennan and Reintersect are typing…");

    await unmount(harness);
  });
});
