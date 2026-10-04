import type { ChannelFeatures } from "./types.ts";
import { Array, Number, Order, pipe } from "effect";
import { type Adjacency, circleAffinity, nameSupport } from "./bestFit.ts";
import {
  REVIEW_AUDIENCE_FIT_FLOOR,
  REVIEW_BROAD_AUDIENCE_RATIO,
  REVIEW_FOLD_AUDIENCE_FIT_FLOOR,
  REVIEW_TEXT_ONLY_RIVAL_LEAD,
} from "./constants.ts";
import { countTerms } from "./graph.ts";

export interface PlacedCircle {
  readonly members: ReadonlyArray<ChannelFeatures>;
  readonly folds: ReadonlyArray<ChannelFeatures>;
  readonly vacated: boolean;
}

export interface UncertainPlacementsOptions {
  readonly adjacency: Adjacency;
  readonly circles: ReadonlyArray<PlacedCircle>;
  readonly general: ReadonlyArray<ChannelFeatures>;
}

interface CircleAudience {
  readonly channels: number;
  readonly memberships: ReadonlyMap<string, number>;
}

const channelIdOf = (feature: ChannelFeatures) => feature.channel.sourceChannelId;

const hasAudience = (feature: ChannelFeatures) => feature.humanMembers.length > 0;

const median = (values: ReadonlyArray<number>) => {
  const sorted = Array.sort(values, Order.number);
  const middle = Math.floor(sorted.length / 2);

  if (sorted.length === 0) return 0;

  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

const sharedMemberships = (feature: ChannelFeatures, { memberships }: CircleAudience) =>
  Number.sumAll(Array.map(feature.humanMembers, (human) => memberships.get(human) ?? 0));

const memberFit = (member: ChannelFeatures, audience: CircleAudience) =>
  (sharedMemberships(member, audience) - member.humanMembers.length) /
  ((audience.channels - 1) * member.humanMembers.length);

const foldFit = (fold: ChannelFeatures, audience: CircleAudience) =>
  sharedMemberships(fold, audience) / (audience.channels * fold.humanMembers.length);

const audienceMismatches = ({ members, folds }: PlacedCircle) => {
  const known = Array.filter(members, hasAudience);
  const audience = {
    channels: known.length,
    memberships: countTerms(Array.flatMap(known, (member) => member.humanMembers)),
  };
  const fits = known.length < 2 ? [] : Array.map(known, (member) => memberFit(member, audience));
  const typicalFit = median(fits);
  const typicalSize = median(Array.map(known, (member) => member.humanMembers.length));

  return [
    ...pipe(
      Array.zip(known, fits),
      Array.filter(([, fit]) => fit < REVIEW_AUDIENCE_FIT_FLOOR * typicalFit),
      Array.map(([member]) => member),
    ),
    ...Array.filter(
      known,
      (member) => member.humanMembers.length >= REVIEW_BROAD_AUDIENCE_RATIO * typicalSize,
    ),
    ...Array.filter(
      folds,
      (fold) =>
        hasAudience(fold) &&
        typicalFit > 0 &&
        nameSupport(fold, members) === 0 &&
        foldFit(fold, audience) < REVIEW_FOLD_AUDIENCE_FIT_FLOOR * typicalFit,
    ),
  ];
};

const strongestRival = (affinity: ReadonlyMap<string, number>, home: string) =>
  Array.reduce(Array.fromIterable(affinity), 0, (strongest, [key, weight]) =>
    key === home ? strongest : Math.max(strongest, weight),
  );

const textOnlyRivals = ({ adjacency, circles, general }: UncertainPlacementsOptions) => {
  const homes = Array.map(circles, ({ members }, position) => ({
    key: `circle:${position}`,
    members,
  }));
  const affinityOf = circleAffinity(adjacency, [{ key: "general", members: general }, ...homes]);

  return Array.flatMap(homes, ({ key, members }) =>
    Array.filter(members, (member) => {
      if (hasAudience(member)) return false;

      const affinity = affinityOf(member);

      return strongestRival(affinity, key) > (affinity.get(key) ?? 0) * REVIEW_TEXT_ONLY_RIVAL_LEAD;
    }),
  );
};

const leftBehind = ({ members, vacated }: PlacedCircle) => (vacated ? members : []);

export const uncertainPlacements = (options: UncertainPlacementsOptions) =>
  pipe(
    Array.flatMap(options.circles, audienceMismatches),
    Array.appendAll(Array.flatMap(options.circles, leftBehind)),
    Array.appendAll(textOnlyRivals(options)),
    Array.map(channelIdOf),
    Array.dedupe,
  );
