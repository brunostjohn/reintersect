import type { DiscordConvertContext } from "@reintersect/discord-export";
import type { DiscordError } from "@reintersect/effect/errors";
import type { DiscordConnectChannel, DiscordRole } from "@reintersect/effect/services";
import type { ChatConvertedInbound } from "#connect/chat/types";
import type { DiscordInboundBase, DiscordInboundMessage } from "#connect/discord/event";
import { PrismaService } from "@reintersect/database";
import { convertDiscordMessage } from "@reintersect/discord-export";
import {
  classifyDiscordDeliveryFailure,
  computeChannelPermissions,
  DiscordApi,
  DiscordConnect,
  hasPermissions,
} from "@reintersect/effect/services";
import { Array, Effect, Match, Option } from "effect";
import { toDiscordMessage } from "#chatImport/discord/crawl/toDiscordMessage";
import { mentionedChatPeople } from "#connect/chat/mentions";
import { contentHash } from "#connect/transform";
import { ConnectApplyRateLimitedError, ConnectApplyRetryableError } from "#connect/types";

const CHANNEL_MENTION = /<#(\d+)>/g;

const CUSTOM_EMOJI = /<a?:(\w+):\d+>/g;

const MAX_CHANNEL_LOOKUPS = 10;

const { ChannelType, PermissionFlagsBits } = DiscordApi;

const THREAD_TYPES: ReadonlyArray<number> = [
  ChannelType.AnnouncementThread,
  ChannelType.PublicThread,
  ChannelType.PrivateThread,
];

const PUBLIC_THREAD_TYPES: ReadonlyArray<number> = [
  ChannelType.AnnouncementThread,
  ChannelType.PublicThread,
];

const captured = (text: string, pattern: RegExp) =>
  Array.dedupe(
    Array.filterMap(Array.fromIterable(text.matchAll(pattern)), ([, value]) =>
      Option.fromNullable(value),
    ),
  );

interface DiscordReadOptions<A, R> {
  readonly operation: string;
  readonly read: Effect.Effect<A, DiscordError, R>;
}

export const optionalDiscordRead = <A, R>({ operation, read }: DiscordReadOptions<A, R>) => {
  const unavailable = (code: string) =>
    Effect.logWarning("Continuing without a Discord read", { operation, code }).pipe(
      Effect.as(Option.none<A>()),
    );
  const settle = (error: DiscordError) =>
    Match.value(classifyDiscordDeliveryFailure(error)).pipe(
      Match.withReturnType<
        Effect.Effect<Option.Option<A>, ConnectApplyRateLimitedError | ConnectApplyRetryableError>
      >(),
      Match.discriminatorsExhaustive("kind")({
        rateLimited: ({ retryAfterMs }) =>
          Effect.fail(new ConnectApplyRateLimitedError({ retryAfterMs })),
        retryable: ({ code }) => Effect.fail(new ConnectApplyRetryableError({ code })),
        peerTerminal: ({ code }) => unavailable(code),
        rowTerminal: ({ code }) => unavailable(code),
        done: ({ code }) => unavailable(code),
      }),
    );

  return read.pipe(
    Effect.asSome,
    Effect.catchTags({ DiscordNotConfiguredError: settle, DiscordRequestError: settle }),
  );
};

interface ChannelVisibilityOptions {
  readonly origin: DiscordInboundBase["discord"];
  readonly roles: ReadonlyArray<DiscordRole>;
  readonly channel: DiscordConnectChannel;
}

const everyoneCanView = ({ origin, roles, channel }: ChannelVisibilityOptions) =>
  hasPermissions(
    computeChannelPermissions({
      guildId: origin.guildId,
      ownerId: Option.none(),
      roles,
      member: { userId: "", roleIds: [] },
      overwrites: channel.permissionOverwrites,
    }),
    PermissionFlagsBits.ViewChannel,
  );

const isShareableChannel = (options: ChannelVisibilityOptions) => {
  const { origin, channel } = options;
  const connectedThread =
    Option.contains(channel.parentId, origin.channelId) &&
    Array.contains(PUBLIC_THREAD_TYPES, channel.type);

  return (
    Option.contains(channel.guildId, origin.guildId) &&
    (connectedThread || (!Array.contains(THREAD_TYPES, channel.type) && everyoneCanView(options)))
  );
};

const loadConvertContext = Effect.fn("connect.discord.convertContext")(function* (
  { sourcePeer, targetPeer, discord: origin }: DiscordInboundBase,
  { wire }: DiscordInboundMessage,
) {
  const db = yield* PrismaService;
  const discord = yield* DiscordConnect;

  const people = yield* mentionedChatPeople({
    chatPeerId: sourcePeer.id,
    externalUserIds: Array.map(wire.mentions, ({ id }) => id),
  });
  const channelIds = Array.take(captured(wire.content, CHANNEL_MENTION), MAX_CHANNEL_LOOKUPS);
  const otherChannels = Array.some(channelIds, (id) => id !== origin.channelId);
  const roles = yield* optionalDiscordRead({
    operation: "guildRoles",
    read: discord.guildRoles(origin.guildId),
  }).pipe(
    Effect.when(() => Array.isNonEmptyReadonlyArray(wire.mentionRoles) || otherChannels),
    Effect.map((found) => Array.flatten(Option.toArray(Option.flatten(found)))),
  );
  const channelName = (id: string) =>
    Effect.if(id === origin.channelId, {
      onTrue: () => Effect.succeedSome(origin.channelName),
      onFalse: () =>
        optionalDiscordRead({ operation: "channel", read: discord.channel(id) }).pipe(
          Effect.map(
            Option.flatMap((channel) =>
              Option.flatMap(
                Option.liftPredicate(channel, () => isShareableChannel({ origin, roles, channel })),
                ({ name }) => name,
              ),
            ),
          ),
        ),
    });
  const channels = yield* Effect.forEach(channelIds, (id) =>
    Effect.map(
      channelName(id),
      Option.map((name) => [id, { name }] as const),
    ),
  );
  const emojiNames = captured(wire.content, CUSTOM_EMOJI);
  const customEmoji = yield* Effect.transposeMapOption(
    Option.filter(Option.fromNullable(targetPeer.organizationId), () =>
      Array.isNonEmptyReadonlyArray(emojiNames),
    ),
    (organizationId) =>
      db.customEmoji.findMany({
        where: { organizationId, deletedAt: null, activeName: { in: emojiNames } },
        select: { id: true, activeName: true },
      }),
  );

  return {
    people,
    roles: new Map(Array.map(roles, ({ id, name }) => [id, name] as const)),
    channels: new Map(Array.getSomes(channels)),
    customEmoji: new Map(
      Array.filterMap(Array.flatten(Option.toArray(customEmoji)), ({ id, activeName }) =>
        Option.map(Option.fromNullable(activeName), (name) => [name, { id, name }] as const),
      ),
    ),
  } satisfies DiscordConvertContext;
});

export const convertDiscordInbound = Effect.fn("connect.discord.convert")(function* (
  base: DiscordInboundBase,
  message: DiscordInboundMessage,
) {
  const discord = yield* DiscordConnect;

  const context = yield* loadConvertContext(base, message);
  const converted = yield* convertDiscordMessage(
    toDiscordMessage(message.wire, { cdnBaseUrl: discord.cdnBaseUrl }),
    context,
  );
  const body = Option.match(converted.content, {
    onNone: () => [],
    onSome: (document) => document.content ?? [],
  });

  return {
    body,
    plainText: converted.plainText,
    hash: contentHash(body),
  } satisfies ChatConvertedInbound;
});
