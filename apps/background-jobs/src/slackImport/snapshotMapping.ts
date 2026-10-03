import type { SlackConversation, SlackTeamInfo, SlackUser } from "@reintersect/effect/services";
import type { SnapshotPerson } from "@reintersect/slack-export";
import type { ChannelMembers, SnapshotChannelRow } from "#slackImport/channels";
import { looksLikeFeed } from "@reintersect/slack-export/grouping";
import { Array, HashSet, Option, Order, pipe } from "effect";
import { SLACKBOT_USER_ID } from "#slackImport/constants";

export interface SweepChannel {
  readonly slackChannelId: string;
  readonly name: string;
  readonly topic: string;
  readonly purpose: string;
  readonly isArchived: boolean;
  readonly memberCount: number | null;
  readonly memberSlackIds: ReadonlyArray<string>;
}

export interface SweepTarget {
  readonly slackChannelId: string;
  readonly name: string;
}

interface RankedTarget extends SweepTarget {
  readonly feedLike: boolean;
  readonly humans: number;
}

const BY_PROBE_PRIORITY = Order.combineAll([
  Order.reverse(Order.mapInput(Order.boolean, ({ feedLike }: RankedTarget) => feedLike)),
  Order.reverse(Order.mapInput(Order.number, ({ humans }: RankedTarget) => humans)),
  Order.mapInput(Order.string, ({ name }: RankedTarget) => name),
]);

export const snapshotTeamFields = (team: SlackTeamInfo) => ({
  slackTeamId: team.id,
  slackTeamName: team.name,
  slackTeamDomain: team.domain,
  slackEmailDomain: pipe(
    team.emailDomain,
    Option.flatMap((domains) =>
      Array.findFirst(domains.split(","), (domain) => domain.trim().length > 0),
    ),
    Option.map((domain) => domain.trim().toLowerCase()),
    Option.getOrNull,
  ),
  slackTeamIconUrl: Option.getOrNull(team.iconUrl),
});

export const conversationToSnapshotChannel = (
  conversation: SlackConversation,
  { memberSlackIds, membersUnknown }: ChannelMembers,
): SnapshotChannelRow => ({
  slackChannelId: conversation.id,
  name: conversation.name,
  topic: conversation.topic,
  purpose: conversation.purpose,
  memberCount: pipe(
    conversation.memberCount,
    Option.orElse(() =>
      Option.liftPredicate(memberSlackIds.length, () => memberSlackIds.length > 0),
    ),
    Option.getOrNull,
  ),
  memberSlackIds,
  membersUnknown,
  isArchived: conversation.isArchived,
  isPrivate: conversation.isPrivate,
  isGeneral: conversation.isGeneral,
  createdAt: Option.getOrNull(conversation.createdAt),
});

export const conversationToSweepChannel = (
  conversation: SlackConversation,
  memberSlackIds: ReadonlyArray<string>,
) => ({
  slackChannelId: conversation.id,
  name: conversation.name,
  topic: conversation.topic,
  purpose: conversation.purpose,
  isArchived: conversation.isArchived,
  memberCount: Option.getOrNull(conversation.memberCount),
  memberSlackIds,
});

const firstNonEmpty = (values: ReadonlyArray<string>) =>
  Array.findFirst(values, (value) => value.trim().length > 0).pipe(
    Option.map((value) => value.trim()),
  );

export const userToSnapshotPerson = (user: SlackUser): SnapshotPerson => ({
  slackUserId: user.id,
  teamId: null,
  displayName: Option.getOrElse(
    firstNonEmpty([user.displayName, user.realName, user.name]),
    () => user.id,
  ),
  realName: user.realName.trim(),
  title: user.title.trim(),
  email: pipe(
    user.email,
    Option.map((email) => email.trim().toLowerCase()),
    Option.filter((email) => email.length > 0),
    Option.getOrNull,
  ),
  avatarUrl: Option.getOrNull(user.avatarUrl),
  isBot: user.isBot || user.id === SLACKBOT_USER_ID,
  isDeleted: user.isDeleted,
  isGuest: user.isRestricted || user.isUltraRestricted,
  isAdmin: user.isAdmin,
  tz: Option.getOrNull(user.tz),
});

export const probeOrder = (
  channels: ReadonlyArray<SweepChannel>,
  botUserIds: HashSet.HashSet<string>,
) =>
  pipe(
    Array.filter(channels, ({ isArchived }) => !isArchived),
    Array.map(
      ({ memberCount, memberSlackIds, ...channel }): RankedTarget => ({
        slackChannelId: channel.slackChannelId,
        name: channel.name,
        feedLike: looksLikeFeed(channel),
        humans: Array.match(memberSlackIds, {
          onEmpty: () => memberCount ?? 0,
          onNonEmpty: (members) =>
            Array.filter(members, (member) => !HashSet.has(botUserIds, member)).length,
        }),
      }),
    ),
    Array.sort(BY_PROBE_PRIORITY),
    Array.map(({ slackChannelId, name }): SweepTarget => ({ slackChannelId, name })),
  );

export const botUserIdsOf = (people: ReadonlyArray<SnapshotPerson>) =>
  HashSet.fromIterable(
    Array.filterMap(people, ({ slackUserId, isBot }) =>
      Option.liftPredicate(slackUserId, () => isBot),
    ),
  );
