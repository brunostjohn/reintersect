import type { ProposalSkipReason } from "@reintersect/chat-import/proposal";
import type {
  DetectionScore,
  GeneratedWorkspace,
  GoldChannel,
  GroupingScore,
  GroupingScoreSummary,
  InactiveScore,
  ScoredProposal,
} from "#evals/slack/workspace/types";
import { Array, HashMap, HashSet, Option, pipe, Record } from "effect";
import { harmonicMean, partitionAgreement, ratio } from "#evals/slack/workspace/partition";
import {
  flagScore,
  goldCircleOf,
  groupLeaders,
  placementScore,
} from "#evals/slack/workspace/placementScore";

interface DetectionOptions {
  readonly gold: ReadonlyArray<string>;
  readonly predicted: ReadonlyArray<string>;
}

const detection = ({ gold, predicted }: DetectionOptions): DetectionScore => {
  const goldSet = HashSet.fromIterable(gold);
  const predictedSet = HashSet.fromIterable(predicted);
  const truePositives = HashSet.size(HashSet.intersection(goldSet, predictedSet));
  const precision = ratio(truePositives, HashSet.size(predictedSet));
  const recall = ratio(truePositives, HashSet.size(goldSet));

  return {
    gold: HashSet.size(goldSet),
    predicted: HashSet.size(predictedSet),
    truePositives,
    precision,
    recall,
    f1: harmonicMean(precision, recall),
  };
};

interface InactiveOptions extends DetectionOptions {
  readonly silent: HashSet.HashSet<string>;
}

const inactiveDetection = ({ gold, predicted, silent }: InactiveOptions): InactiveScore => {
  const score = detection({ gold, predicted });
  const silentPredicted = HashSet.size(
    HashSet.intersection(HashSet.fromIterable(predicted), silent),
  );
  const precision = ratio(silentPredicted, score.predicted);

  return { ...score, silentPredicted, precision, f1: harmonicMean(precision, score.recall) };
};

interface ScoreGroupingOptions {
  readonly workspace: GeneratedWorkspace;
  readonly result: ScoredProposal;
}

export const scoreGrouping = ({ workspace, result }: ScoreGroupingOptions): GroupingScore => {
  const { input, gold } = workspace;
  const channelIds = Array.map(input.channels, ({ sourceChannelId }) => sourceChannelId);
  const known = HashSet.fromIterable(channelIds);
  const goldOf = (id: string) => Record.get(gold, id);
  const goldIds = (predicate: (channel: GoldChannel) => boolean) =>
    Array.filter(channelIds, (id) => Option.exists(goldOf(id), predicate));
  const skippedAs = (reason: ProposalSkipReason) =>
    Array.filterMap(result.skipped, ({ channelId, reason: actual }) =>
      Option.liftPredicate(channelId, () => actual === reason),
    );
  const leaders = groupLeaders(gold, result);

  const placed = [
    ...Array.flatMap(result.groups, ({ channelIds: ids }) => ids),
    ...Array.map(result.folds, ({ channelId }) => channelId),
    ...Array.map(result.skipped, ({ channelId }) => channelId),
  ];
  const placedSet = HashSet.fromIterable(placed);
  const missing = Array.filter(channelIds, (id) => !HashSet.has(placedSet, id)).length;
  const unknown = HashSet.size(HashSet.filter(placedSet, (id) => !HashSet.has(known, id)));
  const groupOf = HashMap.fromIterable(
    Array.reverse(
      Array.flatMap(result.groups, (group, index) =>
        Array.map(group.channelIds, (id) => [id, index] as const),
      ),
    ),
  );

  const circleIds = goldIds((channel) => channel.disposition === "circle");
  const { pairwise, ari } = partitionAgreement(
    Array.map(circleIds, (id) => ({
      gold: Option.getOrElse(goldCircleOf(gold, id), () => id),
      predicted: Option.match(HashMap.get(groupOf, id), {
        onNone: () => `solo:${id}`,
        onSome: (index) => `group:${index}`,
      }),
    })),
  );

  const goldFolds = HashSet.fromIterable(goldIds((channel) => channel.disposition === "fold"));
  const targetChecks = Array.filterMap(result.folds, ({ channelId, groupIndex }) =>
    pipe(
      Option.liftPredicate(channelId, (id) => HashSet.has(goldFolds, id)),
      Option.flatMap((id) => goldCircleOf(gold, id)),
      Option.map((expected) =>
        Option.exists(Array.get(leaders, groupIndex), (leading) => leading.includes(expected)),
      ),
    ),
  );
  const targetCorrect = Array.filter(targetChecks, (correct) => correct).length;

  const goldArchived = goldIds((channel) => channel.skipReason === "archived");
  const predictedArchived = HashSet.fromIterable(skippedAs("archived"));
  const archivedCorrect = Array.filter(goldArchived, (id) =>
    HashSet.has(predictedArchived, id),
  ).length;
  const hasGeneralChannel = Array.some(input.channels, (channel) => channel.isGeneral);

  return {
    workspaceName: workspace.workspaceName,
    coverage: {
      channels: channelIds.length,
      everyChannelOnce: missing === 0 && unknown === 0 && placed.length === HashSet.size(placedSet),
      missing,
      duplicated: placed.length - HashSet.size(placedSet),
      unknown,
      groups: result.groups.length,
      goldCircles: HashSet.size(
        HashSet.fromIterable(Array.filterMap(circleIds, (id) => goldCircleOf(gold, id))),
      ),
      generalConsistent:
        hasGeneralChannel === Array.some(result.groups, (group) => group.isGeneral),
    },
    circleChannels: circleIds.length,
    pairwise,
    ari,
    placement: placementScore({ channels: input.channels, gold, result }),
    inactive: inactiveDetection({
      gold: goldIds((channel) => channel.skipReason === "inactive"),
      predicted: skippedAs("inactive"),
      silent: HashSet.fromIterable(goldIds((channel) => channel.activity.recentMessageCount === 0)),
    }),
    fold: {
      ...detection({
        gold: Array.fromIterable(goldFolds),
        predicted: Array.map(result.folds, ({ channelId }) => channelId),
      }),
      targetChecked: targetChecks.length,
      targetCorrect,
      targetAccuracy: ratio(targetCorrect, targetChecks.length),
    },
    botFeed: detection({
      gold: goldIds((channel) => channel.skipReason === "botFeed"),
      predicted: skippedAs("botFeed"),
    }),
    archived: {
      gold: goldArchived.length,
      correct: archivedCorrect,
      accuracy: ratio(archivedCorrect, goldArchived.length),
    },
    flags: flagScore({ gold, result, leaders }),
  };
};

const mean = (values: ReadonlyArray<number>) =>
  values.length === 0 ? 0 : Array.reduce(values, 0, (sum, value) => sum + value) / values.length;

export const summarizeGroupingScores = (
  scores: ReadonlyArray<GroupingScore>,
): GroupingScoreSummary => {
  const average = (value: (score: GroupingScore) => number) => mean(Array.map(scores, value));
  const rate = (passed: (score: GroupingScore) => boolean) =>
    average((score) => (passed(score) ? 1 : 0));

  return {
    workspaces: scores.length,
    everyChannelOnceRate: rate((score) => score.coverage.everyChannelOnce),
    generalConsistentRate: rate((score) => score.coverage.generalConsistent),
    groups: average((score) => score.coverage.groups),
    pairwisePrecision: average((score) => score.pairwise.precision),
    pairwiseRecall: average((score) => score.pairwise.recall),
    pairwiseF1: average((score) => score.pairwise.f1),
    ari: average((score) => score.ari),
    placementCoverage: average((score) => score.placement.coverage),
    inactivePrecision: average((score) => score.inactive.precision),
    inactiveRecall: average((score) => score.inactive.recall),
    foldPrecision: average((score) => score.fold.precision),
    foldRecall: average((score) => score.fold.recall),
    foldTargetAccuracy: average((score) => score.fold.targetAccuracy),
    botFeedPrecision: average((score) => score.botFeed.precision),
    botFeedRecall: average((score) => score.botFeed.recall),
    archivedAccuracy: average((score) => score.archived.accuracy),
    flagRate: average((score) => score.flags.rate),
    flagPrecision: average((score) => score.flags.precision),
    wrongUnflaggedRate: average((score) => score.flags.wrongUnflaggedRate),
  };
};
