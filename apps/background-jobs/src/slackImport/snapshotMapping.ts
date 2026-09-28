import type { SlackConversation, SlackTeamInfo, SlackUser } from "@reintersect/effect/services";
import type { SnapshotChannel, SnapshotPerson } from "@reintersect/slack-export";
import { Array, Option, pipe } from "effect";
import { SLACKBOT_USER_ID } from "#slackImport/constants";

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
  memberSlackIds: ReadonlyArray<string>,
): SnapshotChannel => ({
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
  isArchived: conversation.isArchived,
  isPrivate: conversation.isPrivate,
  isGeneral: conversation.isGeneral,
  createdAt: Option.getOrNull(conversation.createdAt),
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
