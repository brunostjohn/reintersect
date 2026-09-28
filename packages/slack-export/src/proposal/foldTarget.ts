import type { NormalizedProposalGroup, ProposalChannel } from "./types.ts";
import { Array, HashMap, HashSet, Option, Order, pipe } from "effect";

const GENERAL_KEY = "general";

interface FoldTargetOptions {
  readonly into: string;
  readonly channel: ProposalChannel;
  readonly groups: ReadonlyArray<NormalizedProposalGroup>;
  readonly byId: HashMap.HashMap<string, ProposalChannel>;
}

interface ScoredGroup {
  readonly index: number;
  readonly score: number;
}

const BY_SCORE = Order.mapInput(Order.number, (entry: ScoredGroup) => entry.score);

const namedTarget = (groups: ReadonlyArray<NormalizedProposalGroup>, into: string) => {
  const key = into.toLowerCase();

  return pipe(
    Array.findFirstIndex(groups, (group) => group.name.toLowerCase() === key),
    Option.orElse(() =>
      Array.findFirstIndex(groups, (group) => group.isGeneral && key === GENERAL_KEY),
    ),
  );
};

const groupMembers = (
  group: NormalizedProposalGroup,
  byId: HashMap.HashMap<string, ProposalChannel>,
) =>
  HashSet.fromIterable(
    Array.flatMap(group.channelIds, (id) =>
      Option.match(HashMap.get(byId, id), {
        onNone: () => [],
        onSome: (channel) => channel.memberSlackIds,
      }),
    ),
  );

const overlapTarget = ({ channel, groups, byId }: Omit<FoldTargetOptions, "into">) => {
  const members = HashSet.fromIterable(channel.memberSlackIds);

  return pipe(
    groups,
    Array.map(
      (group, index): ScoredGroup => ({
        index,
        score: group.isGeneral
          ? 0
          : HashSet.size(HashSet.intersection(members, groupMembers(group, byId))),
      }),
    ),
    Array.filter((entry) => entry.score > 0),
    Array.match({
      onEmpty: () => Option.none<number>(),
      onNonEmpty: (scored) => Option.some(Array.max(scored, BY_SCORE).index),
    }),
  );
};

export const resolveFoldTarget = (options: FoldTargetOptions) =>
  pipe(
    namedTarget(options.groups, options.into),
    Option.orElse(() => overlapTarget(options)),
    Option.orElse(() => Array.findFirstIndex(options.groups, (group) => group.isGeneral)),
  );
