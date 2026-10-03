import type { ChannelFeatures } from "./types.ts";
import { Array } from "effect";
import { HUB_MEMBER_SHARE } from "./constants.ts";
import { documentFrequencies, sparseCosineNeighbors } from "./graph.ts";

const MIN_SOCIAL_MEMBERS = 2;

export interface SocialNeighborsOptions {
  readonly size: number;
  readonly indexes: ReadonlyArray<number>;
  readonly features: ReadonlyArray<ChannelFeatures>;
  readonly k: number;
}

export const socialNeighbors = (options: SocialNeighborsOptions) => {
  const { size, indexes, features, k } = options;
  const memberships = Array.map(indexes, (index) => new Set(features[index].humanMembers));
  const frequencies = documentFrequencies(memberships);
  const hubLimit = HUB_MEMBER_SHARE * indexes.length;
  const frequency = (member: string) => frequencies.get(member) ?? 0;
  const weighted = (member: string) =>
    [member, Math.log(indexes.length / frequency(member))] as const;

  const vectors = Array.map(memberships, (members) => {
    const kept = Array.filter(
      Array.fromIterable(members),
      (member) => frequency(member) <= hubLimit,
    );

    return new Map(kept.length < MIN_SOCIAL_MEMBERS ? [] : Array.map(kept, weighted));
  });

  return sparseCosineNeighbors({ size, indexes, vectors, k });
};
