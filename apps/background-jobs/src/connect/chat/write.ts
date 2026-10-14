import type { ConnectReplica } from "@reintersect/database/generatedClient";
import type { JSONContent } from "@tiptap/core";
import type {
  ChatApplyResult,
  ChatConvertedInbound,
  ChatPlacement,
  ChatStagedAttachment,
} from "#connect/chat/types";
import type { ApplyContext } from "#connect/reintersect/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Match, Option } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { conversationTitle, messageDocument } from "#connect/chat/content";
import { attachStaged } from "#connect/chat/files";
import { type InboundLines, keptOnEdit } from "#connect/chat/standInInbound";
import { ChatBurstFollowUp } from "#connect/chat/types";
import { delivered, mirrorEventId, skipped, targetCircle } from "#connect/reintersect/mirror";
import { MirrorFollowUp } from "#connect/reintersect/types";
import { ensureReplica, findObject, findReplica, mirroredRow } from "#connect/replicas";
import { CONNECT_PARENT_NOT_SHARED_CODE } from "#connect/types";

export interface WriteInboundOptions {
  readonly context: ApplyContext;
  readonly placement: ChatPlacement;
  readonly createdAt: Date;
  readonly authorActorId: string;
  readonly converted: ChatConvertedInbound;
  readonly staged: ReadonlyArray<ChatStagedAttachment>;
  readonly standIn: JSONContent;
}

export const withoutBurst = (mirror: ChatApplyResult["mirror"]): ChatApplyResult => ({
  mirror,
  burst: Option.none(),
});

const isHostTarget = ({ connection, targetPeer }: ApplyContext) =>
  connection.hostPeerId === targetPeer.id;

const livePostId = ({ state, postId }: Pick<ConnectReplica, "state" | "postId">) =>
  Option.filter(Option.fromNullable(postId), () => state === "live");

const stagedNodes = (staged: ReadonlyArray<ChatStagedAttachment>) =>
  Array.map(staged, ({ node }) => node);

interface ConversationPlacement {
  readonly objectId: string;
  readonly anchorId: string;
  readonly title: string;
  readonly retitle: boolean;
}

const writeConversation = Effect.fn("connect.chat.writeConversation")(function* (
  { context, createdAt, authorActorId, converted, staged, standIn }: WriteInboundOptions,
  { objectId, anchorId, title: titleText, retitle }: ConversationPlacement,
) {
  const writer = yield* CircleTimelineWriter;

  const { tx, targetPeer } = context;
  const existing = yield* findReplica({ objectId, peerId: targetPeer.id });
  const opened = ChatBurstFollowUp.Opened({
    anchorObjectId: objectId,
    anchorId,
    acknowledge: isHostTarget(context),
    retitle,
  });

  if (Option.isSome(existing)) {
    return {
      mirror: skipped("already_applied"),
      burst: Option.as(livePostId(existing.value), opened),
    } satisfies ChatApplyResult;
  }

  const circle = yield* targetCircle(context);
  const title = yield* conversationTitle(titleText);
  const content = yield* messageDocument({
    type: "posts",
    converted,
    attachments: stagedNodes(staged),
    standIn,
  });
  const created = yield* writer.createConversation({
    tx,
    teamId: circle.teamId,
    authorActorId,
    title,
    content,
    createdAt,
    eventId: mirrorEventId(context, createdAt),
  });

  yield* ensureReplica({
    objectId,
    peerId: targetPeer.id,
    postId: created.postId,
    contentHash: converted.hash,
  });
  yield* attachStaged({
    staged,
    teamId: circle.teamId,
    location: { uploadLocation: "Post", locationId: created.postId },
  });

  return {
    mirror: delivered(
      MirrorFollowUp.PostCreated({ ...circle, postId: created.postId, backfill: false }),
    ),
    burst: Option.some(opened),
  } satisfies ChatApplyResult;
});

interface ReplyPlacement {
  readonly objectId: string;
  readonly rootObjectId: string;
  readonly joinedBurst: boolean;
}

const writeReply = Effect.fn("connect.chat.writeReply")(function* (
  { context, createdAt, authorActorId, converted, staged, standIn }: WriteInboundOptions,
  { objectId, rootObjectId, joinedBurst }: ReplyPlacement,
) {
  const writer = yield* CircleTimelineWriter;

  const { tx, targetPeer } = context;
  const existing = yield* findReplica({ objectId, peerId: targetPeer.id });
  const joined = Option.liftPredicate(
    ChatBurstFollowUp.Joined({ anchorObjectId: rootObjectId }),
    () => joinedBurst,
  );

  if (Option.isSome(existing)) {
    return { mirror: skipped("already_applied"), burst: joined } satisfies ChatApplyResult;
  }

  const root = yield* mirroredRow({
    objectId: rootObjectId,
    targetPeerId: targetPeer.id,
    column: "postId",
  });

  if (Option.isNone(root)) {
    return {
      mirror: skipped(CONNECT_PARENT_NOT_SHARED_CODE),
      burst: joined,
    } satisfies ChatApplyResult;
  }

  const postId = root.value;
  const circle = yield* targetCircle(context);
  const content = yield* messageDocument({
    type: "comments",
    converted,
    attachments: stagedNodes(staged),
    standIn,
  });
  const created = yield* writer.appendReply({
    tx,
    postId,
    authorActorId,
    content,
    createdAt,
    eventId: mirrorEventId(context, createdAt),
  });

  yield* ensureReplica({
    objectId,
    peerId: targetPeer.id,
    commentId: created.commentId,
    contentHash: converted.hash,
  });
  yield* attachStaged({
    staged,
    teamId: circle.teamId,
    location: { uploadLocation: "Comment", locationId: created.commentId },
  });

  return {
    mirror: delivered(
      MirrorFollowUp.ReplyCreated({
        postId,
        commentId: created.commentId,
        repliesToId: null,
        actorId: authorActorId,
        backfill: false,
      }),
    ),
    burst: joined,
  } satisfies ChatApplyResult;
});

export const writeInbound = (options: WriteInboundOptions) =>
  Match.value(options.placement).pipe(
    Match.tagsExhaustive({
      Conversation: (placement) => writeConversation(options, placement),
      Reply: (placement) => writeReply(options, placement),
      Unplaced: ({ reason }) => Effect.succeed(withoutBurst(skipped(reason))),
    }),
  );

export interface WriteEditOptions {
  readonly context: ApplyContext;
  readonly messageId: string;
  readonly converted: ChatConvertedInbound;
  readonly editedAt: Date;
  readonly lines: InboundLines;
}

export const writeEdit = Effect.fn("connect.chat.writeEdit")(function* ({
  context,
  messageId,
  converted,
  editedAt,
  lines,
}: WriteEditOptions) {
  const db = yield* PrismaService;
  const writer = yield* CircleTimelineWriter;

  const { tx, sourcePeer, targetPeer } = context;
  const object = yield* findObject({ originPeerId: sourcePeer.id, originRowId: messageId });
  const found = yield* Effect.transposeMapOption(object, (row) =>
    findReplica({ objectId: row.id, peerId: targetPeer.id }),
  );
  const replica = Option.filter(Option.flatten(found), ({ state }) => state === "live");

  if (Option.isNone(replica)) return skipped("not_mirrored");
  if (replica.value.contentHash === converted.hash) return skipped("unchanged");

  const { id, postId, commentId } = replica.value;

  if (postId !== null) {
    const current = yield* db.teamMessageBoardPost.findUniqueOrThrow({
      where: { id: postId },
      select: { content: true },
    });
    const content = yield* messageDocument({
      type: "posts",
      converted,
      attachments: keptOnEdit(current.content, lines.originUrl),
      standIn: lines.standIn,
    });

    yield* writer.editConversation({ tx, postId, content, editedAt });
    yield* db.connectReplica.update({ where: { id }, data: { contentHash: converted.hash } });

    return delivered(MirrorFollowUp.PostEdited({ postId }));
  }

  if (commentId === null) return skipped("not_mirrored");

  const current = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
    where: { id: commentId },
    select: { content: true },
  });
  const content = yield* messageDocument({
    type: "comments",
    converted,
    attachments: keptOnEdit(current.content, lines.originUrl),
    standIn: lines.standIn,
  });

  yield* writer.editReply({ tx, commentId, content, editedAt });
  yield* db.connectReplica.update({ where: { id }, data: { contentHash: converted.hash } });

  return delivered(MirrorFollowUp.ReplyEdited({ commentId }));
});
