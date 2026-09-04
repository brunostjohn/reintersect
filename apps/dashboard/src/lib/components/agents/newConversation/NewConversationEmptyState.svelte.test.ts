import type { ConversationCore } from "$lib/components/agents/conversation";
import type { StarterEntities } from "./engine";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_STARTER_MEMORY } from "./engine";
import NewConversationEmptyState from "./NewConversationEmptyState.svelte";

const ENTITIES: StarterEntities = {
  circles: [],
  unreadPosts: [],
  recentPosts: [],
  recentPeople: [],
  actionOwnerDecisions: [],
  recentSearches: [],
  repositories: [],
  openPullRequests: [],
  codingEnabled: false,
  agentNoun: "agent",
};

const gate = $state({ blocked: false });

const memoryState = $state({ ...EMPTY_STARTER_MEMORY });

const memory = {
  get current() {
    return memoryState;
  },
  prune: vi.fn(),
  rollDay: vi.fn(),
  recordDeal: vi.fn((keys: ReadonlyArray<string>, today: string) => {
    memoryState.dealtKeys = keys;
    memoryState.dealtOn = today;
  }),
  recordImpressions: vi.fn(),
  recordClick: vi.fn(),
  dismissStarter: vi.fn(),
  dismissConversation: vi.fn(),
  bumpShuffle: vi.fn(() => {
    memoryState.shuffleCount += 1;
  }),
};

const signals = {
  entities: ENTITIES,
  candidates: [],
  conversationById: new Map(),
  favouriteIds: new Set<string>(),
  codingEnabled: false,
  githubConnected: false,
  loading: false,
  settled: true,
};

vi.mock("./useSuggestionSignals.svelte", () => ({ useSuggestionSignals: () => signals }));

vi.mock("./useStarterMemory.svelte", () => ({ useStarterMemory: () => memory }));

vi.mock("$lib/components/agents/hooks", () => ({ useModelProviderGate: () => gate }));

vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: "member-1", orgId: "org-1" }),
}));
vi.mock("$lib/hooks", () => ({ useOrgPermissions: () => ({ hasRole: () => true }) }));

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

const core = { fillComposer: vi.fn() } as unknown as ConversationCore;

const renderEmptyState = () => {
  render(NewConversationEmptyState, { props: { core } });
  flushSync();
};

const dealtKeys = () => memory.recordDeal.mock.calls[0]?.[0];

const impressedKeys = () => memory.recordImpressions.mock.calls[0]?.[0];

beforeEach(() => {
  Object.assign(memoryState, EMPTY_STARTER_MEMORY);
  gate.blocked = false;
});

afterEach(cleanup);

describe("NewConversationEmptyState", () => {
  it("deals without counting an impression while the provider gate hides starters", () => {
    gate.blocked = true;

    renderEmptyState();

    expect(memory.recordDeal).toHaveBeenCalledTimes(1);
    expect(memory.recordImpressions).not.toHaveBeenCalled();
  });

  it("counts one impression for the starters it shows", () => {
    renderEmptyState();

    expect(memory.recordImpressions).toHaveBeenCalledTimes(1);
    expect(impressedKeys()).toEqual({
      keys: dealtKeys(),
      today: expect.any(String),
      now: expect.any(Number),
    });
  });

  it("keeps one impression when the same deal is shown again", () => {
    renderEmptyState();

    gate.blocked = true;
    flushSync();
    gate.blocked = false;
    flushSync();

    expect(memory.recordImpressions).toHaveBeenCalledTimes(1);
  });

  it("counts a fresh impression for a shuffled deal", async () => {
    renderEmptyState();

    await fireEvent.click(screen.getByRole("button", { name: "Shuffle" }));

    expect(memory.recordDeal).toHaveBeenCalledTimes(2);
    expect(memory.recordImpressions).toHaveBeenCalledTimes(2);
  });
});
