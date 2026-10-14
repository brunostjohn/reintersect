import type { Hit } from "meilisearch";
import type { CircleMembershipRow, PersonRow } from "$lib/search/zeroInstant.svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mergeRosterMentions } from "./rosterMentions";
import { createMentionInstant, createMentionSearch } from "./searchMentions";

const { multiSearch } = vi.hoisted(() => ({
  multiSearch: vi.fn((): Promise<{ hits: Hit[] }> => Promise.resolve({ hits: [] })),
}));

vi.mock("meilisearch", () => ({
  Meilisearch: vi.fn(function Meilisearch() {
    return { multiSearch };
  }),
}));

vi.mock("$lib/constants", () => ({
  localRuntime: false,
  MEILISEARCH_URL: "https://search.example.com",
}));

const auth = {
  memberId: "member-self",
  meilisearchToken: "tenant-token",
  userId: "user-1",
};

const noFrecency = { scoreFor: () => 0 };

const person = (id: string, name: string) =>
  ({ id, subtitle: null, user: { name, image: null } }) as unknown as PersonRow;

const circle = (id: string, name: string) =>
  ({ team: { id, name, emoji: "💬", image: null } }) as unknown as CircleMembershipRow;

interface SearchFixture {
  people?: PersonRow[];
  circles?: CircleMembershipRow[];
  scores?: Record<string, number>;
  userId?: string;
  agentConversationsEnabled?: boolean;
}

const searchWith = ({
  people = [],
  circles = [],
  scores = {},
  userId,
  agentConversationsEnabled = true,
}: SearchFixture = {}) =>
  createMentionSearch({
    auth: { ...auth, ...(userId === undefined ? {} : { userId }) },
    people: () => people,
    circles: () => circles,
    frecency: { scoreFor: (key) => scores[key] ?? 0 },
    imageResolver: (image) => image ?? undefined,
    agentConversationsEnabled: () => agentConversationsEnabled,
  });

const postHit = (id: string, title: string): Hit => ({
  _federation: { indexUid: "posts", queriesPosition: 0, weightedRankingScore: 1 },
  author: { avatar: null, name: "Ada Author" },
  circle: { emoji: "💬", name: "General" },
  id,
  titleWithoutMarkdown: title,
});

const MEMBERS_QUERY = {
  attributesToSearchOn: ["name", "firstName", "lastName", "subtitle"],
  federationOptions: { weight: 2 },
  indexUid: "members",
  q: "Ada",
  filter: "deactivated = false",
  rankingScoreThreshold: 0.2,
};

const CIRCLES_QUERY = {
  attributesToSearchOn: ["name", "slug"],
  indexUid: "circles",
  q: "Ada",
  rankingScoreThreshold: 0.2,
};

const POSTS_QUERY = {
  attributesToSearchOn: [
    "titleWithoutMarkdown",
    "authorName",
    "betterTitle",
    "summaryWithoutMarkdown",
  ],
  indexUid: "posts",
  q: "Ada",
  rankingScoreThreshold: 0.2,
};

const AGENT_CONVERSATIONS_QUERY = {
  attributesToSearchOn: ["title", "summary"],
  indexUid: "agentConversations",
  q: "Ada",
  rankingScoreThreshold: 0.2,
};

const ALL_QUERIES = {
  federation: { limit: 20 },
  queries: [MEMBERS_QUERY, CIRCLES_QUERY, POSTS_QUERY, AGENT_CONVERSATIONS_QUERY],
};

beforeEach(() => {
  multiSearch.mockClear();
});

describe("createMentionSearch", () => {
  it("queries every index with keyword search while Zero lists are empty", async () => {
    await searchWith()("Ada");

    expect(multiSearch).toHaveBeenCalledWith(ALL_QUERIES, {
      headers: { "X-MS-USER-ID": "user-1" },
      signal: undefined,
    });
  });

  it("keeps querying every index once people and circles are in memory", async () => {
    await searchWith({
      people: [person("member-1", "Ada Lovelace")],
      circles: [circle("circle-1", "Ada fans")],
    })("Ada");

    expect(multiSearch).toHaveBeenCalledWith(ALL_QUERIES, {
      headers: { "X-MS-USER-ID": "user-1" },
      signal: undefined,
    });
  });

  it("fills a missing avatar from the index hit for an in-memory person", async () => {
    multiSearch.mockResolvedValueOnce({
      hits: [
        {
          _federation: { indexUid: "members", queriesPosition: 0, weightedRankingScore: 1 },
          id: "member-1",
          name: "Ada Lovelace",
          avatar: "https://cdn.example/ada.png",
        },
      ],
    });

    const results = await searchWith({ people: [person("member-1", "Ada Lovelace")] })("Ada");

    expect(results).toEqual([
      {
        id: "member-1",
        type: "person",
        text: "Ada Lovelace",
        imageUrl: "https://cdn.example/ada.png",
        subtitle: null,
      },
    ]);
  });

  it("merges in-memory matches over index hits and excludes the caller", async () => {
    multiSearch.mockResolvedValueOnce({
      hits: [
        postHit("post-1", "Ada planning"),
        {
          _federation: { indexUid: "members", queriesPosition: 0, weightedRankingScore: 1 },
          id: "member-1",
          name: "Stale Ada",
        },
      ],
    });

    const results = await searchWith({
      people: [
        person("member-self", "Ada Self"),
        person("member-1", "Ada Lovelace"),
        person("member-2", "Grace Hopper"),
      ],
      circles: [circle("circle-1", "Ada fans"), circle("circle-2", "Design")],
    })("Ada");

    expect(results.map(({ type, id, text }) => `${type}:${id}:${text}`)).toEqual([
      "person:member-1:Ada Lovelace",
      "circle:circle-1:Ada fans",
      "post:post-1:Ada planning",
    ]);
  });

  it("bylines a post hit from its author name when the hit carries no member author", async () => {
    const { author: _, ...appPostHit } = postHit("post-app", "Ada deploy");

    multiSearch.mockResolvedValueOnce({ hits: [{ ...appPostHit, authorName: "Deploy bot" }] });

    const results = await searchWith()("Ada");

    expect(results).toEqual([
      expect.objectContaining({
        id: "post-app",
        type: "post",
        imageUrl: null,
        subtitle: "by Deploy bot · General",
      }),
    ]);
  });

  it("titles a conversation derived from chat by its machine title and drops the byline", async () => {
    const { author: _, ...derivedHit } = postHit("post-derived", "");

    multiSearch.mockResolvedValueOnce({
      hits: [
        {
          ...derivedHit,
          authorKind: "agent",
          authorName: "Reintersect",
          betterTitle: "Weekly planning call moved to Tuesday at 10am",
        },
      ],
    });

    const results = await searchWith()("planning");

    expect(results).toEqual([
      expect.objectContaining({
        id: "post-derived",
        type: "post",
        text: "Weekly planning call moved to Tuesday at 10am",
        imageUrl: null,
        contextLabel: "General",
        subtitle: "General",
      }),
    ]);
  });

  it("keeps the written title over the machine title for a post hit", async () => {
    multiSearch.mockResolvedValueOnce({
      hits: [{ ...postHit("post-1", "Ada planning"), betterTitle: "Planning with Ada" }],
    });

    const results = await searchWith()("Ada");

    expect(results).toEqual([
      expect.objectContaining({
        id: "post-1",
        text: "Ada planning",
        subtitle: "by Ada Author · General",
      }),
    ]);
  });

  it("falls back to the untitled label when a post hit has neither title", async () => {
    multiSearch.mockResolvedValueOnce({ hits: [postHit("post-blank", "")] });

    const results = await searchWith()("Ada");

    expect(results).toEqual([
      expect.objectContaining({ id: "post-blank", text: "Untitled conversation" }),
    ]);
  });

  it("prioritizes people while preserving federation order within each tier", async () => {
    multiSearch.mockResolvedValueOnce({
      hits: [
        postHit("post-prefix", "Ada planning"),
        {
          _federation: { indexUid: "circles", queriesPosition: 1, weightedRankingScore: 0.8 },
          id: "circle-prefix",
          name: "Ada discussion",
        },
        {
          _federation: { indexUid: "members", queriesPosition: 0, weightedRankingScore: 1 },
          id: "person-prefix",
          name: "Ada Lovelace",
        },
        {
          _federation: { indexUid: "members", queriesPosition: 0, weightedRankingScore: 0.7 },
          id: "person-other",
          name: "Grace Ada",
        },
      ],
    });

    const results = await createMentionSearch({
      auth,
      people: () => [],
      circles: () => [],
      frecency: noFrecency,
      imageResolver: () => undefined,
      agentConversationsEnabled: () => true,
    })("Ada");

    expect(results.map(({ id }) => id)).toEqual([
      "person-prefix",
      "person-other",
      "post-prefix",
      "circle-prefix",
    ]);
  });

  it("ranks a person matched by surname above content titled with the query", async () => {
    multiSearch.mockResolvedValueOnce({
      hits: [postHit("post-prefix", "Powers roadmap"), postHit("post-word", "Q4 powers review")],
    });

    const people = [person("member-1", "Austin Powers")];
    const results = await searchWith({ people })("powers");
    const instant = createMentionInstant({
      auth,
      people: () => people,
      circles: () => [],
      frecency: noFrecency,
      imageResolver: () => undefined,
      agentConversationsEnabled: () => true,
    })("powers");

    expect(results.map(({ id }) => id)).toEqual(["member-1", "post-prefix", "post-word"]);
    expect(instant.map(({ id }) => id)).toEqual(["member-1"]);
    expect(
      mergeRosterMentions({
        items: results,
        candidates: [
          {
            actorId: null,
            item: { id: "roster-person", type: "person", text: "Sam Powers" },
          },
        ],
        query: "powers",
      }).map(({ id }) => id),
    ).toEqual(["member-1", "roster-person", "post-prefix", "post-word"]);
  });

  it("matches name words split by hyphens and apostrophes", async () => {
    multiSearch.mockResolvedValueOnce({
      hits: [postHit("post-luc", "Luc planning")],
    });

    const search = searchWith({
      people: [person("member-luc", "Jean-Luc Picard"), person("member-neil", "Mary O'Neil")],
    });

    expect((await search("luc")).map(({ id }) => id)).toEqual(["member-luc", "post-luc"]);

    multiSearch.mockResolvedValueOnce({
      hits: [postHit("post-neil", "Neil sync")],
    });

    expect((await search("neil")).map(({ id }) => id)).toEqual(["member-neil", "post-neil"]);
  });

  it("lets repeatedly picked content outrank a person in the same tier", async () => {
    multiSearch.mockResolvedValueOnce({
      hits: [postHit("post-prefix", "Powers roadmap")],
    });

    const results = await searchWith({
      people: [person("member-1", "Austin Powers")],
      scores: { "post:post-prefix": 300, "member:member-1": 200 },
    })("powers");

    expect(results.map(({ id }) => id)).toEqual(["member-1", "post-prefix"]);

    multiSearch.mockResolvedValueOnce({
      hits: [postHit("post-prefix", "Powers roadmap")],
    });

    const coldPerson = await searchWith({
      people: [person("member-1", "Austin Powers")],
      scores: { "post:post-prefix": 300 },
    })("powers");

    expect(coldPerson.map(({ id }) => id)).toEqual(["post-prefix", "member-1"]);
  });

  it("keeps people ahead of frecent content within their literal-match tier", async () => {
    multiSearch.mockResolvedValueOnce({
      hits: [
        postHit("post-a", "Ada alpha"),
        postHit("post-b", "Ada beta"),
        postHit("post-exact", "Ada"),
        postHit("post-c", "Ada gamma"),
      ],
    });

    const results = await searchWith({
      people: [person("member-1", "Ada Lovelace")],
      circles: [circle("circle-1", "Design")],
      scores: { "post:post-c": 2, "member:member-1": 1, "post:post-exact": 5 },
    })("Ada");

    expect(results.map(({ id }) => id)).toEqual([
      "post-exact",
      "member-1",
      "post-c",
      "post-a",
      "post-b",
    ]);
  });

  it("returns in-memory matches without an authenticated user ID", async () => {
    const results = await searchWith({
      people: [person("member-1", "Ada Lovelace")],
      userId: "",
    })("Ada");

    expect(results.map(({ id }) => id)).toEqual(["member-1"]);
    expect(multiSearch).not.toHaveBeenCalled();
  });

  it("maps an agent conversation hit to a mentionable item", async () => {
    multiSearch.mockResolvedValueOnce({
      hits: [
        {
          _federation: {
            indexUid: "agentConversations",
            queriesPosition: 3,
            weightedRankingScore: 1,
          },
          id: "conversation-1",
          title: "Pricing rethink",
          summary: "Work out the new tiers",
          messageCount: 1,
        },
      ],
    });

    expect(await searchWith()("pricing")).toEqual([
      {
        id: "conversation-1",
        type: "agentConversation",
        text: "Pricing rethink",
        imageUrl: null,
        contextLabel: "1 message",
        subtitle: "Work out the new tiers",
      },
    ]);
  });

  it("leaves agent conversations out while the memory extras are off", async () => {
    await searchWith({ agentConversationsEnabled: false })("Ada");

    expect(multiSearch).toHaveBeenCalledWith(
      { federation: { limit: 20 }, queries: [MEMBERS_QUERY, CIRCLES_QUERY, POSTS_QUERY] },
      { headers: { "X-MS-USER-ID": "user-1" }, signal: undefined },
    );
  });

  it("returns nothing when the only requested type is gated off", async () => {
    await expect(
      searchWith({ agentConversationsEnabled: false })("Ada", { types: ["agentConversation"] }),
    ).resolves.toEqual([]);
    expect(multiSearch).not.toHaveBeenCalled();
  });

  it("never searches for Reintersect", async () => {
    await expect(searchWith()("Rei", { types: ["reintersect"] })).resolves.toEqual([]);
    expect(multiSearch).not.toHaveBeenCalled();
  });
});

describe("createMentionInstant", () => {
  const instantWith = ({
    people = [],
    circles = [],
    scores = {},
    agentConversationsEnabled = true,
  }: SearchFixture = {}) =>
    createMentionInstant({
      auth,
      people: () => people,
      circles: () => circles,
      frecency: { scoreFor: (key) => scores[key] ?? 0 },
      imageResolver: (image) => image ?? undefined,
      agentConversationsEnabled: () => agentConversationsEnabled,
    });

  it("matches in-memory people and circles synchronously on every tab without Meilisearch", () => {
    const instant = instantWith({
      people: [person("member-self", "Ada Self"), person("member-1", "Ada Lovelace")],
      circles: [circle("circle-1", "Adaptive"), circle("circle-2", "Launch")],
    });

    expect(instant("ada").map(({ type, id }) => `${type}:${id}`)).toEqual([
      "person:member-1",
      "circle:circle-1",
    ]);
    expect(instant("ada", { types: ["circle"] }).map(({ id }) => id)).toEqual(["circle-1"]);
    expect(instant("ada", { types: ["post"] })).toEqual([]);
    expect(instant("  ")).toEqual([]);
    expect(multiSearch).not.toHaveBeenCalled();
  });

  it("tolerates a typo in a person or circle name", () => {
    const instant = instantWith({
      people: [person("member-1", "Austin Powers"), person("member-2", "Grace Hopper")],
      circles: [circle("circle-1", "Marketing"), circle("circle-2", "Launch")],
    });

    expect(instant("austn").map(({ id }) => id)).toEqual(["member-1"]);
    expect(instant("marketng").map(({ id }) => id)).toEqual(["circle-1"]);
    expect(instant("xyzzy")).toEqual([]);
  });

  it("caps in-memory matches at forty and keeps an exact match listed after the cap", () => {
    const crowd = Array.from({ length: 60 }, (_, index) =>
      person(`member-${index}`, `Sam Ada ${index}`),
    );
    const results = instantWith({ people: [...crowd, person("member-exact", "Ada")] })("ada");

    expect(results).toHaveLength(40);
    expect(results[0]?.id).toBe("member-exact");
  });
});
