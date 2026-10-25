import type { Prisma } from "@reintersect/database/generatedClient";
import type { PeerCopies } from "#connect/copies/types";
import type { ApplyBase, ApplyContext } from "#connect/reintersect/types";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { ORIGIN_ACTOR_SELECT } from "#connect/actors";
import { blockMirrorsOf, draftBlockMirrors, syncBlockMirrors } from "#connect/blocks/mirrors";
import { syncMirrorCopies } from "#connect/copies/attach";
import { NO_COPIES } from "#connect/copies/types";
import { deliveryPolicy } from "#connect/policy";
import { loadMirrorMentionIds } from "#connect/reintersect/mentions";
import {
  delivered,
  mirrorAuthor,
  mirrorEventId,
  skipped,
  targetCircle,
} from "#connect/reintersect/mirror";
import { stageMirrorCopies } from "#connect/reintersect/stageCopies";
import { MirrorFollowUp } from "#connect/reintersect/types";
import {
  ensureObject,
  ensureReplica,
  findObject,
  findReplica,
  mapToTarget,
} from "#connect/replicas";
import { loadSharedScope } from "#connect/sharedScope";
import { contentHash, transformForPeer } from "#connect/transform";
import { CONNECT_PARENT_NOT_SHARED_CODE } from "#connect/types";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

const SOURCE_REPLY_SELECT = {
  id: true,
  content: true,
  createdAt: true,
  updatedAt: true,
  editedAt: true,
  internal: true,
  repliesToId: true,
  post: { select: { id: true, appStreamId: true, author: { select: { kind: true } } } },
  author: { select: ORIGIN_ACTOR_SELECT },
  connectReplica: {
    select: { object: { select: { id: true, originPeerId: true, retractedAt: true } } },
  },
} satisfies Prisma.TeamMessageBoardPostCommentSelect;

type SourceReplyRow = Prisma.TeamMessageBoardPostCommentGetPayload<{
  select: typeof SOURCE_REPLY_SELECT;
}>;

type SourceReply = Omit<SourceReplyRow, "post"> & {
  readonly post: NonNullable<SourceReplyRow["post"]>;
};

const loadSourceReply = Effect.fn("connect.loadSourceReply")(function* (commentId: string) {
  const db = yield* PrismaService;

  const reply = yield* db.teamMessageBoardPostComment.findUnique({
    where: { id: commentId, ...PUBLISHED_COMMENT },
    select: SOURCE_REPLY_SELECT,
  });

  return Option.flatMap(Option.fromNullable(reply), ({ post, ...filed }) =>
    Option.map(Option.fromNullable(post), (root): SourceReply => ({ ...filed, post: root })),
  );
});

const policyFor = (context: ApplyBase, reply: Option.Option<SourceReply>) =>
  deliveryPolicy({
    op: context.delivery.op,
    objectKind: "reply",
    sourcePeerId: context.sourcePeer.id,
    targetPeerId: context.targetPeer.id,
    source: Option.map(reply, (row) => ({
      internal: row.internal,
      rootAppStreamId: row.post.appStreamId,
      authorKind: row.author.kind,
      rootAuthorKind: row.post.author.kind,
      registeredOriginPeerId: Option.fromNullable(row.connectReplica?.object.originPeerId),
    })),
  });

const registeredObject = (reply: SourceReply) =>
  Option.map(Option.fromNullable(reply.connectReplica), (replica) => replica.object);

const transformReply = Effect.fn("connect.transformReply")(function* (
  context: ApplyContext,
  { reply, copies }: { readonly reply: SourceReply; readonly copies: PeerCopies },
) {
  const sharedScope = yield* loadSharedScope({
    sourcePeer: context.sourcePeer,
    targetPeerId: context.targetPeer.id,
    documents: [reply.content],
  });
  const personMentionIds = yield* loadMirrorMentionIds(context, [reply.content]);
  const scope = { ...sharedScope, personMentionIds };
  const mirrors = yield* draftBlockMirrors({
    context,
    postId: reply.post.id,
    commentId: reply.id,
    content: reply.content,
    copies,
  });
  const content = yield* transformForPeer({
    content: reply.content,
    type: "comments",
    copies,
    scope: { ...scope, blockMirrors: blockMirrorsOf(mirrors) },
  });

  return { content, mirrors, hash: contentHash(content) };
});

const mapParents = Effect.fn("connect.mapReplyParents")(function* (
  { targetPeer }: ApplyBase,
  reply: SourceReply,
) {
  const post = yield* mapToTarget({
    sourceRow: { postId: reply.post.id },
    targetPeerId: targetPeer.id,
    column: "postId",
  });

  if (Option.isNone(post)) return Option.none();

  const repliesTo = yield* Effect.transposeMapOption(
    Option.fromNullable(reply.repliesToId),
    (commentId) =>
      mapToTarget({ sourceRow: { commentId }, targetPeerId: targetPeer.id, column: "commentId" }),
  );

  const parent = Option.flatten(repliesTo);

  if (Option.isSome(repliesTo) && Option.isNone(parent)) return Option.none();

  return Option.some({
    postId: post.value.rowId,
    rootObjectId: post.value.objectId,
    parentObjectId: Option.match(parent, {
      onNone: () => post.value.objectId,
      onSome: ({ objectId }) => objectId,
    }),
    repliesToId: Option.getOrNull(Option.map(parent, ({ rowId }) => rowId)),
  });
});

export const stageReplyCopies = Effect.fn("connect.stageReplyCopies")(function* (
  context: ApplyBase,
) {
  const source = yield* loadSourceReply(context.delivery.sourceRowId);
  const decision = policyFor(context, source);

  if (decision._tag === "skip" || Option.isNone(source)) return NO_COPIES;

  const reply = source.value;
  const registered = registeredObject(reply);

  if (Option.exists(registered, ({ retractedAt }) => retractedAt !== null)) return NO_COPIES;

  const shared = yield* Effect.if(context.delivery.op === "update", {
    onTrue: () => Effect.succeed(true),
    onFalse: () => Effect.map(mapParents(context, reply), Option.isSome),
  });

  if (!shared) return NO_COPIES;

  return yield* stageMirrorCopies({
    context,
    registered,
    source: { uploadLocation: "Comment", locationId: reply.id },
    documents: [reply.content],
    host: { postId: reply.post.id, commentId: reply.id },
    content: reply.content,
  });
});

export const applyReplyInsert = Effect.fn("connect.applyReplyInsert")(function* (
  context: ApplyContext,
  copies: PeerCopies,
) {
  const writer = yield* CircleTimelineWriter;

  const { delivery, sourcePeer, targetPeer, tx } = context;
  const source = yield* loadSourceReply(delivery.sourceRowId);
  const decision = policyFor(context, source);

  if (decision._tag === "skip") return skipped(decision.reason);
  if (Option.isNone(source)) return skipped("source_missing");

  const reply = source.value;
  const registered = registeredObject(reply);

  if (Option.exists(registered, ({ retractedAt }) => retractedAt !== null)) {
    return skipped("retracted");
  }

  const mapped = yield* mapParents(context, reply);

  if (Option.isNone(mapped)) return skipped(CONNECT_PARENT_NOT_SHARED_CODE);

  const parents = mapped.value;
  const object = yield* Option.match(registered, {
    onSome: Effect.succeed,
    onNone: () =>
      ensureObject({
        connectionId: delivery.connectionId,
        originPeerId: sourcePeer.id,
        originRowId: reply.id,
        kind: "reply",
        rootObjectId: parents.rootObjectId,
        parentObjectId: parents.parentObjectId,
      }).pipe(
        Effect.tap(({ id }) =>
          ensureReplica({ objectId: id, peerId: sourcePeer.id, commentId: reply.id }),
        ),
      ),
  });
  const existing = yield* findReplica({ objectId: object.id, peerId: targetPeer.id });

  if (Option.isSome(existing)) return skipped("already_applied");

  const circle = yield* targetCircle(context);
  const author = yield* mirrorAuthor(context, reply.author);
  const { content, hash, mirrors } = yield* transformReply(context, { reply, copies });
  const created = yield* writer.appendReply({
    tx,
    postId: parents.postId,
    authorActorId: author.id,
    content,
    createdAt: reply.createdAt,
    repliesToId: parents.repliesToId,
    eventId: mirrorEventId(context, reply.createdAt),
  });

  yield* syncMirrorCopies({
    copies,
    teamId: circle.teamId,
    location: { uploadLocation: "Comment", locationId: created.commentId },
  });
  yield* syncBlockMirrors({
    context,
    drafts: mirrors,
    copies,
    postId: parents.postId,
    commentId: created.commentId,
  });
  yield* ensureReplica({
    objectId: object.id,
    peerId: targetPeer.id,
    commentId: created.commentId,
    contentHash: hash,
  });

  return delivered(
    MirrorFollowUp.ReplyCreated({
      postId: parents.postId,
      commentId: created.commentId,
      repliesToId: parents.repliesToId,
      actorId: author.id,
      backfill: delivery.op === "backfill",
    }),
  );
});

export const applyReplyUpdate = Effect.fn("connect.applyReplyUpdate")(function* (
  context: ApplyContext,
  copies: PeerCopies,
) {
  const db = yield* PrismaService;
  const writer = yield* CircleTimelineWriter;

  const { delivery, sourcePeer, targetPeer, tx } = context;
  const source = yield* loadSourceReply(delivery.sourceRowId);
  const decision = policyFor(context, source);

  if (decision._tag === "skip") return skipped(decision.reason);
  if (Option.isNone(source)) return skipped("source_missing");

  const reply = source.value;
  const object = yield* findObject({ originPeerId: sourcePeer.id, originRowId: reply.id });
  const replica = yield* Effect.transposeMapOption(object, ({ id }) =>
    findReplica({ objectId: id, peerId: targetPeer.id }),
  ).pipe(Effect.map(Option.flatten));
  const mirror = Option.filter(replica, ({ state }) => state === "live");
  const mirrorCommentId = Option.flatMap(mirror, ({ commentId }) => Option.fromNullable(commentId));
  const rootObjectId = Option.flatMap(object, (row) => Option.fromNullable(row.rootObjectId));

  if (Option.isNone(mirror) || Option.isNone(mirrorCommentId) || Option.isNone(rootObjectId)) {
    return skipped("not_mirrored");
  }

  const { content, hash, mirrors } = yield* transformReply(context, { reply, copies });
  const edited = mirror.value.contentHash !== hash;
  const mirrorPost = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
    where: { id: mirrorCommentId.value },
    select: { postId: true },
  });

  if (mirrorPost.postId === null) return skipped("not_mirrored");

  const refreshed = yield* syncBlockMirrors({
    context,
    drafts: mirrors,
    copies,
    postId: mirrorPost.postId,
    commentId: mirrorCommentId.value,
  });

  if (!(edited || refreshed)) return skipped("unchanged");

  const circle = yield* targetCircle(context);

  yield* Effect.when(
    Effect.all(
      [
        writer.editReply({
          tx,
          commentId: mirrorCommentId.value,
          content,
          editedAt: reply.editedAt ?? reply.updatedAt,
        }),
        syncMirrorCopies({
          copies,
          teamId: circle.teamId,
          location: { uploadLocation: "Comment", locationId: mirrorCommentId.value },
        }),
        db.connectReplica.update({ where: { id: mirror.value.id }, data: { contentHash: hash } }),
      ],
      { discard: true },
    ),
    () => edited,
  );

  return delivered(MirrorFollowUp.ReplyEdited({ commentId: mirrorCommentId.value }));
});
