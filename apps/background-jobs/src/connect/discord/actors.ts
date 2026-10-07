import type { TeamConnectionPeer } from "@reintersect/database/generatedClient";
import type {
  DiscordInboundMember,
  DiscordInboundMessage,
  DiscordReactor,
} from "#connect/discord/event";
import { PrismaService } from "@reintersect/database";
import { DiscordConnect, discordUserAvatarUrl } from "@reintersect/effect/services";
import { applyRosterJoin, applyRosterProfile } from "@reintersect/effect/services/connect";
import { Array, Clock, Effect, Option, String } from "effect";

const AVATAR_SIZE = 256;

export interface DiscordAuthor {
  readonly userId: string;
  readonly username: string;
  readonly globalName: Option.Option<string>;
  readonly avatar: Option.Option<string>;
  readonly member: Option.Option<DiscordInboundMember>;
}

export interface DiscordProfile {
  readonly displayName: string;
  readonly avatarUrl: string;
}

export const messageAuthor = ({ wire, member }: DiscordInboundMessage) =>
  ({
    userId: wire.author.id,
    username: wire.author.username,
    globalName: wire.author.globalName,
    avatar: wire.author.avatar,
    member,
  }) satisfies DiscordAuthor;

export const reactorAuthor = ({ user, nick, avatar }: DiscordReactor) =>
  ({
    userId: user.id,
    username: user.username,
    globalName: user.globalName,
    avatar: user.avatar,
    member: Option.some({ nick, avatar }),
  }) satisfies DiscordAuthor;

interface DiscordProfileOptions {
  readonly cdnBaseUrl: string;
  readonly guildId: string;
  readonly author: DiscordAuthor;
}

export const discordProfile = ({ cdnBaseUrl, guildId, author }: DiscordProfileOptions) => {
  const { userId, member } = author;
  const nick = Option.flatMap(member, ({ nick: value }) => value);
  const guildAvatar = Option.flatMap(member, ({ avatar }) => avatar);

  return {
    displayName: Option.getOrElse(
      Array.findFirst(
        Array.getSomes([nick, author.globalName, Option.some(author.username)]),
        String.isNonEmpty,
      ),
      () => userId,
    ),
    avatarUrl: Option.match(guildAvatar, {
      onSome: (hash) =>
        `${cdnBaseUrl}/guilds/${guildId}/users/${userId}/avatars/${hash}.png?size=${AVATAR_SIZE}`,
      onNone: () => discordUserAvatarUrl({ cdnBaseUrl, userId, avatar: author.avatar }),
    }),
  } satisfies DiscordProfile;
};

interface LinkRosterMemberOptions {
  readonly peerId: string;
  readonly externalUserId: string;
  readonly actorId: string;
  readonly profile: DiscordProfile;
  readonly live: boolean;
  readonly at: Date;
}

const linkRosterMember = Effect.fn("connect.discord.linkRosterMember")(function* ({
  peerId,
  externalUserId,
  actorId,
  profile,
  live,
  at,
}: LinkRosterMemberOptions) {
  const db = yield* PrismaService;

  const member = yield* db.connectChannelMember
    .findUnique({
      where: { peerId_externalUserId: { peerId, externalUserId } },
      select: { displayName: true, avatarUrl: true, actorId: true },
    })
    .pipe(Effect.map(Option.fromNullable));
  const roster = { externalUserId, ...profile };

  yield* Option.match(member, {
    onNone: () => applyRosterJoin({ peerId, member: { ...roster, isBot: false }, at }),
    onSome: (row) =>
      applyRosterProfile({ peerId, member: roster }).pipe(
        Effect.when(
          () =>
            live &&
            (row.displayName !== profile.displayName || row.avatarUrl !== profile.avatarUrl),
        ),
        Effect.asVoid,
      ),
  });
  yield* db.connectChannelMember
    .updateMany({
      where: { peerId, externalUserId, OR: [{ actorId: null }, { actorId: { not: actorId } }] },
      data: { actorId },
    })
    .pipe(Effect.unless(() => Option.exists(member, (row) => row.actorId === actorId)));
});

export interface ResolveDiscordActorOptions {
  readonly sourcePeer: Pick<TeamConnectionPeer, "id" | "displayName">;
  readonly guildId: string;
  readonly author: DiscordAuthor;
  readonly at: Date;
}

export const resolveDiscordActor = Effect.fn("connect.discord.resolveActor")(function* ({
  sourcePeer,
  guildId,
  author,
  at,
}: ResolveDiscordActorOptions) {
  const db = yield* PrismaService;
  const discord = yield* DiscordConnect;

  const now = yield* Clock.currentTimeMillis;
  const shown = discordProfile({ cdnBaseUrl: discord.cdnBaseUrl, guildId, author });
  const profile = { ...shown, externalWorkspaceName: sourcePeer.displayName };
  const live = Option.isSome(author.member);
  const key = {
    sourcePeerId_externalUserId: { sourcePeerId: sourcePeer.id, externalUserId: author.userId },
  };
  const existing = yield* db.actor
    .findUnique({
      where: key,
      select: { id: true, displayName: true, avatarUrl: true, externalWorkspaceName: true },
    })
    .pipe(Effect.map(Option.fromNullable));
  const current = Option.filter(
    existing,
    (found) =>
      !live ||
      (found.displayName === profile.displayName &&
        found.avatarUrl === profile.avatarUrl &&
        found.externalWorkspaceName === profile.externalWorkspaceName),
  );
  const refreshed = { ...profile, profileRefreshedAt: new Date(now) };
  const actor = yield* Option.match(current, {
    onSome: ({ id }) => Effect.succeed({ id }),
    onNone: () =>
      db.actor.upsert({
        where: key,
        create: {
          kind: "external",
          sourcePeerId: sourcePeer.id,
          externalUserId: author.userId,
          ...refreshed,
        },
        update: refreshed,
        select: { id: true },
      }),
  });

  yield* linkRosterMember({
    peerId: sourcePeer.id,
    externalUserId: author.userId,
    actorId: actor.id,
    profile: shown,
    live,
    at,
  });

  return actor;
});
