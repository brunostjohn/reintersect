import type {
  ChatBotMessageResult,
  ChatResolutionConversation,
  ChatResolutionPort,
} from "#connect/chat/types";
import { PrismaService } from "@reintersect/database";
import { Effect, Match, Option } from "effect";
import { captureDecisionCardPosted } from "#connect/decisionCard";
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

  if (Option.isNone(found)) {
    return ApplyOutcome.skipped({ reason: CONNECT_PARENT_NOT_SHARED_CODE });
  }

  const conversation = found.value;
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

    yield* port.setResolvedReaction({ conversation, present: false });

    return toOutcome(reopened);
  }

  const { id, titleText, summaryText } = current.value;
  const object = yield* ensureObject({
    connectionId: delivery.connectionId,
    originPeerId: sourcePeer.id,
    originRowId,
    kind: "decision",
    rootObjectId: conversation.rootObjectId,
    parentObjectId: conversation.rootObjectId,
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
  yield* port.setResolvedReaction({ conversation, present: true });

  return outcome;
});
