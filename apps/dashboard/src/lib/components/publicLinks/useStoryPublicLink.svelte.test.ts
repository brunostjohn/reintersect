import type { StoryLinkRow } from "./storySources";
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { useStoryPublicLink } from "./useStoryPublicLink.svelte";

interface FakeQuery {
  readonly name: string;
}

interface FakeResult {
  readonly current?: unknown;
  readonly complete: boolean;
  readonly error?: unknown;
}

const GATE_PENDING = {
  gateReady: false,
  loadFailed: false,
  flagResolved: true,
  visible: true,
  shareable: false,
};

const GATE_SHAREABLE = { ...GATE_PENDING, gateReady: true, shareable: true };

const live = $state({
  chat: { complete: false } as FakeResult,
  gate: { ...GATE_PENDING },
});

vi.mock("@reintersect/zero", () => ({
  queries: { ai: { conversation: vi.fn(() => ({ name: "chat" })) } },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => FakeQuery | undefined) => ({
    get current() {
      return query() === undefined ? undefined : live.chat.current;
    },
    get complete() {
      return query() !== undefined && live.chat.complete;
    },
    get error() {
      return query() === undefined ? undefined : live.chat.error;
    },
  }),
}));

vi.mock("./usePublicLink.svelte", () => ({
  usePublicLink: () => ({
    get gateReady() {
      return live.gate.gateReady;
    },
    get loadFailed() {
      return live.gate.loadFailed;
    },
    get flagResolved() {
      return live.gate.flagResolved;
    },
    get shareable() {
      return live.gate.shareable;
    },
    get visible() {
      return live.gate.visible;
    },
  }),
}));

const story = (overrides: Partial<StoryLinkRow> = {}): StoryLinkRow => ({
  id: "story-1",
  audienceKind: "workspace",
  audienceTeamId: null,
  audienceAgentConversationId: null,
  audienceMemberId: null,
  dismissedAt: null,
  mergedIntoStoryId: null,
  archivedAt: null,
  state: { docRevision: 14 },
  ...overrides,
});

const CHAT_STORY = story({ audienceKind: "agentChat", audienceAgentConversationId: "chat-1" });

const mount = (row: StoryLinkRow | undefined) => {
  const holder: { store?: ReturnType<typeof useStoryPublicLink> } = {};
  const cleanup = $effect.root(() => {
    holder.store = useStoryPublicLink(() => row);
  });

  onTestFinished(cleanup);
  flushSync();

  if (holder.store === undefined) throw new Error("Expected a story public link store");

  return holder.store;
};

beforeEach(() => {
  live.chat = { complete: false };
  live.gate = { ...GATE_PENDING };
});

describe("useStoryPublicLink share gate", () => {
  it("knows nothing before the story row is there", () => {
    live.gate = { ...GATE_SHAREABLE };

    const store = mount(undefined);

    expect(store).toMatchObject({ known: false, shareable: false, source: undefined });
  });

  it("follows the public link gate for a workspace story", () => {
    const store = mount(story());

    expect(store.known).toBe(false);

    live.gate = { ...GATE_SHAREABLE };
    expect(store).toMatchObject({ known: true, shareable: true });
  });

  it("knows once the gate fails or the flag turns out off, and waits on an unresolved flag", () => {
    const store = mount(story());

    live.gate = { ...GATE_PENDING, loadFailed: true };
    expect(store).toMatchObject({ known: true, shareable: false });

    live.gate = { ...GATE_PENDING, visible: false };
    expect(store).toMatchObject({ known: true, shareable: false });

    live.gate = { ...GATE_PENDING, flagResolved: false, visible: false };
    expect(store.known).toBe(false);
  });

  it("waits for an agent chat story's owner row before it knows", () => {
    live.gate = { ...GATE_SHAREABLE };

    const store = mount(CHAT_STORY);

    expect(store).toMatchObject({ known: false, shareable: false, source: undefined });

    live.chat = { current: { id: "chat-1", memberId: "member-1" }, complete: false };
    expect(store.source).toMatchObject({ kind: "story", ownerMemberId: "member-1" });
    expect(store).toMatchObject({ known: true, shareable: true });
  });

  it("knows an agent chat story can't be shared when its chat isn't there", () => {
    live.gate = { ...GATE_SHAREABLE };

    const missing = mount(CHAT_STORY);

    live.chat = { complete: true };
    expect(missing).toMatchObject({ known: true, shareable: false, source: undefined });

    live.chat = { complete: false, error: { message: "boom" } };
    expect(mount(CHAT_STORY)).toMatchObject({ known: true, shareable: false });

    expect(
      mount(story({ audienceKind: "agentChat", audienceAgentConversationId: null })),
    ).toMatchObject({ known: true, shareable: false });
  });
});
