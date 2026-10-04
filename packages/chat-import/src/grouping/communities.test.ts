import type { ChannelFeatures, Partition } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option, Order, pipe } from "effect";
import { PCGRandom } from "effect/Utils";
import { adjustedRandIndex, detectCommunities, resolutionGrid } from "./communities.ts";
import { COMMUNITY_MAX_SHARE, CORE_COMMUNITY_MIN_SIZE, LEIDEN_SEED } from "./constants.ts";

const KNN_BLOCK_SIZE = 50;

const KNN_NEIGHBORS = 12;

const KNN_LOCAL_NEIGHBORS = 10;

const NOISY_TEAMS = 15;

const NOISY_TEAM_SIZE = 6;

const NOISY_NEIGHBORS = 6;

const NOISY_LOCAL_NEIGHBORS = 5;

const feature = (index: number, memberCount: number | null): ChannelFeatures => ({
  index,
  channel: {
    sourceChannelId: `C${String(index).padStart(5, "0")}`,
    name: `channel-${index}`,
    topic: "",
    purpose: "",
    memberCount,
    activeDaysInWindow: 3,
    isArchived: false,
    isPrivate: false,
    isGeneral: false,
    memberSourceIds: [],
    sourceCreatedAtMs: null,
    newestMessageAtMs: null,
    recentMessageCount: null,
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
  tokens: [],
  humanMembers: [],
  role: "graph",
  skipReason: Option.none(),
  ephemeralToken: Option.none(),
  live: true,
  activitySignal: "active",
});

const featuresFor = (nodes: ReadonlyArray<number>, seed: number) => {
  const random = new PCGRandom(seed);

  return Array.map(nodes, (node) => feature(node, node % 7 === 0 ? null : random.integer(40)));
};

interface PlantedOptions {
  readonly blocks: number;
  readonly blockSize: number;
  readonly inside: number;
  readonly across: number;
  readonly seed: number;
  readonly bridgedBlocks?: number;
  readonly bridge?: number;
}

const plantedGraph = (options: PlantedOptions) => {
  const random = new PCGRandom(options.seed);
  const nodes = Array.range(0, options.blocks * options.blockSize - 1);
  const block = (node: number) => Math.floor(node / options.blockSize);
  const bridged = (node: number) => block(node) < (options.bridgedBlocks ?? 0);

  const chance = (source: number, target: number) => {
    if (block(source) === block(target)) return options.inside;
    if (bridged(source) && bridged(target)) return options.bridge ?? options.across;

    return options.across;
  };

  const edges = Array.flatMap(nodes, (source) =>
    Array.filterMap(Array.drop(nodes, source + 1), (target) => {
      const sameBlock = block(source) === block(target);
      const weight = sameBlock ? 0.5 + 0.5 * random.number() : 0.05 + 0.25 * random.number();

      return random.number() < chance(source, target)
        ? Option.some({ source, target, weight })
        : Option.none();
    }),
  );

  return {
    graph: { nodes, edges },
    planted: Array.map(nodes, block),
    features: featuresFor(nodes, options.seed),
  };
};

const knnGraph = (nodeCount: number, seed: number) => {
  const random = new PCGRandom(seed);
  const nodes = Array.range(0, nodeCount - 1);

  const pick = (source: number, slot: number) =>
    slot < KNN_LOCAL_NEIGHBORS
      ? Math.floor(source / KNN_BLOCK_SIZE) * KNN_BLOCK_SIZE + random.integer(KNN_BLOCK_SIZE)
      : random.integer(nodeCount);

  const edges = Array.flatMap(nodes, (source) =>
    Array.filterMap(Array.range(0, KNN_NEIGHBORS - 1), (slot) =>
      pipe(
        pick(source, slot),
        Option.liftPredicate((target) => target !== source),
        Option.map((target) => ({ source, target, weight: 0.1 + 0.9 * random.number() })),
      ),
    ),
  );

  return { nodes, edges };
};

const noisyTeamsGraph = (seed: number) => {
  const random = new PCGRandom(seed);
  const nodes = Array.range(0, NOISY_TEAMS * NOISY_TEAM_SIZE - 1);
  const team = (node: number) => Math.floor(node / NOISY_TEAM_SIZE);

  const pick = (source: number, slot: number) =>
    slot < NOISY_LOCAL_NEIGHBORS
      ? team(source) * NOISY_TEAM_SIZE + random.integer(NOISY_TEAM_SIZE)
      : random.integer(nodes.length);

  const edges = Array.flatMap(nodes, (source) =>
    Array.filterMap(Array.range(0, NOISY_NEIGHBORS - 1), (slot) =>
      pipe(
        pick(source, slot),
        Option.liftPredicate((target) => target !== source),
        Option.map((target) => ({
          source: Math.min(source, target),
          target: Math.max(source, target),
          weight: 0.05 + 0.85 * random.number(),
        })),
      ),
    ),
  );

  return { graph: { nodes, edges }, planted: Array.map(nodes, team) };
};

const labelsOf = (partition: Partition, nodes: ReadonlyArray<number>) => {
  const owner = new Map(
    Array.flatMap(partition.communities, (community) =>
      Array.map(community.members, (member) => [member, community.id] as const),
    ),
  );

  return Array.map(nodes, (node) => owner.get(node) ?? -1);
};

const compareMembers = (features: ReadonlyArray<ChannelFeatures>) => (a: number, b: number) =>
  (features[b].channel.memberCount ?? 0) - (features[a].channel.memberCount ?? 0) ||
  features[a].channel.sourceChannelId.localeCompare(features[b].channel.sourceChannelId);

describe("adjustedRandIndex", () => {
  it("scores identical partitions as 1", () => {
    expect(adjustedRandIndex([0, 0, 1, 1, 2], [0, 0, 1, 1, 2])).toBe(1);
  });

  it("scores relabelled identical partitions as 1", () => {
    expect(adjustedRandIndex([0, 0, 1, 1, 2, 2], [5, 5, 3, 3, 9, 9])).toBe(1);
  });

  it("matches the reference value for partial agreement", () => {
    expect(adjustedRandIndex([0, 0, 1, 2], [0, 0, 1, 1])).toBeCloseTo(4 / 7, 10);
  });

  it("scores one cluster against all singletons as 0", () => {
    expect(adjustedRandIndex([0, 0, 0, 0], [0, 1, 2, 3])).toBe(0);
  });

  it("treats trivial label arrays as perfect agreement", () => {
    expect(adjustedRandIndex([], [])).toBe(1);
    expect(adjustedRandIndex([4], [2])).toBe(1);
  });
});

describe("resolutionGrid", () => {
  it("spaces resolutions geometrically between the bounds", () => {
    const grid = resolutionGrid({ min: 0.005, max: 0.8, steps: 15 });
    const ratios = Array.zipWith(Array.drop(grid, 1), grid, (next, previous) => next / previous);

    expect(grid).toHaveLength(15);
    expect(grid[0]).toBeCloseTo(0.005, 12);
    expect(grid[14]).toBeCloseTo(0.8, 12);
    for (const ratio of ratios) expect(ratio).toBeCloseTo(ratios[0], 10);
  });
});

describe("detectCommunities", () => {
  it("returns an empty partition for an empty graph", () => {
    expect(
      detectCommunities({ graph: { nodes: [], edges: [] }, features: [], seed: LEIDEN_SEED }),
    ).toEqual({ communities: [], resolution: 0, stability: 1 });
  });

  it.each([
    { blocks: 20, blockSize: 15, inside: 0.6, across: 0.007 },
    { blocks: 6, blockSize: 6, inside: 0.9, across: 0.005 },
    { blocks: 6, blockSize: 20, inside: 0.6, across: 0.01 },
  ])("recovers $blocks planted blocks of $blockSize", ({ blocks, blockSize, inside, across }) => {
    const { graph, planted, features } = plantedGraph({
      blocks,
      blockSize,
      inside,
      across,
      seed: 11,
    });

    const partition = detectCommunities({ graph, features, seed: LEIDEN_SEED });

    expect(adjustedRandIndex(labelsOf(partition, graph.nodes), planted)).toBeGreaterThanOrEqual(
      0.9,
    );
    expect(partition.stability).toBeGreaterThan(0.9);
  });

  it("groups noisy small teams instead of keeping a stable near-singleton split", () => {
    const { graph, planted } = noisyTeamsGraph(1);

    const partition = detectCommunities({
      graph,
      features: featuresFor(graph.nodes, 1),
      seed: LEIDEN_SEED,
    });

    expect(adjustedRandIndex(labelsOf(partition, graph.nodes), planted)).toBeGreaterThanOrEqual(
      0.75,
    );
  });

  it("rejects resolutions whose largest community is a blob", () => {
    const { graph, planted, features } = plantedGraph({
      blocks: 6,
      blockSize: 20,
      inside: 0.6,
      across: 0.01,
      seed: 11,
      bridgedBlocks: 3,
      bridge: 0.1,
    });

    const partition = detectCommunities({ graph, features, seed: LEIDEN_SEED });
    const largest = Math.max(...Array.map(partition.communities, (c) => c.members.length));

    expect(largest / graph.nodes.length).toBeLessThanOrEqual(COMMUNITY_MAX_SHARE);
    expect(adjustedRandIndex(labelsOf(partition, graph.nodes), planted)).toBeGreaterThanOrEqual(
      0.9,
    );
  });

  it("falls back to the least violating resolution when no run is valid", () => {
    const graph = {
      nodes: [0, 1, 2, 3],
      edges: [
        { source: 0, target: 1, weight: 1 },
        { source: 2, target: 3, weight: 1 },
      ],
    };

    const partition = detectCommunities({
      graph,
      features: featuresFor(graph.nodes, 2),
      seed: LEIDEN_SEED,
    });

    expect(Array.map(partition.communities, (c) => [...c.members].sort())).toEqual([
      [0, 1],
      [2, 3],
    ]);
    expect(partition.resolution).toBeCloseTo(0.005, 12);
    expect(partition.stability).toBe(1);
  });

  it("orders communities by size and members by member count then channel id", () => {
    const { graph, features } = plantedGraph({
      blocks: 20,
      blockSize: 15,
      inside: 0.6,
      across: 0.007,
      seed: 5,
    });

    const { communities } = detectCommunities({ graph, features, seed: LEIDEN_SEED });
    const sizes = Array.map(communities, (community) => community.members.length);
    const adjacent = Array.zip(communities, Array.drop(communities, 1));
    const members = Array.flatMap(communities, (community) => community.members);

    expect(Array.map(communities, (community) => community.id)).toEqual(
      Array.range(0, communities.length - 1),
    );
    expect(sizes).toEqual(Array.sort(sizes, Order.reverse(Order.number)));
    expect(Array.sort(members, Order.number)).toEqual(graph.nodes);
    for (const [previous, next] of adjacent) {
      if (previous.members.length === next.members.length) {
        expect(Math.min(...previous.members)).toBeLessThan(Math.min(...next.members));
      }
    }
    for (const community of communities) {
      expect(community.members).toEqual([...community.members].sort(compareMembers(features)));
    }
  });

  it("is deterministic for the same input and seed", () => {
    const { graph, features } = plantedGraph({
      blocks: 20,
      blockSize: 15,
      inside: 0.4,
      across: 0.02,
      seed: 3,
    });

    expect(detectCommunities({ graph, features, seed: 7 })).toEqual(
      detectCommunities({ graph, features, seed: 7 }),
    );
  });

  it("keeps isolated nodes as singleton communities", () => {
    const planted = plantedGraph({
      blocks: 20,
      blockSize: 15,
      inside: 0.6,
      across: 0.007,
      seed: 9,
    });

    const isolated = [300, 301, 302];
    const graph = { ...planted.graph, nodes: [...planted.graph.nodes, ...isolated] };
    const features = [...planted.features, ...Array.map(isolated, (node) => feature(node, 1))];

    const partition = detectCommunities({ graph, features, seed: LEIDEN_SEED });

    for (const node of isolated) {
      const owner = Array.findFirst(partition.communities, (c) => c.members.includes(node));

      expect(Option.map(owner, (community) => community.members)).toEqual(Option.some([node]));
    }
    expect(
      Array.filter(partition.communities, (c) => c.members.length >= CORE_COMMUNITY_MIN_SIZE),
    ).toHaveLength(20);
  });

  it("partitions 2,000 nodes and about 24,000 edges in under four seconds", () => {
    const graph = knnGraph(2000, 21);
    const features = featuresFor(graph.nodes, 21);
    const started = performance.now();

    const partition = detectCommunities({ graph, features, seed: LEIDEN_SEED });

    expect(graph.edges.length).toBeGreaterThan(22_000);
    expect(performance.now() - started).toBeLessThan(4000);
    expect(Array.flatMap(partition.communities, (c) => c.members)).toHaveLength(2000);
  }, 20_000);
});
