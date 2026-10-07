import type { DiscordGatewayDispatch } from "@reintersect/effect/services";
import type { DiscordRoutedEvent, DiscordSelf } from "#connect/discord/gateway/types";
import { PrismaService } from "@reintersect/database";
import { DiscordApi } from "@reintersect/effect/services";
import {
  ingestChatEvent,
  pauseChatPeer,
  revokeChatInstallation,
} from "@reintersect/effect/services/connect";
import { Array, Effect, Match, Option, Predicate, Schedule, Schema } from "effect";
import { DiscordGuildCache } from "#connect/discord/gateway/cache";
import { DiscordConnectedPeers } from "#connect/discord/gateway/peers";
import { DiscordRosterHooks } from "#connect/discord/gateway/rosterHooks";
import { routeDiscordDispatch } from "#connect/discord/gateway/route";
import {
  GatewayChannelPointerSchema,
  GatewayChannelSchema,
  GatewayGuildSchema,
  GatewayMemberChangeSchema,
  GatewayMemberRemoveSchema,
  GatewayMembersChunkSchema,
} from "#connect/discord/gateway/schema";

export const DISCORD_GUILD_REMOVED_REASON = "guild_removed";

export const DISCORD_CHANNEL_DELETED_REASON = "channel_deleted";

const { GatewayDispatchEvents: Events } = DiscordApi;

const MESSAGE_EVENTS: ReadonlyArray<string> = [
  Events.MessageCreate,
  Events.MessageUpdate,
  Events.MessageDelete,
  Events.MessageDeleteBulk,
  Events.MessageReactionAdd,
  Events.MessageReactionRemove,
  Events.MessageReactionRemoveAll,
  Events.MessageReactionRemoveEmoji,
];

const THREAD_EVENTS: ReadonlyArray<string> = [
  Events.ThreadCreate,
  Events.ThreadUpdate,
  Events.ThreadDelete,
];

const INGEST_RETRY = Schedule.exponential("200 millis").pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(4)),
);

const GuildScope = Schema.Struct({
  guildId: Schema.propertySignature(Schema.String).pipe(Schema.fromKey("guild_id")),
});

const decodeGuildScope = Schema.decodeUnknownOption(GuildScope);

const decodeChannel = Schema.decodeUnknownOption(GatewayChannelSchema);

const decodePointer = Schema.decodeUnknownOption(GatewayChannelPointerSchema);

const isTransient = (error: unknown) =>
  Predicate.isTagged(error, "PrismaConnectionError") ||
  Predicate.isTagged(error, "PrismaTransactionConflictError");

export interface HandleDiscordDispatchOptions {
  readonly dispatch: DiscordGatewayDispatch;
  readonly self: DiscordSelf;
}

interface GuildDispatch {
  readonly dispatch: DiscordGatewayDispatch;
  readonly guildId: string;
}

interface SelfGuildDispatch extends GuildDispatch {
  readonly self: DiscordSelf;
}

const ingestRouted = Effect.fn("connect.discord.gateway.ingest")(function* ({
  eventId,
  channelId,
  route,
  payload,
}: DiscordRoutedEvent) {
  const peers = yield* DiscordConnectedPeers;

  yield* Effect.annotateCurrentSpan({
    "connect.chat.event.id": eventId,
    "discord.channel_id": channelId,
  });

  const listening = yield* peers.forChannel({ guildId: payload.guild_id, channelId });
  const installationIds = Array.dedupe(
    Array.map(listening, ({ installationId }) => installationId),
  );

  if (!Array.isNonEmptyReadonlyArray(installationIds)) return "unconnected" as const;

  return yield* ingestChatEvent({
    provider: "discord",
    installationIds,
    eventId,
    channelId: Option.some(channelId),
    route: Option.some(route),
    payload,
    revokeReason: Option.none(),
  }).pipe(Effect.retry({ schedule: INGEST_RETRY, while: isTransient }));
});

const routeMessages = Effect.fn("connect.discord.gateway.route")(function* ({
  dispatch,
  guildId,
  self,
}: SelfGuildDispatch) {
  const cache = yield* DiscordGuildCache;
  const peers = yield* DiscordConnectedPeers;

  if (!(yield* peers.hasGuild(guildId))) return [];

  const channel = yield* Match.value(dispatch.t).pipe(
    Match.when(
      (event) => Array.contains(THREAD_EVENTS, event),
      () =>
        Option.match(decodeChannel(dispatch.d), {
          onNone: () => Effect.succeed(Option.none()),
          onSome: ({ id }) => cache.cached(id),
        }),
    ),
    Match.orElse(() =>
      Option.match(decodePointer(dispatch.d), {
        onNone: () => Effect.succeed(Option.none()),
        onSome: ({ channelId }) => cache.channel({ guildId, channelId }),
      }),
    ),
  );
  const routed = routeDiscordDispatch({ dispatch, self, channel });

  yield* Effect.annotateCurrentSpan("connect.discord.routed", routed.length);

  return yield* Effect.forEach(routed, (event) =>
    ingestRouted(event).pipe(
      Effect.catchAll((error) =>
        Effect.logError("Failed to store a Discord event", { eventId: event.eventId, error }),
      ),
    ),
  );
});

const removeGuild = Effect.fn("connect.discord.gateway.guildRemoved")(function* ({
  dispatch,
}: GuildDispatch) {
  const db = yield* PrismaService;
  const peers = yield* DiscordConnectedPeers;

  const removed = Option.filter(
    Schema.decodeUnknownOption(GatewayGuildSchema)(dispatch.d),
    ({ unavailable }) => !unavailable,
  );

  if (Option.isNone(removed)) return;

  const installations = yield* db.connectChatInstallation.findMany({
    where: {
      provider: "discord",
      externalWorkspaceId: removed.value.id,
      status: { not: "revoked" },
    },
    select: { id: true },
  });

  yield* Effect.forEach(installations, ({ id }) =>
    revokeChatInstallation({ installationId: id, reason: DISCORD_GUILD_REMOVED_REASON }),
  );
  yield* peers.expire;
  yield* Effect.logInfo("Discord server removed the Connect bot", {
    guildId: removed.value.id,
    installations: installations.length,
  });
});

const deleteChannel = Effect.fn("connect.discord.gateway.channelDeleted")(function* ({
  dispatch,
  guildId,
}: GuildDispatch) {
  const peers = yield* DiscordConnectedPeers;

  const deleted = decodeChannel(dispatch.d);

  if (Option.isNone(deleted)) return;

  const connected = yield* peers.forChannel({ guildId, channelId: deleted.value.id });

  yield* Effect.forEach(connected, ({ peerId }) =>
    pauseChatPeer({ peerId, reason: DISCORD_CHANNEL_DELETED_REASON }),
  );
  yield* Effect.when(peers.expire, () => Array.isNonEmptyReadonlyArray(connected));
});

const rosterEvent = Effect.fn("connect.discord.gateway.roster")(function* ({
  dispatch,
  guildId,
}: GuildDispatch) {
  const hooks = yield* DiscordRosterHooks;
  const peers = yield* DiscordConnectedPeers;

  if (!(yield* peers.hasGuild(guildId))) return;

  const decode = <A, I>(schema: Schema.Schema<A, I>) =>
    Schema.decodeUnknownOption(schema)(dispatch.d);
  const run = <A>(decoded: Option.Option<A>, hook: (event: A) => Effect.Effect<void>) =>
    Option.match(decoded, { onNone: () => Effect.void, onSome: hook });

  yield* Match.value(dispatch.t).pipe(
    Match.when(Events.GuildMemberAdd, () =>
      run(decode(GatewayMemberChangeSchema), ({ user, nick, avatar, roles }) =>
        hooks.memberAdded({ guildId, member: { user, nick, avatar, roles } }),
      ),
    ),
    Match.when(Events.GuildMemberUpdate, () =>
      run(decode(GatewayMemberChangeSchema), ({ user, nick, avatar, roles }) =>
        hooks.memberUpdated({ guildId, member: { user, nick, avatar, roles } }),
      ),
    ),
    Match.when(Events.GuildMemberRemove, () =>
      run(decode(GatewayMemberRemoveSchema), ({ user }) =>
        hooks.memberRemoved({ guildId, userId: user.id }),
      ),
    ),
    Match.when(Events.GuildMembersChunk, () =>
      run(decode(GatewayMembersChunkSchema), ({ members, chunkIndex, chunkCount, nonce }) =>
        hooks.membersChunk({ guildId, members, chunkIndex, chunkCount, nonce }),
      ),
    ),
    Match.when(Events.ChannelUpdate, () =>
      run(decodeChannel(dispatch.d), ({ id }) =>
        hooks.accessChanged({ guildId, channelId: Option.some(id) }),
      ),
    ),
    Match.orElse(() => hooks.accessChanged({ guildId, channelId: Option.none() })),
  );
});

const webhooksChanged = Effect.fn("connect.discord.gateway.webhooksChanged")(function* ({
  dispatch,
  guildId,
}: GuildDispatch) {
  const peers = yield* DiscordConnectedPeers;

  const changed = decodePointer(dispatch.d);

  if (Option.isNone(changed)) return;

  const connected = yield* peers.forChannel({ guildId, channelId: changed.value.channelId });

  yield* Effect.logInfo("Discord webhooks changed in a connected channel", {
    guildId,
    channelId: changed.value.channelId,
  }).pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(connected)));
});

const handleGuildDispatch = Effect.fn("connect.discord.gateway.guildEvent")(function* (
  options: SelfGuildDispatch,
) {
  yield* Effect.annotateCurrentSpan("discord.guild_id", options.guildId);

  return yield* Match.value(options.dispatch.t).pipe(
    Match.when(
      (event) => Array.contains(MESSAGE_EVENTS, event) || Array.contains(THREAD_EVENTS, event),
      () => Effect.asVoid(routeMessages(options)),
    ),
    Match.when(Events.GuildDelete, () => removeGuild(options)),
    Match.when(Events.ChannelDelete, () => deleteChannel(options)),
    Match.when(Events.WebhooksUpdate, () => webhooksChanged(options)),
    Match.whenOr(
      Events.GuildMemberAdd,
      Events.GuildMemberUpdate,
      Events.GuildMemberRemove,
      Events.GuildMembersChunk,
      Events.GuildRoleCreate,
      Events.GuildRoleUpdate,
      Events.GuildRoleDelete,
      Events.GuildUpdate,
      Events.ChannelUpdate,
      () => rosterEvent(options),
    ),
    Match.orElse(() => Effect.void),
  );
});

const guildOf = ({ t, d }: DiscordGatewayDispatch) =>
  Match.value(t).pipe(
    Match.whenOr(Events.GuildCreate, Events.GuildUpdate, Events.GuildDelete, () =>
      Option.map(Schema.decodeUnknownOption(GatewayGuildSchema)(d), ({ id }) => id),
    ),
    Match.orElse(() =>
      Option.orElse(
        Option.map(decodeGuildScope(d), ({ guildId }) => guildId),
        () => Option.flatMap(decodeChannel(d), ({ guildId }) => guildId),
      ),
    ),
  );

export const handleDiscordDispatch = Effect.fn("connect.discord.gateway.handle")(function* ({
  dispatch,
  self,
}: HandleDiscordDispatchOptions) {
  const cache = yield* DiscordGuildCache;

  yield* Effect.transposeMapOption(guildOf(dispatch), (guildId) =>
    handleGuildDispatch({ dispatch, guildId, self }).pipe(
      Effect.catchAll((error) =>
        Effect.logError("Failed to handle a Discord gateway event", { event: dispatch.t, error }),
      ),
    ),
  );
  yield* cache.apply(dispatch);
});
