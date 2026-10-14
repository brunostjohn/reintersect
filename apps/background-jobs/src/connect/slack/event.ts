import type { SlackEvent } from "@reintersect/effect/schema";
import type { InboundMessage, SlackOrigin, SlackReaction } from "#connect/slack/types";
import { PrismaService } from "@reintersect/database";
import {
  SlackEventCallbackSchema,
  SlackMessageEventSchema,
  SlackReactionEventSchema,
} from "@reintersect/effect/schema";
import { Array, Data, Effect, Match, Option, Schema } from "effect";
import { SLACK_INBOUND_SUBTYPES } from "#connect/slack/types";

type EventOrigin = Pick<SlackOrigin, "channelId" | "installation">;

export type InboundEvent = Data.TaggedEnum<{
  Posted: { readonly message: InboundMessage };
  Edited: { readonly message: InboundMessage; readonly editedAt: Date };
  Deleted: { readonly ts: string; readonly threadKept: boolean };
  Reacted: SlackReaction;
  Ignored: { readonly reason: string };
}>;

export const InboundEvent = Data.taggedEnum<InboundEvent>();

interface SlackMessageFields {
  readonly ts: string;
  readonly text?: string | undefined;
  readonly blocks?: ReadonlyArray<Readonly<Record<string, unknown>>> | undefined;
  readonly user?: string | undefined;
  readonly bot_id?: string | undefined;
  readonly subtype?: string | undefined;
  readonly thread_ts?: string | undefined;
  readonly files?: ReadonlyArray<{ readonly id: string }> | undefined;
}

const DELETED_PARENT_SUBTYPE = "tombstone";

const decodeCallback = Schema.decodeUnknown(SlackEventCallbackSchema, {
  onExcessProperty: "ignore",
});

const isMessageEvent = Schema.is(SlackMessageEventSchema);

const isReactionEvent = Schema.is(SlackReactionEventSchema);

const ignored = (reason: string) => InboundEvent.Ignored({ reason });

export const slackTsDate = (ts: string) => new Date(Math.floor(Number.parseFloat(ts) * 1000));

export const loadSlackEvent = Effect.fn("connect.slack.loadEvent")(function* (
  externalEventId: string | null,
) {
  const db = yield* PrismaService;

  const row = yield* Effect.transposeMapOption(Option.fromNullable(externalEventId), (id) =>
    db.connectChatEvent.findUnique({ where: { id }, select: { payload: true } }),
  );
  const payload = Option.flatMap(row, (found) => Option.fromNullable(found?.payload));

  return yield* Effect.transposeMapOption(payload, (value) =>
    decodeCallback(value).pipe(
      Effect.map(({ event }) => event),
      Effect.option,
    ),
  ).pipe(Effect.map(Option.flatten));
});

const isBotAuthored = (message: SlackMessageFields, { installation }: EventOrigin) =>
  message.bot_id !== undefined ||
  message.subtype === "bot_message" ||
  message.user === installation.botUserId;

const toInbound = (message: SlackMessageFields) =>
  Option.map(Option.fromNullable(message.user), (user) => ({
    ts: message.ts,
    threadTs: Option.filter(Option.fromNullable(message.thread_ts), (ts) => ts !== message.ts),
    user,
    text: message.text ?? "",
    blocks: message.blocks ?? [],
    fileIds: Array.map(message.files ?? [], ({ id }) => id),
    createdAt: slackTsDate(message.ts),
  }));

const inboundFrom = (
  message: SlackMessageFields,
  origin: EventOrigin,
  toEvent: (inbound: InboundMessage) => InboundEvent,
) =>
  Match.value(message).pipe(
    Match.when(
      (fields) => isBotAuthored(fields, origin),
      () => ignored("bot_message"),
    ),
    Match.when(
      ({ subtype }) => subtype !== undefined && !Array.contains(SLACK_INBOUND_SUBTYPES, subtype),
      () => ignored("unsupported_subtype"),
    ),
    Match.orElse((fields) =>
      Option.match(toInbound(fields), { onNone: () => ignored("no_author"), onSome: toEvent }),
    ),
  );

const classifyMessage = (
  event: Schema.Schema.Type<typeof SlackMessageEventSchema>,
  origin: EventOrigin,
) =>
  Match.value(event.subtype).pipe(
    Match.when("message_deleted", () =>
      Option.match(
        Option.orElse(Option.fromNullable(event.deleted_ts), () =>
          Option.map(Option.fromNullable(event.previous_message), ({ ts }) => ts),
        ),
        {
          onNone: () => ignored("no_deleted_ts"),
          onSome: (ts) => InboundEvent.Deleted({ ts, threadKept: false }),
        },
      ),
    ),
    Match.when("message_changed", () =>
      Option.match(Option.fromNullable(event.message), {
        onNone: () => ignored("no_message"),
        onSome: (edited) =>
          edited.subtype === DELETED_PARENT_SUBTYPE
            ? InboundEvent.Deleted({ ts: edited.ts, threadKept: true })
            : inboundFrom(edited, origin, (message) =>
                InboundEvent.Edited({
                  message,
                  editedAt: slackTsDate(edited.edited?.ts ?? event.ts),
                }),
              ),
      }),
    ),
    Match.orElse(() => inboundFrom(event, origin, (message) => InboundEvent.Posted({ message }))),
  );

const classifyReaction = (
  { item, reaction, user, type, event_ts }: Schema.Schema.Type<typeof SlackReactionEventSchema>,
  { channelId, installation }: EventOrigin,
) =>
  Match.value(item).pipe(
    Match.withReturnType<InboundEvent>(),
    Match.when({ type: "message", channel: channelId }, ({ ts }) =>
      user === installation.botUserId
        ? ignored("bot_reaction")
        : InboundEvent.Reacted({
            ts,
            reaction,
            user,
            added: type === "reaction_added",
            reactedAt: Option.map(Option.fromNullable(event_ts), slackTsDate),
          }),
    ),
    Match.orElse(() => ignored("other_channel")),
  );

export const classifyEvent = (event: SlackEvent, origin: EventOrigin) =>
  Match.value(event).pipe(
    Match.withReturnType<InboundEvent>(),
    Match.when(isMessageEvent, (message) =>
      message.channel === origin.channelId
        ? classifyMessage(message, origin)
        : ignored("other_channel"),
    ),
    Match.when(isReactionEvent, (reaction) => classifyReaction(reaction, origin)),
    Match.orElse(() => ignored("unsupported_event")),
  );
