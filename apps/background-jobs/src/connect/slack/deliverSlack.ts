import type { SlackError } from "@reintersect/effect/errors";
import type { SlackOutgoingRendering } from "#connect/slack/outgoingRendering";
import type { Outgoing } from "#connect/slack/render";
import type { SlackDeliveryContext } from "#connect/slack/types";
import type { ApplyDeliveryOptions, ConnectApplier } from "#connect/types";
import { PrismaService } from "@reintersect/database";
import {
  type AgentEnvironmentEncryption,
  type AnalyticsService,
  classifyDeliveryFailure,
  Slack,
} from "@reintersect/effect/services";
import { Array, Clock, Effect, Either, Match, Option, pipe } from "effect";
import { loadApplyConnection, prismaApplyFailures } from "#connect/apply";
import { applyCallToSlack } from "#connect/calls/slackCard";
import { applyCallSummaryToSlack } from "#connect/calls/slackSummary";
import { applyReactionToSlack } from "#connect/reactions/slack";
import { chatReplica, findObject, mirroredChatMessages } from "#connect/replicas";
import { isMessageGone } from "#connect/slack/botMessage";
import { insertToSlack } from "#connect/slack/insert";
import { isInvalidBlocks, isRenderedHash, renderOutgoing } from "#connect/slack/outgoingRendering";
import { loadOutgoing } from "#connect/slack/render";
import { applyResolutionToSlack } from "#connect/slack/resolution";
import { slackBotToken } from "#connect/slack/token";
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

const update = Effect.fn("connect.slack.update")(function* (
  context: SlackDeliveryContext,
  outgoing: Outgoing,
) {
  const db = yield* PrismaService;
  const slack = yield* Slack;

  const replica = yield* chatReplica({
    sourcePeerId: context.sourcePeer.id,
    targetPeerId: context.targetPeer.id,
    originRowId: outgoing.originRowId,
  });
  const live = pipe(
    replica,
    Option.filter(({ state }) => state === "live"),
    Option.flatMap(({ chatMessageId, ...row }) =>
      Option.map(Option.fromNullable(chatMessageId), (ts) => ({ ...row, ts })),
    ),
  );

  if (Option.isNone(live)) return skipped("not_mirrored");

  const renderings = yield* renderOutgoing({ context, outgoing });

  if (isRenderedHash(renderings, live.value.contentHash)) return skipped("unchanged");

  const edit = (rendering: SlackOutgoingRendering) =>
    slack
      .updateMessage({
        token: context.token,
        channelId: context.channelId,
        ts: live.value.ts,
        text: rendering.text,
        blocks: rendering.blocks,
      })
      .pipe(Effect.as(Option.some(rendering.hash)));
  const updated = yield* edit(renderings.full).pipe(
    Effect.catchIf(
      (error) => isInvalidBlocks(error) && renderings.full.hash !== renderings.safe.hash,
      () =>
        Effect.logWarning("Slack refused the card blocks, editing with the plain rendering").pipe(
          Effect.zipRight(edit(renderings.safe)),
        ),
    ),
    Effect.catchIf(isMessageGone, () => Effect.succeedNone),
  );

  if (Option.isNone(updated)) return skipped("remote_missing");

  yield* db.connectReplica.update({
    where: { id: live.value.id },
    data: { contentHash: updated.value },
  });

  return ApplyOutcome.delivered();
});

const retract = Effect.fn("connect.slack.retract")(function* (context: SlackDeliveryContext) {
  const db = yield* PrismaService;
  const slack = yield* Slack;

  const { delivery, sourcePeer, targetPeer } = context;
  const object = yield* findObject({
    originPeerId: sourcePeer.id,
    originRowId: delivery.sourceRowId,
  });

  if (Option.isNone(object)) return skipped("not_mirrored");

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
            onTrue: () => update(context, outgoing),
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
