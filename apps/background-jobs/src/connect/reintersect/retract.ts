import type { Prisma } from "@reintersect/database/generatedClient";
import type { ApplyContext } from "#connect/reintersect/types";
import { PrismaService } from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Clock, Effect, Match, Option, pipe } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { releaseBlockMirrors } from "#connect/blocks/mirrors";
import { removeMirroredCallEvents } from "#connect/calls/mirrorEvents";
import { releaseCopies } from "#connect/copies/attach";
import { delivered, skipped } from "#connect/reintersect/mirror";
import { MirrorFollowUp } from "#connect/reintersect/types";
import { findObject, findReplica } from "#connect/replicas";

const DESCENDANT_SELECT = {
  id: true,
  connectReplica: { select: { object: { select: { originPeerId: true } } } },
  streamEntry: { select: { id: true } },
} satisfies Prisma.TeamMessageBoardPostCommentSelect;

interface Mirror {
  readonly objectId: string;
  readonly postId: string | null;
  readonly commentId: string | null;
}

interface MirroredPost {
  readonly objectId: string;
  readonly postId: string;
}

const tombstoneDocument = ({ originOrgName }: ApplyContext) =>
  textDocument(`Deleted by ${originOrgName}`);

const loadDescendants = Effect.fn("connect.loadRetractedDescendants")(function* (
  { sourcePeer }: ApplyContext,
  where: Prisma.TeamMessageBoardPostCommentWhereInput,
) {
  const db = yield* PrismaService;

  const replies = yield* db.teamMessageBoardPostComment.findMany({
    where,
    select: DESCENDANT_SELECT,
  });

  const holdsLocalContent = Array.some(
    replies,
    ({ connectReplica }) => connectReplica?.object.originPeerId !== sourcePeer.id,
  );

  yield* Effect.annotateCurrentSpan({
    "connect.retract.descendants": replies.length,
    "connect.retract.tombstone": holdsLocalContent,
  });

  return {
    ids: Array.map(replies, ({ id }) => id),
    replyIds: Array.filterMap(replies, ({ id, streamEntry }) =>
      Option.liftPredicate(id, () => streamEntry === null),
    ),
    holdsLocalContent,
  };
});

const retractPostCalls = Effect.fn("connect.retractPostCalls")(function* (
  { targetPeer }: ApplyContext,
  { objectId, postId }: MirroredPost,
) {
  const db = yield* PrismaService;

  yield* db.connectReplica.updateMany({
    where: {
      peerId: targetPeer.id,
      state: "live",
      object: { rootObjectId: objectId, kind: { in: ["call", "callSummary"] } },
    },
    data: { state: "retracted" },
  });
  const mirrors = yield* db.connectCallMirror.findMany({ where: { postId }, select: { id: true } });
  const callMirrorIds = Array.map(mirrors, ({ id }) => id);

  yield* removeMirroredCallEvents(callMirrorIds);
  yield* db.connectCallMirror
    .deleteMany({ where: { id: { in: callMirrorIds } } })
    .pipe(Effect.when(() => callMirrorIds.length > 0));

  return callMirrorIds;
});

const retractPost = Effect.fn("connect.retractPost")(function* (
  context: ApplyContext,
  mirrored: MirroredPost,
) {
  const db = yield* PrismaService;
  const writer = yield* CircleTimelineWriter;

  const { tx } = context;
  const { postId } = mirrored;
  const descendants = yield* loadDescendants(context, { postId });
  const localCalls = yield* db.call.count({ where: { postId } });
  const holdsLocalContent = descendants.holdsLocalContent || localCalls > 0;
  const tombstone = tombstoneDocument(context);
  const removedReplyIds = holdsLocalContent ? [] : descendants.replyIds;

  yield* Effect.annotateCurrentSpan({
    "connect.retract.localCalls": localCalls,
    "connect.retract.tombstone": holdsLocalContent,
  });

  const callMirrorIds = yield* retractPostCalls(context, mirrored);

  yield* releaseBlockMirrors({ postId: Option.some(postId), commentIds: removedReplyIds });
  yield* Effect.if(holdsLocalContent, {
    onTrue: () =>
      writer.tombstoneConversation({ tx, postId, title: tombstone, content: tombstone }),
    onFalse: () => writer.deleteConversation({ tx, postId }),
  });
  yield* releaseCopies([
    { uploadLocation: "Post", locationIds: [postId] },
    { uploadLocation: "Comment", locationIds: removedReplyIds },
  ]);

  return MirrorFollowUp.PostRetracted({ postId, commentIds: removedReplyIds, callMirrorIds });
});

const retractReply = Effect.fn("connect.retractReply")(function* (
  context: ApplyContext,
  commentId: string,
) {
  const db = yield* PrismaService;
  const writer = yield* CircleTimelineWriter;

  const { tx } = context;
  const reply = yield* db.teamMessageBoardPostComment.findUnique({
    where: { id: commentId },
    select: { postId: true },
  });
  const descendants = yield* loadDescendants(context, { repliesToId: commentId });
  const commentIds = Array.prepend(descendants.holdsLocalContent ? [] : descendants.ids, commentId);

  yield* releaseBlockMirrors({ postId: Option.none(), commentIds });
  yield* Effect.if(descendants.holdsLocalContent, {
    onTrue: () => writer.tombstoneReply({ tx, commentId, content: tombstoneDocument(context) }),
    onFalse: () => writer.deleteReply({ tx, commentId }),
  });
  yield* releaseCopies([{ uploadLocation: "Comment", locationIds: commentIds }]);

  return MirrorFollowUp.ReplyRetracted({ commentIds, postId: reply?.postId ?? null });
});

const retractMirror = (context: ApplyContext, { objectId, postId, commentId }: Mirror) =>
  Option.match(Option.fromNullable(postId), {
    onSome: (id) => Effect.map(retractPost(context, { objectId, postId: id }), Option.some),
    onNone: () =>
      Effect.transposeMapOption(Option.fromNullable(commentId), (id) => retractReply(context, id)),
  });

const tombstoneRepliedPost = Effect.fn("connect.tombstoneRepliedPost")(function* (
  context: ApplyContext,
  postId: string,
) {
  const db = yield* PrismaService;
  const writer = yield* CircleTimelineWriter;

  const replies = yield* db.teamMessageBoardPostComment.count({ where: { postId } });

  yield* Effect.annotateCurrentSpan({ "connect.retract.keptReplies": replies });

  if (replies === 0) return Option.none<MirrorFollowUp>();

  const tombstone = tombstoneDocument(context);

  yield* writer.tombstoneConversation({
    tx: context.tx,
    postId,
    title: tombstone,
    content: tombstone,
  });
  yield* releaseCopies([{ uploadLocation: "Post", locationIds: [postId] }]);

  return Option.some<MirrorFollowUp>(
    MirrorFollowUp.PostRetracted({ postId, commentIds: [], callMirrorIds: [] }),
  );
});

export interface ApplyDeleteOptions {
  readonly keepReplies?: boolean;
}

export const applyDelete = Effect.fn("connect.applyDelete")(function* (
  context: ApplyContext,
  { keepReplies = false }: ApplyDeleteOptions = {},
) {
  const db = yield* PrismaService;

  const { delivery, sourcePeer, targetPeer } = context;
  const object = yield* findObject({
    originPeerId: sourcePeer.id,
    originRowId: delivery.sourceRowId,
  });

  if (Option.isNone(object)) return skipped("not_mirrored");

  const replica = yield* findReplica({ objectId: object.value.id, peerId: targetPeer.id });
  const repliedPostId = pipe(
    replica,
    Option.filter(({ state }) => keepReplies && state === "live"),
    Option.flatMap(({ postId }) => Option.fromNullable(postId)),
  );
  const kept = yield* Effect.transposeMapOption(repliedPostId, (postId) =>
    tombstoneRepliedPost(context, postId),
  ).pipe(Effect.map(Option.flatten));

  if (Option.isSome(kept)) return delivered(kept.value);

  const now = new Date(yield* Clock.currentTimeMillis);

  yield* db.connectObject.updateMany({
    where: { id: object.value.id, retractedAt: null },
    data: { retractedAt: now },
  });

  if (Option.isNone(replica)) return skipped("not_mirrored");

  return yield* Match.value(replica.value.state).pipe(
    Match.when("live", () =>
      Effect.gen(function* () {
        const followUp: Option.Option<MirrorFollowUp> = yield* retractMirror(context, {
          ...replica.value,
          objectId: object.value.id,
        });

        yield* db.connectReplica.update({
          where: { id: replica.value.id },
          data: { state: "retracted" },
        });

        return Option.match(followUp, {
          onNone: () => skipped("already_removed"),
          onSome: delivered,
        });
      }),
    ),
    Match.orElse(() => Effect.succeed(skipped("already_removed"))),
  );
});
