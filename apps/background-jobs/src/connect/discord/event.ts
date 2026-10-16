import type { DiscordMessage as DiscordApiMessage } from "@reintersect/effect/services";
import type { ApplyBase, ApplyContext } from "#connect/reintersect/types";
import { PrismaService } from "@reintersect/database";
import { snowflakeToMs } from "@reintersect/discord-export";
import { DiscordApi, DiscordFields, DiscordMessageSchema } from "@reintersect/effect/services";
import { Data, Effect, Match, Option, pipe, Schema } from "effect";
import {
  GatewayChannelSchema,
  GatewayMemberSchema,
  GatewayMessageDeleteSchema,
  GatewayMessageSchema,
  GatewayRecordSchema,
} from "#connect/discord/gateway/schema";

const { GatewayDispatchEvents: Events } = DiscordApi;

const { nullable } = DiscordFields;

const StoredDispatchSchema = Schema.Struct({
  type: Schema.Literal("discord_dispatch"),
  t: Schema.String,
  guildId: Schema.propertySignature(Schema.String).pipe(Schema.fromKey("guild_id")),
  d: GatewayRecordSchema,
});

const InboundMemberSchema = Schema.Struct({
  nick: nullable(Schema.String),
  avatar: nullable(Schema.String),
});

const InboundMessageSchema = Schema.Struct({
  ...DiscordMessageSchema.fields,
  member: nullable(InboundMemberSchema),
});

const InboundEmojiSchema = Schema.Struct({
  id: nullable(Schema.String),
  name: nullable(Schema.String),
});

const InboundReactionSchema = Schema.Struct({
  messageId: Schema.propertySignature(Schema.String).pipe(Schema.fromKey("message_id")),
  userId: nullable(Schema.String).pipe(Schema.fromKey("user_id")),
  emoji: nullable(InboundEmojiSchema),
  member: nullable(GatewayMemberSchema),
});

export type StoredDiscordDispatch = Schema.Schema.Type<typeof StoredDispatchSchema>;

export type DiscordInboundMember = Schema.Schema.Type<typeof InboundMemberSchema>;

export type DiscordInboundEmoji = Schema.Schema.Type<typeof InboundEmojiSchema>;

export type DiscordReactor = Schema.Schema.Type<typeof GatewayMemberSchema>;

export type DiscordThreadFields = Schema.Schema.Type<typeof GatewayChannelSchema>;

export interface DiscordInboundMessage {
  readonly wire: DiscordApiMessage;
  readonly member: Option.Option<DiscordInboundMember>;
  readonly createdAt: Date;
}

export type DiscordReactionChange = Data.TaggedEnum<{
  Added: {
    readonly messageId: string;
    readonly userId: string;
    readonly emoji: DiscordInboundEmoji;
    readonly reactor: Option.Option<DiscordReactor>;
  };
  Removed: {
    readonly messageId: string;
    readonly userId: string;
    readonly emoji: DiscordInboundEmoji;
  };
  Cleared: { readonly messageId: string };
  EmojiCleared: { readonly messageId: string; readonly emoji: DiscordInboundEmoji };
}>;

export const DiscordReactionChange = Data.taggedEnum<DiscordReactionChange>();

export type DiscordInbound = Data.TaggedEnum<{
  Posted: { readonly message: DiscordInboundMessage };
  Edited: { readonly message: DiscordInboundMessage; readonly editedAt: Date };
  EmbedsUpdated: { readonly messageId: string; readonly channelId: string };
  Deleted: { readonly messageId: string };
  Reacted: { readonly change: DiscordReactionChange };
  ThreadStarted: { readonly threadId: string };
  ThreadRenamed: { readonly threadId: string; readonly name: string };
  ThreadDeleted: { readonly threadId: string };
  Ignored: { readonly reason: string };
}>;

export const DiscordInbound = Data.taggedEnum<DiscordInbound>();

export interface DiscordInboundOrigin {
  readonly guildId: string;
  readonly channelId: string;
  readonly channelName: string;
  readonly forumLike: boolean;
}

export interface DiscordInboundBase extends ApplyBase {
  readonly discord: DiscordInboundOrigin;
}

export interface DiscordInboundContext extends ApplyContext {
  readonly discord: DiscordInboundOrigin;
}

const decodeStored = Schema.decodeUnknown(StoredDispatchSchema);

const decodeMessage = Schema.decodeUnknownOption(InboundMessageSchema);

const decodeReaction = Schema.decodeUnknownOption(InboundReactionSchema);

const decodeThread = Schema.decodeUnknownOption(GatewayChannelSchema);

const decodeDeleted = Schema.decodeUnknownOption(GatewayMessageDeleteSchema);

const ignored = (reason: string) => DiscordInbound.Ignored({ reason });

const parseTime = (value: string) => Option.liftPredicate(Date.parse(value), Number.isFinite);

export const loadDiscordEvent = Effect.fn("connect.discord.loadEvent")(function* (
  eventId: string | null,
) {
  const db = yield* PrismaService;

  const row = yield* Effect.transposeMapOption(Option.fromNullable(eventId), (id) =>
    db.connectChatEvent.findUnique({ where: { id }, select: { payload: true } }),
  );
  const payload = Option.flatMap(row, (found) => Option.fromNullable(found?.payload));

  return yield* Effect.transposeMapOption(payload, (value) =>
    Effect.option(decodeStored(value)),
  ).pipe(Effect.map(Option.flatten));
});

const inboundMessage = (data: unknown) =>
  Option.map(
    decodeMessage(data),
    ({ member, ...wire }) =>
      ({
        wire,
        member,
        createdAt: new Date(
          Option.getOrElse(parseTime(wire.timestamp), () => snowflakeToMs(wire.id)),
        ),
      }) satisfies DiscordInboundMessage,
  );

const classifyMessage = (
  data: unknown,
  toEvent: (message: DiscordInboundMessage) => DiscordInbound,
) =>
  Option.match(inboundMessage(data), { onNone: () => ignored("invalid_message"), onSome: toEvent });

const editedEvent = (message: DiscordInboundMessage) =>
  DiscordInbound.Edited({
    message,
    editedAt: pipe(
      message.wire.editedTimestamp,
      Option.flatMap(parseTime),
      Option.match({ onNone: () => message.createdAt, onSome: (ms) => new Date(ms) }),
    ),
  });

const classifyReaction = (event: string, data: unknown) =>
  Option.match(decodeReaction(data), {
    onNone: () => ignored("invalid_reaction"),
    onSome: ({ messageId, userId, emoji, member }) =>
      Match.value(event).pipe(
        Match.withReturnType<Option.Option<DiscordReactionChange>>(),
        Match.when(Events.MessageReactionAdd, () =>
          Option.map(Option.all({ userId, emoji }), (found) =>
            DiscordReactionChange.Added({ messageId, ...found, reactor: member }),
          ),
        ),
        Match.when(Events.MessageReactionRemove, () =>
          Option.map(Option.all({ userId, emoji }), (found) =>
            DiscordReactionChange.Removed({ messageId, ...found }),
          ),
        ),
        Match.when(Events.MessageReactionRemoveEmoji, () =>
          Option.map(emoji, (found) =>
            DiscordReactionChange.EmojiCleared({ messageId, emoji: found }),
          ),
        ),
        Match.orElse(() => Option.some(DiscordReactionChange.Cleared({ messageId }))),
        Option.match({
          onNone: () => ignored("incomplete_reaction"),
          onSome: (change) => DiscordInbound.Reacted({ change }),
        }),
      ),
  });

const classifyThread = (data: unknown, toEvent: (thread: DiscordThreadFields) => DiscordInbound) =>
  Option.match(decodeThread(data), { onNone: () => ignored("invalid_thread"), onSome: toEvent });

export const storedThreadName = ({ d }: Pick<StoredDiscordDispatch, "d">) =>
  Option.flatMap(decodeThread(d), ({ name }) => name);

export const classifyDiscordEvent = ({ t, d }: Pick<StoredDiscordDispatch, "t" | "d">) =>
  Match.value(t).pipe(
    Match.withReturnType<DiscordInbound>(),
    Match.when(Events.MessageCreate, () =>
      classifyMessage(d, (message) => DiscordInbound.Posted({ message })),
    ),
    Match.when(Events.MessageUpdate, () =>
      Option.match(
        Option.filter(Schema.decodeUnknownOption(GatewayMessageSchema)(d), ({ embeds }) =>
          Option.isSome(embeds),
        ),
        {
          onNone: () => classifyMessage(d, editedEvent),
          onSome: ({ id, channelId }) => DiscordInbound.EmbedsUpdated({ messageId: id, channelId }),
        },
      ),
    ),
    Match.when(Events.MessageDelete, () =>
      Option.match(decodeDeleted(d), {
        onNone: () => ignored("invalid_delete"),
        onSome: ({ id }) => DiscordInbound.Deleted({ messageId: id }),
      }),
    ),
    Match.whenOr(
      Events.MessageReactionAdd,
      Events.MessageReactionRemove,
      Events.MessageReactionRemoveAll,
      Events.MessageReactionRemoveEmoji,
      (event) => classifyReaction(event, d),
    ),
    Match.when(Events.ThreadCreate, () =>
      classifyThread(d, ({ id }) => DiscordInbound.ThreadStarted({ threadId: id })),
    ),
    Match.when(Events.ThreadUpdate, () =>
      classifyThread(d, ({ id, name }) =>
        Option.match(name, {
          onNone: () => ignored("unnamed_thread"),
          onSome: (renamed) => DiscordInbound.ThreadRenamed({ threadId: id, name: renamed }),
        }),
      ),
    ),
    Match.when(Events.ThreadDelete, () =>
      classifyThread(d, ({ id }) => DiscordInbound.ThreadDeleted({ threadId: id })),
    ),
    Match.orElse(() => ignored("unsupported_event")),
  );
