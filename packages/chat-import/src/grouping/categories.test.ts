import type { ChannelFeatures, ChannelRole, GraphEdge, Neighbor, NeighborLists } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, HashSet, Option } from "effect";
import { GENERIC_CATEGORY_NAMES, meaningfulCategory } from "./categories.ts";
import { detectCommunities } from "./communities.ts";
import { CATEGORY_EDGE_WEIGHT, LEIDEN_SEED } from "./constants.ts";
import { fallbackCircle, inverseChannelFrequency } from "./fallbackNames.ts";
import { fuseGraph } from "./graph.ts";
import { namingCommunities, namingPrompt } from "./prompts.ts";
import { socialNeighbors } from "./socialView.ts";
import { embeddingText, tfidfNeighbors } from "./textView.ts";
import { tokenizeChannelName } from "./tokens.ts";

interface FeatureFields {
  readonly name: string;
  readonly categoryName?: string | null;
  readonly members?: ReadonlyArray<string>;
  readonly topic?: string;
  readonly role?: ChannelRole;
}

const feature = (index: number, fields: FeatureFields): ChannelFeatures => {
  const members = fields.members ?? [];

  return {
    index,
    channel: {
      sourceChannelId: `C${String(index).padStart(3, "0")}`,
      name: fields.name,
      topic: fields.topic ?? "",
      purpose: "",
      memberCount: members.length,
      activeDaysInWindow: 5,
      isArchived: false,
      isPrivate: false,
      isGeneral: false,
      memberSourceIds: members,
      sourceCreatedAtMs: null,
      newestMessageAtMs: null,
      recentMessageCount: 10,
      sampledMessageCount: null,
      botMessageCount: null,
      humanAuthorCount: null,
      botNames: [],
      activityCoveredSinceMs: null,
      membersUnknown: false,
      kind: "text",
      categoryName: fields.categoryName ?? null,
    },
    ...tokenizeChannelName(fields.name),
    humanMembers: members,
    role: fields.role ?? "graph",
    skipReason: Option.none(),
    ephemeralToken: Option.none(),
    live: true,
    activitySignal: "active",
  };
};

const SCAFFOLDING_NAMES = [
  "text channels",
  "voice channels",
  "general",
  "info",
  "information",
  "welcome",
  "start here",
  "community",
  "chat",
  "channels",
  "main",
  "lobby",
  "archive",
  "archived",
  "misc",
  "other",
  "announcements",
  "server info",
  "resources",
];

const crowd = (index: number) => Array.makeBy(8, (seat) => `u${index}-${seat}`);

const lists = (size: number, entries: ReadonlyArray<readonly [number, number, number]>) =>
  Array.map(Array.range(0, size - 1), (source) =>
    Array.filterMap(
      entries,
      ([from, index, weight]): Option.Option<Neighbor> =>
        from === source ? Option.some({ index, weight }) : Option.none(),
    ),
  );

const both = (entries: ReadonlyArray<readonly [number, number, number]>) =>
  Array.flatMap(entries, ([source, target, weight]) => [
    [source, target, weight] as const,
    [target, source, weight] as const,
  ]);

const edgeWeight = (edges: ReadonlyArray<GraphEdge>, source: number, target: number) =>
  Option.map(
    Array.findFirst(edges, (edge) => edge.source === source && edge.target === target),
    (edge) => edge.weight,
  );

const viewsOf = (features: ReadonlyArray<ChannelFeatures>) => ({
  size: features.length,
  indexes: Array.map(features, ({ index }) => index),
  features,
});

const fuseViews = (features: ReadonlyArray<ChannelFeatures>) =>
  fuseGraph({
    features,
    text: tfidfNeighbors({ ...viewsOf(features), k: 12 }),
    social: socialNeighbors({ ...viewsOf(features), k: 12 }),
    k: 12,
  });

const neighborsOf = (neighborLists: NeighborLists, index: number) =>
  Array.map(neighborLists[index], (neighbor) => neighbor.index);

describe("meaningfulCategory", () => {
  it.each([
    "TEXT CHANNELS",
    "Text Channels",
    "━━ Voice Channels ━━",
    "📢 Announcements",
    "👋・welcome",
    "Server-Info",
    "  General  ",
    "⭐ START HERE ⭐",
    "𝐈𝐍𝐅𝐎",
    "╭ resources ╮",
    "━━━━",
    "🎮",
    "",
  ])("carries no signal for %j", (name) => {
    expect(meaningfulCategory(name)).toEqual(Option.none());
  });

  it("carries no signal for a channel outside any category", () => {
    expect(meaningfulCategory(null)).toEqual(Option.none());
  });

  it.each([
    ["🛠️ ENGINEERING", "engineering"],
    ["Game-Dev", "game dev"],
    ["𝐃𝐞𝐬𝐢𝐠𝐧", "design"],
    ["General Engineering", "general engineering"],
    ["┃ Berlin Office ┃", "berlin office"],
  ])("reads %j as %j", (name, category) => {
    expect(meaningfulCategory(name)).toEqual(Option.some(category));
  });

  it("matches generic names lowercased, trimmed and stripped of emoji and punctuation", () => {
    Array.forEach(GENERIC_CATEGORY_NAMES, (name) => {
      expect(meaningfulCategory(`🔊 ${name.toUpperCase()} !`)).toEqual(Option.none());
    });
  });

  it("holds the usual Discord server scaffolding names", () => {
    Array.forEach(SCAFFOLDING_NAMES, (name) => {
      expect(HashSet.has(GENERIC_CATEGORY_NAMES, name)).toBe(true);
    });
  });
});

describe("category text view", () => {
  const workspace = (categoryName: string | null) => [
    feature(0, { name: "zebra", categoryName }),
    feature(1, { name: "copper", categoryName }),
    feature(2, { name: "violin" }),
    feature(3, { name: "glacier" }),
  ];

  it("gives unrelated names in one meaningful category a shared word", () => {
    const neighborLists = tfidfNeighbors({ ...viewsOf(workspace("💳 Payments")), k: 12 });

    expect(neighborsOf(neighborLists, 0)).toStrictEqual([1]);
    expect(neighborsOf(neighborLists, 2)).toStrictEqual([]);
  });

  it("adds nothing for a generic category", () => {
    const neighborLists = tfidfNeighbors({ ...viewsOf(workspace("Text Channels")), k: 12 });

    expect(neighborLists).toStrictEqual(tfidfNeighbors({ ...viewsOf(workspace(null)), k: 12 }));
  });

  it("appends the category words once after the name, topic and purpose", () => {
    expect(embeddingText(feature(0, { name: "payments-api", categoryName: "🛠️ Backend Eng" }))).toBe(
      "payments api. backend engineering",
    );
    expect(
      embeddingText(
        feature(0, { name: "payments-api", categoryName: "Backend", topic: "Card flows" }),
      ),
    ).toBe("payments api. Card flows. backend");
    expect(
      embeddingText(feature(0, { name: "payments-api", categoryName: "Voice Channels" })),
    ).toBe("payments api");
  });
});

describe("category edges", () => {
  const categorized = (index: number, categoryName: string | null, role?: ChannelRole) =>
    feature(index, { name: `channel${index}`, members: crowd(index), categoryName, role });

  it("lifts an existing edge and links the rest of a category at the category weight", () => {
    const features = [
      categorized(0, "Payments"),
      categorized(1, "💳 PAYMENTS"),
      categorized(2, "payments"),
      categorized(3, null),
    ];
    const text = lists(4, both([[0, 1, 0.4]]));

    const graph = fuseGraph({ features, text, social: lists(4, []), k: 5 });

    expect(Option.getOrThrow(edgeWeight(graph.edges, 0, 1))).toBeCloseTo(
      0.5 * 0.4 + CATEGORY_EDGE_WEIGHT,
    );
    expect(edgeWeight(graph.edges, 0, 2)).toEqual(Option.some(CATEGORY_EDGE_WEIGHT));
    expect(edgeWeight(graph.edges, 1, 2)).toEqual(Option.some(CATEGORY_EDGE_WEIGHT));
    expect(Array.some(graph.edges, (edge) => edge.target === 3)).toBe(false);
  });

  it("links only graph channels", () => {
    const features = [categorized(0, "Payments"), categorized(1, "Payments", "fold")];

    const graph = fuseGraph({ features, text: lists(2, []), social: lists(2, []), k: 5 });

    expect(graph.edges).toStrictEqual([]);
  });

  it("only lifts existing edges in a category too large for every channel's neighbours", () => {
    const features = Array.makeBy(4, (index) => categorized(index, "Engineering"));
    const text = lists(4, both([[0, 1, 0.4]]));

    const graph = fuseGraph({ features, text, social: lists(4, []), k: 2 });

    expect(Array.map(graph.edges, ({ source, target }) => [source, target])).toStrictEqual([
      [0, 1],
    ]);
    expect(graph.edges[0]?.weight).toBeCloseTo(0.5 * 0.4 + CATEGORY_EDGE_WEIGHT);
  });

  it("leaves the graph untouched when no category carries a signal", () => {
    const withCategory = (categoryName: string | null) =>
      Array.makeBy(6, (index) => categorized(index, index % 2 === 0 ? categoryName : null));
    const text = lists(
      6,
      both([
        [0, 1, 0.3],
        [2, 3, 0.6],
        [4, 5, 0.2],
      ]),
    );
    const social = lists(
      6,
      both([
        [0, 2, 0.5],
        [1, 5, 0.4],
      ]),
    );
    const fuse = (categoryName: string | null) =>
      fuseGraph({ features: withCategory(categoryName), text, social, k: 3 });

    expect(fuse("Text Channels")).toStrictEqual(fuse(null));
    expect(fuse("🔊 VOICE CHANNELS")).toStrictEqual(fuse(null));
  });
});

describe("category hint against stronger signals", () => {
  const TEAMS = ["payments", "mobile", "design", "sales"];
  const ROOMS = ["api", "web", "ops", "billing"];

  const workspace = Array.flatMap(TEAMS, (team, teamIndex) =>
    Array.map(ROOMS, (room, roomIndex) => {
      const index = teamIndex * ROOMS.length + roomIndex;

      return feature(index, {
        name: `${team}-${room}`,
        members: [...Array.makeBy(4, (seat) => `core-${teamIndex}-${seat}`), `solo-${index}`],
        categoryName: index === 0 || index === 7 ? "Backend" : null,
      });
    }),
  );

  it("never puts two channels with disjoint people and unrelated names together on a category alone", () => {
    const graph = fuseViews(workspace);
    const partition = detectCommunities({ graph, features: workspace, seed: LEIDEN_SEED });
    const communityOf = (index: number) =>
      Option.getOrThrow(
        Array.findFirst(partition.communities, (community) => community.members.includes(index)),
      ).id;

    expect(Option.isSome(edgeWeight(graph.edges, 0, 7))).toBe(true);
    expect(communityOf(0)).not.toBe(communityOf(7));
    expect(Array.map([1, 2, 3], communityOf)).toStrictEqual([
      communityOf(0),
      communityOf(0),
      communityOf(0),
    ]);
    expect(Array.map([4, 5, 6], communityOf)).toStrictEqual([
      communityOf(7),
      communityOf(7),
      communityOf(7),
    ]);
  });
});

describe("category naming hint", () => {
  const features = [
    feature(0, { name: "zebra", categoryName: "🛠️ Engineering" }),
    feature(1, { name: "copper", categoryName: "ENGINEERING" }),
    feature(2, { name: "violin" }),
    feature(3, { name: "glacier", categoryName: "Design" }),
    feature(4, { name: "pepper", categoryName: "Design" }),
    feature(5, { name: "lantern", categoryName: "Ops" }),
    feature(6, { name: "orchid" }),
    feature(7, { name: "falcon", categoryName: "Voice Channels" }),
    feature(8, { name: "marble", categoryName: "Voice Channels" }),
    feature(9, { name: "saffron", categoryName: "Voice Channels" }),
  ];
  const named = namingCommunities({
    partition: {
      communities: [
        { id: 1, members: [0, 1, 2] },
        { id: 2, members: [3, 4, 5, 6] },
        { id: 3, members: [7, 8, 9] },
      ],
      resolution: 1,
      stability: 1,
    },
    features,
    graph: { nodes: Array.range(0, 9), edges: [] },
    companyWide: HashSet.empty(),
  });

  it("passes the category most of a community shares and nothing else", () => {
    expect(Array.map(named, (community) => community.category)).toStrictEqual([
      "engineering",
      undefined,
      undefined,
    ]);
  });

  it("names a community without shared words after its category when the model does not", () => {
    expect(Array.map(named, (community) => community.fallback.name)).toStrictEqual([
      "Engineering",
      "Glacier Lantern",
      "Falcon Marble",
    ]);
  });

  it("shows the hint on the community line and explains it only when a community has one", () => {
    const prompt = namingPrompt({
      providerLabel: "Discord",
      workspaceName: "Acme",
      communities: named,
    });
    const plain = namingPrompt({
      providerLabel: "Discord",
      workspaceName: "Acme",
      communities: Array.drop(named, 1),
    });

    expect(prompt).toContain("#1 (3 channels) | category: engineering\nzebra");
    expect(prompt).toContain("#2 (4 channels)\nglacier");
    expect(prompt).toContain('may end with "| category: ...", the Discord category');
    expect(plain).not.toContain("category");
  });
});

describe("fallbackCircle with a category", () => {
  const tokenLists = [
    ["ads", "growth"],
    ["seo", "growth"],
    ["email", "growth"],
  ];
  const channels = Array.map(tokenLists, (tokens) => ({
    name: tokens.join("-"),
    topic: "",
    purpose: "",
    memberCount: null,
  }));
  const inverseFrequency = inverseChannelFrequency([...tokenLists, ["design"]]);
  const fallback = (category?: string) =>
    fallbackCircle({ communityId: 1, tokenLists, channels, inverseFrequency, category }).name;

  it("prefers a shared category to the distinctive words when no leading word is shared", () => {
    expect(fallback()).toBe("Growth Ads");
    expect(fallback("game dev")).toBe("Game Dev");
    expect(fallback("projects and side quests")).toBe("Growth Ads");
  });

  it("keeps the leading words the channels share", () => {
    expect(
      fallbackCircle({
        communityId: 1,
        tokenLists: [
          ["payments", "api"],
          ["payments", "web"],
        ],
        channels,
        inverseFrequency,
        category: "backend",
      }).name,
    ).toBe("Payments");
  });
});
