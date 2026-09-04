import { Duration } from "effect";
import { describe, expect, it } from "vitest";
import {
  bumpShuffle,
  CONVERSATION_DISMISSAL_TTL,
  dismissConversation,
  dismissStarter,
  EMPTY_STARTER_MEMORY,
  isConversationDismissed,
  isStarterDismissed,
  isStarterRetired,
  pruneExpired,
  recordClick,
  recordDeal,
  recordImpressions,
  rollDay,
  STARTER_RETIREMENT,
} from "./memory.ts";

const DAY_MS = Duration.toMillis(Duration.days(1));
const KEY = "discuss.just-reading";

describe("recordImpressions", () => {
  it("retires a starter for fourteen days after three impressions on three days", () => {
    const now = 1_000_000;
    const afterDayOne = recordImpressions({
      memory: EMPTY_STARTER_MEMORY,
      keys: [KEY],
      today: "2026-09-01",
      now,
    });
    const afterDayTwo = recordImpressions({
      memory: afterDayOne,
      keys: [KEY],
      today: "2026-09-02",
      now,
    });

    expect(afterDayTwo.impressions[KEY]).toEqual({ shown: 2, lastShownOn: "2026-09-02" });
    expect(isStarterRetired({ memory: afterDayTwo, key: KEY, now })).toBe(false);

    const afterDayThree = recordImpressions({
      memory: afterDayTwo,
      keys: [KEY],
      today: "2026-09-03",
      now,
    });
    const retirement = Duration.toMillis(STARTER_RETIREMENT);

    expect(afterDayThree.impressions[KEY]).toEqual({ shown: 0, lastShownOn: "2026-09-03" });
    expect(afterDayThree.retiredUntil[KEY]).toBe(now + retirement);
    expect(isStarterRetired({ memory: afterDayThree, key: KEY, now })).toBe(true);
    expect(isStarterRetired({ memory: afterDayThree, key: KEY, now: now + retirement - 1 })).toBe(
      true,
    );
    expect(isStarterRetired({ memory: afterDayThree, key: KEY, now: now + retirement })).toBe(
      false,
    );
  });

  it("counts several impressions on one day once", () => {
    const first = recordImpressions({
      memory: EMPTY_STARTER_MEMORY,
      keys: [KEY],
      today: "2026-09-01",
      now: 1,
    });
    const second = recordImpressions({ memory: first, keys: [KEY], today: "2026-09-01", now: 2 });

    expect(second.impressions[KEY]).toEqual({ shown: 1, lastShownOn: "2026-09-01" });
    expect(second).toBe(first);
  });

  it("records every dealt key independently", () => {
    const memory = recordImpressions({
      memory: EMPTY_STARTER_MEMORY,
      keys: ["a", "b"],
      today: "2026-09-01",
      now: 1,
    });

    expect(Object.keys(memory.impressions).sort()).toEqual(["a", "b"]);
  });
});

describe("recordClick", () => {
  it("forgets the impression count for a clicked starter", () => {
    const shown = recordImpressions({
      memory: EMPTY_STARTER_MEMORY,
      keys: [KEY],
      today: "2026-09-01",
      now: 1,
    });
    const clicked = recordClick(shown, KEY);

    expect(clicked.impressions).toEqual({});
    expect(shown.impressions[KEY]).toBeDefined();
  });
});

describe("rollDay", () => {
  it("moves the previous deal aside and resets the shuffle on a new day", () => {
    const dealt = bumpShuffle(
      recordDeal({ memory: EMPTY_STARTER_MEMORY, keys: ["a", "b", "c"], today: "2026-09-01" }),
    );
    const rolled = rollDay(dealt, "2026-09-02");

    expect(rolled).toMatchObject({
      dealtOn: "2026-09-02",
      dealtKeys: [],
      previousDayKeys: ["a", "b", "c"],
      shuffleCount: 0,
    });
  });

  it("is the identity on the same day", () => {
    const dealt = recordDeal({ memory: EMPTY_STARTER_MEMORY, keys: ["a"], today: "2026-09-01" });

    expect(rollDay(dealt, "2026-09-01")).toBe(dealt);
  });
});

describe("dismissStarter", () => {
  it("marks the starter dismissed", () => {
    const memory = dismissStarter({ memory: EMPTY_STARTER_MEMORY, key: KEY, now: 5 });

    expect(isStarterDismissed(memory, KEY)).toBe(true);
    expect(isStarterDismissed(memory, "other")).toBe(false);
    expect(memory.dismissedStarters[KEY]).toBe(5);
  });
});

describe("dismissConversation", () => {
  const dismissed = dismissConversation({
    memory: EMPTY_STARTER_MEMORY,
    conversationId: "conv_1",
    lastMessageAt: 100,
    now: 1000,
  });

  it("hides the conversation only while its last message is unchanged", () => {
    expect(
      isConversationDismissed({ memory: dismissed, conversationId: "conv_1", lastMessageAt: 100 }),
    ).toBe(true);
    expect(
      isConversationDismissed({ memory: dismissed, conversationId: "conv_1", lastMessageAt: 200 }),
    ).toBe(false);
    expect(
      isConversationDismissed({ memory: dismissed, conversationId: "conv_2", lastMessageAt: 100 }),
    ).toBe(false);
  });

  it("expires after the dismissal ttl", () => {
    const ttl = Duration.toMillis(CONVERSATION_DISMISSAL_TTL);
    const kept = pruneExpired(dismissed, 1000 + ttl - 1);
    const expired = pruneExpired(dismissed, 1000 + ttl);

    expect(
      isConversationDismissed({ memory: kept, conversationId: "conv_1", lastMessageAt: 100 }),
    ).toBe(true);
    expect(
      isConversationDismissed({ memory: expired, conversationId: "conv_1", lastMessageAt: 100 }),
    ).toBe(false);
  });
});

describe("pruneExpired", () => {
  it("drops retirements that have lapsed and keeps live ones", () => {
    const memory = {
      ...EMPTY_STARTER_MEMORY,
      retiredUntil: { stale: 500, live: 5000 },
    };
    const pruned = pruneExpired(memory, 1000);

    expect(pruned.retiredUntil).toEqual({ live: 5000 });
    expect(pruned.dismissedConversations).toEqual({});
  });

  it("keeps a retirement that spans more than a day", () => {
    const memory = { ...EMPTY_STARTER_MEMORY, retiredUntil: { [KEY]: 3 * DAY_MS } };

    expect(pruneExpired(memory, DAY_MS).retiredUntil).toEqual({ [KEY]: 3 * DAY_MS });
  });
});

describe("bumpShuffle", () => {
  it("increments the shuffle count without touching the deal", () => {
    const dealt = recordDeal({ memory: EMPTY_STARTER_MEMORY, keys: ["a"], today: "2026-09-01" });
    const bumped = bumpShuffle(bumpShuffle(dealt));

    expect(bumped.shuffleCount).toBe(2);
    expect(bumped.dealtKeys).toEqual(["a"]);
  });
});
