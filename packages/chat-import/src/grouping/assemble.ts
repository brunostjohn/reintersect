import type { NormalizedProposalGroup, ProposalSkip } from "#proposal/types";
import type { ChatImportProviderLabel } from "#types";
import type {
  ChannelFeatures,
  DraftCircle,
  EscalationAnswer,
  FeatureSet,
  GroupingCaps,
  GroupingResult,
  GroupingSkipReason,
  GroupingThresholds,
  Placement,
  SimilarityGraph,
} from "./types.ts";
import { Array, Either, HashMap, HashSet, Match, Option, Order, pipe, Record } from "effect";
import { DEFAULT_CIRCLE_EMOJI } from "#proposal/deterministic";
import { MAX_REASON_LENGTH, truncate } from "#proposal/text";
import {
  type DraftGroup,
  draftGroups,
  homeFolds,
  mergeForCap,
  type PlacedFold,
  retainFolds,
} from "./assembleCaps.ts";
import { type Adjacency, adjacencyOf, channelBestFit, ownCircle } from "./bestFit.ts";
import { channelsMovedToGeneral } from "./circles.ts";
import { REVIEW_VACATED_SEED_SHARE } from "./constants.ts";
import {
  ChannelDecision,
  type DecidedChannel,
  decideChannel,
  decidedAs,
  isFlagged,
  leaning,
} from "./decisions.ts";
import { uncertainPlacements } from "./flags.ts";
import { selectProbes } from "./probes.ts";

export interface AssembleProposalOptions {
  readonly featureSet: FeatureSet;
  readonly graph: SimilarityGraph;
  readonly circles: ReadonlyArray<DraftCircle>;
  readonly seeds: ReadonlyMap<number, string>;
  readonly placements: ReadonlyArray<Placement>;
  readonly escalations: ReadonlyMap<string, EscalationAnswer>;
  readonly caps: GroupingCaps;
  readonly thresholds: GroupingThresholds;
}

const channelIdOf = (feature: ChannelFeatures) => feature.channel.sourceChannelId;

interface ResolveUnplacedOptions {
  readonly decided: ReadonlyArray<DecidedChannel>;
  readonly circles: ReadonlyArray<DraftCircle>;
  readonly adjacency: Adjacency;
  readonly hasGeneral: boolean;
}

const resolveUnplaced = ({ decided, circles, adjacency, hasGeneral }: ResolveUnplacedOptions) => {
  const membersByKey = Array.groupBy(
    decidedAs(decided, "Circle"),
    ({ variant }) => variant.circle.key,
  );
  const bestFit = channelBestFit({
    adjacency,
    circles: Array.map(circles, (circle) => ({
      key: circle.key,
      circle,
      members: Array.map(
        Option.getOrElse(Record.get(membersByKey, circle.key), () => []),
        ({ feature }) => feature,
      ),
    })),
    hasGeneral,
  });

  return Array.map(
    decided,
    ({ feature, decision }): DecidedChannel => ({
      feature,
      decision: ChannelDecision.$is("Unplaced")(decision)
        ? Match.valueTags(bestFit(feature), {
            Circle: ({ circle }) => leaning(circle.circle),
            General: () => ChannelDecision.JoinsGeneral({ flagged: true }),
            Own: () => leaning(ownCircle(feature)),
          })
        : decision,
    }),
  );
};

interface CapGroupsAndHomeFoldsOptions {
  readonly decided: ReadonlyArray<DecidedChannel>;
  readonly circles: ReadonlyArray<DraftCircle>;
  readonly adjacency: Adjacency;
  readonly maxGroups: number;
  readonly hasGeneral: boolean;
  readonly companyWide: HashSet.HashSet<number>;
}

const capGroupsAndHomeFolds = (options: CapGroupsAndHomeFoldsOptions) => {
  const { decided, circles, adjacency, maxGroups, hasGeneral, companyWide } = options;
  const folds = Array.map(decidedAs(decided, "Fold"), ({ feature, variant }) => ({
    feature,
    target: variant.target,
  }));
  const members = Array.map(decidedAs(decided, "Circle"), ({ feature, variant }) => ({
    feature,
    circle: variant.circle,
  }));
  const merge = mergeForCap({ groups: draftGroups(members, circles), adjacency, maxGroups });

  return Option.match(homeFolds({ folds, merge, hasGeneral, companyWide, adjacency }), {
    onSome: (placed) => ({ merge, placed, ownFoldIds: Array.empty<string>() }),
    onNone: () => ({
      merge: mergeForCap({
        groups: draftGroups(
          Array.map(folds, ({ feature }) => ({ feature, circle: ownCircle(feature) })),
          circles,
        ),
        adjacency,
        maxGroups,
      }),
      placed: Array.empty<PlacedFold>(),
      ownFoldIds: Array.map(folds, ({ feature }) => channelIdOf(feature)),
    }),
  });
};

interface PlacedCirclesOptions {
  readonly groups: ReadonlyArray<DraftGroup>;
  readonly folds: ReadonlyArray<PlacedFold>;
  readonly hasGeneral: boolean;
  readonly seeds: ReadonlyMap<number, string>;
  readonly companyWide: HashSet.HashSet<number>;
}

const placedCircles = (options: PlacedCirclesOptions) => {
  const { groups, folds, hasGeneral, seeds, companyWide } = options;
  const firstCircleIndex = hasGeneral ? 1 : 0;
  const foldsByGroup = Array.groupBy(folds, ({ groupIndex }) => `${groupIndex}`);
  const seedsByCircle = Array.groupBy(Array.fromIterable(seeds.entries()), ([, key]) => key);
  const vacated = (key: string) =>
    Option.exists(Record.get(seedsByCircle, key), (circleSeeds) => {
      const left = Array.filter(circleSeeds, ([index]) => HashSet.has(companyWide, index)).length;

      return left > 0 && left >= REVIEW_VACATED_SEED_SHARE * circleSeeds.length;
    });

  return Array.map(groups, ({ circle, members }, position) => ({
    members,
    folds: Array.map(
      Option.getOrElse(Record.get(foldsByGroup, `${position + firstCircleIndex}`), () => []),
      ({ feature }) => feature,
    ),
    vacated: vacated(circle.key),
  }));
};

const generalGroup = (
  channels: Array.NonEmptyReadonlyArray<ChannelFeatures>,
  providerLabel: ChatImportProviderLabel,
): NormalizedProposalGroup => ({
  name: "General",
  emoji: DEFAULT_CIRCLE_EMOJI,
  channelIds: Array.map(channels, channelIdOf),
  reason:
    channels.length === 1
      ? `Your ${providerLabel} general channel`
      : `Your ${providerLabel} general channel and the channels most of the company is in`,
  isGeneral: true,
});

const circleGroup = ({ circle, members }: DraftGroup): NormalizedProposalGroup => ({
  name: circle.name,
  emoji: circle.emoji,
  channelIds: Array.map(members, channelIdOf),
  reason: truncate(circle.description, MAX_REASON_LENGTH),
  isGeneral: false,
});

const withOverflow = (
  groups: ReadonlyArray<NormalizedProposalGroup>,
  overflow: ReadonlyArray<PlacedFold>,
) => {
  const overflowByIndex = Array.groupBy(overflow, ({ groupIndex }) => `${groupIndex}`);

  return Array.map(groups, (group, index) => ({
    ...group,
    channelIds: Array.appendAll(
      group.channelIds,
      Array.map(
        Option.getOrElse(Record.get(overflowByIndex, `${index}`), () => []),
        ({ feature }) => channelIdOf(feature),
      ),
    ),
  }));
};

const overflowSkip = (fold: PlacedFold): Either.Either<ProposalSkip, PlacedFold> => {
  if (fold.feature.channel.isArchived) {
    return Either.right({ channelId: channelIdOf(fold.feature), reason: "archived" });
  }
  if (fold.feature.activitySignal === "inactive") {
    return Either.right({ channelId: channelIdOf(fold.feature), reason: "inactive" });
  }

  return Either.left(fold);
};

const foldReason = (feature: ChannelFeatures) =>
  truncate(
    Option.match(feature.ephemeralToken, {
      onNone: () => "Short-lived channel",
      onSome: (token) => `Short-lived ${token} channel`,
    }),
    MAX_REASON_LENGTH,
  );

export const assembleProposal = (options: AssembleProposalOptions): GroupingResult => {
  const { featureSet, caps } = options;
  const general = Option.flatMap(featureSet.general, (index) =>
    Array.findFirst(featureSet.features, (feature) => feature.index === index),
  );
  const circles = Array.dedupeWith(options.circles, (left, right) => left.key === right.key);
  const adjacency = adjacencyOf(options.graph);
  const hasGeneral = Option.isSome(general);
  const context = {
    generalIndex: Option.map(general, (feature) => feature.index),
    companyWide: channelsMovedToGeneral(featureSet),
    circleByKey: HashMap.fromIterable(
      Array.map(circles, (circle) => [circle.key, circle] as const),
    ),
    seeds: options.seeds,
    placements: HashMap.fromIterable(
      Array.map(options.placements, (placement) => [placement.index, placement] as const),
    ),
    escalations: options.escalations,
    confidence: options.thresholds.escalationConfidence,
  };

  const decided = resolveUnplaced({
    decided: Array.map(featureSet.features, (feature) => ({
      feature,
      decision: decideChannel(context, feature),
    })),
    circles,
    adjacency,
    hasGeneral,
  });
  const { merge, placed, ownFoldIds } = capGroupsAndHomeFolds({
    decided,
    circles,
    adjacency,
    maxGroups: caps.maxGroups,
    hasGeneral,
    companyWide: context.companyWide,
  });
  const { kept: folds, dropped } = retainFolds(placed, caps.maxFolds);
  const [overflow, leftBehind] = Array.partitionMap(dropped, overflowSkip);
  const joiners = Array.map(decidedAs(decided, "JoinsGeneral"), ({ feature }) => feature);
  const uncertain = uncertainPlacements({
    adjacency,
    circles: placedCircles({
      groups: merge.groups,
      folds: placed,
      hasGeneral,
      seeds: options.seeds,
      companyWide: context.companyWide,
    }),
    general: Array.appendAll(Option.toArray(general), joiners),
  });

  const proposal = {
    groups: withOverflow(
      Array.appendAll(
        Option.toArray(
          Option.map(general, (channel) =>
            generalGroup(Array.prepend(joiners, channel), featureSet.providerLabel),
          ),
        ),
        Array.map(merge.groups, circleGroup),
      ),
      overflow,
    ),
    folds: Array.map(folds, ({ feature, groupIndex }) => ({
      channelId: channelIdOf(feature),
      groupIndex,
      reason: foldReason(feature),
    })),
    skipped: Array.appendAll(
      Array.map(
        decidedAs(decided, "Skip"),
        ({ feature, variant }): ProposalSkip => ({
          channelId: channelIdOf(feature),
          reason: variant.reason,
        }),
      ),
      leftBehind,
    ),
  };
  const reviewChannelIds = pipe(
    Array.filterMap(decided, ({ feature, decision }) =>
      Option.liftPredicate(channelIdOf(feature), () => isFlagged(decision)),
    ),
    Array.appendAll(ownFoldIds),
    Array.appendAll(merge.movedChannelIds),
    Array.appendAll(uncertain),
    HashSet.fromIterable,
    HashSet.difference(HashSet.fromIterable(Array.map(leftBehind, ({ channelId }) => channelId))),
    Array.fromIterable,
    Array.sort(Order.string),
  );
  const probeChannelIds = selectProbes({ features: featureSet.features, proposal });
  const skippedFor = (reason: GroupingSkipReason) =>
    Array.filter(proposal.skipped, (skip) => skip.reason === reason).length;

  return {
    ...proposal,
    probeChannelIds,
    reviewChannelIds,
    stats: {
      circles: merge.groups.length,
      escalated: Array.filter(options.placements, ({ outcome }) => outcome === "escalate").length,
      inactive: skippedFor("inactive"),
      botFeeds: skippedFor("botFeed"),
      flagged: reviewChannelIds.length,
      mergedForCap: HashSet.size(merge.movedChannelIds),
      folded: proposal.folds.length,
      skipped: proposal.skipped.length,
      probeQueued: probeChannelIds.length,
    },
  };
};
