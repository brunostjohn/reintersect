import type { OutgoingChatMessage } from "#connect/messages/types";
import { PrismaService } from "@reintersect/database";
import { Data, Effect, Option } from "effect";
import { chatReplica } from "#connect/replicas";

export type MessageUpdatePlan = Data.TaggedEnum<{
  NotMirrored: Record<never, never>;
  InsertDead: Record<never, never>;
  Repost: Record<never, never>;
  Edit: Record<never, never>;
  Refiled: { readonly threadRootId: string };
}>;

export const MessageUpdatePlan = Data.taggedEnum<MessageUpdatePlan>();

interface RootInConversationOptions {
  readonly chatPeerId: string;
  readonly rootMessageId: string;
  readonly postId: string;
}

const rootInConversation = Effect.fn("connect.messages.rootInConversation")(function* ({
  chatPeerId,
  rootMessageId,
  postId,
}: RootInConversationOptions) {
  const db = yield* PrismaService;

  const root = yield* db.connectReplica.findUnique({
    where: { peerId_chatMessageId: { peerId: chatPeerId, chatMessageId: rootMessageId } },
    select: {
      object: {
        select: {
          replicas: {
            where: { OR: [{ postId }, { comment: { is: { postId } } }] },
            select: { id: true },
          },
        },
      },
    },
  });

  return Option.exists(Option.fromNullable(root), ({ object }) => object.replicas.length > 0);
});

export interface PlanMessageUpdateOptions {
  readonly sourcePeerId: string;
  readonly targetPeerId: string;
  readonly message: OutgoingChatMessage;
}

export const planMessageUpdate = Effect.fn("connect.messages.planUpdate")(function* ({
  sourcePeerId,
  targetPeerId,
  message,
}: PlanMessageUpdateOptions) {
  const db = yield* PrismaService;

  const { originRowId } = message.outgoing;
  const replica = yield* chatReplica({ sourcePeerId, targetPeerId, originRowId });
  const live = Option.filter(replica, ({ state }) => state === "live");

  if (Option.isNone(live)) return MessageUpdatePlan.NotMirrored();

  const { chatMessageId, chatAnchorId } = live.value;

  if (chatMessageId === null) {
    const deadInserts = yield* db.connectDelivery.count({
      where: {
        sourcePeerId,
        targetPeerId,
        sourceRowId: originRowId,
        objectKind: "message",
        op: "insert",
        state: "dead",
      },
    });

    return deadInserts > 0 ? MessageUpdatePlan.InsertDead() : MessageUpdatePlan.Repost();
  }

  const threadRoot = Option.filter(Option.fromNullable(chatAnchorId), (id) => id !== chatMessageId);
  const refiled = Option.all({
    threadRootId: threadRoot,
    postId: Option.filter(
      Option.fromNullable(message.postId),
      () => message.filing === "corrected",
    ),
  });

  if (Option.isNone(refiled)) return MessageUpdatePlan.Edit();

  const stays = yield* rootInConversation({
    chatPeerId: targetPeerId,
    rootMessageId: refiled.value.threadRootId,
    postId: refiled.value.postId,
  });

  return stays
    ? MessageUpdatePlan.Edit()
    : MessageUpdatePlan.Refiled({ threadRootId: refiled.value.threadRootId });
});
