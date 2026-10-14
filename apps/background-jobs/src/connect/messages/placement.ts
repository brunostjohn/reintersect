import type { PlaceInboundMessageOptions } from "#connect/messages/types";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { ensureChatReplica, lockChatPeer } from "#connect/chat/burst";
import { InboundMessagePlacement } from "#connect/messages/types";
import { ensureObject } from "#connect/replicas";

const MAPPED_SELECT = {
  objectId: true,
  chatMessageId: true,
  object: { select: { retractedAt: true } },
} as const;

interface MappedMessage {
  readonly objectId: string;
  readonly chatMessageId: string | null;
  readonly object: { readonly retractedAt: Date | null };
}

const live = (found: MappedMessage | null) =>
  Option.filter(Option.fromNullable(found), ({ object }) => object.retractedAt === null);

const mappedMessage = Effect.fn("connect.messages.mappedMessage")(function* (
  peerId: string,
  messageId: string,
) {
  const db = yield* PrismaService;

  const found = yield* db.connectReplica.findUnique({
    where: { peerId_chatMessageId: { peerId, chatMessageId: messageId } },
    select: MAPPED_SELECT,
  });

  return live(found);
});

const threadRoot = Effect.fn("connect.messages.threadRoot")(function* (
  peerId: string,
  threadId: string,
) {
  const db = yield* PrismaService;

  const byMessage = yield* mappedMessage(peerId, threadId);

  if (Option.isSome(byMessage)) return byMessage;

  const opened = yield* db.connectReplica.findFirst({
    where: { peerId, chatThreadId: threadId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: MAPPED_SELECT,
  });

  return live(opened);
});

const blockedReplay = Effect.fn("connect.messages.blockedReplay")(function* ({
  peerId,
  message,
}: PlaceInboundMessageOptions) {
  const db = yield* PrismaService;

  const object = yield* db.connectObject.findUnique({
    where: { originPeerId_originRowId: { originPeerId: peerId, originRowId: message.messageId } },
    select: { kind: true, retractedAt: true },
  });

  return Option.flatMap(Option.fromNullable(object), ({ kind, retractedAt }) =>
    Option.orElse(
      Option.liftPredicate("retracted", () => retractedAt !== null),
      () => Option.liftPredicate(`placed_as_${kind}`, () => kind !== "message"),
    ),
  );
});

export const placeInboundMessage = Effect.fn("connect.messages.place")(function* (
  options: PlaceInboundMessageOptions,
) {
  const { connectionId, peerId, message } = options;

  yield* lockChatPeer(peerId);

  const blocked = yield* blockedReplay(options);

  if (Option.isSome(blocked)) return InboundMessagePlacement.Unplaced({ reason: blocked.value });

  const root = yield* Effect.transposeMapOption(message.threadId, (threadId) =>
    threadRoot(peerId, threadId),
  ).pipe(Effect.map(Option.flatten));
  const reference = yield* Effect.transposeMapOption(message.referenceId, (referenceId) =>
    mappedMessage(peerId, referenceId),
  ).pipe(Effect.map(Option.flatten));
  const object = yield* ensureObject({
    connectionId,
    originPeerId: peerId,
    originRowId: message.messageId,
    kind: "message",
    rootObjectId: null,
    parentObjectId: null,
  });
  const rootMessageId = Option.flatMap(root, ({ chatMessageId }) =>
    Option.fromNullable(chatMessageId),
  );

  yield* ensureChatReplica({
    objectId: object.id,
    peerId,
    chatMessageId: message.messageId,
    chatAnchorId: Option.getOrElse(
      Option.orElse(rootMessageId, () => message.threadId),
      () => message.messageId,
    ),
    chatThreadId: Option.getOrNull(Option.orElse(message.threadId, () => message.opensThreadId)),
  });

  return InboundMessagePlacement.Placed({
    objectId: object.id,
    threadRootObjectId: Option.map(root, ({ objectId }) => objectId),
    referenceObjectId: Option.map(reference, ({ objectId }) => objectId),
  });
});
