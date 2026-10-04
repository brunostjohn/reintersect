import type {
  ChannelFeatures,
  GroupingChannel,
  GroupingResult,
  GroupingSkipReason,
} from "@reintersect/slack-export/grouping";
import type {
  NormalizedProposalFold,
  NormalizedProposalGroup,
} from "@reintersect/slack-export/proposal";
import { ownCircle } from "@reintersect/slack-export/grouping";
import { Array, Either, HashMap, HashSet, Option, Order, pipe } from "effect";

const channelIdOf = ({ channel }: ChannelFeatures) => channel.slackChannelId;

interface SharedCandidatesOptions {
  readonly features: ReadonlyArray<ChannelFeatures>;
  readonly sharedChannelIds: ReadonlyArray<string>;
}

export const sharedCandidates = ({ features, sharedChannelIds }: SharedCandidatesOptions) => {
  const shared = HashSet.fromIterable(sharedChannelIds);

  return Array.filter(
    features,
    ({ channel, activitySignal }) =>
      HashSet.has(shared, channel.slackChannelId) &&
      !channel.isGeneral &&
      !channel.isArchived &&
      activitySignal !== "inactive",
  );
};

const withoutHumanAuthors = ({ sampledMessageCount, humanAuthorCount }: GroupingChannel) =>
  (sampledMessageCount ?? 0) > 0 && humanAuthorCount === 0;

const ownGroup = (feature: ChannelFeatures): NormalizedProposalGroup => {
  const { name, emoji, description } = ownCircle(feature);

  return {
    name,
    emoji,
    channelIds: [channelIdOf(feature)],
    reason: description,
    isGeneral: false,
  };
};

interface PlacedGroup {
  readonly group: NormalizedProposalGroup;
  readonly from: number;
  readonly sharedCircle: boolean;
}

const placeGroups = (
  groups: ReadonlyArray<NormalizedProposalGroup>,
  isolated: HashSet.HashSet<string>,
) =>
  Array.filterMap(groups, (group, from): Option.Option<PlacedGroup> => {
    if (
      !group.isGeneral &&
      group.channelIds.length === 1 &&
      HashSet.has(isolated, Array.headNonEmpty(group.channelIds))
    ) {
      return Option.some({ group, from, sharedCircle: true });
    }

    return Array.match(
      Array.filter(group.channelIds, (channelId) => !HashSet.has(isolated, channelId)),
      {
        onEmpty: () => Option.none(),
        onNonEmpty: (channelIds) =>
          Option.some({ group: { ...group, channelIds }, from, sharedCircle: false }),
      },
    );
  });

interface RehomeFoldsOptions {
  readonly folds: ReadonlyArray<NormalizedProposalFold>;
  readonly placed: ReadonlyArray<PlacedGroup>;
}

const rehomeFolds = ({ folds, placed }: RehomeFoldsOptions) => {
  const indexByOrigin = HashMap.fromIterable(
    Array.map(placed, ({ from }, index) => [from, index] as const),
  );
  const sharedIndexes = HashSet.fromIterable(
    Array.filterMap(placed, ({ sharedCircle }, index) =>
      Option.liftPredicate(index, () => sharedCircle),
    ),
  );
  const fallback = Option.orElse(
    Array.findFirstIndex(placed, ({ group }) => group.isGeneral),
    () => Array.findFirstIndex(placed, ({ sharedCircle }) => !sharedCircle),
  );

  return Array.partitionMap(folds, (fold) =>
    pipe(
      HashMap.get(indexByOrigin, fold.groupIndex),
      Option.filter((index) => !HashSet.has(sharedIndexes, index)),
      Option.orElse(() => fallback),
      Option.match({
        onNone: () => Either.left(fold.channelId),
        onSome: (groupIndex) => Either.right({ ...fold, groupIndex }),
      }),
    ),
  );
};

export interface IsolateSharedChannelsOptions {
  readonly result: GroupingResult;
  readonly features: ReadonlyArray<ChannelFeatures>;
  readonly shared: ReadonlyArray<ChannelFeatures>;
}

export const isolateSharedChannels = ({
  result,
  features,
  shared,
}: IsolateSharedChannelsOptions) => {
  const skippedIds = HashSet.fromIterable(Array.map(result.skipped, ({ channelId }) => channelId));
  const isolated = Array.filter(
    shared,
    (feature) =>
      !(HashSet.has(skippedIds, channelIdOf(feature)) && withoutHumanAuthors(feature.channel)),
  );
  const isolatedIds = HashSet.fromIterable(Array.map(isolated, channelIdOf));

  if (HashSet.size(isolatedIds) === 0) return result;

  const placed = placeGroups(result.groups, isolatedIds);
  const housed = HashSet.fromIterable(
    Array.flatMap(placed, ({ group, sharedCircle }) => (sharedCircle ? group.channelIds : [])),
  );
  const [homeless, folds] = rehomeFolds({
    folds: Array.filter(result.folds, ({ channelId }) => !HashSet.has(isolatedIds, channelId)),
    placed,
  });
  const featureById = HashMap.fromIterable(
    Array.map(features, (feature) => [channelIdOf(feature), feature] as const),
  );
  const groups = [
    ...Array.map(placed, ({ group }) => group),
    ...Array.map(
      Array.filter(isolated, (feature) => !HashSet.has(housed, channelIdOf(feature))),
      ownGroup,
    ),
    ...Array.filterMap(homeless, (channelId) =>
      Option.map(HashMap.get(featureById, channelId), ownGroup),
    ),
  ];
  const skipped = Array.filter(
    result.skipped,
    ({ channelId }) => !HashSet.has(isolatedIds, channelId),
  );
  const reviewChannelIds = pipe(
    Array.filter(result.reviewChannelIds, (channelId) => !HashSet.has(isolatedIds, channelId)),
    Array.appendAll(homeless),
    Array.dedupe,
    Array.sort(Order.string),
  );
  const skippedFor = (reason: GroupingSkipReason) =>
    Array.filter(skipped, (skip) => skip.reason === reason).length;

  return {
    groups,
    folds,
    skipped,
    probeChannelIds: result.probeChannelIds,
    reviewChannelIds,
    stats: {
      ...result.stats,
      circles: Array.filter(groups, ({ isGeneral }) => !isGeneral).length,
      inactive: skippedFor("inactive"),
      botFeeds: skippedFor("botFeed"),
      flagged: reviewChannelIds.length,
      folded: folds.length,
      skipped: skipped.length,
    },
  };
};
