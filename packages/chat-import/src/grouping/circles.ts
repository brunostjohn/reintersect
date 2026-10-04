import type {
  CircleMerge,
  CircleRename,
  CircleReview,
  DraftCircle,
  FeatureSet,
  NamedCircle,
  Partition,
  SimilarityGraph,
} from "./types.ts";
import { Array, HashSet, Option, Order, pipe } from "effect";
import { cleanName, normalizeEmoji } from "#proposal/text";
import { companyWideChannels } from "./companyWide.ts";
import {
  CIRCLE_DESCRIPTION_MAX_WORDS,
  CORE_COMMUNITY_MIN_SIZE,
  SMALL_WORKSPACE_GRAPH_NODES,
} from "./constants.ts";

interface CircleAbsorption {
  readonly kept: DraftCircle;
  readonly absorbed: DraftCircle;
}

const capDescription = (description: string) =>
  pipe(
    description.trim().split(/\s+/),
    Array.filter((word) => word.length > 0),
    Array.take(CIRCLE_DESCRIPTION_MAX_WORDS),
    Array.join(" "),
  );

const nonEmptyName = (name: string) =>
  Option.liftPredicate(cleanName(name), (cleaned) => cleaned.length > 0);

const ownerOf = (circles: ReadonlyArray<DraftCircle>, communityId: number) =>
  Array.findFirst(circles, (circle) => circle.communityIds.includes(communityId));

const absorbCircle = (circles: ReadonlyArray<DraftCircle>, { kept, absorbed }: CircleAbsorption) =>
  pipe(
    circles,
    Array.filter((circle) => circle.key !== absorbed.key),
    Array.map((circle) =>
      circle.key === kept.key
        ? { ...circle, communityIds: [...circle.communityIds, ...absorbed.communityIds] }
        : circle,
    ),
  );

const applyMerge = (circles: ReadonlyArray<DraftCircle>, { keep, absorb }: CircleMerge) =>
  pipe(
    Option.all({ kept: ownerOf(circles, keep), absorbed: ownerOf(circles, absorb) }),
    Option.filter(({ kept, absorbed }) => kept.key !== absorbed.key),
    Option.match({
      onNone: () => circles,
      onSome: (absorption) => absorbCircle(circles, absorption),
    }),
  );

const applyRename = (circles: ReadonlyArray<DraftCircle>, { communityId, name }: CircleRename) =>
  pipe(
    Option.all({ owner: ownerOf(circles, communityId), renamed: nonEmptyName(name) }),
    Option.match({
      onNone: () => circles,
      onSome: ({ owner, renamed }) =>
        Array.map(circles, (circle) =>
          circle.key === owner.key ? { ...circle, name: renamed } : circle,
        ),
    }),
  );

const mergeSameNames = (circles: ReadonlyArray<DraftCircle>) =>
  Array.reduce(circles, Array.empty<DraftCircle>(), (merged, circle) =>
    pipe(
      Array.findFirst(
        merged,
        (existing) => existing.name.toLowerCase() === circle.name.toLowerCase(),
      ),
      Option.match({
        onNone: () => Array.append(merged, circle),
        onSome: (kept) => absorbCircle(merged, { kept, absorbed: circle }),
      }),
    ),
  );

interface ApplyReviewOptions {
  readonly named: ReadonlyArray<NamedCircle>;
  readonly review: CircleReview;
  readonly partition: Partition;
}

export const applyReview = ({ named, review, partition }: ApplyReviewOptions) => {
  const positions = new Map(
    Array.map(partition.communities, (community, position) => [community.id, position] as const),
  );
  const positionOf = (circle: DraftCircle) =>
    positions.get(circle.communityIds[0]) ?? partition.communities.length;

  const drafts = pipe(
    named,
    Array.filter((circle) => positions.has(circle.communityId)),
    Array.dedupeWith((left, right) => left.communityId === right.communityId),
    Array.filterMap((circle) =>
      Option.map(nonEmptyName(circle.name), (name) => ({
        key: `k${circle.communityId}`,
        name,
        emoji: normalizeEmoji(circle.emoji),
        description: capDescription(circle.description),
        kind: circle.kind,
        communityIds: [circle.communityId],
      })),
    ),
  );

  const merged = Array.reduce(review.merges, drafts, applyMerge);
  const renamed = Array.reduce(review.renames, merged, applyRename);

  return Array.sort(mergeSameNames(renamed), Order.mapInput(Order.number, positionOf));
};

export const coreCommunityMinSize = (graph: SimilarityGraph) =>
  graph.nodes.length < SMALL_WORKSPACE_GRAPH_NODES ? 1 : CORE_COMMUNITY_MIN_SIZE;

const generalChannel = ({ general, features }: FeatureSet) =>
  Option.flatMap(general, (index) =>
    Array.findFirst(features, (feature) => feature.index === index),
  );

export const channelsMovedToGeneral = (featureSet: FeatureSet) =>
  Option.match(generalChannel(featureSet), {
    onNone: () => HashSet.empty<number>(),
    onSome: () => companyWideChannels(featureSet),
  });

interface SelectCoreSeedsOptions {
  readonly partition: Partition;
  readonly circles: ReadonlyArray<DraftCircle>;
  readonly minSize?: number;
}

export const selectCoreSeeds = ({
  partition,
  circles,
  minSize = CORE_COMMUNITY_MIN_SIZE,
}: SelectCoreSeedsOptions) => {
  const owners = new Map(
    Array.flatMap(circles, (circle) =>
      Array.map(circle.communityIds, (communityId) => [communityId, circle.key] as const),
    ),
  );

  return new Map(
    pipe(
      partition.communities,
      Array.filter((community) => community.members.length >= minSize),
      Array.flatMap((community) =>
        pipe(
          Option.fromNullable(owners.get(community.id)),
          Option.match({
            onNone: () => [],
            onSome: (key) => Array.map(community.members, (member) => [member, key] as const),
          }),
        ),
      ),
    ),
  );
};
