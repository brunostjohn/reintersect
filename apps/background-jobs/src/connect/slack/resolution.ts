import type { SlackApiError, SlackTokenInvalidError } from "@reintersect/effect/errors";
import type { SlackDeliveryContext, SlackThread } from "#connect/slack/types";
import { PrismaService } from "@reintersect/database";
import { Slack } from "@reintersect/effect/services";
import { Effect, HashSet, Option } from "effect";
import { captureDecisionCardPosted } from "#connect/decisionCard";
import { wantedBotReactions } from "#connect/reactions/slack";
import { ensureObject, findObject } from "#connect/replicas";
import { BotMessageResult, upsertBotMessage } from "#connect/slack/botMessage";
import { conversationViewUrl } from "#connect/slack/render";
import { renderReopenedMessage, renderResolvedMessage } from "#connect/slack/resolutionMessage";
import { slackThread } from "#connect/slack/threads";
import { SLACK_RESOLVED_REACTION } from "#connect/slack/types";
import { ApplyOutcome, CONNECT_PARENT_NOT_SHARED_CODE } from "#connect/types";

interface ResolutionTarget {
  readonly context: SlackDeliveryContext;
  readonly thread: SlackThread;
  readonly viewUrl: string;
}

interface CurrentDecision {
  readonly id: string;
  readonly titleText: string;
  readonly summaryText: string;
}

interface ResolvedReactionOptions {
  readonly context: SlackDeliveryContext;
  readonly anchorTs: string;
  readonly present: boolean;
}

const resolutionOriginRowId = (postId: string) => `${postId}:resolution`;

const toOutcome = (result: BotMessageResult) =>
  BotMessageResult.$match(result, {
    Posted: () => ApplyOutcome.delivered(),
    Updated: () => ApplyOutcome.delivered(),
    Skipped: ({ reason }) => ApplyOutcome.skipped({ reason }),
  });

const setResolvedReaction = Effect.fn("connect.slack.setResolvedReaction")(function* ({
  context,
  anchorTs,
  present,
}: ResolvedReactionOptions) {
  const slack = yield* Slack;

  const logFailure = (error: SlackApiError | SlackTokenInvalidError) =>
    Effect.logWarning("Failed to update the resolved reaction in Slack", {
      error: error._tag,
      connectionId: context.connection.id,
    });
  const reaction = {
    token: context.token,
    channelId: context.channelId,
    ts: anchorTs,
    name: SLACK_RESOLVED_REACTION,
  };

  yield* Effect.if(present, {
    onTrue: () => slack.reactionsAdd(reaction),
    onFalse: () => slack.reactionsRemove(reaction),
  }).pipe(Effect.catchTags({ SlackApiError: logFailure, SlackTokenInvalidError: logFailure }));
});

const loadCurrentDecision = Effect.fn("connect.slack.loadCurrentDecision")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.findUnique({
    where: { id: postId },
    select: {
      currentDecision: {
        select: { id: true, titleText: true, summaryText: true, crossable: true },
      },
    },
  });

  return Option.map(Option.fromNullable(post), ({ currentDecision }) =>
    Option.fromNullable(currentDecision),
  );
});

const resolve = Effect.fn("connect.slack.resolve")(function* (
  { context, thread, viewUrl }: ResolutionTarget,
  decision: CurrentDecision,
) {
  const { delivery, sourcePeer, targetPeer, connection } = context;
  const object = yield* ensureObject({
    connectionId: delivery.connectionId,
    originPeerId: sourcePeer.id,
    originRowId: resolutionOriginRowId(delivery.sourceRootId),
    kind: "decision",
    rootObjectId: thread.rootObjectId,
    parentObjectId: thread.rootObjectId,
  });
  const result = yield* upsertBotMessage({
    context,
    objectId: object.id,
    threadTs: thread.anchorTs,
    rendering: renderResolvedMessage({
      title: decision.titleText,
      summary: decision.summaryText,
      viewUrl: `${viewUrl}#decision`,
    }),
    postable: true,
  });
  const outcome = toOutcome(result);

  yield* captureDecisionCardPosted({
    connection,
    peerKind: "slack",
    decisionId: decision.id,
    targetPeerId: targetPeer.id,
  }).pipe(Effect.when(() => outcome._tag === "delivered"));
  yield* setResolvedReaction({ context, anchorTs: thread.anchorTs, present: true });

  return outcome;
});

const reopen = Effect.fn("connect.slack.reopen")(function* ({
  context,
  thread,
  viewUrl,
}: ResolutionTarget) {
  const { delivery, sourcePeer, targetPeer } = context;
  const object = yield* findObject({
    originPeerId: sourcePeer.id,
    originRowId: resolutionOriginRowId(delivery.sourceRootId),
  });

  if (Option.isNone(object)) return ApplyOutcome.skipped({ reason: "not_mirrored" });

  const result = yield* upsertBotMessage({
    context,
    objectId: object.value.id,
    threadTs: thread.anchorTs,
    rendering: renderReopenedMessage(viewUrl),
    postable: false,
  });
  const wanted = yield* wantedBotReactions({
    itemObjectId: thread.rootObjectId,
    slackPeerId: targetPeer.id,
  });

  yield* setResolvedReaction({ context, anchorTs: thread.anchorTs, present: false }).pipe(
    Effect.unless(() => HashSet.has(wanted, SLACK_RESOLVED_REACTION)),
  );

  return toOutcome(result);
});

export const applyResolutionToSlack = Effect.fn("connect.slack.applyResolution")(function* (
  context: SlackDeliveryContext,
) {
  const { delivery, sourcePeer, targetPeer, connection } = context;
  const postId = delivery.sourceRootId;
  const decision = yield* loadCurrentDecision(postId);

  if (Option.isNone(decision)) return ApplyOutcome.skipped({ reason: "source_missing" });
  if (Option.exists(decision.value, ({ crossable }) => !crossable)) {
    return ApplyOutcome.skipped({ reason: "not_crossable" });
  }

  const thread = yield* slackThread({
    targetPeerId: targetPeer.id,
    rootPostId: postId,
    repliesToId: null,
  });

  if (Option.isNone(thread)) {
    return ApplyOutcome.skipped({ reason: CONNECT_PARENT_NOT_SHARED_CODE });
  }

  const viewUrl = yield* conversationViewUrl({
    connection,
    sourcePeerId: sourcePeer.id,
    rootPostId: postId,
  });
  const target = { context, thread: thread.value, viewUrl };

  return yield* Option.match(decision.value, {
    onNone: () => reopen(target),
    onSome: (current) => resolve(target, current),
  });
});
