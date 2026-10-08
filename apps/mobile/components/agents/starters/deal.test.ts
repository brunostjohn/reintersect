/// <reference types="jest" />

import type { StarterEntities, StarterPick } from "./types";
import { Array, Option } from "effect";
import { dealStarters, STARTER_DEAL_SIZE, STARTER_MIN_CATEGORIES } from "./deal";
import { bumpShuffle, dismissStarter, EMPTY_STARTER_MEMORY, recordDeal, rollDay } from "./memory";
import { STARTER_POOL } from "./starterPool";

const NOW = 1_800_000_000_000;
const MEMBER = "member_1";
const TODAY = "2026-09-02";
const TOMORROW = "2026-09-03";

const SAMPLE_ENTITIES: StarterEntities = {
  circles: [
    { id: "c1", name: "Design", hasUnread: false },
    { id: "c2", name: "Engineering", hasUnread: true },
  ],
  unreadPosts: [{ postId: "p1", title: "Q3 roadmap", circleName: "Design" }],
  recentPosts: [{ postId: "p2", title: "Retro notes", circleName: null }],
  actionOwnerDecisions: [{ postId: "d1", title: "Ship v2" }],
  recentSearches: ["billing"],
  repositories: [
    { repositoryId: "r1", fullName: "acme/api", openedBefore: true },
    { repositoryId: "r2", fullName: "acme/web", openedBefore: false },
  ],
  openPullRequests: [{ fullName: "acme/api", number: 42 }],
  codingEnabled: true,
};

const EMPTY_STARTER_ENTITIES: StarterEntities = {
  circles: [],
  unreadPosts: [],
  recentPosts: [],
  actionOwnerDecisions: [],
  recentSearches: [],
  repositories: [],
  openPullRequests: [],
  codingEnabled: false,
};

const EXPECTED_TEXT: Record<string, string> = {
  "discuss.catch-up-circle": "Catch me up on what happened in Engineering this week",
  "discuss.summarize-post": 'Summarize the replies on "Q3 roadmap"',
  "discuss.reply-draft": 'Draft a reply to "Q3 roadmap" that answers the open questions',
  "discuss.just-reading":
    "What was I just reading? Summarize it and list anything I should respond to",
  "decide.decision-to-tasks": 'Turn the decision "Ship v2" into a task list with owners',
  "decide.my-action-items":
    "List the action items I own across recent decisions and what is blocking each",
  "do.repo-tests": "Open acme/api and run the test suite, then fix anything failing",
  "do.pr-reviews": "Check the reviews on PR #42 in acme/api and address them",
  "do.repo-explore": "Open acme/web and explain how it is organised",
  "generic.weekly-status": "Write a status update from my posts and replies this week",
  "generic.search-recent": 'Find everything about "billing" and summarize where it stands',
  "discuss.unanswered": "Find posts in my circles with unanswered questions",
  "decide.decisions-without-followup":
    "Find decisions I own with no follow-up in the last two weeks",
};

const NO_REQUIREMENT_KEYS = new Set([
  "discuss.just-reading",
  "generic.weekly-status",
  "discuss.unanswered",
  "decide.decisions-without-followup",
]);

const ENTITY_FILLED_KEYS = new Set(
  STARTER_POOL.filter((starter) => starter.entityFilled).map((starter) => starter.key),
);

const pickFirst: StarterPick = (items) => Array.head(items);

const starterByKey = (key: string) => {
  const starter = STARTER_POOL.find((candidate) => candidate.key === key);
  if (starter === undefined) throw new Error(`missing starter ${key}`);

  return starter;
};

const NO_REQUIREMENT_CATEGORY_COUNT = new Set(
  Array.map([...NO_REQUIREMENT_KEYS], (key) => starterByKey(key).category),
).size;

const deal = (overrides: Partial<Parameters<typeof dealStarters>[0]> = {}) =>
  dealStarters({
    pool: STARTER_POOL,
    entities: SAMPLE_ENTITIES,
    memory: EMPTY_STARTER_MEMORY,
    memberId: MEMBER,
    today: TODAY,
    now: NOW,
    ...overrides,
  });

const keysOf = (dealt: ReturnType<typeof dealStarters>) => dealt.map((starter) => starter.key);

describe("STARTER_POOL", () => {
  it("lists every starter exactly once", () => {
    expect(STARTER_POOL.map((starter) => starter.key).sort()).toEqual(
      Object.keys(EXPECTED_TEXT).sort(),
    );
  });

  it.each(STARTER_POOL.map((starter) => [starter.key, starter] as const))(
    "%s renders its copy from sample entities",
    (key, starter) => {
      expect(starter.text(SAMPLE_ENTITIES, pickFirst)).toEqual(Option.some(EXPECTED_TEXT[key]));
    },
  );

  it.each(STARTER_POOL.map((starter) => [starter.key, starter] as const))(
    "%s honours its entity requirement against empty entities",
    (key, starter) => {
      const rendered = starter.text(EMPTY_STARTER_ENTITIES, pickFirst);

      expect(Option.isSome(rendered)).toBe(NO_REQUIREMENT_KEYS.has(key));
    },
  );

  it("falls back from unread circles to any circle", () => {
    const entities = {
      ...SAMPLE_ENTITIES,
      circles: [{ id: "c1", name: "Design", hasUnread: false }],
    };

    expect(starterByKey("discuss.catch-up-circle").text(entities, pickFirst)).toEqual(
      Option.some("Catch me up on what happened in Design this week"),
    );
  });

  it("drafts a reply to a recent post when nothing is unread", () => {
    const entities = { ...SAMPLE_ENTITIES, unreadPosts: [] };

    expect(starterByKey("discuss.reply-draft").text(entities, pickFirst)).toEqual(
      Option.some('Draft a reply to "Retro notes" that answers the open questions'),
    );
    expect(starterByKey("discuss.summarize-post").text(entities, pickFirst)).toEqual(Option.none());
  });

  it("keeps coding starters off when coding is disabled", () => {
    const entities = { ...SAMPLE_ENTITIES, codingEnabled: false };

    for (const key of ["do.repo-tests", "do.pr-reviews", "do.repo-explore"]) {
      expect(starterByKey(key).text(entities, pickFirst)).toEqual(Option.none());
    }
  });

  it("only offers exploration for repositories not opened before", () => {
    const entities = {
      ...SAMPLE_ENTITIES,
      repositories: [{ repositoryId: "r1", fullName: "acme/api", openedBefore: true }],
    };

    expect(starterByKey("do.repo-explore").text(entities, pickFirst)).toEqual(Option.none());
  });
});

describe("dealStarters", () => {
  it("keeps a starter's entity choice stable when unrelated entities arrive late", () => {
    const early = deal({
      entities: { ...SAMPLE_ENTITIES, repositories: [], openPullRequests: [] },
    });
    const late = deal();
    const catchUpEarly = early.find((starter) => starter.key === "discuss.catch-up-circle");
    const catchUpLate = late.find((starter) => starter.key === "discuss.catch-up-circle");

    if (catchUpEarly !== undefined && catchUpLate !== undefined) {
      expect(catchUpLate.text).toBe(catchUpEarly.text);
    }
    expect(starterByKey("discuss.catch-up-circle").text(SAMPLE_ENTITIES, pickFirst)).toEqual(
      Option.some(EXPECTED_TEXT["discuss.catch-up-circle"]),
    );
  });

  it("deals the same starters for the same inputs", () => {
    expect(deal()).toEqual(deal());
    expect(deal()).toHaveLength(STARTER_DEAL_SIZE);
    expect(deal().map((starter) => starter.position)).toEqual([0, 1, 2]);
  });

  it("deals differently on a new day and skips yesterday's keys", () => {
    const yesterday = keysOf(deal());
    const memory = rollDay(
      recordDeal({ memory: EMPTY_STARTER_MEMORY, keys: yesterday, today: TODAY }),
      TOMORROW,
    );
    const today = keysOf(deal({ memory, today: TOMORROW }));

    expect(today).not.toEqual(yesterday);
    expect(today.filter((key) => yesterday.includes(key))).toEqual([]);
  });

  it("varies by member", () => {
    expect(keysOf(deal({ memberId: "member_2" }))).not.toEqual(keysOf(deal()));
  });

  it("leaves out dismissed and retired starters", () => {
    const [first, second] = keysOf(deal());
    const memory = {
      ...dismissStarter({ memory: EMPTY_STARTER_MEMORY, key: first, now: NOW }),
      retiredUntil: { [second]: NOW + 1 },
    };
    const next = keysOf(deal({ memory }));

    expect(next).not.toContain(first);
    expect(next).not.toContain(second);
    expect(next).toHaveLength(STARTER_DEAL_SIZE);
  });

  it("offers an expired retirement again", () => {
    const [first] = keysOf(deal());
    const memory = { ...EMPTY_STARTER_MEMORY, retiredUntil: { [first]: NOW } };

    expect(keysOf(deal({ memory }))).toContain(first);
  });

  it("prefers entity-filled starters over generic copy", () => {
    for (const key of keysOf(deal())) expect(ENTITY_FILLED_KEYS.has(key)).toBe(true);
  });

  it("spans three categories when the pool allows it", () => {
    const categories = new Set(deal().map((starter) => starter.category));

    expect(categories.size).toBeGreaterThanOrEqual(STARTER_MIN_CATEGORIES);
  });

  it("reshuffles into unseen starters after a shuffle", () => {
    const first = keysOf(deal());
    const memory = bumpShuffle(
      recordDeal({ memory: EMPTY_STARTER_MEMORY, keys: first, today: TODAY }),
    );
    const reshuffled = keysOf(deal({ memory }));

    expect(reshuffled).not.toEqual(first);
    expect(reshuffled.filter((key) => first.includes(key))).toEqual([]);
    expect(reshuffled).toHaveLength(STARTER_DEAL_SIZE);
  });

  it("keeps the first deal of the day available before any shuffle", () => {
    const first = keysOf(deal());
    const memory = recordDeal({ memory: EMPTY_STARTER_MEMORY, keys: first, today: TODAY });

    expect(keysOf(deal({ memory }))).toEqual(first);
  });

  it("refills from excluded starters when too few remain", () => {
    const pool = STARTER_POOL.filter((starter) => NO_REQUIREMENT_KEYS.has(starter.key));
    const memory = {
      ...EMPTY_STARTER_MEMORY,
      previousDayKeys: [...NO_REQUIREMENT_KEYS].slice(0, 3),
    };
    const dealt = keysOf(deal({ pool, memory, entities: EMPTY_STARTER_ENTITIES }));

    expect(dealt).toHaveLength(STARTER_DEAL_SIZE);
    expect(dealt[0]).toBe([...NO_REQUIREMENT_KEYS][3]);
  });

  it("still deals three generic starters with no entities", () => {
    const dealt = deal({ entities: EMPTY_STARTER_ENTITIES });

    expect(dealt).toHaveLength(STARTER_DEAL_SIZE);
    for (const starter of dealt) expect(NO_REQUIREMENT_KEYS.has(starter.key)).toBe(true);
    expect(new Set(dealt.map((starter) => starter.category)).size).toBe(
      NO_REQUIREMENT_CATEGORY_COUNT,
    );
  });

  it("renders the text it deals", () => {
    for (const starter of deal()) {
      expect(starter.text).toBe(EXPECTED_TEXT[starter.key]);
    }
  });
});
