import type {
  AdoptChatThreadOptions,
  ChatRoot,
  PlaceChatMessageOptions,
} from "#connect/chat/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { ensureChatReplica, joinBurst, lockChatPeer, openConversation } from "#connect/chat/burst";
import { ChatPlacement } from "#connect/chat/types";
import { ensureObject } from "#connect/replicas";

const ROOT_SELECT = {
  objectId: true,
  chatAnchorId: true,
  object: { select: { kind: true, rootObjectId: true, retractedAt: true } },
} as const;

interface MappedReplica {
  readonly objectId: string;
  readonly chatAnchorId: string | null;
  readonly object: {
    readonly kind: string;
    readonly rootObjectId: string | null;
    readonly retractedAt: Date | null;
  };
}

const liveRoot = (found: Option.Option<MappedReplica>, key: string) =>
  Option.map(
    Option.filter(found, ({ object }) => object.retractedAt === null && object.kind !== "message"),
    ({ objectId, chatAnchorId, object }): ChatRoot => ({
      rootObjectId: object.rootObjectId ?? objectId,
      anchorId: chatAnchorId ?? key,
    }),
  );

const messageRoot = Effect.fn("connect.chat.messageRoot")(function* (
  chatPeerId: string,
  messageId: string,
) {
  const db = yield* PrismaService;

  const found = yield* db.connectReplica.findUnique({
    where: { peerId_chatMessageId: { peerId: chatPeerId, chatMessageId: messageId } },
    select: ROOT_SELECT,
  });

  return liveRoot(Option.fromNullable(found), messageId);
});

const threadRoot = Effect.fn("connect.chat.threadRoot")(function* (
  chatPeerId: string,
  threadId: string,
) {
  const db = yield* PrismaService;

  const byMessage = yield* db.connectReplica.findUnique({
    where: { peerId_chatMessageId: { peerId: chatPeerId, chatMessageId: threadId } },
    select: ROOT_SELECT,
  });
  const found = yield* Option.match(Option.fromNullable(byMessage), {
    onSome: (row) => Effect.succeed(Option.some(row)),
    onNone: () =>
      db.connectReplica
        .findFirst({
          where: { peerId: chatPeerId, chatThreadId: threadId },
          orderBy: { createdAt: "asc" },
          select: ROOT_SELECT,
        })
        .pipe(Effect.map(Option.fromNullable)),
  });

  return liveRoot(found, threadId);
});

const replyUnder = Effect.fn("connect.chat.replyUnder")(function* (
  { connectionId, peerId, message }: PlaceChatMessageOptions,
  { rootObjectId, anchorId }: ChatRoot,
) {
  const object = yield* ensureObject({
    connectionId,
    originPeerId: peerId,
    originRowId: message.messageId,
    kind: "reply",
    rootObjectId,
    parentObjectId: rootObjectId,
  });

  yield* ensureChatReplica({
    objectId: object.id,
    peerId,
    chatMessageId: message.messageId,
    chatAnchorId: anchorId,
    chatThreadId: Option.getOrNull(message.threadId),
  });

  return ChatPlacement.Reply({ objectId: object.id, rootObjectId, anchorId, joinedBurst: false });
});

const recordedPlacement = Effect.fn("connect.chat.recordedPlacement")(function* ({
  peerId,
  message,
  provisionalTitle,
}: PlaceChatMessageOptions) {
  const db = yield* PrismaService;

  const found = yield* db.connectObject
    .findUnique({
      where: { originPeerId_originRowId: { originPeerId: peerId, originRowId: message.messageId } },
      select: {
        id: true,
        kind: true,
        rootObjectId: true,
        retractedAt: true,
        replicas: {
          where: { peerId },
          select: { chatAnchorId: true, burstState: true },
        },
      },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(found)) return Option.none<ChatPlacement>();

  const object = found.value;

  if (object.retractedAt !== null) {
    return Option.some(ChatPlacement.Unplaced({ reason: "retracted" }));
  }
  if (object.kind === "message") {
    return Option.some(ChatPlacement.Unplaced({ reason: "placed_as_message" }));
  }

  const replica = Array.head(object.replicas);
  const anchorId = Option.getOrElse(
    Option.flatMap(replica, ({ chatAnchorId }) => Option.fromNullable(chatAnchorId)),
    () => message.messageId,
  );
  const fallbackTitle = Option.match(message.opens, {
    onNone: () => provisionalTitle,
    onSome: (opening) => opening.title,
  });
  const title = Option.getOrElse(
    Option.flatMap(replica, ({ burstState }) => Option.fromNullable(burstState?.title)),
    () => fallbackTitle,
  );

  if (object.kind === "post" || object.rootObjectId === null) {
    return Option.some(
      ChatPlacement.Conversation({ objectId: object.id, anchorId, title, retitle: false }),
    );
  }

  return Option.some(
    ChatPlacement.Reply({
      objectId: object.id,
      rootObjectId: object.rootObjectId,
      anchorId,
      joinedBurst: false,
    }),
  );
});

export const placeChatMessage = Effect.fn("connect.chat.placeMessage")(function* (
  options: PlaceChatMessageOptions,
) {
  const { peerId, message, provisionalTitle } = options;

  yield* lockChatPeer(peerId);

  const recorded = yield* recordedPlacement(options);

  if (Option.isSome(recorded)) return recorded.value;
  if (Option.isSome(message.opens)) {
    return yield* openConversation(options, message.opens.value.title);
  }
  if (Option.isSome(message.threadId)) {
    const root = yield* threadRoot(peerId, message.threadId.value);

    return yield* Option.match(root, {
      onNone: () => Effect.succeed(ChatPlacement.Unplaced({ reason: "thread_unmapped" })),
      onSome: (found) => replyUnder(options, found),
    });
  }

  const referenced = yield* Effect.transposeMapOption(message.referenceId, (referenceId) =>
    messageRoot(peerId, referenceId),
  ).pipe(Effect.map(Option.flatten));

  if (Option.isSome(referenced)) return yield* replyUnder(options, referenced.value);

  const joined = yield* joinBurst(options);

  return yield* Option.match(joined, {
    onNone: () => openConversation(options, provisionalTitle),
    onSome: Effect.succeed,
  });
});

export const adoptChatThread = Effect.fn("connect.chat.adoptThread")(function* ({
  peerId,
  anchorMessageId,
  threadId,
}: AdoptChatThreadOptions) {
  const db = yield* PrismaService;

  yield* lockChatPeer(peerId);

  const { count } = yield* db.connectReplica.updateMany({
    where: { peerId, chatMessageId: anchorMessageId, chatThreadId: null },
    data: { chatThreadId: threadId },
  });

  return count > 0;
});
