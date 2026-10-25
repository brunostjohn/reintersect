import type { ChatConversationAnchor } from "#connect/chat/types";
import type { ChatMessageAnchorOptions, ChatMessageLocation } from "#connect/messages/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { ChatMessageAnchor } from "#connect/messages/types";
import { CONNECT_PARENT_PENDING_CODE, ConnectApplyRetryableError } from "#connect/types";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

const THREADED_FILINGS: ReadonlyArray<string> = ["explicit", "corrected"];

const LOCATION_SELECT = {
  chatMessageId: true,
  chatThreadId: true,
  chatAnchorId: true,
} as const;

interface LocationRow {
  readonly chatMessageId: string | null;
  readonly chatThreadId: string | null;
  readonly chatAnchorId: string | null;
}

const toLocation = ({ chatMessageId, chatThreadId, chatAnchorId }: LocationRow) =>
  Option.map(
    Option.fromNullable(chatMessageId),
    (messageId): ChatMessageLocation => ({ chatMessageId: messageId, chatThreadId, chatAnchorId }),
  );

interface PeerLocationOptions {
  readonly commentId: string;
  readonly chatPeerId: string;
}

const peerLocation = Effect.fn("connect.messages.peerLocation")(function* ({
  commentId,
  chatPeerId,
}: PeerLocationOptions) {
  const db = yield* PrismaService;

  const replica = yield* db.connectReplica.findFirst({
    where: { peerId: chatPeerId, state: "live", object: { replicas: { some: { commentId } } } },
    select: LOCATION_SELECT,
  });

  if (replica === null) return Option.none<ChatMessageLocation>();

  const location = toLocation(replica);

  if (Option.isSome(location)) return location;

  const posting = yield* db.connectDelivery.count({
    where: { targetPeerId: chatPeerId, sourceRowId: commentId, op: "insert", state: "pending" },
  });

  if (posting > 0) {
    return yield* new ConnectApplyRetryableError({ code: CONNECT_PARENT_PENDING_CODE });
  }

  return location;
});

interface EarliestMirroredOptions {
  readonly postId: string;
  readonly chatPeerId: string;
  readonly exceptMessageId: Option.Option<string>;
}

const earliestMirroredMessage = Effect.fn("connect.messages.earliestMirrored")(function* ({
  postId,
  chatPeerId,
  exceptMessageId,
}: EarliestMirroredOptions) {
  const db = yield* PrismaService;

  const mirrored = { peerId: chatPeerId, state: "live", chatMessageId: { not: null } } as const;
  const earliest = yield* db.teamMessageBoardPostComment.findFirst({
    where: {
      ...PUBLISHED_COMMENT,
      postId,
      ...Option.match(exceptMessageId, {
        onNone: () => ({}),
        onSome: (messageId) => ({ id: { not: messageId } }),
      }),
      connectReplica: { is: { object: { replicas: { some: mirrored } } } },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      connectReplica: {
        select: {
          object: {
            select: {
              replicas: { where: mirrored, select: { ...LOCATION_SELECT, objectId: true } },
            },
          },
        },
      },
    },
  });

  return Option.flatMap(Option.fromNullable(earliest?.connectReplica), ({ object }) =>
    Array.head(object.replicas),
  );
});

interface ConversationLocationOptions {
  readonly postId: string;
  readonly chatPeerId: string;
  readonly messageId: string;
}

const conversationLocation = Effect.fn("connect.messages.conversationLocation")(function* ({
  postId,
  chatPeerId,
  messageId,
}: ConversationLocationOptions) {
  const db = yield* PrismaService;

  const mirrored = { peerId: chatPeerId, state: "live", chatMessageId: { not: null } } as const;
  const conversation = yield* db.connectReplica.findFirst({
    where: { ...mirrored, object: { replicas: { some: { postId } } } },
    select: LOCATION_SELECT,
  });

  if (conversation !== null) return toLocation(conversation);

  const earliest = yield* earliestMirroredMessage({
    postId,
    chatPeerId,
    exceptMessageId: Option.some(messageId),
  });

  return Option.flatMap(earliest, toLocation);
});

export interface ConversationAnchorOptions {
  readonly postId: string;
  readonly chatPeerId: string;
}

export const conversationAnchor = Effect.fn("connect.messages.conversationAnchor")(function* ({
  postId,
  chatPeerId,
}: ConversationAnchorOptions) {
  const earliest = yield* earliestMirroredMessage({
    postId,
    chatPeerId,
    exceptMessageId: Option.none(),
  });

  return Option.flatMap(earliest, (replica) =>
    Option.map(
      toLocation(replica),
      (location): ChatConversationAnchor => ({ objectId: replica.objectId, location }),
    ),
  );
});

export interface ResolvedAnchorOptions {
  readonly itemObjectId: string;
  readonly chatPeerId: string;
}

export const anchorsResolvedConversation = Effect.fn(
  "connect.messages.anchorsResolvedConversation",
)(function* ({ itemObjectId, chatPeerId }: ResolvedAnchorOptions) {
  const db = yield* PrismaService;

  const resolved = yield* db.connectReplica.count({
    where: {
      objectId: itemObjectId,
      state: "live",
      peer: { role: "host" },
      comment: {
        is: { post: { is: { fromChat: true, currentDecision: { is: { crossable: true } } } } },
      },
    },
  });

  if (resolved === 0) return false;

  const cards = yield* db.connectObject.count({
    where: {
      kind: "decision",
      rootObjectId: itemObjectId,
      retractedAt: null,
      replicas: { some: { peerId: chatPeerId, state: "live", chatMessageId: { not: null } } },
    },
  });

  return cards > 0;
});

export const chatMessageAnchor = Effect.fn("connect.messages.anchor")(function* ({
  chatPeerId,
  message,
}: ChatMessageAnchorOptions) {
  const replyTo = yield* Effect.transposeMapOption(message.replyTo, ({ messageId }) =>
    peerLocation({ commentId: messageId, chatPeerId }),
  ).pipe(Effect.map(Option.flatten));

  if (Option.isSome(replyTo)) return ChatMessageAnchor.ReplyTo({ location: replyTo.value });

  const threadedPostId = Option.filter(Option.fromNullable(message.postId), () =>
    Array.contains(THREADED_FILINGS, message.filing),
  );
  const conversation = yield* Effect.transposeMapOption(threadedPostId, (postId) =>
    conversationLocation({ postId, chatPeerId, messageId: message.outgoing.originRowId }).pipe(
      Effect.map(Option.map((location) => ChatMessageAnchor.Conversation({ postId, location }))),
    ),
  ).pipe(Effect.map(Option.flatten));

  return Option.getOrElse(conversation, () => ChatMessageAnchor.TopLevel());
});
