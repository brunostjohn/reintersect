import type { Prisma } from "@reintersect/database/generatedClient";
import type { PeerCopies } from "#connect/copies/types";
import type { ApplyBase, ApplyContext } from "#connect/reintersect/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { ORIGIN_ACTOR_SELECT } from "#connect/actors";
import { blockMirrorsOf, draftBlockMirrors, syncBlockMirrors } from "#connect/blocks/mirrors";
import { syncMirrorCopies } from "#connect/copies/attach";
import { NO_COPIES } from "#connect/copies/types";
import { deliveryPolicy } from "#connect/policy";
import { sharedConversation } from "#connect/reintersect/conversation";
import {
  delivered,
  mirrorAuthor,
  mirrorEventId,
  skipped,
  targetCircle,
} from "#connect/reintersect/mirror";
import { stageMirrorCopies } from "#connect/reintersect/stageCopies";
import { mirroredRowId } from "#connect/reintersect/structureIds";
import { MirrorFollowUp } from "#connect/reintersect/types";
import { ensureObject, ensureReplica, findObject, findReplica } from "#connect/replicas";
import { loadSharedScope } from "#connect/sharedScope";
import { contentHash, transformForPeer } from "#connect/transform";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

const PERSON_FILINGS: ReadonlyArray<string> = ["explicit", "corrected"];

const SOURCE_MESSAGE_SELECT = {
  id: true,
  content: true,
  createdAt: true,
  updatedAt: true,
  editedAt: true,
  internal: true,
  postId: true,
  filing: true,
  replyToMessageId: true,
  repliesToId: true,
  post: { select: { appStreamId: true } },
  author: { select: ORIGIN_ACTOR_SELECT },
  streamEntry: { select: { id: true } },
  connectReplica: {
    select: { object: { select: { id: true, originPeerId: true, retractedAt: true } } },
  },
} satisfies Prisma.TeamMessageBoardPostCommentSelect;

type SourceMessage = Prisma.TeamMessageBoardPostCommentGetPayload<{
  select: typeof SOURCE_MESSAGE_SELECT;
}>;

const loadSourceMessage = Effect.fn("connect.loadSourceMessage")(function* (messageId: string) {
  const db = yield* PrismaService;

  const message = yield* db.teamMessageBoardPostComment.findUnique({
    where: { id: messageId, ...PUBLISHED_COMMENT },
    select: SOURCE_MESSAGE_SELECT,
  });

  return Option.filter(Option.fromNullable(message), ({ streamEntry }) => streamEntry !== null);
});

const policyFor = (context: ApplyBase, message: Option.Option<SourceMessage>) =>
  deliveryPolicy({
    op: context.delivery.op,
    objectKind: "message",
    sourcePeerId: context.sourcePeer.id,
    targetPeerId: context.targetPeer.id,
    source: Option.map(message, (row) => ({
      internal: row.internal,
      rootAppStreamId: row.post?.appStreamId ?? null,
      authorKind: row.author.kind,
      rootAuthorKind: row.author.kind,
      registeredOriginPeerId: Option.fromNullable(row.connectReplica?.object.originPeerId),
    })),
  });

const registeredObject = (message: SourceMessage) =>
  Option.map(Option.fromNullable(message.connectReplica), (replica) => replica.object);

const transformMessage = Effect.fn("connect.transformMessage")(function* (
  context: ApplyContext,
  { message, copies }: { readonly message: SourceMessage; readonly copies: PeerCopies },
) {
  const scope = yield* loadSharedScope({
    sourcePeer: context.sourcePeer,
    targetPeerId: context.targetPeer.id,
    documents: [message.content],
  });
  const mirrors = yield* draftBlockMirrors({
    context,
    postId: message.postId,
    commentId: message.id,
    content: message.content,
    copies,
  });
  const content = yield* transformForPeer({
    content: message.content,
    type: "comments",
    copies,
    scope: { ...scope, blockMirrors: blockMirrorsOf(mirrors) },
  });

  return { content, mirrors, hash: contentHash(content) };
});

const mirroredReplyTo = (targetPeerId: string, message: SourceMessage) =>
  Effect.transposeMapOption(
    Option.fromNullable(message.replyToMessageId ?? message.repliesToId),
    (commentId) => mirroredRowId({ targetPeerId, sourceRow: { commentId } }),
  ).pipe(Effect.map(Option.flatten));

const mirroredFiling = (targetPeerId: string, message: SourceMessage) =>
  Effect.transposeMapOption(
    Option.filter(Option.fromNullable(message.postId), () =>
      Array.contains(PERSON_FILINGS, message.filing),
    ),
    (postId) => mirroredRowId({ targetPeerId, sourceRow: { postId } }),
  ).pipe(Effect.map(Option.flatten));

export const prepareMessageConversation = Effect.fn("connect.prepareMessageConversation")(
  function* (context: ApplyBase) {
    const source = yield* loadSourceMessage(context.delivery.sourceRowId);
    const decision = policyFor(context, source);
    const filedPostId = Option.flatMap(
      Option.filter(source, ({ filing }) => Array.contains(PERSON_FILINGS, filing)),
      ({ postId }) => Option.fromNullable(postId),
    );

    if (decision._tag === "skip" || Option.isNone(filedPostId)) return;

    yield* sharedConversation(context, filedPostId.value);
  },
);

export const stageMessageCopies = Effect.fn("connect.stageMessageCopies")(function* (
  context: ApplyBase,
) {
  const source = yield* loadSourceMessage(context.delivery.sourceRowId);
  const decision = policyFor(context, source);

  if (decision._tag === "skip" || Option.isNone(source)) return NO_COPIES;

  return yield* stageMirrorCopies({
    context,
    registered: registeredObject(source.value),
    source: { uploadLocation: "Comment", locationId: source.value.id },
    documents: [source.value.content],
    host: { postId: source.value.postId, commentId: source.value.id },
    content: source.value.content,
  });
});

export const applyMessageInsert = Effect.fn("connect.applyMessageInsert")(function* (
  context: ApplyContext,
  copies: PeerCopies,
) {
  const writer = yield* CircleTimelineWriter;

  const { delivery, sourcePeer, targetPeer, tx } = context;
  const source = yield* loadSourceMessage(delivery.sourceRowId);
  const decision = policyFor(context, source);

  if (decision._tag === "skip") return skipped(decision.reason);
  if (Option.isNone(source)) return skipped("source_missing");

  const message = source.value;
  const registered = registeredObject(message);

  if (Option.exists(registered, ({ retractedAt }) => retractedAt !== null)) {
    return skipped("retracted");
  }

  const object = yield* Option.match(registered, {
    onSome: Effect.succeed,
    onNone: () =>
      ensureObject({
        connectionId: delivery.connectionId,
        originPeerId: sourcePeer.id,
        originRowId: message.id,
        kind: "message",
        rootObjectId: null,
        parentObjectId: null,
      }).pipe(
        Effect.tap(({ id }) =>
          ensureReplica({ objectId: id, peerId: sourcePeer.id, commentId: message.id }),
        ),
      ),
  });
  const existing = yield* findReplica({ objectId: object.id, peerId: targetPeer.id });

  if (Option.isSome(existing)) return skipped("already_applied");

  const circle = yield* targetCircle(context);
  const author = yield* mirrorAuthor(context, message.author);
  const replyTo = yield* mirroredReplyTo(targetPeer.id, message);
  const postId = yield* mirroredFiling(targetPeer.id, message);
  const { content, hash, mirrors } = yield* transformMessage(context, { message, copies });
  const created = yield* writer.appendChatMessage({
    tx,
    teamId: circle.teamId,
    authorActorId: author.id,
    content,
    createdAt: message.createdAt,
    eventId: mirrorEventId(context, message.createdAt),
    postId: Option.getOrNull(postId),
    replyToMessageId: Option.getOrNull(replyTo),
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
    postId: Option.getOrNull(postId),
    commentId: created.commentId,
  });
  yield* ensureReplica({
    objectId: object.id,
    peerId: targetPeer.id,
    commentId: created.commentId,
    contentHash: hash,
  });

  return delivered(
    MirrorFollowUp.MessageCreated({
      ...circle,
      commentId: created.commentId,
      postId: Option.getOrNull(postId),
      entryId: created.entryId,
      createdAt: created.createdAt,
      actorId: author.id,
    }),
  );
});

export const applyMessageUpdate = Effect.fn("connect.applyMessageUpdate")(function* (
  context: ApplyContext,
  copies: PeerCopies,
) {
  const db = yield* PrismaService;
  const writer = yield* CircleTimelineWriter;

  const { delivery, sourcePeer, targetPeer, tx } = context;
  const source = yield* loadSourceMessage(delivery.sourceRowId);
  const decision = policyFor(context, source);

  if (decision._tag === "skip") return skipped(decision.reason);
  if (Option.isNone(source)) return skipped("source_missing");

  const message = source.value;
  const object = yield* findObject({ originPeerId: sourcePeer.id, originRowId: message.id });
  const replica = yield* Effect.transposeMapOption(object, ({ id }) =>
    findReplica({ objectId: id, peerId: targetPeer.id }),
  ).pipe(Effect.map(Option.flatten));
  const mirror = Option.filter(replica, ({ state }) => state === "live");
  const mirrorCommentId = Option.flatMap(mirror, ({ commentId }) => Option.fromNullable(commentId));

  if (Option.isNone(mirror) || Option.isNone(mirrorCommentId)) return skipped("not_mirrored");

  const { content, hash, mirrors } = yield* transformMessage(context, { message, copies });
  const edited = mirror.value.contentHash !== hash;
  const mirrorMessage = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
    where: { id: mirrorCommentId.value },
    select: { postId: true },
  });
  const refreshed = yield* syncBlockMirrors({
    context,
    drafts: mirrors,
    copies,
    postId: mirrorMessage.postId,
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
          editedAt: message.editedAt ?? message.updatedAt,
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

export const isChatMessageRow = Effect.fn("connect.isChatMessageRow")(function* (
  messageId: string,
) {
  const db = yield* PrismaService;

  const entries = yield* db.circleStreamEntry.count({ where: { messageId } });

  return entries > 0;
});
