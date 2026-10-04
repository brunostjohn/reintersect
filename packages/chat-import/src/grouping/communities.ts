/// <reference path="./ngraphLeiden.d.ts" />

import type { Graph } from "ngraph.graph";
import type { ChannelFeatures, Partition, SimilarityGraph } from "./types.ts";
import { Array, Number, Order, pipe, Record } from "effect";
import createGraph from "ngraph.graph";
import { detectClusters } from "ngraph.leiden";
import {
  CHANNELS_PER_MIN_COMMUNITY,
  COMMUNITY_COUNT_MAX,
  COMMUNITY_MAX_SHARE,
  CORE_COMMUNITY_MIN_SIZE,
  LEIDEN_SEED_RUNS,
} from "./constants.ts";
import { partitionSignificance } from "./significance.ts";

const RESOLUTION_MIN = 0.005;

const RESOLUTION_MAX = 0.8;

const RESOLUTION_STEPS = 15;

const LEIDEN_MAX_LEVELS = 8;

const MIN_CORE_COMMUNITIES = 2;

export interface ResolutionGridOptions {
  readonly min: number;
  readonly max: number;
  readonly steps: number;
}

export const resolutionGrid = (options: ResolutionGridOptions) =>
  Array.makeBy(
    options.steps,
    (step) => options.min * (options.max / options.min) ** (step / Math.max(1, options.steps - 1)),
  );

const RESOLUTIONS = resolutionGrid({
  min: RESOLUTION_MIN,
  max: RESOLUTION_MAX,
  steps: RESOLUTION_STEPS,
});

const pairCount = (size: number) => (size * (size - 1)) / 2;

const groupSizes = (keys: ReadonlyArray<string>) =>
  pipe(
    Array.groupBy(keys, (key) => key),
    Record.values,
    Array.map((group) => group.length),
  );

const pairsWithin = (keys: ReadonlyArray<string>) =>
  Number.sumAll(Array.map(groupSizes(keys), pairCount));

export const adjustedRandIndex = (a: ReadonlyArray<number>, b: ReadonlyArray<number>) => {
  const total = pairCount(a.length);
  const joint = pairsWithin(Array.zipWith(a, b, (left, right) => `${left}:${right}`));
  const rows = pairsWithin(Array.map(a, String));
  const columns = pairsWithin(Array.map(b, String));
  const expected = total === 0 ? 0 : (rows * columns) / total;
  const ceiling = (rows + columns) / 2 - expected;

  return ceiling === 0 ? 1 : (joint - expected) / ceiling;
};

interface SeedRun {
  readonly resolution: number;
  readonly labels: ReadonlyArray<number>;
  readonly coreCount: number;
  readonly largestShare: number;
  readonly significance: number;
}

interface ClusterOptions {
  readonly network: Graph;
  readonly graph: SimilarityGraph;
  readonly seed: number;
}

interface LeidenOptions extends ClusterOptions {
  readonly resolution: number;
}

const leidenLabels = (options: LeidenOptions) => {
  const clusters = detectClusters(options.network, {
    quality: "cpm",
    resolution: options.resolution,
    randomSeed: options.seed,
    maxLevels: LEIDEN_MAX_LEVELS,
  });

  return Array.map(options.graph.nodes, (node) => clusters.getClass(node));
};

const firstSeedRun = (options: LeidenOptions) => {
  const labels = leidenLabels(options);
  const sizes = groupSizes(Array.map(labels, String));
  const largest = Array.reduce(sizes, 0, (most, size) => Math.max(most, size));

  return {
    resolution: options.resolution,
    labels,
    coreCount: Array.length(Array.filter(sizes, (size) => size >= CORE_COMMUNITY_MIN_SIZE)),
    largestShare: largest / options.graph.nodes.length,
    significance: partitionSignificance({ graph: options.graph, labels }),
  };
};

interface ScoreOptions extends ClusterOptions {
  readonly run: SeedRun;
}

const scoreStability = (options: ScoreOptions) => {
  const { run } = options;

  const runs = Array.makeBy(LEIDEN_SEED_RUNS, (offset) =>
    offset === 0
      ? run.labels
      : leidenLabels({ ...options, resolution: run.resolution, seed: options.seed + offset }),
  );

  const agreements = Array.flatMap(runs, (left, position) =>
    Array.map(Array.drop(runs, position + 1), (right) => adjustedRandIndex(left, right)),
  );

  const stability = Array.match(agreements, {
    onEmpty: () => 1,
    onNonEmpty: (values) => Number.sumAll(values) / values.length,
  });

  return { ...run, stability };
};

const coreCountRange = (nodeCount: number) => ({
  low: Math.max(MIN_CORE_COMMUNITIES, Math.ceil(nodeCount / CHANNELS_PER_MIN_COMMUNITY)),
  high: Math.min(
    COMMUNITY_COUNT_MAX,
    Math.max(MIN_CORE_COMMUNITIES, Math.floor(nodeCount / CORE_COMMUNITY_MIN_SIZE)),
  ),
});

const blobSplits = (largestShare: number) => Math.ceil(largestShare / COMMUNITY_MAX_SHARE) - 1;

const bySignificanceThenResolution = Order.combine(
  Order.mapInput(Order.reverse(Order.number), (run: SeedRun) => run.significance),
  Order.mapInput(Order.number, (run: SeedRun) => run.resolution),
);

interface ChooseOptions extends ClusterOptions {
  readonly runs: Array.NonEmptyReadonlyArray<SeedRun>;
}

const chooseRun = (options: ChooseOptions) => {
  const range = coreCountRange(options.graph.nodes.length);
  const violation = (run: SeedRun) =>
    Math.max(range.low - run.coreCount, run.coreCount - range.high, 0) +
    blobSplits(run.largestShare);

  const [nearest, ...others] = Array.sort(options.runs, Order.mapInput(Order.number, violation));

  const candidates = Array.prepend(
    Array.filter(others, (run) => violation(run) === violation(nearest)),
    nearest,
  );

  return scoreStability({ ...options, run: Array.min(candidates, bySignificanceThenResolution) });
};

const bySizeThenFirstMember = Order.combine(
  Order.mapInput(
    Order.reverse(Order.number),
    (members: Array.NonEmptyReadonlyArray<number>) => members.length,
  ),
  Order.mapInput(Order.number, (members: Array.NonEmptyReadonlyArray<number>) =>
    Array.min(members, Order.number),
  ),
);

const memberOrder = (features: ReadonlyArray<ChannelFeatures>) =>
  Order.combine(
    Order.mapInput(
      Order.reverse(Order.number),
      (member: number) => features[member].channel.memberCount ?? 0,
    ),
    Order.mapInput(Order.string, (member: number) => features[member].channel.sourceChannelId),
  );

const memberGroups = (nodes: ReadonlyArray<number>, labels: ReadonlyArray<number>) =>
  pipe(
    Array.zip(nodes, labels),
    Array.groupBy(([, label]) => String(label)),
    Record.values,
    Array.map((group) => Array.map(group, ([node]) => node)),
  );

const buildNetwork = (graph: SimilarityGraph) => {
  const network = createGraph();

  for (const node of graph.nodes) network.addNode(node);
  for (const edge of graph.edges) {
    network.addLink(edge.source, edge.target, { weight: edge.weight });
  }

  return network;
};

export interface DetectCommunitiesOptions {
  readonly graph: SimilarityGraph;
  readonly features: ReadonlyArray<ChannelFeatures>;
  readonly seed: number;
}

export const detectCommunities = (options: DetectCommunitiesOptions): Partition => {
  const { graph, features, seed } = options;

  if (Array.isEmptyReadonlyArray(graph.nodes)) {
    return { communities: [], resolution: 0, stability: 1 };
  }

  const network = buildNetwork(graph);
  const cluster = { network, graph, seed };
  const runs = Array.map(RESOLUTIONS, (resolution) => firstSeedRun({ ...cluster, resolution }));
  const chosen = chooseRun({ ...cluster, runs });
  const byMemberCount = memberOrder(features);

  const communities = pipe(
    memberGroups(graph.nodes, chosen.labels),
    Array.sort(bySizeThenFirstMember),
    Array.map((members, id) => ({ id, members: Array.sort(members, byMemberCount) })),
  );

  return { communities, resolution: chosen.resolution, stability: chosen.stability };
};
