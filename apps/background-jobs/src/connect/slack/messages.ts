import type { ChatMessageLocation, OutgoingChatMessage } from "#connect/messages/types";
import type { SlackDeliveryContext } from "#connect/slack/types";
import { PrismaService } from "@reintersect/database";
import { Slack } from "@reintersect/effect/services";
import { actorIdentity } from "@reintersect/effect/utils";
import { Effect, Either, Option } from "effect";
import { chatMessageAnchor } from "#connect/messages/location";
import { loadOutgoingMessage } from "#connect/messages/outgoing";
import { ChatMessageAnchor } from "#connect/messages/types";
import { MessageUpdatePlan, planMessageUpdate } from "#connect/messages/updates";
import { chatReplica } from "#connect/replicas";
import { isMessageGone } from "#connect/slack/botMessage";
import { postToSlack, settleExistingSlackMirror } from "#connect/slack/insert";
import { withReplyingTo } from "#connect/slack/render";
import { SLACK_TOP_LEVEL } from "#connect/slack/threads";
import { updateOnSlack } from "#connect/slack/update";
import { ApplyOutcome, CONNECT_INSERT_DEAD_CODE } from "#connect/types";

const threadRoot = ({ chatAnchorId, chatMessageId }: ChatMessageLocation) =>
  chatAnchorId ?? chatMessageId;

const slackThreadTs = (anchor: ChatMessageAnchor) =>
  ChatMessageAnchor.$match(anchor, {
    TopLevel: () => Option.none<string>(),
    ReplyTo: ({ location }) => Option.some(threadRoot(location)),
    Conversation: ({ location }) => Option.some(threadRoot(location)),
  });

const repliesInsideThread = (anchor: ChatMessageAnchor) =>
  ChatMessageAnchor.$is("ReplyTo")(anchor) &&
  threadRoot(anchor.location) !== anchor.location.chatMessageId;

const slackOutgoing = (message: OutgoingChatMessage, anchor: ChatMessageAnchor) => ({
  ...message.outgoing,
  content: withReplyingTo(
    message.outgoing.content,
    Option.filter(
      Option.map(message.replyTo, ({ author }) => actorIdentity(author).name),
      () => repliesInsideThread(anchor),
    ),
  ),
});

const insertMessageToSlack = Effect.fn("connect.slack.insertMessage")(function* (
  context: SlackDeliveryContext,
  message: OutgoingChatMessage,
) {
  const settled = yield* settleExistingSlackMirror(context, message.outgoing);

  if (Option.isSome(settled)) return settled.value;

  const anchor = yield* chatMessageAnchor({ chatPeerId: context.targetPeer.id, message });

  return yield* postToSlack(context, slackOutgoing(message, anchor), {
    ...SLACK_TOP_LEVEL,
    threadTs: slackThreadTs(anchor),
  });
});

interface MoveOnSlackOptions {
  readonly context: SlackDeliveryContext;
  readonly message: OutgoingChatMessage;
  readonly threadRootId: string;
}

const moveOnSlack = Effect.fn("connect.slack.moveMessage")(function* ({
  context,
  message,
  threadRootId,
}: MoveOnSlackOptions) {
  const db = yield* PrismaService;
  const slack = yield* Slack;

  const anchor = yield* chatMessageAnchor({ chatPeerId: context.targetPeer.id, message });
  const desired = slackThreadTs(anchor);

  if (!Option.exists(desired, (ts) => ts !== threadRootId)) {
    return yield* updateOnSlack(context, slackOutgoing(message, anchor));
  }

  const replica = yield* chatReplica({
    sourcePeerId: context.sourcePeer.id,
    targetPeerId: context.targetPeer.id,
    originRowId: message.outgoing.originRowId,
  });
  const posted = Option.flatMap(replica, ({ id, chatMessageId }) =>
    Option.map(Option.fromNullable(chatMessageId), (ts) => ({ id, ts })),
  );

  yield* Effect.transposeMapOption(posted, ({ id, ts }) =>
    slack.deleteMessage({ token: context.token, channelId: context.channelId, ts }).pipe(
      Effect.catchIf(isMessageGone, () => Effect.void),
      Effect.zipRight(
        db.connectReplica.update({
          where: { id },
          data: { chatMessageId: null, chatAnchorId: null, contentHash: null },
          select: { id: true },
        }),
      ),
    ),
  );

  return yield* insertMessageToSlack(context, message);
});

const updateMessageOnSlack = Effect.fn("connect.slack.updateMessage")(function* (
  context: SlackDeliveryContext,
  message: OutgoingChatMessage,
) {
  const plan = yield* planMessageUpdate({
    sourcePeerId: context.sourcePeer.id,
    targetPeerId: context.targetPeer.id,
    message,
  });

  return yield* MessageUpdatePlan.$match(plan, {
    NotMirrored: () => Effect.succeed(ApplyOutcome.skipped({ reason: "not_mirrored" })),
    InsertDead: () => Effect.succeed(ApplyOutcome.skipped({ reason: CONNECT_INSERT_DEAD_CODE })),
    Repost: () => insertMessageToSlack(context, message),
    Edit: () =>
      Effect.flatMap(chatMessageAnchor({ chatPeerId: context.targetPeer.id, message }), (anchor) =>
        updateOnSlack(context, slackOutgoing(message, anchor)),
      ),
    Refiled: ({ threadRootId }) => moveOnSlack({ context, message, threadRootId }),
  });
});

export const applyMessageToSlack = Effect.fn("connect.slack.applyMessage")(function* (
  context: SlackDeliveryContext,
) {
  const loaded = yield* loadOutgoingMessage(context);

  return yield* Either.match(loaded, {
    onLeft: (reason) => Effect.succeed(ApplyOutcome.skipped({ reason })),
    onRight: (message) =>
      Effect.if(context.delivery.op === "update", {
        onTrue: () => updateMessageOnSlack(context, message),
        onFalse: () => insertMessageToSlack(context, message),
      }),
  });
});
