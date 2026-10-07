import type { ConnectBurstStatePayload } from "@reintersect/database";
import type { PlaceChatMessageOptions } from "#connect/chat/types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Duration, Effect, Option } from "effect";
import { CHAT_BURST_WINDOW, ChatPlacement } from "#connect/chat/types";
import { ensureObject } from "#connect/replicas";
import { CONNECT_LOCAL_AUTHOR_KINDS, CONNECT_SHARED_REPLY_WHERE } from "#services/connectedCircles";

interface ChatReplicaOptions {
  readonly objectId: string;
  readonly peerId: string;
  readonly chatMessageId: string;
  readonly chatAnchorId: string;
  readonly chatThreadId: string | null;
  readonly burstState?: ConnectBurstStatePayload;
}

export const ensureChatReplica = Effect.fn("connect.chat.ensureReplica")(function* ({
  objectId,
  peerId,
  ...row
}: ChatReplicaOptions) {
  const db = yield* PrismaService;

  yield* db.connectReplica.upsert({
    where: { objectId_peerId: { objectId, peerId } },
    create: { objectId, peerId, ...row },
    update: {},
    select: { id: true },
  });
});

export const lockChatPeer = Effect.fn("connect.chat.lockPeer")(function* (peerId: string) {
  const db = yield* PrismaService;

  yield* db.$queryRaw(
    Prisma.sql`SELECT "id" FROM "TeamConnectionPeer" WHERE "id" = ${peerId} FOR NO KEY UPDATE`,
  );
});

export const hasReintersectReply = Effect.fn("connect.chat.hasReintersectReply")(function* (
  objectId: string,
  chatPeerId: string,
) {
  const db = yield* PrismaService;

  const replies = yield* db.teamMessageBoardPostComment.count({
    where: {
      ...CONNECT_SHARED_REPLY_WHERE,
      post: { connectReplica: { is: { objectId } } },
      AND: [
        {
          author: {
            kind: { notIn: [...CONNECT_LOCAL_AUTHOR_KINDS] },
            OR: [{ sourcePeerId: null }, { sourcePeerId: { not: chatPeerId } }],
          },
        },
      ],
    },
  });

  return replies > 0;
});

const openBurst = Effect.fn("connect.chat.openBurst")(function* (
  chatPeerId: string,
  createdAt: Date,
) {
  const db = yield* PrismaService;

  const latest = yield* db.connectReplica.findFirst({
    where: {
      peerId: chatPeerId,
      object: { originPeerId: chatPeerId, kind: "post", retractedAt: null },
    },
    orderBy: { chatMessageId: "desc" },
    select: { id: true, objectId: true, burstState: true },
  });
  const candidate = Option.flatMap(Option.fromNullable(latest), ({ burstState, ...row }) =>
    Option.map(
      Option.filter(
        Option.fromNullable(burstState),
        ({ openUntil }) => Date.parse(openUntil) > createdAt.getTime(),
      ),
      (state) => ({ ...row, state }),
    ),
  );

  if (Option.isNone(candidate)) return candidate;

  const closed = yield* hasReintersectReply(candidate.value.objectId, chatPeerId);

  return Option.filter(candidate, () => !closed);
});

export const joinBurst = Effect.fn("connect.chat.joinBurst")(function* ({
  connectionId,
  peerId,
  message,
}: PlaceChatMessageOptions) {
  const db = yield* PrismaService;

  const burst = yield* openBurst(peerId, message.createdAt);

  if (Option.isNone(burst)) return Option.none<ChatPlacement>();

  const { id, objectId, state } = burst.value;
  const object = yield* ensureObject({
    connectionId,
    originPeerId: peerId,
    originRowId: message.messageId,
    kind: "reply",
    rootObjectId: objectId,
    parentObjectId: objectId,
  });

  yield* ensureChatReplica({
    objectId: object.id,
    peerId,
    chatMessageId: message.messageId,
    chatAnchorId: state.anchorId,
    chatThreadId: null,
  });
  yield* db.connectReplica.update({
    where: { id },
    data: {
      burstState: { ...state, memberIds: Array.append(state.memberIds, message.messageId) },
    },
  });

  return Option.some(
    ChatPlacement.Reply({
      objectId: object.id,
      rootObjectId: objectId,
      anchorId: state.anchorId,
      joinedBurst: true,
    }),
  );
});

export const openConversation = Effect.fn("connect.chat.openConversation")(function* (
  { connectionId, peerId, message }: PlaceChatMessageOptions,
  title: string,
) {
  const { messageId, createdAt, opens } = message;
  const object = yield* ensureObject({
    connectionId,
    originPeerId: peerId,
    originRowId: messageId,
    kind: "post",
    rootObjectId: null,
    parentObjectId: null,
  });
  const burstWindow = Option.match(opens, {
    onNone: () => CHAT_BURST_WINDOW,
    onSome: () => Duration.zero,
  });
  const titled = Option.match(opens, { onNone: () => ({}), onSome: () => ({ titled: true }) });

  yield* ensureChatReplica({
    objectId: object.id,
    peerId,
    chatMessageId: messageId,
    chatAnchorId: messageId,
    chatThreadId: Option.getOrNull(Option.map(opens, ({ threadId }) => threadId)),
    burstState: {
      anchorId: messageId,
      memberIds: [messageId],
      openUntil: new Date(createdAt.getTime() + Duration.toMillis(burstWindow)).toISOString(),
      title,
      acknowledged: false,
      ...titled,
    },
  });

  return ChatPlacement.Conversation({
    objectId: object.id,
    anchorId: messageId,
    title,
    retitle: Option.isNone(opens),
  });
});
