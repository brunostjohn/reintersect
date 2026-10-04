import type { HttpServerRequest } from "@effect/platform";
import type {
  SlackEvent,
  SlackEventCallback,
  SlackInnerMessage,
  SlackMessageEvent,
} from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import {
  CONNECT_RECEIVING_PEER_STATUSES,
  SlackMessageEventSchema,
  SlackReactionEventSchema,
} from "@reintersect/effect/schema";
import { SlackEventVerifier } from "@reintersect/effect/services";
import { Array, Duration, Effect, Match, Option, pipe, Schema } from "effect";
import { DbError } from "#errors/index";
import { revokeInstallation } from "./slackLifecycle";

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

interface EventRoute {
  readonly channelId: string;
  readonly op: "insert" | "update" | "delete";
  readonly objectKind: "post" | "reply";
  readonly sourceRowId: string;
  readonly sourceRootId: string;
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

interface LoadChannelPeersOptions {
  readonly installationIds: ReadonlyArray<string>;
  readonly channelId: string;
}

const loadChannelPeers = Effect.fn("connect.slack.events.loadChannelPeers")(function* ({
  installationIds,
  channelId,
}: LoadChannelPeersOptions) {
  const db = yield* PrismaService;

  return yield* db.teamConnectionPeer.findMany({
    where: {
      kind: "slack",
      slackInstallationId: { in: [...installationIds] },
      slackChannelId: channelId,
      status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] },
    },
    select: {
      id: true,
      connectionId: true,
      connection: {
        select: {
          peers: {
            where: { kind: "reintersect", status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] } },
            select: { id: true },
          },
        },
      },
    },
  });
});

type ChannelPeer = Effect.Effect.Success<ReturnType<typeof loadChannelPeers>>[number];

interface InsertDeliveriesOptions {
  readonly route: EventRoute;
  readonly slackPeers: ReadonlyArray<ChannelPeer>;
  readonly eventId: string;
}

const insertDeliveries = Effect.fn("connect.slack.events.insertDeliveries")(function* ({
  route: { op, objectKind, sourceRowId, sourceRootId },
  slackPeers,
  eventId,
}: InsertDeliveriesOptions) {
  const db = yield* PrismaService;

  const rows = Array.flatMap(slackPeers, ({ id: sourcePeerId, connectionId, connection }) =>
    Array.map(connection.peers, ({ id: targetPeerId }) => ({
      op,
      objectKind,
      sourceRowId,
      sourceRootId,
      connectionId,
      sourcePeerId,
      targetPeerId,
      externalEventId: eventId,
    })),
  );

  yield* db.connectDelivery.createMany({ data: rows });

  return rows.length;
});

const ingestCallback = Effect.fn("connect.slack.events.ingest")(function* (
  envelope: SlackEventCallback,
) {
  const db = yield* PrismaService;

  const installations = yield* db.slackInstallation
    .findMany({
      where: {
        slackTeamId: envelope.team_id,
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

  const installationIds = Array.map(installations, ({ id }) => id);
  const botUserIds = Array.map(installations, ({ botUserId }) => botUserId);
  const route = routeEvent(envelope.event, botUserIds);
  const channelId = Option.orElse(
    Option.map(route, (matched) => matched.channelId),
    () => ownEchoChannel(envelope.event, { appId: envelope.api_app_id, botUserIds }),
  );

  return yield* db
    .$transaction(
      Effect.gen(function* () {
        const slackPeers = yield* Effect.transposeMapOption(channelId, (slackChannelId) =>
          loadChannelPeers({ installationIds, channelId: slackChannelId }),
        );
        const connected = Option.exists(slackPeers, (peers) =>
          Array.isNonEmptyReadonlyArray(peers),
        );

        const { count } = yield* db.connectSlackEvent.createMany({
          data: [
            {
              id: envelope.event_id,
              installationId: Array.headNonEmpty(installations).id,
              payload: connected ? envelope : undefined,
            },
          ],
          skipDuplicates: true,
        });

        if (count === 0) return DUPLICATE;

        const deliveries = yield* Effect.transposeMapOption(
          Option.all({ route, slackPeers }),
          (routed) => insertDeliveries({ ...routed, eventId: envelope.event_id }),
        );

        yield* Effect.annotateCurrentSpan(
          "connect.slack.deliveries",
          Option.getOrElse(deliveries, () => 0),
        );

        if (Array.contains(REVOKING_EVENT_TYPES, envelope.event.type))
          yield* Effect.forEach(installationIds, (installationId) =>
            revokeInstallation({ installationId, reason: envelope.event.type }),
          );

        return ACCEPTED;
      }),
    )
    .pipe(Effect.mapError(dbFailure("Failed to store the Slack event")));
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
