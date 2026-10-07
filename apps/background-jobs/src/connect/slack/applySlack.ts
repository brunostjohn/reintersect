import type { FileSystem } from "@effect/platform";
import type { TeamConnectionPeer } from "@reintersect/database/generatedClient";
import type {
  AgentEnvironmentEncryption,
  AnalyticsService,
  S3Service,
  Slack,
} from "@reintersect/effect/services";
import type { ChatApplyResult } from "#connect/chat/types";
import type {
  InboundMessage,
  SlackApplyContext,
  SlackBaseContext,
  SlackReaction,
} from "#connect/slack/types";
import type { ApplyDeliveryOptions } from "#connect/types";
import type { BackgroundJobs } from "#exports/services/backgroundJobs";
import { PrismaService } from "@reintersect/database";
import { Effect, Either, Match, Option } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { inApplyTransaction, loadApplyConnection } from "#connect/apply";
import { provisionalChatTitle } from "#connect/chat/content";
import { releaseStaged } from "#connect/chat/files";
import { mentionedChatPeople } from "#connect/chat/mentions";
import { placeChatMessage } from "#connect/chat/placement";
import { withoutBurst, writeEdit, writeInbound } from "#connect/chat/write";
import { runFollowUp } from "#connect/reintersect/followUps";
import { skipped } from "#connect/reintersect/mirror";
import { applyDelete } from "#connect/reintersect/retract";
import { resolveSlackActor } from "#connect/slack/actors";
import { runSlackBurstFollowUp } from "#connect/slack/burstFollowUp";
import { convertInbound, mentionedUserIds } from "#connect/slack/content";
import { classifyEvent, loadSlackEvent } from "#connect/slack/event";
import { stageFiles } from "#connect/slack/files";
import { prepareSlackReaction, writeSlackReaction } from "#connect/slack/reactions";
import { slackBotToken } from "#connect/slack/token";
import { ApplyOutcome, ConnectApplyRowTerminalError } from "#connect/types";

const loadOrigin = Effect.fn("connect.slack.loadOrigin")(function* (
  sourcePeer: TeamConnectionPeer,
) {
  const db = yield* PrismaService;

  const installation = yield* Effect.transposeMapOption(
    Option.fromNullable(sourcePeer.chatInstallationId),
    (id) =>
      db.connectChatInstallation.findUnique({
        where: { id },
        select: { id: true, botUserId: true, externalWorkspaceName: true },
      }),
  ).pipe(Effect.map(Option.flatMap(Option.fromNullable)));
  const origin = Option.all({
    installation,
    channelId: Option.fromNullable(sourcePeer.chatChannelId),
  });

  return yield* Option.match(origin, {
    onNone: () => Effect.fail(new ConnectApplyRowTerminalError({ code: "slack_origin_missing" })),
    onSome: Effect.succeed,
  });
});

const inTransaction = <E, R>(
  base: SlackBaseContext,
  write: (context: SlackApplyContext) => Effect.Effect<ChatApplyResult, E, R>,
) =>
  inApplyTransaction({
    deliveryId: base.delivery.id,
    notPending: withoutBurst,
    write: (tx) => write({ ...base, tx }),
  });

const convertFor = Effect.fn("connect.slack.convertFor")(function* (
  { sourcePeer, slack }: SlackBaseContext,
  message: InboundMessage,
) {
  const people = yield* mentionedChatPeople({
    chatPeerId: sourcePeer.id,
    externalUserIds: mentionedUserIds(message),
  });

  return yield* convertInbound({
    message,
    people,
    channel: { id: slack.channelId, name: sourcePeer.chatChannelName ?? slack.channelId },
  });
});

const applyPosted = Effect.fn("connect.slack.applyPosted")(function* (
  base: SlackBaseContext,
  message: InboundMessage,
) {
  const { sourcePeer, slack, connection, targetPeer } = base;
  const author = yield* resolveSlackActor({
    sourcePeerId: sourcePeer.id,
    slack,
    slackUserId: message.user,
  });
  const converted = yield* convertFor(base, message);
  const title = yield* provisionalChatTitle({
    provider: "slack",
    plainText: converted.plainText,
    createdAt: message.createdAt,
  });
  const staged = yield* stageFiles({
    slack,
    fileIds: message.fileIds,
    targetPeer,
    createdByMemberId: connection.createdByMemberId,
  });

  return yield* inTransaction(base, (context) =>
    Effect.flatMap(
      placeChatMessage({
        connectionId: context.delivery.connectionId,
        peerId: sourcePeer.id,
        message: {
          messageId: message.ts,
          createdAt: message.createdAt,
          threadId: message.threadTs,
          referenceId: Option.none(),
          opens: Option.none(),
        },
        provisionalTitle: title,
      }),
      (placement) =>
        writeInbound({
          context,
          placement,
          createdAt: message.createdAt,
          authorActorId: author.id,
          converted,
          staged,
        }),
    ),
  ).pipe(Effect.ensuring(Effect.ignore(releaseStaged(staged))));
});

const applyEdited = Effect.fn("connect.slack.applyEdited")(function* (
  base: SlackBaseContext,
  { message, editedAt }: { readonly message: InboundMessage; readonly editedAt: Date },
) {
  const converted = yield* convertFor(base, message);

  return yield* inTransaction(base, (context) =>
    Effect.map(writeEdit({ context, messageId: message.ts, converted, editedAt }), withoutBurst),
  );
});

const applyReacted = Effect.fn("connect.slack.applyReacted")(function* (
  base: SlackBaseContext,
  reaction: SlackReaction,
) {
  const prepared = yield* prepareSlackReaction(base, reaction);

  return yield* Either.match(prepared, {
    onLeft: (reason) => Effect.succeed(withoutBurst(skipped(reason))),
    onRight: (write) =>
      inTransaction(base, (context) =>
        Effect.map(writeSlackReaction(context, write), withoutBurst),
      ),
  });
});

const applySlackOrigin = Effect.fn("connect.slack.apply")(function* ({
  delivery,
  sourcePeer,
  targetPeer,
}: ApplyDeliveryOptions) {
  const event = yield* loadSlackEvent(delivery.externalEventId);

  if (Option.isNone(event)) return ApplyOutcome.skipped({ reason: "event_unavailable" });

  const connection = yield* loadApplyConnection(delivery.connectionId);
  const { installation, channelId } = yield* loadOrigin(sourcePeer);
  const inbound = classifyEvent(event.value, { channelId, installation });

  yield* Effect.annotateCurrentSpan({ "connect.slack.event": inbound._tag });

  if (inbound._tag === "Ignored") return ApplyOutcome.skipped({ reason: inbound.reason });

  const token = yield* slackBotToken(installation.id).pipe(
    Effect.catchTag(
      "ConnectApplyPeerTerminalError",
      ({ code }) => new ConnectApplyRowTerminalError({ code }),
    ),
  );
  const base: SlackBaseContext = {
    delivery,
    sourcePeer,
    targetPeer,
    connection,
    originOrgName: installation.externalWorkspaceName,
    slack: { channelId, installation, token },
  };
  const result = yield* Match.value(inbound).pipe(
    Match.tagsExhaustive({
      Posted: ({ message }) => applyPosted(base, message),
      Edited: (edited) => applyEdited(base, edited),
      Deleted: ({ ts }) =>
        inTransaction(base, (context) =>
          Effect.map(
            applyDelete({ ...context, delivery: { ...delivery, sourceRowId: ts } }),
            withoutBurst,
          ),
        ),
      Reacted: (reaction) => applyReacted(base, reaction),
    }),
  );

  yield* Effect.transposeMapOption(result.mirror.followUp, (followUp) =>
    runFollowUp({ followUp, delivery, connection, sourcePeer, targetPeer }).pipe(
      Effect.catchTag("PrismaConnectionError", (cause) =>
        Effect.logWarning("Failed to run connect Slack follow-ups", {
          cause,
          deliveryId: delivery.id.toString(),
        }),
      ),
    ),
  );
  yield* Effect.transposeMapOption(result.burst, (followUp) =>
    runSlackBurstFollowUp(base, followUp),
  );

  return result.mirror.outcome;
});

export class SlackOriginApplier extends Effect.Service<SlackOriginApplier>()(
  "@reintersect/background-jobs/connect/SlackOriginApplier",
  {
    dependencies: [CircleTimelineWriter.Default],

    effect: Effect.gen(function* () {
      const context = yield* Effect.context<
        | PrismaService
        | CircleTimelineWriter
        | BackgroundJobs
        | AnalyticsService
        | Slack
        | AgentEnvironmentEncryption
        | S3Service
        | FileSystem.FileSystem
      >();

      const apply = (options: ApplyDeliveryOptions) =>
        applySlackOrigin(options).pipe(Effect.provide(context));

      return { apply };
    }),
  },
) {}
