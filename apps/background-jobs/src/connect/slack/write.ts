import type { ConnectReplica } from "@reintersect/database/generatedClient";
import type {
  ConvertedInbound,
  InboundMessage,
  Placement,
  SlackApplyContext,
  SlackApplyResult,
  StagedAttachment,
} from "#connect/slack/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Match, Option } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { delivered, mirrorEventId, skipped, targetCircle } from "#connect/reintersect/mirror";
import { MirrorFollowUp } from "#connect/reintersect/types";
import { ensureReplica, findObject, findReplica, mirroredRow } from "#connect/replicas";
import { attachmentNodes, conversationTitle, messageDocument } from "#connect/slack/content";
import { attachStaged } from "#connect/slack/files";
import { BurstFollowUp } from "#connect/slack/types";
import { CONNECT_PARENT_NOT_SHARED_CODE } from "#connect/types";

export interface WriteInboundOptions {
  readonly context: SlackApplyContext;
  readonly placement: Placement;
  readonly message: InboundMessage;
  readonly authorActorId: string;
  readonly converted: ConvertedInbound;
  readonly staged: ReadonlyArray<StagedAttachment>;
}

export const withoutBurst = (mirror: SlackApplyResult["mirror"]): SlackApplyResult => ({
  mirror,
  burst: Option.none(),
});

const isHostTarget = ({ connection, targetPeer }: SlackApplyContext) =>
  connection.hostPeerId === targetPeer.id;

const livePostId = ({ state, postId }: Pick<ConnectReplica, "state" | "postId">) =>
  Option.filter(Option.fromNullable(postId), () => state === "live");

const stagedNodes = (staged: ReadonlyArray<StagedAttachment>) =>
  Array.map(staged, ({ node }) => node);

interface ConversationPlacement {
  readonly objectId: string;
  readonly anchorTs: string;
  readonly title: string;
  readonly opened: boolean;
}

const writeConversation = Effect.fn("connect.slack.writeConversation")(function* (
  { context, message, authorActorId, converted, staged }: WriteInboundOptions,
  { objectId, anchorTs, title: titleText, opened: retitle }: ConversationPlacement,
) {
  const writer = yield* CircleTimelineWriter;

  const { tx, targetPeer } = context;
  const existing = yield* findReplica({ objectId, peerId: targetPeer.id });
  const opened = BurstFollowUp.Opened({
    anchorObjectId: objectId,
    anchorTs,
    acknowledge: isHostTarget(context),
    retitle,
  });

  if (Option.isSome(existing)) {
    return {
      mirror: skipped("already_applied"),
      burst: Option.as(livePostId(existing.value), opened),
    } satisfies SlackApplyResult;
  }

  const circle = yield* targetCircle(context);
  const title = yield* conversationTitle(titleText);
  const content = yield* messageDocument({
    type: "posts",
    converted,
    attachments: stagedNodes(staged),
  });
  const created = yield* writer.createConversation({
    tx,
    teamId: circle.teamId,
    authorActorId,
    title,
    content,
    createdAt: message.createdAt,
    eventId: mirrorEventId(context, message.createdAt),
  });

  yield* ensureReplica({
    objectId,
    peerId: targetPeer.id,
    postId: created.postId,
    contentHash: converted.hash,
  });
  yield* attachStaged({ staged, uploadLocation: "Post", locationId: created.postId });

  return {
    mirror: delivered(
      MirrorFollowUp.PostCreated({ ...circle, postId: created.postId, backfill: false }),
    ),
    burst: Option.some(opened),
  } satisfies SlackApplyResult;
});

interface ReplyPlacement {
  readonly objectId: string;
  readonly rootObjectId: string;
  readonly joinedBurst: boolean;
}

const writeReply = Effect.fn("connect.slack.writeReply")(function* (
  { context, message, authorActorId, converted, staged }: WriteInboundOptions,
  { objectId, rootObjectId, joinedBurst }: ReplyPlacement,
) {
  const writer = yield* CircleTimelineWriter;

  const { tx, targetPeer } = context;
  const existing = yield* findReplica({ objectId, peerId: targetPeer.id });
  const joined = Option.liftPredicate(
    BurstFollowUp.Joined({ anchorObjectId: rootObjectId }),
    () => joinedBurst,
  );

  if (Option.isSome(existing)) {
    return { mirror: skipped("already_applied"), burst: joined } satisfies SlackApplyResult;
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
    } satisfies SlackApplyResult;
  }

  const postId = root.value;
  const content = yield* messageDocument({
    type: "comments",
    converted,
    attachments: stagedNodes(staged),
  });
  const created = yield* writer.appendReply({
    tx,
    postId,
    authorActorId,
    content,
    createdAt: message.createdAt,
    eventId: mirrorEventId(context, message.createdAt),
  });

  yield* ensureReplica({
    objectId,
    peerId: targetPeer.id,
    commentId: created.commentId,
    contentHash: converted.hash,
  });
  yield* attachStaged({ staged, uploadLocation: "Comment", locationId: created.commentId });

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
  } satisfies SlackApplyResult;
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
  readonly context: SlackApplyContext;
  readonly message: InboundMessage;
  readonly converted: ConvertedInbound;
  readonly editedAt: Date;
}

export const writeEdit = Effect.fn("connect.slack.writeEdit")(function* ({
  context,
  message,
  converted,
  editedAt,
}: WriteEditOptions) {
  const db = yield* PrismaService;
  const writer = yield* CircleTimelineWriter;

  const { tx, sourcePeer, targetPeer } = context;
  const object = yield* findObject({ originPeerId: sourcePeer.id, originRowId: message.ts });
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
      attachments: attachmentNodes(current.content),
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
    attachments: attachmentNodes(current.content),
  });

  yield* writer.editReply({ tx, commentId, content, editedAt });
  yield* db.connectReplica.update({ where: { id }, data: { contentHash: converted.hash } });

  return delivered(MirrorFollowUp.ReplyEdited({ commentId }));
});
