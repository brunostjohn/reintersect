import type { DiscordError } from "@reintersect/effect/errors";
import type { DiscordMember } from "@reintersect/effect/services";
import type { RosterMember } from "@reintersect/effect/services/connect";
import type { SyncChatChannelRosterOptions } from "#connect/chat/rosterTypes";
import type { DiscordChannelAccess, DiscordRosterTarget } from "#connect/discord/types";
import { PrismaService } from "@reintersect/database";
import {
  classifyDiscordDeliveryFailure,
  computeChannelPermissions,
  DiscordApi,
  DiscordConnect,
  hasPermissions,
} from "@reintersect/effect/services";
import {
  applyRosterJoin,
  applyRosterLeave,
  applyRosterSnapshot,
} from "@reintersect/effect/services/connect";
import { Array, Chunk, Clock, Effect, Either, Match, Option, Stream } from "effect";
import { ChatRosterSyncOutcome } from "#connect/chat/rosterTypes";
import { discordProfile } from "#connect/discord/actors";

const NOT_IN_GUILD_CODES: ReadonlyArray<number> = [10_007, 10_013];

const canView =
  (access: DiscordChannelAccess) =>
  ({ user, roles }: DiscordMember) =>
    hasPermissions(
      computeChannelPermissions({ ...access, member: { userId: user.id, roleIds: roles } }),
      DiscordApi.PermissionFlagsBits.ViewChannel,
    );

const onRoster =
  ({ access, connectBotUserId }: Pick<DiscordRosterTarget, "access" | "connectBotUserId">) =>
  (member: DiscordMember) =>
    member.user.id !== connectBotUserId && canView(access)(member);

const toRosterMember =
  (cdnBaseUrl: string, guildId: string) =>
  ({ user, nick, avatar }: DiscordMember) =>
    ({
      externalUserId: user.id,
      ...discordProfile({
        cdnBaseUrl,
        guildId,
        author: {
          userId: user.id,
          username: user.username,
          globalName: user.globalName,
          avatar: user.avatar,
          member: Option.some({ nick, avatar }),
        },
      }),
      isBot: user.bot,
    }) satisfies RosterMember;

const isNotInGuild = (error: DiscordError) =>
  error._tag === "DiscordRequestError" &&
  error.code !== null &&
  Array.contains(NOT_IN_GUILD_CODES, error.code);

const loadChannelAccess = Effect.fn("connect.chat.roster.discordAccess")(function* (
  guildId: string,
  channelId: string,
) {
  const discord = yield* DiscordConnect;

  const guild = yield* discord.guild(guildId);
  const channel = yield* discord.channel(channelId);

  return {
    guildId,
    ownerId: guild.ownerId,
    roles: guild.roles,
    overwrites: channel.permissionOverwrites,
  } satisfies DiscordChannelAccess;
});

const snapshotDiscordRoster = Effect.fn("connect.chat.roster.discordSnapshot")(function* (
  target: DiscordRosterTarget,
) {
  const discord = yield* DiscordConnect;

  const { peerId, access, connectBotUserId, at } = target;
  const visible = yield* discord
    .guildMembers(access.guildId)
    .pipe(Stream.filter(canView(access)), Stream.runCollect, Effect.map(Chunk.toReadonlyArray));
  const members = Array.filterMap(visible, (member) =>
    Option.map(
      Option.liftPredicate(member, ({ user }) => user.id !== connectBotUserId),
      toRosterMember(discord.cdnBaseUrl, access.guildId),
    ),
  );

  yield* Effect.annotateCurrentSpan("connect.roster.visible", visible.length);

  if (!Array.isNonEmptyReadonlyArray(visible)) {
    yield* Effect.logWarning("Discord listed nobody who can see a connected channel");

    return ChatRosterSyncOutcome.Skipped({ reason: "empty_roster" });
  }

  return ChatRosterSyncOutcome.Synced(
    yield* applyRosterSnapshot({ peerId, members, syncedAt: at }),
  );
});

const refreshDiscordMembers = Effect.fn("connect.chat.roster.discordRefresh")(function* (
  target: DiscordRosterTarget,
  externalUserIds: ReadonlyArray<string>,
) {
  const discord = yield* DiscordConnect;

  const { peerId, access, at } = target;
  const looked = yield* Effect.forEach(Array.dedupe(externalUserIds), (userId) =>
    discord.guildMember(access.guildId, userId).pipe(
      Effect.map((member) =>
        Either.fromOption(Option.liftPredicate(member, onRoster(target)), () => userId),
      ),
      Effect.catchIf(isNotInGuild, () => Effect.succeed(Either.left(userId))),
    ),
  );
  const [absent, present] = Array.separate(looked);
  const rosterMember = toRosterMember(discord.cdnBaseUrl, access.guildId);

  yield* Effect.forEach(present, (member) =>
    applyRosterJoin({ peerId, member: rosterMember(member), at }),
  );
  yield* Effect.forEach(absent, (externalUserId) =>
    applyRosterLeave({ peerId, externalUserId, at }),
  );

  return ChatRosterSyncOutcome.Refreshed({ present: present.length, absent: absent.length });
});

const skipWhenUnavailable = (error: DiscordError) =>
  Match.value(classifyDiscordDeliveryFailure(error)).pipe(
    Match.when({ kind: "rateLimited" }, () => Effect.fail(error)),
    Match.when({ kind: "retryable" }, () => Effect.fail(error)),
    Match.orElse(({ code }) =>
      Effect.logWarning("Discord refused a roster sync", { code }).pipe(
        Effect.as(ChatRosterSyncOutcome.Skipped({ reason: "discord_unavailable" })),
      ),
    ),
  );

export const syncDiscordRoster = Effect.fn("connect.chat.roster.syncDiscord")(
  function* ({
    peerId,
    installationId,
    channelId,
    connectBotUserId,
    externalUserIds,
  }: SyncChatChannelRosterOptions) {
    const db = yield* PrismaService;

    const at = new Date(yield* Clock.currentTimeMillis);
    const installation = yield* db.connectChatInstallation
      .findUnique({ where: { id: installationId }, select: { externalWorkspaceId: true } })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(installation)) {
      return ChatRosterSyncOutcome.Skipped({ reason: "channel_missing" });
    }

    const guildId = installation.value.externalWorkspaceId;

    yield* Effect.annotateCurrentSpan("discord.guild_id", guildId);

    const access = yield* loadChannelAccess(guildId, channelId);
    const target = { peerId, access, connectBotUserId, at };

    return yield* Option.match(externalUserIds, {
      onNone: () => snapshotDiscordRoster(target),
      onSome: (ids) => refreshDiscordMembers(target, ids),
    });
  },
  Effect.catchTags({
    DiscordNotConfiguredError: skipWhenUnavailable,
    DiscordRequestError: skipWhenUnavailable,
  }),
);
