import type { GroupingChannel } from "@reintersect/chat-import/grouping";
import type { GoldChannel, GoldWorkspace, ScoredProposal } from "#evals/slack/workspace/types";
import { Array, HashMap, HashSet, Option, pipe, Record } from "effect";
import { countBy, ratio } from "#evals/slack/workspace/partition";

export const goldCircleOf = (gold: GoldWorkspace, id: string) =>
  Option.flatMap(Record.get(gold, id), (channel) => Option.fromNullable(channel.circle));

const leadingCircles = (circles: ReadonlyArray<string>) => {
  const counts = Array.fromIterable(countBy(circles));
  const top = Array.reduce(counts, 0, (max, [, count]) => Math.max(max, count));

  return Array.filterMap(counts, ([circle, count]) =>
    Option.liftPredicate(circle, () => count === top),
  );
};

export const groupLeaders = (gold: GoldWorkspace, result: ScoredProposal) =>
  Array.map(result.groups, (group) =>
    leadingCircles(
      Array.filterMap(group.channelIds, (id) =>
        Option.filter(goldCircleOf(gold, id), () =>
          Option.exists(Record.get(gold, id), (channel) => channel.disposition === "circle"),
        ),
      ),
    ),
  );

const share = (part: number, whole: number) => (whole === 0 ? 0 : part / whole);

const placementsOf = (result: ScoredProposal) => [
  ...Array.flatMap(result.groups, (group, groupIndex) =>
    Array.map(group.channelIds, (channelId) => ({ channelId, groupIndex })),
  ),
  ...Array.map(result.folds, ({ channelId, groupIndex }) => ({ channelId, groupIndex })),
];

const mustBePlaced = (channel: GroupingChannel, gold: GoldChannel) =>
  gold.circle !== null &&
  (gold.disposition === "circle" ||
    !(channel.isArchived || gold.activity.recentMessageCount === 0));

interface PlacementOptions {
  readonly channels: ReadonlyArray<GroupingChannel>;
  readonly gold: GoldWorkspace;
  readonly result: ScoredProposal;
}

export const placementScore = ({ channels, gold, result }: PlacementOptions) => {
  const placed = HashSet.fromIterable(
    Array.map(placementsOf(result), ({ channelId }) => channelId),
  );
  const skipReasons = HashMap.fromIterable(
    Array.map(result.skipped, ({ channelId, reason }) => [channelId, reason] as const),
  );
  const placeable = Array.filterMap(channels, (channel) =>
    Option.liftPredicate(channel.sourceChannelId, (id) =>
      Option.exists(Record.get(gold, id), (known) => mustBePlaced(channel, known)),
    ),
  );
  const [lost, kept] = Array.partition(placeable, (id) => HashSet.has(placed, id));

  return {
    placeable: placeable.length,
    placed: kept.length,
    coverage: ratio(kept.length, placeable.length),
    lostTo: Record.fromEntries(
      HashMap.toEntries(
        countBy(
          Array.map(lost, (id) => Option.getOrElse(HashMap.get(skipReasons, id), () => "missing")),
        ),
      ),
    ),
  };
};

interface FlagOptions {
  readonly gold: GoldWorkspace;
  readonly result: ScoredProposal;
  readonly leaders: ReadonlyArray<ReadonlyArray<string>>;
}

export const flagScore = ({ gold, result, leaders }: FlagOptions) => {
  const flaggedIds = HashSet.fromIterable(result.reviewChannelIds);
  const placements = placementsOf(result);
  const flagged = Array.filter(placements, ({ channelId }) => HashSet.has(flaggedIds, channelId));
  const evaluated = Array.filterMap(placements, ({ channelId, groupIndex }) =>
    Option.map(goldCircleOf(gold, channelId), (circle) => ({
      flagged: HashSet.has(flaggedIds, channelId),
      wrong: !pipe(
        Array.get(leaders, groupIndex),
        Option.exists((leading) => leading.includes(circle)),
      ),
    })),
  );
  const wrong = Array.filter(evaluated, (placement) => placement.wrong);
  const flaggedEvaluated = Array.filter(evaluated, (placement) => placement.flagged);
  const flaggedWrong = Array.filter(wrong, (placement) => placement.flagged);

  return {
    placed: placements.length,
    flagged: flagged.length,
    evaluated: evaluated.length,
    wrong: wrong.length,
    flaggedEvaluated: flaggedEvaluated.length,
    flaggedWrong: flaggedWrong.length,
    rate: share(flagged.length, placements.length),
    precision: ratio(flaggedWrong.length, flaggedEvaluated.length),
    wrongUnflaggedRate: share(wrong.length - flaggedWrong.length, evaluated.length),
  };
};
