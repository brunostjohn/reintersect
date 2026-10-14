import type { DiscordDeliveryContext } from "#connect/discord/types";
import { PrismaService } from "@reintersect/database";
import { DiscordConnect } from "@reintersect/effect/services";
import { Effect, Option, pipe } from "effect";
import { captureCallSummaryMirrored } from "#connect/calls/followUps";
import { callSummaryOriginRowId } from "#connect/calls/ids";
import { callRecapUrl } from "#connect/calls/links";
import { loadCallSource, visibleSummary } from "#connect/calls/source";
import {
  DiscordBotMessageResult,
  findDiscordMessageReplica,
  isDiscordMessageGone,
  postedLocation,
  upsertDiscordBotMessage,
} from "#connect/discord/botMessage";
import { renderDiscordSummaryCard, summaryOwnerNames } from "#connect/discord/summaryCard";
import {
  discordConversation,
  discordMessageChannelId,
  discordMessageThreadId,
  withUnarchivedThread,
} from "#connect/discord/threads";
import { isChatConversation } from "#connect/messages/conversations";
import { ensureObject, findObject } from "#connect/replicas";
import { ApplyOutcome, CONNECT_PARENT_NOT_SHARED_CODE } from "#connect/types";

const removeSummaryMessage = Effect.fn("connect.discord.removeSummary")(function* (
  context: DiscordDeliveryContext,
  objectId: string,
) {
  const db = yield* PrismaService;
  const discord = yield* DiscordConnect;

  const existing = yield* findDiscordMessageReplica({ objectId, peerId: context.targetPeer.id });
  const posted = Option.flatMap(existing, (replica) =>
    Option.map(postedLocation(replica), (found) => ({ id: replica.id, location: found })),
  );

  if (Option.isNone(posted)) return ApplyOutcome.skipped({ reason: "not_mirrored" });

  const { id, location } = posted.value;

  yield* discord
    .deleteBotMessage({
      channelId: discordMessageChannelId(context, location),
      messageId: location.chatMessageId,
    })
    .pipe(
      withUnarchivedThread(discordMessageThreadId(context, location)),
      Effect.catchIf(isDiscordMessageGone, () => Effect.void),
    );
  yield* db.connectReplica.delete({ where: { id }, select: { id: true } });

  return ApplyOutcome.delivered();
});

export const applyCallSummaryToDiscord = Effect.fn("connect.discord.applyCallSummary")(function* (
  context: DiscordDeliveryContext,
) {
  const { delivery, sourcePeer, targetPeer, connection } = context;
  const source = yield* loadCallSource(delivery.sourceRowId);

  if (Option.isNone(source)) return ApplyOutcome.skipped({ reason: "source_missing" });

  const call = source.value;
  const callObject = yield* findObject({ originPeerId: sourcePeer.id, originRowId: call.id });
  const card = yield* Effect.transposeMapOption(callObject, ({ id }) =>
    findDiscordMessageReplica({ objectId: id, peerId: targetPeer.id }),
  ).pipe(Effect.map(Option.flatten));
  const cardPosted = pipe(
    card,
    Option.filter(({ state }) => state === "live"),
    Option.flatMap(postedLocation),
  );

  if (Option.isNone(callObject) || Option.isNone(cardPosted)) {
    return ApplyOutcome.skipped({ reason: CONNECT_PARENT_NOT_SHARED_CODE });
  }

  if (callObject.value.retractedAt !== null) return ApplyOutcome.skipped({ reason: "retracted" });

  const object = yield* ensureObject({
    connectionId: delivery.connectionId,
    originPeerId: sourcePeer.id,
    originRowId: callSummaryOriginRowId(call.id),
    kind: "callSummary",
    rootObjectId: callObject.value.rootObjectId,
    parentObjectId: callObject.value.id,
  });
  const summary = visibleSummary(call);

  if (Option.isNone(summary)) return yield* removeSummaryMessage(context, object.id);

  const conversation = yield* discordConversation({
    targetPeerId: targetPeer.id,
    rootPostId: call.postId,
    repliesToId: null,
  });
  const inChannel = yield* Effect.if(Option.isNone(conversation), {
    onTrue: () => isChatConversation(call.postId),
    onFalse: () => Effect.succeed(false),
  });

  if (Option.isNone(conversation) && !inChannel) {
    return ApplyOutcome.skipped({ reason: CONNECT_PARENT_NOT_SHARED_CODE });
  }

  const ownerNames = yield* summaryOwnerNames({
    call,
    connectionId: delivery.connectionId,
    sourcePeer,
  });
  const recapUrl = yield* callRecapUrl({ connection, sourcePeerId: sourcePeer.id, call });
  const result = yield* upsertDiscordBotMessage({
    context,
    objectId: object.id,
    conversation,
    rootPostId: call.postId,
    rendering: renderDiscordSummaryCard({ summary: summary.value, ownerNames, recapUrl }),
    postable: true,
  });
  const delivered = Effect.transposeMapOption(Option.fromNullable(call.summaryAt), (summaryAt) =>
    captureCallSummaryMirrored(
      { connection, peerKind: "discord", originCallId: call.id, targetPeerId: targetPeer.id },
      summaryAt,
    ),
  ).pipe(Effect.as(ApplyOutcome.delivered()));

  return yield* DiscordBotMessageResult.$match(result, {
    Posted: () => delivered,
    Updated: () => delivered,
    Skipped: ({ reason }) => Effect.succeed(ApplyOutcome.skipped({ reason })),
  });
});
