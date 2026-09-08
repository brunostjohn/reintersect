import type { ConversationCore } from "$lib/components/agents/conversation";
import type { StarterEntities, UnfinishedConversationRow } from "./engine";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analytics } from "$lib/analytics";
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

const signals = $state({
  entities: ENTITIES,
  candidates: [] as ReadonlyArray<UnfinishedConversationRow>,
  conversationById: new Map(),
  favouriteIds: new Set<string>(),
  codingEnabled: false,
  githubConnected: false,
  continuityReady: true,
  startersSettled: true,
});

vi.mock("./useSuggestionSignals.svelte", () => ({ useSuggestionSignals: () => signals }));

vi.mock("./useStarterMemory.svelte", () => ({ useStarterMemory: () => memory }));
vi.mock("./ContinuitySection.svelte", () => import("./ContinuitySection.test.svelte"));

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
  signals.candidates = [];
  signals.continuityReady = true;
  signals.startersSettled = true;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("NewConversationEmptyState", () => {
  it("shows starters without waiting for continuity and does not count hidden rows", () => {
    signals.continuityReady = false;
    signals.candidates = [
      {
        id: "cached",
        title: "Cached conversation",
        lastMessageAt: Date.now(),
        lastParticipatedAt: Date.now(),
        hasError: false,
        isRunning: true,
        todos: [],
        hasUnreadReply: false,
        repositories: [],
      },
    ];
    renderEmptyState();

    expect(screen.getByRole("button", { name: "Shuffle" })).toBeTruthy();
    expect(screen.queryByText("Cached conversation")).toBeNull();
    expect(analytics.capture).toHaveBeenCalledWith("empty_state_shown", {
      kind: "agents_new_conversation",
      continuity_count: 0,
      starter_count: 3,
    });

    signals.continuityReady = true;
    flushSync();
    expect(screen.getByText("Cached conversation")).toBeTruthy();
    expect(memory.recordDeal).toHaveBeenCalledTimes(1);
    expect(memory.recordImpressions).toHaveBeenCalledTimes(1);
    expect(
      vi.mocked(analytics.capture).mock.calls.filter(([name]) => name === "empty_state_shown"),
    ).toHaveLength(1);
  });

  it("has no skeleton and caps starter waiting even while continuity remains pending", () => {
    vi.useFakeTimers();
    signals.continuityReady = false;
    signals.startersSettled = false;
    renderEmptyState();

    expect(document.querySelector('[aria-hidden="true"]')).toBeNull();
    expect(memory.recordDeal).not.toHaveBeenCalled();
    expect(analytics.capture).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    flushSync();
    expect(screen.getByRole("button", { name: "Shuffle" })).toBeTruthy();
    expect(memory.recordDeal).toHaveBeenCalledTimes(1);

    signals.startersSettled = true;
    flushSync();
    expect(memory.recordDeal).toHaveBeenCalledTimes(1);
  });

  it("reveals completed continuity without waiting for starter data", () => {
    signals.startersSettled = false;
    signals.candidates = [
      {
        id: "fresh",
        title: "Current conversation",
        lastMessageAt: Date.now(),
        lastParticipatedAt: Date.now(),
        hasError: false,
        isRunning: true,
        todos: [],
        hasUnreadReply: false,
        repositories: [],
      },
    ];
    renderEmptyState();

    expect(screen.getByText("Current conversation")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Shuffle" })).toBeNull();
    expect(analytics.capture).toHaveBeenCalledWith("empty_state_shown", {
      kind: "agents_new_conversation",
      continuity_count: 1,
      starter_count: 0,
    });
  });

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
