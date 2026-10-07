import type { HttpServerRequest } from "@effect/platform";
import type {
  SlackEvent,
  SlackEventCallback,
  SlackInnerMessage,
  SlackMessageEvent,
} from "@reintersect/effect/schema";
import type { ChatEventRoute } from "@reintersect/effect/services/connect";
import { PrismaService } from "@reintersect/database";
import { SlackMessageEventSchema, SlackReactionEventSchema } from "@reintersect/effect/schema";
import { SlackEventVerifier } from "@reintersect/effect/services";
import { ingestChatEvent } from "@reintersect/effect/services/connect";
import { Array, Duration, Effect, Match, Option, pipe, Schema } from "effect";
import { DbError } from "#errors/index";
import { applySlackRosterEvent } from "./slackRoster";

export const SLACK_EVENT_INGEST_TIMEOUT = Duration.millis(2500);

const INSERT_SUBTYPES: ReadonlyArray<string> = ["file_share", "thread_broadcast", "me_message"];

const REVOKING_EVENT_TYPES: ReadonlyArray<string> = ["app_uninstalled", "tokens_revoked"];

const RECEIVING_INSTALLATION_STATUSES = ["active", "pendingChannel"] as const;

const ACCEPTED = { status: "ok" } as const;

const DUPLICATE = { status: "duplicate" } as const;

const IGNORED = { status: "ignored" } as const;

const isMessageEvent = Schema.is(SlackMessageEventSchema);

const isReactionEvent = Schema.is(SlackReactionEventSchema);

const dbFailure = (message: string) => () => new DbError({ message });

type SlackMessageFields = Pick<
  SlackInnerMessage,
  "ts" | "thread_ts" | "user" | "bot_id" | "subtype"
>;

interface OwnSlackApp {
  readonly appId: string;
  readonly botUserIds: ReadonlyArray<string>;
}

interface EventRoute extends ChatEventRoute {
  readonly channelId: string;
}

const isBotAuthored = (message: SlackMessageFields, botUserIds: ReadonlyArray<string>) =>
  message.bot_id !== undefined ||
  message.subtype === "bot_message" ||
  (message.user !== undefined && Array.contains(botUserIds, message.user));

const threadPlacement = ({ ts, thread_ts }: SlackMessageFields) => ({
  objectKind: thread_ts !== undefined && thread_ts !== ts ? ("reply" as const) : ("post" as const),
  sourceRootId: thread_ts ?? ts,
});

interface MessageRouteOptions {
  readonly channelId: string;
  readonly message: SlackMessageFields;
  readonly op: EventRoute["op"];
  readonly sourceRowId: string;
  readonly botUserIds: ReadonlyArray<string>;
}

const messageRoute = ({ channelId, message, op, sourceRowId, botUserIds }: MessageRouteOptions) =>
  Option.liftPredicate(
    { channelId, op, sourceRowId, ...threadPlacement(message) },
    () => !isBotAuthored(message, botUserIds),
  );

const routeMessage = (event: SlackMessageEvent, botUserIds: ReadonlyArray<string>) =>
  Match.value(event.subtype).pipe(
    Match.withReturnType<Option.Option<EventRoute>>(),
    Match.when("message_changed", () =>
      Option.flatMap(Option.fromNullable(event.message), (message) =>
        messageRoute({
          channelId: event.channel,
          message,
          op: "update",
          sourceRowId: message.ts,
          botUserIds,
        }),
      ),
    ),
    Match.when("message_deleted", () =>
      Option.flatMap(Option.fromNullable(event.deleted_ts), (deletedTs) =>
        messageRoute({
          channelId: event.channel,
          message: event.previous_message ?? { ts: deletedTs },
          op: "delete",
          sourceRowId: deletedTs,
          botUserIds,
        }),
      ),
    ),
    Match.when(
      (subtype) => subtype === undefined || Array.contains(INSERT_SUBTYPES, subtype),
      () =>
        messageRoute({
          channelId: event.channel,
          message: event,
          op: "insert",
          sourceRowId: event.ts,
          botUserIds,
        }),
    ),
    Match.orElse(() => Option.none()),
  );

const routeEvent = (event: SlackEvent, botUserIds: ReadonlyArray<string>) =>
  Match.value(event).pipe(
    Match.withReturnType<Option.Option<EventRoute>>(),
    Match.when(isMessageEvent, (message) => routeMessage(message, botUserIds)),
    Match.when(isReactionEvent, ({ item }) =>
      item.type === "message"
        ? Option.some({
            channelId: item.channel,
            op: "update" as const,
            objectKind: "post" as const,
            sourceRowId: item.ts,
            sourceRootId: item.ts,
          })
        : Option.none(),
    ),
    Match.orElse(() => Option.none()),
  );

const messageAuthors = (message: SlackMessageEvent) =>
  Array.filterMap(
    [message.user, message.message?.user, message.previous_message?.user],
    Option.fromNullable,
  );

const ownEchoChannel = (event: SlackEvent, { appId, botUserIds }: OwnSlackApp) =>
  pipe(
    Option.liftPredicate(event, isMessageEvent),
    Option.filter(
      (message) =>
        message.app_id === appId ||
        Array.some(messageAuthors(message), (user) => Array.contains(botUserIds, user)),
    ),
    Option.map(({ channel }) => channel),
  );

const ingestCallback = Effect.fn("connect.slack.events.ingest")(function* (
  envelope: SlackEventCallback,
) {
  const db = yield* PrismaService;

  const installations = yield* db.connectChatInstallation
    .findMany({
      where: {
        provider: "slack",
        externalWorkspaceId: envelope.team_id,
        appId: envelope.api_app_id,
        status: { in: [...RECEIVING_INSTALLATION_STATUSES] },
      },
      select: { id: true, botUserId: true },
      orderBy: { createdAt: "asc" },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the Slack installation")));

  if (!Array.isNonEmptyReadonlyArray(installations)) {
    yield* Effect.logInfo("Ignored a Slack event for an unknown installation", {
      eventType: envelope.event.type,
    });

    return IGNORED;
  }

  const botUserIds = Array.map(installations, ({ botUserId }) => botUserId);
  const installationIds = Array.map(installations, ({ id }) => id);
  const route = routeEvent(envelope.event, botUserIds);

  const outcome = yield* ingestChatEvent({
    provider: "slack",
    installationIds,
    eventId: envelope.event_id,
    channelId: Option.orElse(
      Option.map(route, ({ channelId }) => channelId),
      () => ownEchoChannel(envelope.event, { appId: envelope.api_app_id, botUserIds }),
    ),
    route,
    payload: envelope,
    revokeReason: Option.liftPredicate(envelope.event.type, (type) =>
      Array.contains(REVOKING_EVENT_TYPES, type),
    ),
  }).pipe(Effect.mapError(dbFailure("Failed to store the Slack event")));

  yield* applySlackRosterEvent({ envelope, installationIds });

  return Match.value(outcome).pipe(
    Match.when("duplicate", () => DUPLICATE),
    Match.when("accepted", () => ACCEPTED),
    Match.exhaustive,
  );
});

export const handleSlackEvent = Effect.fn("connect.slack.events")(function* (
  request: HttpServerRequest.HttpServerRequest,
) {
  const verifier = yield* SlackEventVerifier;

  const { envelope, retry } = yield* verifier.parse(request);

  if (envelope.type === "url_verification") return { challenge: envelope.challenge };

  yield* Effect.annotateCurrentSpan({
    "slack.event.type": envelope.event.type,
    "slack.event.id": envelope.event_id,
  });

  if (Option.isSome(retry))
    yield* Effect.logInfo("Slack redelivered an event", {
      retryNumber: retry.value.number,
      retryReason: retry.value.reason,
    });

  return yield* ingestCallback(envelope).pipe(Effect.timeout(SLACK_EVENT_INGEST_TIMEOUT));
});
