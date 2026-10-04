import type { ChannelFeatures, ChannelRole, GraphEdge, Neighbor, NeighborLists } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { averageNeighborLists, fuseGraph } from "./graph.ts";
import { socialNeighbors } from "./socialView.ts";
import { tfidfNeighbors } from "./textView.ts";

interface FeatureFields {
  readonly name: string;
  readonly members: ReadonlyArray<string>;
  readonly role?: ChannelRole;
}

const feature = (index: number, fields: FeatureFields): ChannelFeatures => ({
  index,
  channel: {
    sourceChannelId: `C${index}`,
    name: fields.name,
    topic: "",
    purpose: "",
    memberCount: fields.members.length,
    activeDaysInWindow: 5,
    isArchived: false,
    isPrivate: false,
    isGeneral: false,
    memberSourceIds: fields.members,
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
    categoryName: null,
  },
  prefix: Option.none(),
  tokens: fields.name.split("-"),
  humanMembers: fields.members,
  role: fields.role ?? "graph",
  skipReason: Option.none(),
  ephemeralToken: Option.none(),
  live: true,
  activitySignal: "active",
});

const SEATS = Array.makeBy(16, (seat) => seat);

const sized = (index: number, memberCount: number) =>
  feature(index, {
    name: `channel${index}`,
    members: Array.map(Array.take(SEATS, memberCount), (seat) => `u${index}-${seat}`),
  });

const lists = (size: number, entries: ReadonlyArray<readonly [number, number, number]>) =>
  Array.map(Array.range(0, size - 1), (source) =>
    Array.filterMap(
      entries,
      ([from, index, weight]): Option.Option<Neighbor> =>
        from === source ? Option.some({ index, weight }) : Option.none(),
    ),
  );

const EMPTY: NeighborLists = Array.makeBy(8, () => []);

const fuseViews = (features: ReadonlyArray<ChannelFeatures>) => {
  const views = {
    size: features.length,
    indexes: Array.map(features, ({ index }) => index),
    features,
  };

  return fuseGraph({
    features,
    text: tfidfNeighbors({ ...views, k: 12 }),
    social: socialNeighbors({ ...views, k: 12 }),
    k: 12,
  });
};

const UNRELATED_NAMES = [
  "zebra",
  "copper",
  "violin",
  "glacier",
  "pepper",
  "lantern",
  "orchid",
  "falcon",
  "marble",
  "saffron",
  "tundra",
  "quill",
  "harbor",
  "cobalt",
  "meadow",
  "ember",
];

const sameCluster = (edge: GraphEdge, clusterOf: (index: number) => number) =>
  clusterOf(edge.source) === clusterOf(edge.target);

describe("fuseGraph", () => {
  it("connects membership clusters whose names are unrelated", () => {
    const features = Array.map(UNRELATED_NAMES, (name, index) =>
      feature(index, {
        name,
        members: [
          ...Array.makeBy(4, (seat) => `core-${Math.floor(index / 4)}-${seat}`),
          `solo-${index}`,
        ],
      }),
    );
    const graph = fuseViews(features);
    const clusterOf = (index: number) => Math.floor(index / 4);

    expect(graph.edges).toHaveLength(24);
    expect(graph.edges.every((edge) => sameCluster(edge, clusterOf))).toBe(true);
  });

  it("connects name clusters whose members are disjoint", () => {
    const features = Array.map(
      [
        "payments-core-api",
        "payments-core-billing",
        "payments-core-invoices",
        "design-studio-brand",
        "design-studio-figma",
        "design-studio-icons",
      ],
      (name, index) =>
        feature(index, { name, members: Array.makeBy(8, (seat) => `u${index}-${seat}`) }),
    );
    const graph = fuseViews(features);
    const clusterOf = (index: number) => Math.floor(index / 3);

    expect(graph.edges).toHaveLength(6);
    expect(graph.edges.every((edge) => sameCluster(edge, clusterOf))).toBe(true);
  });

  it("leans on text for small channels using the larger share of each pair", () => {
    const features = [
      sized(0, 1),
      sized(1, 0),
      sized(2, 8),
      sized(3, 12),
      sized(4, 4),
      sized(5, 8),
    ];
    const pairs = [
      [0, 1],
      [2, 3],
      [0, 2],
      [4, 5],
    ] as const;
    const text = lists(
      6,
      Array.map(pairs, ([source, target]) => [source, target, 0.2] as const),
    );
    const social = lists(
      6,
      Array.map(pairs, ([source, target]) => [target, source, 0.8] as const),
    );

    const graph = fuseGraph({ features, text, social, k: 5 });
    const weightOf = (source: number, target: number) =>
      graph.edges.find((edge) => edge.source === source && edge.target === target)?.weight;
    const fourMemberShare = 0.5 + 0.4 * (4 / 7);

    expect(weightOf(0, 1)).toBeCloseTo(0.9 * 0.2 + 0.1 * 0.8);
    expect(weightOf(2, 3)).toBeCloseTo(0.5 * 0.2 + 0.5 * 0.8);
    expect(weightOf(0, 2)).toBeCloseTo(0.9 * 0.2 + 0.1 * 0.8);
    expect(weightOf(4, 5)).toBeCloseTo(fourMemberShare * 0.2 + (1 - fourMemberShare) * 0.8);
  });

  it("uses the stronger direction of an asymmetric similarity", () => {
    const features = [sized(0, 8), sized(1, 8)];
    const text = lists(2, [
      [0, 1, 0.4],
      [1, 0, 0.6],
    ]);

    const graph = fuseGraph({ features, text, social: lists(2, []), k: 5 });

    expect(graph.edges).toStrictEqual([{ source: 0, target: 1, weight: 0.5 * 0.6 }]);
  });

  it("keeps only graph nodes and drops weak edges", () => {
    const features = [
      sized(0, 8),
      feature(1, { name: "folded", members: sized(1, 8).humanMembers, role: "fold" }),
      sized(2, 8),
      feature(3, { name: "skipped", members: sized(3, 8).humanMembers, role: "skip" }),
      sized(4, 8),
    ];
    const text = lists(5, [
      [0, 1, 0.9],
      [0, 2, 0.5],
      [0, 3, 0.9],
      [2, 4, 0.08],
    ]);

    const graph = fuseGraph({ features, text, social: lists(5, []), k: 5 });

    expect(graph.nodes).toStrictEqual([0, 2, 4]);
    expect(graph.edges).toStrictEqual([{ source: 0, target: 2, weight: 0.25 }]);
  });

  it("unions each node's top partners into sorted undirected edges", () => {
    const features = Array.makeBy(6, (index) => sized(index, 8));
    const text = lists(
      6,
      Array.flatMap(
        [
          [0, 1, 0.9],
          [0, 2, 0.8],
          [0, 3, 0.7],
          [0, 4, 0.6],
          [0, 5, 0.5],
          [5, 4, 0.4],
        ] as const,
        ([source, target, weight]) => [
          [source, target, weight] as const,
          [target, source, weight] as const,
        ],
      ),
    );

    const graph = fuseGraph({ features, text, social: lists(6, []), k: 2 });

    expect(Array.map(graph.edges, ({ source, target }) => [source, target])).toStrictEqual([
      [0, 1],
      [0, 2],
      [0, 3],
      [0, 4],
      [0, 5],
      [4, 5],
    ]);
    expect(graph.edges.every((edge) => edge.source < edge.target)).toBe(true);
  });

  it("is deterministic", () => {
    const features = Array.makeBy(8, (index) => sized(index, index));
    const text = lists(8, [
      [0, 1, 0.3],
      [1, 2, 0.3],
      [2, 0, 0.3],
      [5, 6, 0.9],
    ]);
    const social = lists(8, [
      [0, 2, 0.4],
      [3, 4, 0.6],
      [7, 6, 0.2],
    ]);
    const run = () => fuseGraph({ features, text, social, k: 2 });

    expect(run()).toStrictEqual(run());
    expect(fuseGraph({ features, text: EMPTY, social: EMPTY, k: 2 }).edges).toStrictEqual([]);
  });
});

describe("averageNeighborLists", () => {
  it("averages each partner's weight over every view and counts a missing view as zero", () => {
    const lexical = lists(4, [
      [0, 1, 0.8],
      [0, 2, 0.4],
    ]);
    const semantic = lists(4, [
      [0, 1, 0.6],
      [0, 3, 0.9],
    ]);

    const averaged = averageNeighborLists({ size: 4, views: [lexical, semantic], k: 5 });

    expect(averaged).toHaveLength(4);
    expect(Array.map(averaged[0], ({ index }) => index)).toStrictEqual([1, 3, 2]);
    expect(averaged[0][0].weight).toBeCloseTo(0.7);
    expect(averaged[0][1].weight).toBeCloseTo(0.45);
    expect(averaged[0][2].weight).toBeCloseTo(0.2);
    expect(averaged[1]).toStrictEqual([]);
  });

  it("keeps the k strongest partners and breaks ties by index", () => {
    const view = lists(5, [
      [0, 4, 0.5],
      [0, 2, 0.5],
      [0, 3, 0.5],
      [0, 1, 0.2],
    ]);

    const averaged = averageNeighborLists({ size: 5, views: [view], k: 2 });

    expect(averaged[0]).toStrictEqual([
      { index: 2, weight: 0.5 },
      { index: 3, weight: 0.5 },
    ]);
  });
});
