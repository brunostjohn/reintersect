import type {
  CircleReview,
  DraftCircle,
  GroupingChannel,
  NamedCircle,
  Partition,
} from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, HashSet, Order } from "effect";
import { assembleProposal } from "./assemble.ts";
import {
  applyReview,
  channelsMovedToGeneral,
  coreCommunityMinSize,
  selectCoreSeeds,
} from "./circles.ts";
import { DEFAULT_GROUPING_THRESHOLDS, SMALL_WORKSPACE_GRAPH_NODES } from "./constants.ts";
import { buildFeatures } from "./features.ts";
import { namingCommunities } from "./prompts.ts";
import { propagateLabels } from "./propagate.ts";

const PARTITION: Partition = {
  communities: [
    { id: 3, members: [0, 1, 2, 3, 4] },
    { id: 1, members: [5, 6, 7] },
    { id: 7, members: [8, 9, 10] },
    { id: 2, members: [11, 12] },
    { id: 5, members: [13] },
  ],
  resolution: 1,
  stability: 1,
};

const NO_REVIEW: CircleReview = { merges: [], renames: [] };

const named = (communityId: number, fields: Partial<NamedCircle> = {}): NamedCircle => ({
  communityId,
  name: `Circle ${communityId}`,
  emoji: "🚀",
  description: "Where the work happens",
  kind: "team",
  coherent: true,
  ...fields,
});

const draft = (
  communityIds: ReadonlyArray<number>,
  fields: Partial<DraftCircle> = {},
): DraftCircle => ({
  key: `k${communityIds[0]}`,
  name: `Circle ${communityIds[0]}`,
  emoji: "🚀",
  description: "Where the work happens",
  kind: "team",
  communityIds,
  ...fields,
});

const ALL_NAMED = [named(3), named(1), named(7), named(2), named(5)];

describe("applyReview", () => {
  it("keeps communities the model calls incoherent and drops unknown and unnamed ones", () => {
    const circles = applyReview({
      named: [named(3), named(1, { coherent: false }), named(99), named(7, { name: "#  " })],
      review: NO_REVIEW,
      partition: PARTITION,
    });

    expect(circles).toEqual([draft([3]), draft([1])]);
  });

  it("cleans names, normalizes emoji and caps descriptions", () => {
    const words = Array.makeBy(25, (index) => `word${index}`);

    const [circle] = applyReview({
      named: [
        named(1, {
          name: "##Payments \n  team",
          emoji: "not an emoji",
          description: `  ${words.join("   ")} `,
        }),
      ],
      review: NO_REVIEW,
      partition: PARTITION,
    });

    expect(circle?.name).toBe("Payments team");
    expect(circle?.emoji).toBe("💬");
    expect(circle?.description).toBe(words.slice(0, 20).join(" "));
  });

  it("applies chained merges and ignores self, unknown and repeated merges", () => {
    const circles = applyReview({
      named: ALL_NAMED,
      review: {
        merges: [
          { keep: 1, absorb: 7 },
          { keep: 3, absorb: 7 },
          { keep: 3, absorb: 1 },
          { keep: 2, absorb: 2 },
          { keep: 99, absorb: 5 },
          { keep: 5, absorb: 42 },
        ],
        renames: [],
      },
      partition: PARTITION,
    });

    expect(circles).toEqual([draft([3, 1, 7]), draft([2]), draft([5])]);
  });

  it("renames the owning circle after a merge and ignores empty renames", () => {
    const circles = applyReview({
      named: ALL_NAMED,
      review: {
        merges: [{ keep: 1, absorb: 7 }],
        renames: [
          { communityId: 7, name: "#Growth  " },
          { communityId: 3, name: "   " },
          { communityId: 99, name: "Nowhere" },
        ],
      },
      partition: PARTITION,
    });

    expect(circles).toEqual([
      draft([3]),
      draft([1, 7], { name: "Growth" }),
      draft([2]),
      draft([5]),
    ]);
  });

  it("merges names that match case-insensitively into the first circle", () => {
    const circles = applyReview({
      named: [
        named(7, { name: "Design", emoji: "🎨" }),
        named(3, { name: "Eng" }),
        named(1, { name: "design" }),
        named(2, { name: "Ops" }),
      ],
      review: { merges: [], renames: [{ communityId: 2, name: "ENG" }] },
      partition: PARTITION,
    });

    expect(circles).toEqual([
      draft([3, 2], { name: "Eng" }),
      draft([7, 1], { name: "Design", emoji: "🎨" }),
    ]);
  });

  it("orders circles by the partition position of their first community", () => {
    const circles = applyReview({
      named: [named(5), named(2), named(7), named(1), named(3)],
      review: NO_REVIEW,
      partition: PARTITION,
    });

    expect(circles.map((circle) => circle.key)).toEqual(["k3", "k1", "k7", "k2", "k5"]);
  });
});

describe("selectCoreSeeds", () => {
  it("seeds every member of core communities that belong to a circle", () => {
    const seeds = selectCoreSeeds({
      partition: PARTITION,
      circles: [draft([3, 2]), draft([1])],
    });

    expect([...seeds.entries()].sort(([left], [right]) => left - right)).toEqual([
      [0, "k3"],
      [1, "k3"],
      [2, "k3"],
      [3, "k3"],
      [4, "k3"],
      [5, "k1"],
      [6, "k1"],
      [7, "k1"],
    ]);
  });
});

describe("coreCommunityMinSize", () => {
  const graphOf = (nodeCount: number) => ({
    nodes: Array.makeBy(nodeCount, (index) => index),
    edges: [],
  });

  it("lets every community seed a circle in small workspaces and needs three channels otherwise", () => {
    expect(coreCommunityMinSize(graphOf(SMALL_WORKSPACE_GRAPH_NODES - 1))).toBe(1);
    expect(coreCommunityMinSize(graphOf(SMALL_WORKSPACE_GRAPH_NODES))).toBe(3);
  });
});

describe("company-wide channels", () => {
  const EVERYONE = Array.makeBy(20, (position) => `U${String(position).padStart(2, "0")}`);
  const PAYMENTS_TEAM = EVERYONE.slice(0, 4);
  const MOBILE_TEAM = EVERYONE.slice(4, 8);
  const DESIGN_TEAM = EVERYONE.slice(8, 11);

  const channel = (
    position: number,
    name: string,
    memberSourceIds: ReadonlyArray<string>,
  ): GroupingChannel => ({
    sourceChannelId: `C${String(position).padStart(2, "0")}`,
    name,
    topic: "",
    purpose: "",
    memberCount: memberSourceIds.length,
    activeDaysInWindow: 2,
    recentMessageCount: null,
    sampledMessageCount: null,
    botMessageCount: null,
    humanAuthorCount: null,
    botNames: [],
    activityCoveredSinceMs: null,
    membersUnknown: false,
    kind: "text",
    categoryName: null,
    isArchived: false,
    isPrivate: false,
    isGeneral: name === "general",
    memberSourceIds,
    sourceCreatedAtMs: null,
    newestMessageAtMs: null,
  });
  const featuresOf = (channels: ReadonlyArray<GroupingChannel>) =>
    buildFeatures({
      providerLabel: "Slack",
      channels,
      people: Array.map(EVERYONE, (sourceUserId) => ({
        sourceUserId,
        isBot: false,
        isDeleted: false,
      })),
      nowMs: Date.UTC(2026, 9, 1),
      windowDays: 90,
    });

  const CHANNELS = [
    channel(0, "general", EVERYONE),
    channel(1, "announcements", EVERYONE),
    channel(2, "all-hands", EVERYONE),
    channel(3, "town-hall", EVERYONE),
    channel(4, "payments-api", PAYMENTS_TEAM),
    channel(5, "payments-web", PAYMENTS_TEAM),
    channel(6, "payments-oncall", PAYMENTS_TEAM),
    channel(7, "mobile-ios", MOBILE_TEAM),
    channel(8, "mobile-android", MOBILE_TEAM),
    channel(9, "mobile-store", MOBILE_TEAM),
    channel(10, "design-crit", DESIGN_TEAM),
  ];
  const featureSet = featuresOf(CHANNELS);
  const graph = {
    nodes: Array.range(1, 10),
    edges: [
      { source: 1, target: 2, weight: 1 },
      { source: 1, target: 3, weight: 1 },
      { source: 2, target: 3, weight: 1 },
      { source: 4, target: 5, weight: 1 },
      { source: 4, target: 6, weight: 1 },
      { source: 5, target: 6, weight: 1 },
      { source: 7, target: 8, weight: 1 },
      { source: 7, target: 9, weight: 1 },
      { source: 8, target: 9, weight: 1 },
      { source: 1, target: 10, weight: 1 },
      { source: 2, target: 10, weight: 1 },
      { source: 10, target: 4, weight: 0.2 },
    ],
  };
  const partition: Partition = {
    communities: [
      { id: 0, members: [1, 2, 3] },
      { id: 1, members: [4, 5, 6] },
      { id: 2, members: [7, 8, 9] },
      { id: 3, members: [10] },
    ],
    resolution: 1,
    stability: 1,
  };

  it("moves the channels most of the company is in to General only when General exists", () => {
    const withoutGeneral = featuresOf(Array.drop(CHANNELS, 1));

    expect(
      Array.sort(Array.fromIterable(channelsMovedToGeneral(featureSet)), Order.number),
    ).toEqual([1, 2, 3]);
    expect(HashSet.size(channelsMovedToGeneral(withoutGeneral))).toBe(0);
  });

  it("gives a community of only company-wide channels no circle, no seeds and a place in General", () => {
    const companyWide = channelsMovedToGeneral(featureSet);
    const communities = namingCommunities({
      partition,
      features: featureSet.features,
      graph,
      companyWide,
    });
    const circles = applyReview({
      named: Array.map(communities, (community) => community.fallback),
      review: NO_REVIEW,
      partition,
    });
    const seeds = selectCoreSeeds({ partition, circles });
    const result = assembleProposal({
      featureSet,
      graph,
      circles,
      seeds,
      placements: propagateLabels({ graph, seeds, thresholds: DEFAULT_GROUPING_THRESHOLDS }),
      escalations: new Map(),
      caps: { maxGroups: 199, maxFolds: 200 },
      thresholds: DEFAULT_GROUPING_THRESHOLDS,
    });

    expect(Array.map(circles, (circle) => circle.name)).toEqual(["Payments", "Mobile"]);
    expect(Array.sort(Array.fromIterable(seeds.keys()), Order.number)).toEqual(Array.range(4, 9));
    expect(Array.map(result.groups, (group) => [group.name, group.channelIds])).toEqual([
      ["General", ["C00", "C01", "C02", "C03"]],
      ["Payments", ["C04", "C05", "C06", "C10"]],
      ["Mobile", ["C07", "C08", "C09"]],
    ]);
    expect(result.skipped).toEqual([]);
    expect(result.reviewChannelIds).toContain("C10");
  });
});
