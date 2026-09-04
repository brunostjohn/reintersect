import { beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_STARTER_MEMORY } from "./engine";
import {
  STARTER_MEMORY_STORAGE_PREFIX,
  starterMemoryStorageKey,
  useStarterMemory,
} from "./useStarterMemory.svelte";

const MEMBER = "member_abc";

const replayWrites = () => {
  vi.mocked(localStorage.getItem).mockImplementation(
    (key) =>
      [...vi.mocked(localStorage.setItem).mock.calls]
        .reverse()
        .find(([storedKey]) => storedKey === key)?.[1] ?? null,
  );
};

const SEEDED = {
  ...EMPTY_STARTER_MEMORY,
  dealtOn: "2026-09-01",
  dealtKeys: ["generic.unanswered"],
  shuffleCount: 2,
  impressions: { "generic.unanswered": { shown: 1, lastShownOn: "2026-09-01" } },
};

beforeEach(() => {
  vi.clearAllMocks();
  replayWrites();
});

describe("starterMemoryStorageKey", () => {
  it("scopes the key to the member", () => {
    expect(starterMemoryStorageKey(MEMBER)).toBe(`${STARTER_MEMORY_STORAGE_PREFIX}::${MEMBER}`);
  });
});

describe("useStarterMemory", () => {
  it("starts empty when nothing is stored", () => {
    expect(useStarterMemory(() => MEMBER).current).toEqual(EMPTY_STARTER_MEMORY);
  });

  it("reads pre-seeded valid storage as the truth", () => {
    vi.mocked(localStorage.getItem).mockReturnValue(JSON.stringify(SEEDED));

    expect(useStarterMemory(() => MEMBER).current).toEqual(SEEDED);
  });

  it("falls back to empty memory on corrupt json", () => {
    vi.mocked(localStorage.getItem).mockReturnValue("{not json");

    expect(useStarterMemory(() => MEMBER).current).toEqual(EMPTY_STARTER_MEMORY);
  });

  it("falls back to empty memory on a stale shape", () => {
    vi.mocked(localStorage.getItem).mockReturnValue(JSON.stringify({ version: 2, dealtKeys: [] }));

    expect(useStarterMemory(() => MEMBER).current).toEqual(EMPTY_STARTER_MEMORY);
  });

  it("round-trips transitions through storage", () => {
    const store = useStarterMemory(() => MEMBER);

    store.rollDay("2026-09-02");
    store.recordDeal(["a", "b", "c"], "2026-09-02");
    store.recordImpressions({ keys: ["a", "b", "c"], today: "2026-09-02", now: 10 });
    store.recordClick("b");
    store.dismissStarter("c", 11);
    store.dismissConversation({ conversationId: "conv", lastMessageAt: 5, now: 12 });
    store.bumpShuffle();

    expect(localStorage.setItem).toHaveBeenLastCalledWith(
      starterMemoryStorageKey(MEMBER),
      expect.stringContaining('"shuffleCount":1'),
    );
    expect(useStarterMemory(() => MEMBER).current).toEqual({
      version: 1,
      dealtOn: "2026-09-02",
      dealtKeys: ["a", "b", "c"],
      previousDayKeys: [],
      shuffleCount: 1,
      impressions: {
        a: { shown: 1, lastShownOn: "2026-09-02" },
        c: { shown: 1, lastShownOn: "2026-09-02" },
      },
      retiredUntil: {},
      dismissedStarters: { c: 11 },
      dismissedConversations: { conv: { at: 12, lastMessageAt: 5 } },
    });
  });

  it("prunes lapsed entries in place", () => {
    const store = useStarterMemory(() => MEMBER);
    store.dismissConversation({ conversationId: "conv", lastMessageAt: 5, now: 0 });

    store.prune(Number.MAX_SAFE_INTEGER);

    expect(store.current.dismissedConversations).toEqual({});
  });

  it("keeps members apart", () => {
    useStarterMemory(() => MEMBER).bumpShuffle();

    expect(useStarterMemory(() => "member_other").current.shuffleCount).toBe(0);
  });
});
