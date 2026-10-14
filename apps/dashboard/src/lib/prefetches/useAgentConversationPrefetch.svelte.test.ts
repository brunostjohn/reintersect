import type { ConversationType } from "@reintersect/database/browser";
import { getAgentConversationOpenQueries } from "@reintersect/zero";
import { flushSync, tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAgentConversationPrefetchIntent } from "./useAgentConversationPrefetch.svelte";
import { PREFETCH_INTENT_REST_MS } from "./usePrefetchIntent.svelte";

interface QueryIdentitySource {
  query: { queryName: string };
  args: unknown;
}

interface PrefetchOptions {
  queries?: QueryIdentitySource;
  ttl?: string;
}

interface Origin {
  initiatedFromPostId: string | null;
  copiedFromId: string | null;
  conversationType?: ConversationType;
}

interface IntentOptions {
  id: string;
  origin: Origin;
  enabled: boolean;
}

const mocks = vi.hoisted(() => ({
  usePrefetch: vi.fn<(options: () => PrefetchOptions) => void>(),
}));

vi.mock("@reintersect/zero-svelte", () => ({ usePrefetch: mocks.usePrefetch }));

const queryIdentity = ({ query, args }: QueryIdentitySource) =>
  `${query.queryName}:${JSON.stringify(args)}`;

const activeOptions = () =>
  mocks.usePrefetch.mock.calls.map(([get]) => get()).filter(({ queries }) => queries !== undefined);

const activeIdentities = () =>
  activeOptions().flatMap(({ queries }) => (queries === undefined ? [] : [queryIdentity(queries)]));

const destinationIdentities = (options: Parameters<typeof getAgentConversationOpenQueries>[0]) =>
  Object.values(getAgentConversationOpenQueries(options)).flatMap((query) =>
    query === undefined ? [] : [queryIdentity(query)],
  );

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.clearAllMocks();
  vi.useRealTimers();
});

const hover = (node: HTMLElement) => {
  const move = new Event("pointermove");

  Object.defineProperties(move, {
    pointerType: { value: "mouse" },
    movementX: { value: 3 },
    movementY: { value: 0 },
  });
  node.dispatchEvent(new Event("pointerenter"));
  node.dispatchEvent(move);
  vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS);
  flushSync();
};

const setup = async () => {
  const options = $state<IntentOptions>({
    id: "conversation-a",
    origin: { initiatedFromPostId: "post-a", copiedFromId: null },
    enabled: true,
  });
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
  it("warms exactly the queries the opened chat mounts on its first frame", async () => {
    const { options, node, dispose } = await setup();
    hover(node);
    expect(activeIdentities()).toEqual(
      destinationIdentities({ conversationId: "conversation-a", initiatedFromPostId: "post-a" }),
    );
    options.origin = { initiatedFromPostId: null, copiedFromId: "conversation-z" };
    expect(activeIdentities()).toEqual(
      destinationIdentities({ conversationId: "conversation-a", copiedFromId: "conversation-z" }),
    );
    options.origin = { initiatedFromPostId: null, copiedFromId: null };
    expect(activeIdentities()).toEqual(destinationIdentities({ conversationId: "conversation-a" }));
    dispose();
  });

  it("warms the activity tasks of a harness chat whose agent has activity", async () => {
    const { options, node, dispose } = await setup();
    const opened = { conversationId: "conversation-a", initiatedFromPostId: "post-a" };
    hover(node);
    expect(activeIdentities()).toEqual(destinationIdentities(opened));
    options.origin = { ...options.origin, conversationType: "claudeCode" };
    expect(activeIdentities()).toEqual(destinationIdentities({ ...opened, activity: true }));
    expect(activeOptions()).toHaveLength(8);
    expect(activeOptions().every(({ ttl }) => ttl === "2m")).toBe(true);
    dispose();
  });

  it("never warms activity tasks for a Reintersect chat", async () => {
    const { options, node, dispose } = await setup();
    const opened = { conversationId: "conversation-a", initiatedFromPostId: "post-a" };
    hover(node);
    options.origin = { ...options.origin, conversationType: "reintersect" };
    expect(activeIdentities()).toEqual(destinationIdentities(opened));
    options.origin = { ...options.origin, conversationType: "codex" };
    expect(activeIdentities()).toEqual(destinationIdentities({ ...opened, activity: true }));
    dispose();
  });

  it("warms on hover, releases on exit, and can warm the same conversation again", async () => {
    const { node, dispose } = await setup();
    expect(activeOptions()).toEqual([]);
    hover(node);
    expect(activeOptions()).toHaveLength(6);
    expect(activeOptions().every(({ ttl }) => ttl === "2m")).toBe(true);
    node.dispatchEvent(new Event("pointerleave"));
    expect(activeOptions()).toEqual([]);
    hover(node);
    expect(activeOptions()).toHaveLength(6);
    dispose();
  });

  it("respects row readiness and updates every query when the target changes", async () => {
    const { options, node, dispose } = await setup();
    options.enabled = false;
    hover(node);
    expect(activeOptions()).toEqual([]);
    options.enabled = true;
    expect(activeOptions()).toHaveLength(6);
    options.id = "conversation-b";
    options.origin = { initiatedFromPostId: "post-b", copiedFromId: null };
    expect(activeIdentities()).toEqual(
      destinationIdentities({ conversationId: "conversation-b", initiatedFromPostId: "post-b" }),
    );
    options.enabled = false;
    expect(activeOptions()).toEqual([]);
    dispose();
  });

  it("keeps keyboard focus active after pointer exit and renews after remount", async () => {
    const first = await setup();
    first.node.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    first.node.dispatchEvent(new Event("pointerleave"));
    expect(activeOptions()).toHaveLength(6);
    first.node.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    expect(activeOptions()).toEqual([]);
    first.dispose();
    mocks.usePrefetch.mockClear();
    const second = await setup();
    second.node.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(activeOptions()).toHaveLength(6);
    second.dispose();
  });
});
