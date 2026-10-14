import type { ChannelKindDecided, ImportedCircleKind } from "@reintersect/chat-import/channelKind";
import type { GroupingChannel, GroupingResult } from "@reintersect/chat-import/grouping";
import type {
  CircleMatch,
  MatchChannel,
  MatchCircle,
  MatchGroup,
  PassedOverCircle,
  PlannedMatchGroup,
} from "@reintersect/chat-import/matching";
import type { NormalizedProposalGroup } from "@reintersect/chat-import/proposal";
import { planCircleMatches } from "@reintersect/chat-import/matching";
import { Array, HashMap, Option, pipe } from "effect";

export interface ChatGroupPlan {
  readonly kind: ImportedCircleKind;
  readonly match: Option.Option<CircleMatch>;
  readonly passedOver: Option.Option<PassedOverCircle>;
}

export interface ChatProposal {
  readonly result: GroupingResult;
  readonly plans: ReadonlyArray<Option.Option<ChatGroupPlan>>;
}

export interface RegroupForChatOptions {
  readonly result: GroupingResult;
  readonly channels: ReadonlyArray<GroupingChannel>;
  readonly kinds: ReadonlyMap<string, ChannelKindDecided>;
  readonly circles: ReadonlyArray<MatchCircle>;
  readonly members: HashMap.HashMap<string, string>;
}

const kindOf = (kinds: ReadonlyMap<string, ChannelKindDecided>, channelId: string) =>
  kinds.get(channelId)?.kind ?? "chat";

export const groupKindOf = (
  kinds: ReadonlyMap<string, ChannelKindDecided>,
  channelIds: ReadonlyArray<string>,
): ImportedCircleKind =>
  Array.isNonEmptyReadonlyArray(channelIds) &&
  Array.every(channelIds, (channelId) => kindOf(kinds, channelId) === "posts")
    ? "posts"
    : "chat";

interface PlannedEntry {
  readonly group: NormalizedProposalGroup;
  readonly plan: Option.Option<ChatGroupPlan>;
  readonly originIndexes: ReadonlyArray<number>;
  readonly split: boolean;
}

export const regroupForChat = ({
  result,
  channels,
  kinds,
  circles,
  members,
}: RegroupForChatOptions): ChatProposal => {
  const channelById = HashMap.fromIterable(
    Array.map(channels, (channel) => [channel.sourceChannelId, channel] as const),
  );
  const circleById = HashMap.fromIterable(
    Array.map(circles, (circle) => [circle.teamId, circle] as const),
  );
  const matchChannel = (sourceChannelId: string): MatchChannel =>
    Option.match(HashMap.get(channelById, sourceChannelId), {
      onNone: () => ({
        sourceChannelId,
        name: sourceChannelId,
        purpose: "",
        isPrivate: false,
        memberIds: [],
      }),
      onSome: (channel) => ({
        sourceChannelId,
        name: channel.name,
        purpose: channel.purpose,
        isPrivate: channel.isPrivate,
        memberIds: Array.filterMap(channel.memberSourceIds, (sourceUserId) =>
          HashMap.get(members, sourceUserId),
        ),
      }),
    });
  const indexed = Array.map(result.groups, (group, index) => ({ group, index }));
  const [matchable, general] = Array.partition(indexed, ({ group }) => group.isGeneral);
  const planned = planCircleMatches({
    groups: Array.map(
      matchable,
      ({ group, index }): MatchGroup => ({
        key: String(index),
        name: group.name,
        kind: groupKindOf(kinds, group.channelIds),
        channels: Array.map(group.channelIds, matchChannel),
      }),
    ),
    circles,
  });
  const originGroup = (key: string) =>
    Option.map(
      Array.findFirst(matchable, ({ index }) => String(index) === key),
      ({ group }) => group,
    );
  const entryOf = (unit: PlannedMatchGroup): Option.Option<PlannedEntry> =>
    Option.map(originGroup(Array.headNonEmpty(unit.originKeys)), (origin) => {
      const circle = Option.flatMap(unit.match, ({ teamId }) => HashMap.get(circleById, teamId));
      const splitName = Option.orElse(
        Option.map(circle, ({ name }) => name),
        () =>
          Option.map(
            HashMap.get(channelById, Array.headNonEmpty(unit.channelIds)),
            ({ name }) => name,
          ),
      );

      return {
        group: {
          ...origin,
          name: unit.split ? Option.getOrElse(splitName, () => origin.name) : origin.name,
          reason: unit.split ? "" : origin.reason,
          channelIds: unit.channelIds,
        },
        plan: Option.some({ kind: unit.kind, match: unit.match, passedOver: unit.passedOver }),
        originIndexes: Array.map(unit.originKeys, Number),
        split: unit.split,
      };
    });
  const entries: ReadonlyArray<PlannedEntry> = [
    ...Array.map(general, ({ group, index }) => ({
      group,
      plan: Option.none<ChatGroupPlan>(),
      originIndexes: [index],
      split: false,
    })),
    ...Array.filterMap(planned, entryOf),
  ];
  const homeOf = (originIndex: number) =>
    pipe(
      Array.findFirstIndex(
        entries,
        ({ originIndexes, split }) => !split && Array.contains(originIndexes, originIndex),
      ),
      Option.orElse(() =>
        Array.findFirstIndex(entries, ({ originIndexes }) =>
          Array.contains(originIndexes, originIndex),
        ),
      ),
    );
  const groups = Array.map(entries, ({ group }) => group);

  return {
    result: {
      ...result,
      groups,
      folds: Array.filterMap(result.folds, (fold) =>
        Option.map(homeOf(fold.groupIndex), (groupIndex) => ({ ...fold, groupIndex })),
      ),
      stats: {
        ...result.stats,
        circles: Array.filter(groups, ({ isGeneral }) => !isGeneral).length,
      },
    },
    plans: Array.map(entries, ({ plan }) => plan),
  };
};
