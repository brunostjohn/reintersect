import type { NormalizedProposal, NormalizedProposalGroup } from "#proposal/types";
import type { ChannelFeatures } from "./types.ts";
import { Array, HashMap, HashSet, Option, Order, pipe } from "effect";
import { looksLikeFeed } from "./botFeeds.ts";
import {
  BOT_FEED_MIN_SAMPLED_MESSAGES,
  FRAGILE_CIRCLE_MAX_HUMANS,
  PROBE_BUDGET,
} from "./constants.ts";

const PROBE_TIERS = ["feed", "lone", "fragile", "member", "fold"] as const;

type ProbeTier = (typeof PROBE_TIERS)[number];

type PlacementProbeTier = Exclude<ProbeTier, "feed">;

type GroupProbeTier = Exclude<PlacementProbeTier, "fold">;

interface ProbeCandidate {
  readonly feature: ChannelFeatures;
  readonly tier: ProbeTier;
}

const PROBE_PRIORITY = Order.combineAll([
  Order.mapInput(Order.number, (candidate: ProbeCandidate) => PROBE_TIERS.indexOf(candidate.tier)),
  Order.mapInput(
    Order.number,
    (candidate: ProbeCandidate) => candidate.feature.humanMembers.length,
  ),
  Order.mapInput(Order.string, (candidate: ProbeCandidate) => candidate.feature.channel.name),
  Order.mapInput(
    Order.string,
    (candidate: ProbeCandidate) => candidate.feature.channel.sourceChannelId,
  ),
]);

const channelIdOf = (feature: ChannelFeatures) => feature.channel.sourceChannelId;

const lacksAuthorshipEvidence = ({ channel }: ChannelFeatures) =>
  (channel.sampledMessageCount ?? 0) < BOT_FEED_MIN_SAMPLED_MESSAGES;

const searchCanAddEvidence = ({ channel, activitySignal }: ChannelFeatures) =>
  activitySignal !== "inactive" && channel.activeDaysInWindow === null;

const onlyBotsSampled = ({ channel }: ChannelFeatures) =>
  (channel.sampledMessageCount ?? 0) > 0 && channel.botMessageCount === channel.sampledMessageCount;

const unprovenFeedLike = (feature: ChannelFeatures) =>
  lacksAuthorshipEvidence(feature) &&
  searchCanAddEvidence(feature) &&
  (looksLikeFeed(feature.channel) || onlyBotsSampled(feature));

const fragileCircle = (members: ReadonlyArray<ChannelFeatures>) =>
  Array.every(members, (member) => member.activitySignal === "unknown") &&
  HashSet.size(HashSet.fromIterable(Array.flatMap(members, (member) => member.humanMembers))) <=
    FRAGILE_CIRCLE_MAX_HUMANS;

const groupProbeTier = (
  group: NormalizedProposalGroup,
  members: ReadonlyArray<ChannelFeatures>,
): GroupProbeTier => {
  if (group.isGeneral) return "member";
  if (group.channelIds.length === 1) return "lone";
  if (fragileCircle(members)) return "fragile";

  return "member";
};

export interface SelectProbesOptions {
  readonly features: ReadonlyArray<ChannelFeatures>;
  readonly proposal: NormalizedProposal;
}

export const selectProbes = ({ features, proposal }: SelectProbesOptions) => {
  const featureById = HashMap.fromIterable(
    Array.map(features, (feature) => [channelIdOf(feature), feature] as const),
  );
  const groupTiers = HashMap.fromIterable(
    Array.flatMap(proposal.groups, (group) => {
      const members = Array.filterMap(group.channelIds, (id) => HashMap.get(featureById, id));
      const tier = groupProbeTier(group, members);

      return Array.map(group.channelIds, (id) => [id, tier] as const);
    }),
  );
  const folded = HashSet.fromIterable(Array.map(proposal.folds, (fold) => fold.channelId));
  const feedSkips = HashSet.fromIterable(
    Array.filterMap(proposal.skipped, ({ channelId, reason }) =>
      Option.liftPredicate(channelId, () => reason === "botFeed"),
    ),
  );
  const placeable = (feature: ChannelFeatures) =>
    feature.role !== "general" && !feature.channel.isArchived;
  const unprovenFeedSkip = (feature: ChannelFeatures) =>
    HashSet.has(feedSkips, channelIdOf(feature)) &&
    lacksAuthorshipEvidence(feature) &&
    searchCanAddEvidence(feature);
  const placementTier = (feature: ChannelFeatures): Option.Option<PlacementProbeTier> =>
    Option.orElse(HashMap.get(groupTiers, channelIdOf(feature)), () =>
      Option.liftPredicate("fold" as const, () => HashSet.has(folded, channelIdOf(feature))),
    );
  const probeTier = (feature: ChannelFeatures): Option.Option<ProbeTier> => {
    if (unprovenFeedSkip(feature)) return Option.some("feed");
    if (!placeable(feature)) return Option.none();

    return Option.flatMap(placementTier(feature), (tier): Option.Option<ProbeTier> => {
      if (unprovenFeedLike(feature)) return Option.some("feed");

      return Option.liftPredicate(tier, () => feature.activitySignal === "unknown");
    });
  };

  return pipe(
    Array.filterMap(features, (feature) =>
      Option.map(probeTier(feature), (tier): ProbeCandidate => ({ feature, tier })),
    ),
    Array.sort(PROBE_PRIORITY),
    Array.take(PROBE_BUDGET),
    Array.map((candidate) => channelIdOf(candidate.feature)),
  );
};
