import type { ConnectObjectKind, TeamConnectionPeer } from "@reintersect/database/generatedClient";
import type { AnalyticsService, S3Service } from "@reintersect/effect/services";
import type { PeerCopies } from "#connect/copies/types";
import type { ApplyBase, ApplyContext } from "#connect/reintersect/types";
import type { ApplyDeliveryOptions, ConnectApplier } from "#connect/types";
import type { BackgroundJobs } from "#exports/services/backgroundJobs";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, identity, Match, Option } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import {
  inApplyTransaction,
  loadApplyConnection,
  prismaApplyFailures,
  retryable,
  rowTerminal,
} from "#connect/apply";
import { applyCallDelivery } from "#connect/calls/reintersect";
import { NO_COPIES } from "#connect/copies/types";
import { DiscordOriginApplier } from "#connect/discord/applyDiscord";
import { chatMirrorHooks, mirrorsChatMessages } from "#connect/messages/hooks";
import { ChatMirrorHooks } from "#connect/messages/types";
import { applyReactionToReintersect } from "#connect/reactions/reintersect";
import { applyDecisionToReintersect, decisionCardFollowUp } from "#connect/reintersect/decision";
import { runFollowUp } from "#connect/reintersect/followUps";
import {
  applyMessageInsert,
  applyMessageUpdate,
  isChatMessageRow,
  prepareMessageConversation,
  stageMessageCopies,
} from "#connect/reintersect/message";
import { skipped } from "#connect/reintersect/mirror";
import { applyPostInsert, applyPostUpdate, stagePostCopies } from "#connect/reintersect/post";
import { applyReplyInsert, applyReplyUpdate, stageReplyCopies } from "#connect/reintersect/reply";
import { applyDelete } from "#connect/reintersect/retract";
import { applyStructureDelivery, isStructureDelivery } from "#connect/reintersect/structure";
import { SlackOriginApplier } from "#connect/slack/applySlack";
import { CONNECT_CHAT_MESSAGE_CODE, ConnectApplyPeerTerminalError } from "#connect/types";

const CALL_OBJECT_KINDS: ReadonlyArray<ConnectObjectKind> = ["call", "callSummary"];

const originOrgName = Effect.fn("connect.originOrgName")(function* (
  sourcePeer: TeamConnectionPeer,
) {
  const db = yield* PrismaService;

  const organization = yield* Effect.transposeMapOption(
    Option.fromNullable(sourcePeer.organizationId),
    (id) => db.organization.findUnique({ where: { id }, select: { name: true } }),
  );

  return Option.match(Option.flatMap(organization, Option.fromNullable), {
    onNone: () => sourcePeer.displayName,
    onSome: ({ name }) => name,
  });
});

const mirrorsChatRow = Effect.fn("connect.reintersect.mirrorsChatRow")(function* ({
  delivery,
  targetPeer,
}: ApplyBase) {
  const chatMessage = yield* Match.value({ op: delivery.op, kind: delivery.objectKind }).pipe(
    Match.when({ kind: "message" }, () => Effect.succeed(true)),
    Match.when({ kind: "reply", op: Match.is("insert", "update", "backfill") }, () =>
      isChatMessageRow(delivery.sourceRowId),
    ),
    Match.orElse(() => Effect.succeed(false)),
  );

  if (!chatMessage) return false;

  return yield* mirrorsChatMessages(targetPeer);
});

const stagePeerCopies = (base: ApplyBase, mirrorsChat: boolean) =>
  Match.value({ op: base.delivery.op, kind: base.delivery.objectKind }).pipe(
    Match.when({ kind: Match.is("decision", "reaction") }, () => Effect.succeed(NO_COPIES)),
    Match.when({ op: "delete" }, () => Effect.succeed(NO_COPIES)),
    Match.when({ kind: "message" }, () =>
      mirrorsChat ? stageMessageCopies(base) : Effect.succeed(NO_COPIES),
    ),
    Match.when({ kind: "post" }, () => stagePostCopies(base)),
    Match.when(
      () => mirrorsChat,
      () => Effect.succeed(NO_COPIES),
    ),
    Match.orElse(() => stageReplyCopies(base)),
  );

const applyMessage = (context: ApplyContext, copies: PeerCopies) =>
  Match.value(context.delivery.op).pipe(
    Match.when("delete", () => applyDelete(context)),
    Match.when("update", () => applyMessageUpdate(context, copies)),
    Match.orElse(() => applyMessageInsert(context, copies)),
  );

const dispatch = (context: ApplyContext, copies: PeerCopies, mirrorsChat: boolean) =>
  Match.value({ op: context.delivery.op, kind: context.delivery.objectKind }).pipe(
    Match.when({ kind: "decision" }, () => applyDecisionToReintersect(context)),
    Match.when({ kind: "reaction" }, () => applyReactionToReintersect(context)),
    Match.when({ kind: "message" }, () =>
      mirrorsChat
        ? applyMessage(context, copies)
        : Effect.succeed(skipped(CONNECT_CHAT_MESSAGE_CODE)),
    ),
    Match.when({ op: "delete" }, () => applyDelete(context)),
    Match.when(
      () => mirrorsChat,
      () => Effect.succeed(skipped(CONNECT_CHAT_MESSAGE_CODE)),
    ),
    Match.when({ kind: "post", op: "update" }, () => applyPostUpdate(context, copies)),
    Match.when({ kind: "post" }, () => applyPostInsert(context, copies)),
    Match.when({ op: "update" }, () => applyReplyUpdate(context, copies)),
    Match.orElse(() => applyReplyInsert(context, copies)),
  );

const applyDelivery = Effect.fn("connect.reintersect.apply")(function* ({
  delivery,
  sourcePeer,
  targetPeer,
}: ApplyDeliveryOptions) {
  const connection = yield* loadApplyConnection(delivery.connectionId);
  const orgName = yield* originOrgName(sourcePeer);
  const base = { delivery, sourcePeer, targetPeer, connection, originOrgName: orgName };

  if (Array.contains(CALL_OBJECT_KINDS, delivery.objectKind)) {
    return yield* applyCallDelivery(base);
  }

  if (isStructureDelivery(base)) return yield* applyStructureDelivery(base);

  const mirrorsChat = yield* mirrorsChatRow(base);

  yield* prepareMessageConversation(base).pipe(
    Effect.when(() => mirrorsChat && delivery.objectKind === "message" && delivery.op === "insert"),
  );

  const copies = yield* stagePeerCopies(base, mirrorsChat);
  const result = yield* inApplyTransaction({
    deliveryId: delivery.id,
    notPending: identity,
    write: (tx) => dispatch({ ...base, tx }, copies, mirrorsChat),
  });

  yield* Effect.transposeMapOption(result.followUp, (followUp) =>
    runFollowUp({ followUp, delivery, connection, sourcePeer, targetPeer }).pipe(
      Effect.catchTag("PrismaConnectionError", (cause) =>
        Effect.logWarning("Failed to run connect mirror follow-ups", {
          cause,
          deliveryId: delivery.id.toString(),
        }),
      ),
    ),
  );

  yield* decisionCardFollowUp({ delivery, connection, targetPeer }).pipe(
    Effect.when(() => delivery.objectKind === "decision" && result.outcome._tag === "delivered"),
    Effect.catchTag("PrismaConnectionError", (cause) =>
      Effect.logWarning("Failed to run decision card follow-ups", {
        cause,
        deliveryId: delivery.id.toString(),
      }),
    ),
  );

  return result.outcome;
});

export class ReintersectApplier extends Effect.Service<ReintersectApplier>()(
  "@reintersect/background-jobs/connect/ReintersectApplier",
  {
    dependencies: [
      CircleTimelineWriter.Default,
      SlackOriginApplier.Default,
      DiscordOriginApplier.Default,
    ],

    effect: Effect.gen(function* () {
      const slackOrigin = yield* SlackOriginApplier;
      const discordOrigin = yield* DiscordOriginApplier;

      const context = yield* Effect.context<
        PrismaService | CircleTimelineWriter | BackgroundJobs | AnalyticsService | S3Service
      >();
      const hooks = yield* chatMirrorHooks;

      const apply: ConnectApplier["apply"] = (options) =>
        Match.value(options.sourcePeer.kind).pipe(
          Match.when("slack", () => slackOrigin.apply(options)),
          Match.when("discord", () => discordOrigin.apply(options)),
          Match.when("reintersect", () => applyDelivery(options)),
          Match.exhaustive,
          Effect.catchTags({
            ...prismaApplyFailures,
            CircleTimelinePostNotFoundError: retryable("timeline_parent_missing"),
            CircleTimelineReplyNotFoundError: retryable("timeline_parent_missing"),
            CircleTimelineTeamNotFoundError: () =>
              new ConnectApplyPeerTerminalError({ code: "circle_gone" }),
            CircleTimelineInvalidReplyTargetError: rowTerminal("invalid_reply_target"),
            CircleTimelineInvalidEventIdError: rowTerminal("invalid_event_id"),
            AssertPostIdValidError: rowTerminal("invalid_post_id"),
            SlugifyError: rowTerminal("invalid_title"),
            ConvertToTextError: rowTerminal("invalid_title"),
          }),
          Effect.provideService(ChatMirrorHooks, hooks),
          Effect.provide(context),
        );

      return { apply } satisfies ConnectApplier;
    }),
  },
) {}
