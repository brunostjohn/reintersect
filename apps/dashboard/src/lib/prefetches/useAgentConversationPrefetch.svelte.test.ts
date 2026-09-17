import { flushSync, tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAgentConversationPrefetchIntent } from "./useAgentConversationPrefetch.svelte";

interface PrefetchOptions {
  queries?: { kind: string; args: unknown };
  ttl?: string;
}

const mocks = vi.hoisted(() => ({
  usePrefetch: vi.fn<(options: () => PrefetchOptions) => void>(),
}));

vi.mock("@reintersect/zero", () => ({
  getInitialAgentConversationEventPageQuery: (args: unknown) => ({ kind: "events", args }),
  queries: {
    ai: {
      conversation: (args: unknown) => ({ kind: "conversation", args }),
      queuedMessages: (args: unknown) => ({ kind: "queued", args }),
    },
    posts: { recent: (args: unknown) => ({ kind: "post", args }) },
  },
}));
vi.mock("@reintersect/zero-svelte", () => ({ usePrefetch: mocks.usePrefetch }));

const activeOptions = () =>
  mocks.usePrefetch.mock.calls.map(([get]) => get()).filter(({ queries }) => queries !== undefined);

afterEach(() => {
  document.body.replaceChildren();
  vi.clearAllMocks();
});

const setup = async () => {
  const options = $state({ id: "conversation-a", originPostId: "post-a", enabled: true });
  const node = document.createElement("a");
  document.body.append(node);
  const dispose = $effect.root(() => {
    const prefetch = useAgentConversationPrefetchIntent(() => options);
    const detach = prefetch.intent(node);
    $effect(() => () => detach());
  });
  flushSync();
  await tick();
  return { options, node, dispose };
};

describe("agent conversation prefetch intent", () => {
  it("warms on hover, releases on exit, and can warm the same conversation again", async () => {
    const { node, dispose } = await setup();
    expect(activeOptions()).toEqual([]);
    node.dispatchEvent(new Event("pointerenter"));
    expect(activeOptions()).toHaveLength(4);
    expect(activeOptions().every(({ ttl }) => ttl === "2m")).toBe(true);
    node.dispatchEvent(new Event("pointerleave"));
    expect(activeOptions()).toEqual([]);
    node.dispatchEvent(new Event("pointerenter"));
    expect(activeOptions()).toHaveLength(4);
    dispose();
  });

  it("respects row readiness and updates every query when the target changes", async () => {
    const { options, node, dispose } = await setup();
    options.enabled = false;
    node.dispatchEvent(new Event("pointerenter"));
    expect(activeOptions()).toEqual([]);
    options.enabled = true;
    expect(activeOptions()).toHaveLength(4);
    options.id = "conversation-b";
    options.originPostId = "post-b";
    expect(activeOptions().map(({ queries }) => queries)).toEqual([
      { kind: "conversation", args: { id: "conversation-b" } },
      { kind: "events", args: { conversationId: "conversation-b" } },
      { kind: "queued", args: { conversationId: "conversation-b" } },
      { kind: "post", args: { postIds: ["post-b"] } },
    ]);
    options.enabled = false;
    expect(activeOptions()).toEqual([]);
    dispose();
  });

  it("keeps keyboard focus active after pointer exit and renews after remount", async () => {
    const first = await setup();
    first.node.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    first.node.dispatchEvent(new Event("pointerleave"));
    expect(activeOptions()).toHaveLength(4);
    first.node.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    expect(activeOptions()).toEqual([]);
    first.dispose();
    mocks.usePrefetch.mockClear();
    const second = await setup();
    second.node.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(activeOptions()).toHaveLength(4);
    second.dispose();
  });
});
