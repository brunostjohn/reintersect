import type {
  ChatBotMessageResult,
  ChatConversationAnchor,
  ChatResolutionConversation,
  ChatResolutionPort,
  ChatResolutionRetraction,
} from "#connect/chat/types";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Match, Option } from "effect";
import { captureDecisionCardPosted } from "#connect/decisionCard";
import { isChatConversation } from "#connect/messages/conversations";
import { conversationAnchor } from "#connect/messages/location";
import { ensureObject, findObject } from "#connect/replicas";
import { conversationViewUrl } from "#connect/slack/render";
import { ApplyOutcome, CONNECT_PARENT_NOT_SHARED_CODE } from "#connect/types";

const resolutionOriginRowId = (postId: string) => `${postId}:resolution`;

const toOutcome = (result: ChatBotMessageResult) =>
  Match.value(result).pipe(
    Match.tagsExhaustive({
      Posted: () => ApplyOutcome.delivered(),
      Updated: () => ApplyOutcome.delivered(),
      Skipped: ({ reason }) => ApplyOutcome.skipped({ reason }),
    }),
  );

const loadCurrentDecision = Effect.fn("connect.chat.loadCurrentDecision")(function* (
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

export const applyChatResolution = Effect.fn("connect.chat.applyResolution")(function* <
  Conversation extends ChatResolutionConversation,
  Rendering,
  FindE,
  FindR,
  PostE,
  PostR,
  ReactE,
  ReactR,
>(port: ChatResolutionPort<Conversation, Rendering, FindE, FindR, PostE, PostR, ReactE, ReactR>) {
  const { delivery, sourcePeer, targetPeer, connection } = port.context;
  const postId = delivery.sourceRootId;
  const originRowId = resolutionOriginRowId(postId);
  const decision = yield* loadCurrentDecision(postId);

  if (Option.isNone(decision)) return ApplyOutcome.skipped({ reason: "source_missing" });
  if (Option.exists(decision.value, ({ crossable }) => !crossable)) {
    return ApplyOutcome.skipped({ reason: "not_crossable" });
  }

  const found = yield* port.conversation({
    targetPeerId: targetPeer.id,
    rootPostId: postId,
    repliesToId: null,
  });

  const fromChat = yield* Effect.if(Option.isNone(found), {
    onTrue: () => isChatConversation(postId),
    onFalse: () => Effect.succeed(false),
  });

  if (Option.isNone(found) && !fromChat) {
    return ApplyOutcome.skipped({ reason: CONNECT_PARENT_NOT_SHARED_CODE });
  }

  const anchored = yield* Effect.if(fromChat, {
    onTrue: () => conversationAnchor({ postId, chatPeerId: targetPeer.id }),
    onFalse: () => Effect.succeedNone,
  });
  const conversation = Option.orElse(found, () => Option.map(anchored, port.anchorOnMessage));
  const rootObjectId = Option.getOrNull(Option.map(conversation, (anchor) => anchor.rootObjectId));
  const current = decision.value;
  const viewUrl = yield* conversationViewUrl({
    connection,
    sourcePeerId: sourcePeer.id,
    rootPostId: postId,
  });

  if (Option.isNone(current)) {
    const object = yield* findObject({ originPeerId: sourcePeer.id, originRowId });

    if (Option.isNone(object)) return ApplyOutcome.skipped({ reason: "not_mirrored" });

    const reopened = yield* port.upsert({
      objectId: object.value.id,
      conversation,
      rendering: port.renderReopened(viewUrl),
      postable: false,
    });

    yield* Effect.transposeMapOption(conversation, (anchor) =>
      port.setResolvedReaction({ conversation: anchor, present: false }),
    );

    return toOutcome(reopened);
  }

  const { id, titleText, summaryText } = current.value;
  const object = yield* ensureObject({
    connectionId: delivery.connectionId,
    originPeerId: sourcePeer.id,
    originRowId,
    kind: "decision",
    rootObjectId,
    parentObjectId: rootObjectId,
  });
  const resolved = yield* port.upsert({
    objectId: object.id,
    conversation,
    rendering: port.renderResolved({
      title: titleText,
      summary: summaryText,
      viewUrl: `${viewUrl}#decision`,
    }),
    postable: true,
  });
  const outcome = toOutcome(resolved);

  yield* captureDecisionCardPosted({
    connection,
    peerKind: port.provider,
    decisionId: id,
    targetPeerId: targetPeer.id,
  }).pipe(Effect.when(() => outcome._tag === "delivered"));
  yield* Effect.transposeMapOption(conversation, (anchor) =>
    port.setResolvedReaction({ conversation: anchor, present: true }),
  );

  return outcome;
});

const RESOLUTION_COPY_SELECT = {
  id: true,
  objectId: true,
  chatMessageId: true,
  chatThreadId: true,
  chatAnchorId: true,
} as const;

export const retractChatResolution = Effect.fn("connect.chat.retractResolution")(function* <
  Conversation,
  RemoveE,
  RemoveR,
  ReactE,
  ReactR,
>(retraction: ChatResolutionRetraction<Conversation, RemoveE, RemoveR, ReactE, ReactR>) {
  const db = yield* PrismaService;

  const { delivery, sourcePeer, targetPeer } = retraction.context;
  const object = yield* Effect.if(delivery.objectKind === "post", {
    onTrue: () =>
      findObject({
        originPeerId: sourcePeer.id,
        originRowId: resolutionOriginRowId(delivery.sourceRowId),
      }),
    onFalse: () => Effect.succeedNone,
  });

  if (Option.isNone(object)) return ApplyOutcome.skipped({ reason: "not_mirrored" });

  const { id, rootObjectId } = object.value;
  const now = new Date(yield* Clock.currentTimeMillis);

  yield* db.connectObject.updateMany({
    where: { id, retractedAt: null },
    data: { retractedAt: now },
  });

  const copies = yield* db.connectReplica.findMany({
    where: {
      peerId: targetPeer.id,
      state: "live",
      chatMessageId: { not: null },
      objectId: { in: [id, ...Option.toArray(Option.fromNullable(rootObjectId))] },
    },
    select: RESOLUTION_COPY_SELECT,
  });
  const copyOf = (objectId: string) =>
    Option.flatMap(
      Array.findFirst(copies, (copy) => copy.objectId === objectId),
      ({ chatMessageId, chatThreadId, chatAnchorId, ...copy }) =>
        Option.map(Option.fromNullable(chatMessageId), (messageId) => ({
          replicaId: copy.id,
          anchor: {
            objectId,
            location: { chatMessageId: messageId, chatThreadId, chatAnchorId },
          } satisfies ChatConversationAnchor,
        })),
    );
  const card = copyOf(id);
  const anchor = Option.flatMap(Option.fromNullable(rootObjectId), copyOf);

  yield* Effect.transposeMapOption(card, ({ replicaId, anchor: { location } }) =>
    retraction.remove(location).pipe(
      Effect.zipRight(
        db.connectReplica.update({
          where: { id: replicaId },
          data: { state: "retracted" },
          select: { id: true },
        }),
      ),
    ),
  );
  yield* Effect.transposeMapOption(anchor, (found) =>
    retraction.setResolvedReaction({
      conversation: retraction.anchorOnMessage(found.anchor),
      present: false,
    }),
  );

  return Option.isSome(card)
    ? ApplyOutcome.delivered()
    : ApplyOutcome.skipped({ reason: "already_removed" });
});
