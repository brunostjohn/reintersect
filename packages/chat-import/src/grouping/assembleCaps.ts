import type { ChannelFeatures, DraftCircle } from "./types.ts";
import { Array, HashMap, HashSet, Number, Option, Order, pipe, Record } from "effect";
import { type Adjacency, mostSimilarCircle, nameSupport, nearestCircle } from "./bestFit.ts";
import { FOLD_NAME_SUPPORT_WEIGHT } from "./constants.ts";
import { countTerms } from "./graph.ts";

export interface DraftGroup {
  readonly circle: DraftCircle;
  readonly position: number;
  readonly members: Array.NonEmptyReadonlyArray<ChannelFeatures>;
  readonly humans: ReadonlyMap<string, number>;
  readonly humanNorm: number;
}

export interface CapMerge {
  readonly groups: ReadonlyArray<DraftGroup>;
  readonly mergedInto: HashMap.HashMap<string, string>;
  readonly movedChannelIds: HashSet.HashSet<string>;
}

export interface CirclePlacement {
  readonly feature: ChannelFeatures;
  readonly circle: DraftCircle;
}

export interface FoldRequest {
  readonly feature: ChannelFeatures;
  readonly target: Option.Option<string>;
}

export interface PlacedFold {
  readonly feature: ChannelFeatures;
  readonly groupIndex: number;
}

interface FoldCandidate {
  readonly group: DraftGroup;
  readonly affinity: number;
}

interface RetainOptions<A> {
  readonly items: ReadonlyArray<A>;
  readonly cap: number;
  readonly priority: Order.Order<A>;
}

const FOLD_TARGET_ORDER = Order.combineAll([
  Order.mapInput(Order.number, (candidate: FoldCandidate) => candidate.affinity),
  Order.mapInput(Order.number, (candidate: FoldCandidate) => candidate.group.members.length),
  Order.mapInput(
    Order.reverse(Order.number),
    (candidate: FoldCandidate) => candidate.group.position,
  ),
]);

const SMALLEST_GROUP_FIRST = Order.combineAll([
  Order.mapInput(Order.number, (group: DraftGroup) => group.members.length),
  Order.mapInput(Order.number, (group: DraftGroup) => group.humans.size),
  Order.mapInput(Order.string, (group: DraftGroup) => group.circle.key),
]);

const BY_POSITION = Order.mapInput(Order.number, (group: DraftGroup) => group.position);

const FOLD_PRIORITY = Order.mapInput(
  Order.reverse(Option.getOrder(Order.number)),
  ({ feature }: PlacedFold) =>
    Option.fromNullable(feature.channel.newestMessageAtMs ?? feature.channel.sourceCreatedAtMs),
);

const channelIdOf = (feature: ChannelFeatures) => feature.channel.sourceChannelId;

const draftGroup = (fields: Omit<DraftGroup, "humans" | "humanNorm">): DraftGroup => {
  const humans = countTerms(Array.flatMap(fields.members, (member) => member.humanMembers));

  return { ...fields, humans, humanNorm: Math.hypot(...humans.values()) };
};

export const draftGroups = (
  placements: ReadonlyArray<CirclePlacement>,
  circles: ReadonlyArray<DraftCircle>,
) => {
  const positions = HashMap.fromIterable(
    Array.map(circles, (circle, position) => [circle.key, position] as const),
  );

  return pipe(
    Array.groupBy(placements, ({ circle }) => circle.key),
    Record.values,
    Array.map((entries) => {
      const { feature, circle } = Array.headNonEmpty(entries);

      return draftGroup({
        circle,
        position: Option.getOrElse(
          HashMap.get(positions, circle.key),
          () => circles.length + feature.index,
        ),
        members: Array.map(entries, (entry) => entry.feature),
      });
    }),
  );
};

const membersOf = (group: DraftGroup) => ({ key: group.circle.key, members: group.members, group });

const memberAffinity = (humans: ReadonlyArray<string>, group: DraftGroup) => {
  const shared = Number.sumAll(Array.map(humans, (human) => group.humans.get(human) ?? 0));

  return shared === 0 ? 0 : shared / (Math.sqrt(humans.length) * group.humanNorm);
};

const foldTarget = (feature: ChannelFeatures, groups: ReadonlyArray<DraftGroup>) =>
  pipe(
    Array.map(
      groups,
      (group): FoldCandidate => ({
        group,
        affinity:
          memberAffinity(feature.humanMembers, group) *
          (1 + FOLD_NAME_SUPPORT_WEIGHT * nameSupport(feature, group.members)),
      }),
    ),
    Array.filter((candidate) => candidate.affinity > 0),
    Array.match({
      onEmpty: () => Option.none<string>(),
      onNonEmpty: (candidates) =>
        Option.some(Array.max(candidates, FOLD_TARGET_ORDER).group.circle.key),
    }),
  );

const absorbSmallest = (adjacency: Adjacency, merge: CapMerge) =>
  Array.matchLeft(Array.sort(merge.groups, SMALLEST_GROUP_FIRST), {
    onEmpty: () => merge,
    onNonEmpty: (smallest, rest) =>
      Array.match(rest, {
        onEmpty: () => merge,
        onNonEmpty: (others) => {
          const { group: target } = mostSimilarCircle({
            adjacency,
            circle: membersOf(smallest),
            others: Array.map(others, membersOf),
          });

          return {
            groups: Array.map(others, (group) =>
              group === target
                ? draftGroup({
                    ...group,
                    members: Array.appendAll(group.members, smallest.members),
                  })
                : group,
            ),
            mergedInto: pipe(
              merge.mergedInto,
              HashMap.map((key) => (key === smallest.circle.key ? target.circle.key : key)),
              HashMap.set(smallest.circle.key, target.circle.key),
            ),
            movedChannelIds: HashSet.union(
              merge.movedChannelIds,
              Array.map(smallest.members, channelIdOf),
            ),
          };
        },
      }),
  });

export interface MergeForCapOptions {
  readonly groups: ReadonlyArray<DraftGroup>;
  readonly adjacency: Adjacency;
  readonly maxGroups: number;
}

export const mergeForCap = ({ groups, adjacency, maxGroups }: MergeForCapOptions) => {
  const limit = Math.max(maxGroups, 1);
  const withinCap = (merge: CapMerge): CapMerge =>
    merge.groups.length <= limit ? merge : withinCap(absorbSmallest(adjacency, merge));
  const merged = withinCap({
    groups,
    mergedInto: HashMap.empty(),
    movedChannelIds: HashSet.empty(),
  });

  return { ...merged, groups: Array.sort(merged.groups, BY_POSITION) };
};

export interface HomeFoldsOptions {
  readonly folds: ReadonlyArray<FoldRequest>;
  readonly merge: CapMerge;
  readonly hasGeneral: boolean;
  readonly companyWide: HashSet.HashSet<number>;
  readonly adjacency: Adjacency;
}

export const homeFolds = (options: HomeFoldsOptions) => {
  const { folds, merge, hasGeneral, companyWide, adjacency } = options;
  const offset = hasGeneral ? 1 : 0;
  const homes = Array.map(merge.groups, (group, position) => ({
    key: group.circle.key,
    members: group.members,
    groupIndex: position + offset,
  }));
  const indexByKey = HashMap.fromIterable(
    Array.map(homes, ({ key, groupIndex }) => [key, groupIndex] as const),
  );
  const indexOf = (key: string) =>
    HashMap.get(
      indexByKey,
      Option.getOrElse(HashMap.get(merge.mergedInto, key), () => key),
    );

  const fallback = hasGeneral
    ? Option.some((_: ChannelFeatures) => 0)
    : Array.match(homes, {
        onEmpty: () => Option.none(),
        onNonEmpty: (present) => {
          const nearest = nearestCircle(adjacency, present);

          return Option.some((feature: ChannelFeatures) => nearest(feature).groupIndex);
        },
      });

  return Option.map(fallback, (fallbackIndex) =>
    Array.map(folds, ({ feature, target }) => ({
      feature,
      groupIndex: pipe(
        Option.flatMap(target, indexOf),
        Option.orElse(() =>
          pipe(
            Option.liftPredicate(feature, ({ index }) => !HashSet.has(companyWide, index)),
            Option.flatMap((fold) => foldTarget(fold, merge.groups)),
            Option.flatMap(indexOf),
          ),
        ),
        Option.getOrElse(() => fallbackIndex(feature)),
      ),
    })),
  );
};

const retainByPriority = <A>({ items, cap, priority }: RetainOptions<A>) => {
  const retained = pipe(
    Array.map(items, (item, position) => ({ item, position })),
    Array.sort(Order.mapInput(priority, (entry: { readonly item: A }) => entry.item)),
    Array.take(Math.max(cap, 0)),
    Array.map((entry) => entry.position),
    HashSet.fromIterable,
  );

  const [dropped, kept] = Array.partition(items, (_, position) => HashSet.has(retained, position));

  return { kept, dropped };
};

export const retainFolds = (folds: ReadonlyArray<PlacedFold>, maxFolds: number) =>
  retainByPriority({ items: folds, cap: maxFolds, priority: FOLD_PRIORITY });
