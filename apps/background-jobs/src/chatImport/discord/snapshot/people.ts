import type { SnapshotPerson } from "@reintersect/chat-import";
import type { DiscordMember, DiscordMessage, DiscordUser } from "@reintersect/effect/services";
import type { GuildPermissions } from "#chatImport/discord/snapshot/visibility";
import { discordUserAvatarUrl } from "@reintersect/effect/services";
import { Array, Option, pipe, Record } from "effect";
import { authorName, nonEmpty, sampleClass } from "#chatImport/discord/snapshot/messages";
import { isAdministrator, viewerOf } from "#chatImport/discord/snapshot/visibility";

interface PersonOptions {
  readonly user: DiscordUser;
  readonly nick: Option.Option<string>;
  readonly isBot: boolean;
  readonly isAdmin: boolean;
  readonly cdnBaseUrl: string;
}

const toPerson = ({ user, nick, isBot, isAdmin, cdnBaseUrl }: PersonOptions) => {
  const displayName = pipe(
    Option.flatMap(nick, nonEmpty),
    Option.getOrElse(() => authorName(user)),
  );

  return {
    sourceUserId: user.id,
    teamId: null,
    displayName,
    realName: pipe(
      Option.flatMap(user.globalName, nonEmpty),
      Option.filter((globalName) => globalName !== displayName),
      Option.getOrElse(() => ""),
    ),
    username: Option.getOrNull(nonEmpty(user.username)),
    title: "",
    email: null,
    avatarUrl: discordUserAvatarUrl({ cdnBaseUrl, userId: user.id, avatar: user.avatar }),
    isBot,
    isDeleted: false,
    isGuest: false,
    isAdmin,
    tz: null,
  } satisfies SnapshotPerson;
};

interface SnapshotPeopleOptions {
  readonly guild: GuildPermissions;
  readonly members: Option.Option<ReadonlyArray<DiscordMember>>;
  readonly sampled: ReadonlyArray<DiscordMessage>;
  readonly cdnBaseUrl: string;
}

export const snapshotPeople = ({ guild, members, sampled, cdnBaseUrl }: SnapshotPeopleOptions) =>
  Option.match(members, {
    onSome: (listed) =>
      Array.map(listed, (member) =>
        toPerson({
          user: member.user,
          nick: member.nick,
          isBot: member.user.bot || member.user.system,
          isAdmin: isAdministrator(guild, viewerOf(member)),
          cdnBaseUrl,
        }),
      ),
    onNone: () =>
      pipe(
        Array.filter(sampled, (message) => sampleClass(message) !== "noise"),
        Array.groupBy((message) => message.author.id),
        Record.values,
        Array.map(([message]) =>
          toPerson({
            user: message.author,
            nick: Option.none(),
            isBot: message.author.bot || message.author.system || Option.isSome(message.webhookId),
            isAdmin: isAdministrator(guild, { userId: message.author.id, roleIds: [] }),
            cdnBaseUrl,
          }),
        ),
      ),
  });
