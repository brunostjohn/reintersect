/// <reference path="./ngraphLeiden.d.ts" />

import type { Graph } from "ngraph.graph";
import type { RoomGraph, StoryCommunity, StoryGraphEdge, StoryUnitMeta } from "./types.ts";
import { adjustedRandIndex } from "@reintersect/chat-import/grouping";
import {
  Array,
  DateTime,
  Hash,
  HashMap,
  HashSet,
  Number,
  Option,
  Order,
  pipe,
  Record,
} from "effect";
import createGraph from "ngraph.graph";
import { detectClusters } from "ngraph.leiden";

export const STORY_RESOLUTIONS = [0.2, 0.3, 0.35, 0.4, 0.5] as const;

export const STORY_RESOLUTION_START = 0.35;

export const STORY_STABILITY_SEEDS = 5;

const STABLE_MEAN_ARI = 0.8;

const LEIDEN_MAX_LEVELS = 8;

const COMMUNITY_SIZE_FLOOR = 12;

const COMMUNITY_SIZE_SHARE = 0.25;

const MIN_UNASSIGNED_UNITS = 2;

const MIN_UNITS_WITHOUT_DECISION_OR_CALL = 3;

const MIN_ACTIVE_WEEKS = 2;

const MIN_UNIT_KINDS = 2;

export const storyRoomSeed = (roomKey: string) => Hash.string(roomKey);

export const storyCommunitySizeCap = (nodeCount: number) =>
  Math.max(COMMUNITY_SIZE_FLOOR, Math.ceil(COMMUNITY_SIZE_SHARE * nodeCount));

const byEndpoints = Order.combine(
  Order.mapInput(Order.string, (edge: StoryGraphEdge) => edge.source),
  Order.mapInput(Order.string, (edge: StoryGraphEdge) => edge.target),
);

const buildNetwork = ({ nodes, edges }: RoomGraph) => {
  const known = HashSet.fromIterable(nodes);
  const ids = Array.sort(known, Order.string);
  const isKnown = (id: string) => HashSet.has(known, id);
  const network = createGraph();

  const links = pipe(
    edges,
    Array.filter(({ source, target }) => source !== target && isKnown(source) && isKnown(target)),
    Array.sort(byEndpoints),
  );

  for (const id of ids) network.addNode(id);
  for (const link of links) network.addLink(link.source, link.target, { weight: link.weight });

  return { ids, network };
};

interface LeidenOptions {
  readonly ids: ReadonlyArray<string>;
  readonly network: Graph;
  readonly resolution: number;
  readonly seed: number;
  readonly maxCommunitySize: number;
}

const leidenLabels = (options: LeidenOptions) =>
  Array.match(options.ids, {
    onEmpty: () => Array.empty<number>(),
    onNonEmpty: (ids) => {
      const clusters = detectClusters(options.network, {
        quality: "cpm",
        resolution: options.resolution,
        randomSeed: options.seed,
        maxLevels: LEIDEN_MAX_LEVELS,
        refine: true,
        maxCommunitySize: options.maxCommunitySize,
      });

      return Array.map(ids, (id) => clusters.getClass(id));
    },
  });

const bySizeThenFirstMember = Order.combine(
  Order.mapInput(Order.reverse(Order.number), (community: StoryCommunity) => community.length),
  Order.mapInput(Order.string, (community: StoryCommunity) => Array.headNonEmpty(community)),
);

export interface DetectStoryCommunitiesOptions extends RoomGraph {
  readonly resolution: number;
  readonly seed: number;
  readonly maxCommunitySize: number;
}

export const detectStoryCommunities = (options: DetectStoryCommunitiesOptions) => {
  const { ids, network } = buildNetwork(options);
  const labels = leidenLabels({ ...options, ids, network });

  return pipe(
    Array.zip(ids, labels),
    Array.groupBy(([, label]) => String(label)),
    Record.values,
    Array.map((members) => Array.map(members, ([id]) => id)),
    Array.sort(bySizeThenFirstMember),
  );
};

export interface ChooseResolutionOptions extends RoomGraph {
  readonly candidates: Array.NonEmptyReadonlyArray<number>;
  readonly start: number;
  readonly seeds: number;
  readonly seed: number;
}

export const chooseResolution = (options: ChooseResolutionOptions) => {
  const { ids, network } = buildNetwork(options);
  const maxCommunitySize = storyCommunitySizeCap(ids.length);

  const stabilityAt = (resolution: number) => {
    const runs = Array.makeBy(options.seeds, (offset) =>
      leidenLabels({ ids, network, resolution, seed: options.seed + offset, maxCommunitySize }),
    );
    const agreements = Array.flatMap(runs, (left, position) =>
      Array.map(Array.drop(runs, position + 1), (right) => adjustedRandIndex(left, right)),
    );

    const stability = Array.match(agreements, {
      onEmpty: () => 1,
      onNonEmpty: (values) => Number.sumAll(values) / values.length,
    });

    return { resolution, stability };
  };

  const started = stabilityAt(options.start);

  return pipe(
    Array.sort(options.candidates, Order.number),
    Array.findLast((candidate) => candidate < options.start),
    Option.filter(() => started.stability < STABLE_MEAN_ARI),
    Option.match({ onNone: () => started, onSome: stabilityAt }),
  );
};

const isoWeekStart = (date: Date) =>
  pipe(
    DateTime.unsafeMake(date),
    DateTime.startOf("week", { weekStartsOn: 1 }),
    DateTime.toEpochMillis,
  );

const isCandidate = (units: ReadonlyArray<StoryUnitMeta>) => {
  const unassigned = Array.filter(units, (unit) => !unit.assigned);
  const hasDecisionOrCall = Array.some(units, (unit) => unit.hasDecision || unit.kind === "call");
  const kinds = HashSet.fromIterable(Array.map(units, (unit) => unit.kind));

  const weeks = HashSet.fromIterable(
    Array.flatMap(units, (unit) => [
      isoWeekStart(unit.startedAt),
      isoWeekStart(unit.lastActivityAt),
    ]),
  );

  return (
    unassigned.length >= MIN_UNASSIGNED_UNITS &&
    (units.length >= MIN_UNITS_WITHOUT_DECISION_OR_CALL || hasDecisionOrCall) &&
    (HashSet.size(weeks) >= MIN_ACTIVE_WEEKS || HashSet.size(kinds) >= MIN_UNIT_KINDS)
  );
};

export const candidateClusters = (
  partition: ReadonlyArray<StoryCommunity>,
  unitMeta: HashMap.HashMap<string, StoryUnitMeta>,
) =>
  Array.filter(partition, (community) =>
    isCandidate(Array.filterMap(community, (unitKey) => HashMap.get(unitMeta, unitKey))),
  );
