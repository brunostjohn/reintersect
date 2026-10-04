import type {
  ChannelFeatures,
  DraftCircle,
  GraphEdge,
  Neighbor,
  SimilarityGraph,
} from "./types.ts";
import { Array, Option, Order, pipe, Record } from "effect";
import { DEFAULT_CIRCLE_EMOJI } from "#proposal/deterministic";
import { cleanName } from "#proposal/text";

export interface CircleMembers {
  readonly key: string;
  readonly members: ReadonlyArray<ChannelFeatures>;
}

export type BestFit<A> =
  | { readonly _tag: "Circle"; readonly circle: A }
  | { readonly _tag: "General" }
  | { readonly _tag: "Own" };

type Criterion<A> = (candidate: A) => number;

const BY_KEY = Order.mapInput(Order.string, (circle: CircleMembers) => circle.key);

const usableEdge = ({ source, target, weight }: GraphEdge) =>
  source !== target && Number.isFinite(weight) && weight > 0;

export const adjacencyOf = (graph: SimilarityGraph) =>
  pipe(
    graph.edges,
    Array.filter(usableEdge),
    Array.flatMap(({ source, target, weight }) => [
      { node: source, index: target, weight },
      { node: target, index: source, weight },
    ]),
    Array.groupBy((link) => `${link.node}`),
  );

export type Adjacency = ReturnType<typeof adjacencyOf>;

const linksOf = (adjacency: Adjacency, index: number) =>
  Option.getOrElse(Record.get(adjacency, `${index}`), () => []);

const membershipOf = (circles: ReadonlyArray<CircleMembers>) =>
  new Map(
    Array.flatMap(circles, ({ key, members }) =>
      Array.map(members, (member) => [member.index, key] as const),
    ),
  );

const affinityByCircle = (
  links: ReadonlyArray<Neighbor>,
  membership: ReadonlyMap<number, string>,
) =>
  Array.reduce(links, new Map<string, number>(), (totals, { index, weight }) =>
    Option.match(Option.fromNullable(membership.get(index)), {
      onNone: () => totals,
      onSome: (key) => totals.set(key, (totals.get(key) ?? 0) + weight),
    }),
  );

export const circleAffinity = (adjacency: Adjacency, circles: ReadonlyArray<CircleMembers>) => {
  const membership = membershipOf(circles);

  return (feature: ChannelFeatures): ReadonlyMap<string, number> =>
    affinityByCircle(linksOf(adjacency, feature.index), membership);
};

const leadingWord = (feature: ChannelFeatures) =>
  Option.orElse(feature.prefix, () => Array.head(feature.tokens));

const sharedPrefixes = (feature: ChannelFeatures, members: ReadonlyArray<ChannelFeatures>) =>
  Option.match(leadingWord(feature), {
    onNone: () => 0,
    onSome: (word) =>
      Array.filter(members, (member) => Option.contains(leadingWord(member), word)).length,
  });

const jaccard = (left: ReadonlyArray<string>, right: ReadonlyArray<string>) => {
  const union = Array.union(left, right).length;

  return union === 0 ? 0 : Array.intersection(left, right).length / union;
};

const tokenOverlap = (feature: ChannelFeatures, members: ReadonlyArray<ChannelFeatures>) =>
  Array.reduce(members, 0, (best, member) =>
    Math.max(best, jaccard(feature.tokens, member.tokens)),
  );

const NUMBER_WORD = /^\p{N}+$/u;

export const nameSupport = (feature: ChannelFeatures, members: ReadonlyArray<ChannelFeatures>) => {
  const words = Array.filter(feature.tokens, (token) => !NUMBER_WORD.test(token));
  const supporting = Array.filter(members, (member) =>
    Array.some(words, (word) => member.tokens.includes(word)),
  );

  return members.length === 0 ? 0 : supporting.length / members.length;
};

const keepBest = <A>(candidates: Array.NonEmptyReadonlyArray<A>, criterion: Criterion<A>) => {
  const scores = Array.map(candidates, criterion);
  const best = Array.max(scores, Order.number);

  return Array.match(
    Array.filter(candidates, (_, position) => scores[position] === best),
    {
      onEmpty: () => candidates,
      onNonEmpty: (kept) => kept,
    },
  );
};

const fittest = <A extends CircleMembers>(
  candidates: Array.NonEmptyReadonlyArray<A>,
  criteria: ReadonlyArray<Criterion<A>>,
) => Array.min(Array.reduce(criteria, candidates, keepBest), BY_KEY);

export const nearestCircle = <A extends CircleMembers>(
  adjacency: Adjacency,
  circles: Array.NonEmptyReadonlyArray<A>,
) => {
  const membership = membershipOf(circles);

  return (feature: ChannelFeatures) => {
    const affinity = affinityByCircle(linksOf(adjacency, feature.index), membership);

    return fittest(circles, [
      (circle) => affinity.get(circle.key) ?? 0,
      (circle) => sharedPrefixes(feature, circle.members),
      (circle) => tokenOverlap(feature, circle.members),
      (circle) => circle.members.length,
    ]);
  };
};

export const ownCircle = ({ channel }: ChannelFeatures): DraftCircle => ({
  key: `own:${channel.sourceChannelId}`,
  name: cleanName(channel.name),
  emoji: DEFAULT_CIRCLE_EMOJI,
  description: `Built around #${channel.name}`,
  kind: "team",
  communityIds: [],
});

export interface ChannelBestFitOptions<A extends CircleMembers> {
  readonly adjacency: Adjacency;
  readonly circles: ReadonlyArray<A>;
  readonly hasGeneral: boolean;
}

export const channelBestFit = <A extends CircleMembers>({
  adjacency,
  circles,
  hasGeneral,
}: ChannelBestFitOptions<A>) =>
  Array.match(circles, {
    onEmpty: () => {
      const fallback: BestFit<A> = hasGeneral ? { _tag: "General" } : { _tag: "Own" };

      return (_: ChannelFeatures) => fallback;
    },
    onNonEmpty: (present) => {
      const nearest = nearestCircle(adjacency, present);

      return (feature: ChannelFeatures): BestFit<A> => ({
        _tag: "Circle",
        circle: nearest(feature),
      });
    },
  });

export interface MostSimilarCircleOptions<A extends CircleMembers> {
  readonly adjacency: Adjacency;
  readonly circle: CircleMembers;
  readonly others: Array.NonEmptyReadonlyArray<A>;
}

export const mostSimilarCircle = <A extends CircleMembers>({
  adjacency,
  circle,
  others,
}: MostSimilarCircleOptions<A>) => {
  const crossEdges = affinityByCircle(
    Array.flatMap(circle.members, (member) => linksOf(adjacency, member.index)),
    membershipOf(others),
  );
  const summedOver =
    (score: (feature: ChannelFeatures, members: ReadonlyArray<ChannelFeatures>) => number) =>
    (other: A) =>
      Array.reduce(circle.members, 0, (total, member) => total + score(member, other.members));

  return fittest(others, [
    (other) =>
      (crossEdges.get(other.key) ?? 0) /
      Math.sqrt(Math.max(circle.members.length * other.members.length, 1)),
    summedOver(sharedPrefixes),
    summedOver(tokenOverlap),
    (other) => other.members.length,
  ]);
};
