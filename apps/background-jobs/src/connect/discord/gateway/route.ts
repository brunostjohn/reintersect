import type { ConnectDiscordEventPayload } from "@reintersect/database";
import type { ChatEventRoute } from "@reintersect/effect/services/connect";
import type {
  DiscordCachedChannel,
  DiscordRoutedEvent,
  DiscordRouteOptions,
  DiscordSelf,
} from "#connect/discord/gateway/types";
import { createHash } from "node:crypto";
import { DiscordApi } from "@reintersect/effect/services";
import { Array, Match, Option, pipe, Schema } from "effect";
import {
  GatewayChannelSchema,
  GatewayMessageDeleteBulkSchema,
  GatewayMessageDeleteSchema,
  GatewayMessageSchema,
  GatewayReactionSchema,
  GatewayRecordSchema,
} from "#connect/discord/gateway/schema";

type GatewayMessage = Schema.Schema.Type<typeof GatewayMessageSchema>;

type GatewayReaction = Schema.Schema.Type<typeof GatewayReactionSchema>;

type GatewayThread = Schema.Schema.Type<typeof GatewayChannelSchema>;

type DispatchData = ConnectDiscordEventPayload["d"];

interface Placement {
  readonly guildId: string;
  readonly connectedChannelId: string;
  readonly threadId: Option.Option<string>;
}

const { GatewayDispatchEvents: Events, ChannelType, ChannelFlags, MessageType } = DiscordApi;

const MIRRORED_MESSAGE_TYPES: ReadonlyArray<number> = [MessageType.Default, MessageType.Reply];

const MIRRORED_THREAD_TYPES: ReadonlyArray<number> = [
  ChannelType.AnnouncementThread,
  ChannelType.PublicThread,
];

const EVERYONE = "all";

const NAME_HASH_LENGTH = 16;

const decodeMessage = Schema.decodeUnknownOption(GatewayMessageSchema);

const decodeMessageDelete = Schema.decodeUnknownOption(GatewayMessageDeleteSchema);

const decodeMessageDeleteBulk = Schema.decodeUnknownOption(GatewayMessageDeleteBulkSchema);

const decodeReaction = Schema.decodeUnknownOption(GatewayReactionSchema);

const decodeThread = Schema.decodeUnknownOption(GatewayChannelSchema);

const decodeRecord = Schema.decodeUnknownOption(GatewayRecordSchema);

const isObfuscated = (flags: number) =>
  // biome-ignore lint/suspicious/noBitwiseOperators: Discord channel flags are a bitfield
  (flags & ChannelFlags.ChannelObfuscated) !== 0;

const nameHash = (name: string) =>
  createHash("sha256").update(name).digest("hex").slice(0, NAME_HASH_LENGTH);

const placementOf = ({ id, guildId, type, parentId, flags }: DiscordCachedChannel) => {
  if (isObfuscated(flags) || type === ChannelType.PrivateThread) return Option.none();

  return Array.contains(MIRRORED_THREAD_TYPES, type)
    ? Option.map(parentId, (connectedChannelId) => ({
        guildId,
        connectedChannelId,
        threadId: Option.some(id),
      }))
    : Option.some({ guildId, connectedChannelId: id, threadId: Option.none<string>() });
};

const messagePlacement = (messageId: string, { threadId }: Placement) => ({
  objectKind: Option.exists(threadId, (thread) => thread !== messageId)
    ? ("reply" as const)
    : ("post" as const),
  sourceRowId: messageId,
  sourceRootId: Option.getOrElse(threadId, () => messageId),
});

const isOwn = ({ author, applicationId }: GatewayMessage, self: DiscordSelf) =>
  Option.exists(author, ({ id }) => id === self.botUserId) ||
  Option.contains(applicationId, self.applicationId);

const isMirrored = (message: GatewayMessage, self: DiscordSelf) =>
  Option.exists(message.author, ({ bot }) => !bot) &&
  Option.isNone(message.webhookId) &&
  Array.contains(MIRRORED_MESSAGE_TYPES, message.type) &&
  !isOwn(message, self);

interface RoutedOptions {
  readonly eventId: string;
  readonly event: string;
  readonly placement: Placement;
  readonly route: ChatEventRoute;
  readonly data: DispatchData;
}

const routed = ({ eventId, event, placement, route, data }: RoutedOptions): DiscordRoutedEvent => ({
  eventId,
  channelId: placement.connectedChannelId,
  route,
  payload: { type: "discord_dispatch", t: event, guild_id: placement.guildId, d: data },
});

const routeMessage = ({ dispatch, self, channel }: DiscordRouteOptions, op: "insert" | "update") =>
  pipe(
    Option.all({
      message: Option.filter(
        decodeMessage(dispatch.d),
        (message) =>
          isMirrored(message, self) ||
          (op === "update" &&
            Option.isSome(message.embeds) &&
            Option.isNone(message.author) &&
            Option.isNone(message.webhookId) &&
            Option.isNone(message.applicationId)),
      ),
      data: decodeRecord(dispatch.d),
      placement: Option.flatMap(channel, placementOf),
    }),
    Option.bind("eventId", ({ message }) => {
      if (op === "insert") return Option.some(`d:create:${message.id}`);
      if (Option.isSome(message.embeds))
        return Option.some(`d:refresh:${message.id}:${dispatch.s}`);

      return Option.map(message.editedTimestamp, (edited) => `d:update:${message.id}:${edited}`);
    }),
    Option.map(({ message, data, placement, eventId }) =>
      routed({
        eventId,
        event: dispatch.t,
        placement,
        route: { op, ...messagePlacement(message.id, placement) },
        data,
      }),
    ),
  );

interface DeletedMessage {
  readonly id: string;
  readonly channelId: string;
}

const routeDeleted = (placement: Placement, { id, channelId }: DeletedMessage) =>
  routed({
    eventId: `d:delete:${id}`,
    event: Events.MessageDelete,
    placement,
    route: { op: "delete", ...messagePlacement(id, placement) },
    data: { id, channel_id: channelId, guild_id: placement.guildId },
  });

const reactionKey = ({ userId, emoji }: GatewayReaction) =>
  [
    Option.getOrElse(userId, () => EVERYONE),
    pipe(
      emoji,
      Option.flatMap(({ id, name }) => Option.orElse(id, () => name)),
      Option.getOrElse(() => EVERYONE),
    ),
  ].join(":");

const routeReaction = (
  { dispatch, self, channel }: DiscordRouteOptions,
  change: "add" | "remove",
) =>
  pipe(
    Option.all({
      reaction: Option.filter(
        decodeReaction(dispatch.d),
        ({ userId }) => !Option.contains(userId, self.botUserId),
      ),
      data: decodeRecord(dispatch.d),
      placement: Option.flatMap(channel, placementOf),
    }),
    Option.map(({ reaction, data, placement }) =>
      routed({
        eventId: `d:react:${reaction.messageId}:${reactionKey(reaction)}:${change}:${dispatch.s}`,
        event: dispatch.t,
        placement,
        route: {
          op: "update",
          objectKind: "post",
          sourceRowId: reaction.messageId,
          sourceRootId: reaction.messageId,
        },
        data,
      }),
    ),
  );

const threadPlacement = ({ id, guildId, type, parentId, flags }: GatewayThread) =>
  pipe(
    Option.all({ guildId, connectedChannelId: parentId }),
    Option.filter(() => Array.contains(MIRRORED_THREAD_TYPES, type) && !isObfuscated(flags)),
    Option.map((placement) => ({ ...placement, threadId: Option.some(id) })),
  );

interface ThreadEvent {
  readonly op: ChatEventRoute["op"];
  readonly eventId: (thread: GatewayThread) => Option.Option<string>;
}

const routeThread = ({ dispatch }: DiscordRouteOptions, { op, eventId }: ThreadEvent) =>
  pipe(
    decodeThread(dispatch.d),
    Option.flatMap((thread) =>
      Option.all({
        thread: Option.some(thread),
        eventId: eventId(thread),
        data: decodeRecord(dispatch.d),
        placement: threadPlacement(thread),
      }),
    ),
    Option.map(({ thread, eventId: id, data, placement }) =>
      routed({
        eventId: id,
        event: dispatch.t,
        placement,
        route: { op, objectKind: "post", sourceRowId: thread.id, sourceRootId: thread.id },
        data,
      }),
    ),
  );

const isOwnThread = ({ ownerId }: GatewayThread, self: DiscordSelf) =>
  Option.contains(ownerId, self.botUserId) || Option.contains(ownerId, self.applicationId);

const renamed = (thread: GatewayThread, cached: Option.Option<DiscordCachedChannel>) =>
  Option.filter(
    thread.name,
    (name) => !Option.exists(cached, (known) => Option.contains(known.name, name)),
  );

export const routeDiscordDispatch = (options: DiscordRouteOptions) => {
  const { dispatch, channel } = options;

  return Match.value(dispatch.t).pipe(
    Match.withReturnType<ReadonlyArray<DiscordRoutedEvent>>(),
    Match.when(Events.MessageCreate, () => Option.toArray(routeMessage(options, "insert"))),
    Match.when(Events.MessageUpdate, () => Option.toArray(routeMessage(options, "update"))),
    Match.when(Events.MessageDelete, () =>
      pipe(
        Option.all({
          deleted: decodeMessageDelete(dispatch.d),
          placement: Option.flatMap(channel, placementOf),
        }),
        Option.map(({ deleted, placement }) => routeDeleted(placement, deleted)),
        Option.toArray,
      ),
    ),
    Match.when(Events.MessageDeleteBulk, () =>
      pipe(
        Option.all({
          bulk: decodeMessageDeleteBulk(dispatch.d),
          placement: Option.flatMap(channel, placementOf),
        }),
        Option.map(({ bulk: { ids, channelId }, placement }) =>
          Array.map(ids, (id) => routeDeleted(placement, { id, channelId })),
        ),
        Option.getOrElse(() => []),
      ),
    ),
    Match.when(Events.MessageReactionAdd, () => Option.toArray(routeReaction(options, "add"))),
    Match.whenOr(
      Events.MessageReactionRemove,
      Events.MessageReactionRemoveAll,
      Events.MessageReactionRemoveEmoji,
      () => Option.toArray(routeReaction(options, "remove")),
    ),
    Match.when(Events.ThreadCreate, () =>
      Option.toArray(
        routeThread(options, {
          op: "update",
          eventId: (thread) =>
            Option.liftPredicate(
              `d:thread_create:${thread.id}`,
              () => !isOwnThread(thread, options.self),
            ),
        }),
      ),
    ),
    Match.when(Events.ThreadUpdate, () =>
      Option.toArray(
        routeThread(options, {
          op: "update",
          eventId: (thread) =>
            Option.map(
              renamed(thread, channel),
              (name) => `d:thread_update:${thread.id}:${nameHash(name)}:${dispatch.s}`,
            ),
        }),
      ),
    ),
    Match.when(Events.ThreadDelete, () =>
      Option.toArray(
        routeThread(options, {
          op: "delete",
          eventId: ({ id }) => Option.some(`d:thread_delete:${id}`),
        }),
      ),
    ),
    Match.orElse(() => []),
  );
};
