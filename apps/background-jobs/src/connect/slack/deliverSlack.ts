import type { SlackError } from "@reintersect/effect/errors";
import type { SlackDeliveryContext } from "#connect/slack/types";
import type { ApplyDeliveryOptions, ConnectApplier } from "#connect/types";
import { PrismaService } from "@reintersect/database";
import {
  type AgentEnvironmentEncryption,
  type AnalyticsService,
  classifyDeliveryFailure,
  Slack,
} from "@reintersect/effect/services";
import { Array, Clock, Effect, Either, Match, Option } from "effect";
import { loadApplyConnection, prismaApplyFailures } from "#connect/apply";
import { applyCallToSlack } from "#connect/calls/slackCard";
import { applyCallSummaryToSlack } from "#connect/calls/slackSummary";
import { applyReactionToSlack } from "#connect/reactions/slack";
import { findObject, mirroredChatMessages } from "#connect/replicas";
import { isMessageGone } from "#connect/slack/botMessage";
import { insertToSlack } from "#connect/slack/insert";
import { applyMessageToSlack } from "#connect/slack/messages";
import { loadOutgoing } from "#connect/slack/render";
import { applyResolutionToSlack, retractResolutionFromSlack } from "#connect/slack/resolution";
import { slackBotToken } from "#connect/slack/token";
import { updateOnSlack } from "#connect/slack/update";
import {
  ApplyOutcome,
  ConnectApplyPeerTerminalError,
  ConnectApplyRateLimitedError,
  ConnectApplyRetryableError,
  ConnectApplyRowTerminalError,
} from "#connect/types";

const skipped = (reason: string) => ApplyOutcome.skipped({ reason });

const toApplyError = (error: SlackError) =>
  Match.value(classifyDeliveryFailure(error)).pipe(
    Match.discriminatorsExhaustive("kind")({
      rateLimited: ({ retryAfterMs }) => new ConnectApplyRateLimitedError({ retryAfterMs }),
      peerTerminal: ({ code }) => new ConnectApplyPeerTerminalError({ code }),
      rowTerminal: ({ code }) => new ConnectApplyRowTerminalError({ code }),
      retryable: ({ code }) => new ConnectApplyRetryableError({ code }),
    }),
  );

const failWith = (error: SlackError) => Effect.fail(toApplyError(error));

const required = <A>(value: A | null, code: string) =>
  Option.match(Option.fromNullable(value), {
    onNone: () => Effect.fail(new ConnectApplyPeerTerminalError({ code })),
    onSome: Effect.succeed,
  });

const loadContext = Effect.fn("connect.slack.loadContext")(function* (
  options: ApplyDeliveryOptions,
) {
  const channelId = yield* required(options.targetPeer.chatChannelId, "channel_missing");
  const installationId = yield* required(
    options.targetPeer.chatInstallationId,
    "installation_missing",
  );
  const connection = yield* loadApplyConnection(options.delivery.connectionId);
  const token = yield* slackBotToken(installationId);

  return {
    ...options,
    connection,
    installationId,
    channelId,
    token,
  } satisfies SlackDeliveryContext;
});

const retract = Effect.fn("connect.slack.retract")(function* (context: SlackDeliveryContext) {
  const db = yield* PrismaService;
  const slack = yield* Slack;

  const { delivery, sourcePeer, targetPeer } = context;
  const object = yield* findObject({
    originPeerId: sourcePeer.id,
    originRowId: delivery.sourceRowId,
  });

  if (Option.isNone(object)) return yield* retractResolutionFromSlack(context);

  const { id, rootObjectId } = object.value;
  const now = new Date(yield* Clock.currentTimeMillis);

  yield* db.connectObject.updateMany({
    where: { id, retractedAt: null },
    data: { retractedAt: now },
  });

  const messages = yield* mirroredChatMessages({
    objectId: id,
    rootObjectId,
    targetPeerId: targetPeer.id,
  });

  if (!Array.isNonEmptyReadonlyArray(messages)) return skipped("already_removed");

  yield* Effect.forEach(
    messages,
    ({ replicaId, location }) =>
      slack
        .deleteMessage({
          token: context.token,
          channelId: context.channelId,
          ts: location.chatMessageId,
        })
        .pipe(
          Effect.catchIf(isMessageGone, () => Effect.void),
          Effect.zipRight(
            db.connectReplica.update({ where: { id: replicaId }, data: { state: "retracted" } }),
          ),
        ),
    { discard: true },
  );

  return ApplyOutcome.delivered();
});

const send = (context: SlackDeliveryContext) =>
  loadOutgoing(context).pipe(
    Effect.flatMap((decided) =>
      Either.match(decided, {
        onLeft: (reason) => Effect.succeed(skipped(reason)),
        onRight: (outgoing) =>
          Effect.if(context.delivery.op === "update", {
            onTrue: () => updateOnSlack(context, outgoing),
            onFalse: () => insertToSlack(context, outgoing),
          }),
      }),
    ),
  );

const applyDelivery = Effect.fn("connect.slack.apply")(function* (options: ApplyDeliveryOptions) {
  const context = yield* loadContext(options);

  return yield* Match.value({ op: options.delivery.op, kind: options.delivery.objectKind }).pipe(
    Match.when({ kind: "decision" }, () => applyResolutionToSlack(context)),
    Match.when({ op: "backfill" }, () => Effect.succeed(skipped("backfill_stays_local"))),
    Match.when({ kind: "reaction" }, () => applyReactionToSlack(context)),
    Match.when({ kind: "callSummary" }, () => applyCallSummaryToSlack(context)),
    Match.when({ op: "delete" }, () => retract(context)),
    Match.when({ kind: "message" }, () => applyMessageToSlack(context)),
    Match.when({ kind: "call" }, () => applyCallToSlack(context)),
    Match.orElse(() => send(context)),
  );
});

export class SlackApplier extends Effect.Service<SlackApplier>()(
  "@reintersect/background-jobs/connect/SlackApplier",
  {
    effect: Effect.gen(function* () {
      const context = yield* Effect.context<
        PrismaService | Slack | AgentEnvironmentEncryption | AnalyticsService
      >();

      const apply: ConnectApplier["apply"] = (options) =>
        applyDelivery(options).pipe(
          Effect.catchTags({
            ...prismaApplyFailures,
            SlackApiError: failWith,
            SlackRateLimitedError: failWith,
            SlackTokenInvalidError: failWith,
          }),
          Effect.provide(context),
        );

      return { apply } satisfies ConnectApplier;
    }),
  },
) {}
