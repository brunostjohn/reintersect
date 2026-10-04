import type { ChannelFeatures, NeighborLists } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { socialNeighbors } from "./socialView.ts";

interface FeatureFields {
  readonly name: string;
  readonly members: ReadonlyArray<string>;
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
  tokens: [fields.name],
  humanMembers: fields.members,
  role: "graph",
  skipReason: Option.none(),
  ephemeralToken: Option.none(),
  live: true,
  activitySignal: "active",
});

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

const CLUSTER_SIZE = 4;

const clusterOf = (index: number) => Math.floor(index / CLUSTER_SIZE);

const membershipClusters = (extraMembers: ReadonlyArray<string>) =>
  Array.map(UNRELATED_NAMES, (name, index) =>
    feature(index, {
      name,
      members: [
        ...Array.makeBy(CLUSTER_SIZE, (seat) => `core-${clusterOf(index)}-${seat}`),
        `solo-${index}`,
        ...extraMembers,
      ],
    }),
  );

const loners = (from: number, count: number) =>
  Array.makeBy(count, (offset) =>
    feature(from + offset, {
      name: `loner-${offset}`,
      members: [`loner-${offset}-a`, `loner-${offset}-b`],
    }),
  );

const neighborIndexes = (lists: NeighborLists, index: number) =>
  Array.map(lists[index], (neighbor) => neighbor.index);

const run = (features: ReadonlyArray<ChannelFeatures>, k = 12) =>
  socialNeighbors({
    size: features.length,
    indexes: Array.map(features, ({ index }) => index),
    features,
    k,
  });

describe("socialNeighbors", () => {
  it("links channels that share members regardless of their names", () => {
    const features = [...membershipClusters([]), ...loners(16, 8)];
    const lists = run(features);

    Array.makeBy(16, (index) => index).forEach((index) => {
      const cluster = clusterOf(index);

      expect(neighborIndexes(lists, index)).toStrictEqual(
        Array.filter(
          Array.makeBy(CLUSTER_SIZE, (seat) => cluster * CLUSTER_SIZE + seat),
          (other) => other !== index,
        ),
      );
    });
    expect(lists[16]).toStrictEqual([]);
  });

  it("weights shared members by rarity and keeps weights in the unit interval", () => {
    const lists = run([...membershipClusters([]), ...loners(16, 8)]);

    expect(lists[0][0].weight).toBeCloseTo(4 / (4 + (Math.log(24) / Math.log(6)) ** 2));
    expect(lists.flat().every((neighbor) => neighbor.weight > 0 && neighbor.weight <= 1)).toBe(
      true,
    );
  });

  it("ignores hub members that sit in more than a quarter of the channels", () => {
    const withoutHub = run([...membershipClusters([]), ...loners(16, 8)]);
    const withHub = run([
      ...membershipClusters(["ceo"]),
      ...Array.map(loners(16, 8), (loner) =>
        feature(loner.index, {
          name: loner.channel.name,
          members: [...loner.humanMembers, "ceo"],
        }),
      ),
    ]);

    expect(withHub).toStrictEqual(withoutHub);
  });

  it("gives channels with fewer than two non-hub members no neighbors", () => {
    const sparse = feature(24, { name: "solo", members: ["core-0-0", "ceo"] });
    const features = [
      ...membershipClusters(["ceo"]),
      ...Array.map(loners(16, 8), (loner) =>
        feature(loner.index, { name: loner.channel.name, members: [...loner.humanMembers, "ceo"] }),
      ),
      sparse,
    ];
    const lists = run(features);

    expect(lists[24]).toStrictEqual([]);
    expect(lists.flat().some((neighbor) => neighbor.index === 24)).toBe(false);
    expect(neighborIndexes(lists, 0)).toStrictEqual([1, 2, 3]);
  });

  it("returns empty lists for channels outside the indexes", () => {
    const features = membershipClusters([]);
    const lists = socialNeighbors({ size: 20, indexes: [0, 1, 2, 3], features, k: 12 });

    expect(lists).toHaveLength(20);
    expect(lists[4]).toStrictEqual([]);
    expect(lists[19]).toStrictEqual([]);
  });

  it("is deterministic", () => {
    const features = [...membershipClusters(["ceo"]), ...loners(16, 8)];

    expect(run(features, 2)).toStrictEqual(run(features, 2));
  });
});
