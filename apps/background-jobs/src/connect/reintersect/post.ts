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
import { ensureObject, ensureReplica, findObject, findReplica } from "#connect/replicas";
import { loadSharedScope } from "#connect/sharedScope";
import { contentHash, transformForPeer } from "#connect/transform";

const SOURCE_POST_SELECT = {
  id: true,
  title: true,
  content: true,
  createdAt: true,
  updatedAt: true,
  editedAt: true,
  appStreamId: true,
  author: { select: ORIGIN_ACTOR_SELECT },
  connectReplica: {
    select: { object: { select: { id: true, originPeerId: true, retractedAt: true } } },
  },
} satisfies Prisma.TeamMessageBoardPostSelect;

type SourcePost = Prisma.TeamMessageBoardPostGetPayload<{ select: typeof SOURCE_POST_SELECT }>;

const loadSourcePost = Effect.fn("connect.loadSourcePost")(function* (postId: string) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.findUnique({
    where: { id: postId },
    select: SOURCE_POST_SELECT,
  });

  return Option.fromNullable(post);
});

const policyFor = (context: ApplyBase, post: Option.Option<SourcePost>) =>
  deliveryPolicy({
    op: context.delivery.op,
    objectKind: "post",
    sourcePeerId: context.sourcePeer.id,
    targetPeerId: context.targetPeer.id,
    source: Option.map(post, (row) => ({
      internal: false,
      rootAppStreamId: row.appStreamId,
      authorKind: row.author.kind,
      rootAuthorKind: row.author.kind,
      registeredOriginPeerId: Option.fromNullable(row.connectReplica?.object.originPeerId),
    })),
  });

const registeredObject = (post: SourcePost) =>
  Option.map(Option.fromNullable(post.connectReplica), (replica) => replica.object);

const transformPost = Effect.fn("connect.transformPost")(function* (
  context: ApplyContext,
  { post, copies }: { readonly post: SourcePost; readonly copies: PeerCopies },
) {
  const sharedScope = yield* loadSharedScope({
    sourcePeer: context.sourcePeer,
    targetPeerId: context.targetPeer.id,
    documents: [post.title, post.content],
  });
  const personMentionIds = yield* loadMirrorMentionIds(context, [post.title, post.content]);
  const scope = { ...sharedScope, personMentionIds };
  const mirrors = yield* draftBlockMirrors({
    context,
    postId: post.id,
    commentId: null,
    content: post.content,
    copies,
  });
  const blockScope = { ...scope, blockMirrors: blockMirrorsOf(mirrors) };
  const title = yield* transformForPeer({
    content: post.title,
    type: "title",
    copies,
    scope: blockScope,
  });
  const content = yield* transformForPeer({
    content: post.content,
    type: "posts",
    copies,
    scope: blockScope,
  });

  return { title, content, mirrors, hash: contentHash({ title, content }) };
});

export const stagePostCopies = Effect.fn("connect.stagePostCopies")(function* (context: ApplyBase) {
  const source = yield* loadSourcePost(context.delivery.sourceRowId);
  const decision = policyFor(context, source);

  if (decision._tag === "skip" || Option.isNone(source)) return NO_COPIES;

  const post = source.value;

  return yield* stageMirrorCopies({
    context,
    registered: registeredObject(post),
    source: { uploadLocation: "Post", locationId: post.id },
    documents: [post.title, post.content],
    host: { postId: post.id, commentId: null },
    content: post.content,
  });
});

export const applyPostInsert = Effect.fn("connect.applyPostInsert")(function* (
  context: ApplyContext,
  copies: PeerCopies,
) {
  const writer = yield* CircleTimelineWriter;

  const { delivery, sourcePeer, targetPeer, tx } = context;
  const source = yield* loadSourcePost(delivery.sourceRowId);
  const decision = policyFor(context, source);

  if (decision._tag === "skip") return skipped(decision.reason);
  if (Option.isNone(source)) return skipped("source_missing");

  const post = source.value;
  const registered = registeredObject(post);

  if (Option.exists(registered, ({ retractedAt }) => retractedAt !== null)) {
    return skipped("retracted");
  }

  const object = yield* Option.match(registered, {
    onSome: Effect.succeed,
    onNone: () =>
      ensureObject({
        connectionId: delivery.connectionId,
        originPeerId: sourcePeer.id,
        originRowId: post.id,
        kind: "post",
        rootObjectId: null,
        parentObjectId: null,
      }).pipe(
        Effect.tap(({ id }) =>
          ensureReplica({ objectId: id, peerId: sourcePeer.id, postId: post.id }),
        ),
      ),
  });
  const existing = yield* findReplica({ objectId: object.id, peerId: targetPeer.id });

  if (Option.isSome(existing)) return skipped("already_applied");

  const circle = yield* targetCircle(context);
  const author = yield* mirrorAuthor(context, post.author);
  const { title, content, hash, mirrors } = yield* transformPost(context, { post, copies });
  const created = yield* writer.createConversation({
    tx,
    teamId: circle.teamId,
    authorActorId: author.id,
    title,
    content,
    createdAt: post.createdAt,
    eventId: mirrorEventId(context, post.createdAt),
  });

  yield* syncMirrorCopies({
    copies,
    teamId: circle.teamId,
    location: { uploadLocation: "Post", locationId: created.postId },
  });
  yield* syncBlockMirrors({
    context,
    drafts: mirrors,
    copies,
    postId: created.postId,
    commentId: null,
  });
  yield* ensureReplica({
    objectId: object.id,
    peerId: targetPeer.id,
    postId: created.postId,
    contentHash: hash,
  });

  return delivered(
    MirrorFollowUp.PostCreated({
      ...circle,
      postId: created.postId,
      backfill: delivery.op === "backfill",
    }),
  );
});

export const applyPostUpdate = Effect.fn("connect.applyPostUpdate")(function* (
  context: ApplyContext,
  copies: PeerCopies,
) {
  const db = yield* PrismaService;
  const writer = yield* CircleTimelineWriter;

  const { delivery, sourcePeer, targetPeer, tx } = context;
  const source = yield* loadSourcePost(delivery.sourceRowId);
  const decision = policyFor(context, source);

  if (decision._tag === "skip") return skipped(decision.reason);
  if (Option.isNone(source)) return skipped("source_missing");

  const post = source.value;
  const object = yield* findObject({ originPeerId: sourcePeer.id, originRowId: post.id });
  const replica = yield* Effect.transposeMapOption(object, ({ id }) =>
    findReplica({ objectId: id, peerId: targetPeer.id }),
  ).pipe(Effect.map(Option.flatten));
  const mirror = Option.filter(replica, ({ state }) => state === "live");
  const mirrorPostId = Option.flatMap(mirror, ({ postId }) => Option.fromNullable(postId));

  if (Option.isNone(object) || Option.isNone(mirror) || Option.isNone(mirrorPostId)) {
    return skipped("not_mirrored");
  }

  const { title, content, hash, mirrors } = yield* transformPost(context, { post, copies });
  const edited = mirror.value.contentHash !== hash;
  const refreshed = yield* syncBlockMirrors({
    context,
    drafts: mirrors,
    copies,
    postId: mirrorPostId.value,
    commentId: null,
  });

  if (!(edited || refreshed)) return skipped("unchanged");

  const circle = yield* targetCircle(context);

  yield* Effect.when(
    Effect.all(
      [
        writer.editConversation({
          tx,
          postId: mirrorPostId.value,
          title,
          content,
          editedAt: post.editedAt ?? post.updatedAt,
        }),
        syncMirrorCopies({
          copies,
          teamId: circle.teamId,
          location: { uploadLocation: "Post", locationId: mirrorPostId.value },
        }),
        db.connectReplica.update({ where: { id: mirror.value.id }, data: { contentHash: hash } }),
      ],
      { discard: true },
    ),
    () => edited,
  );

  return delivered(MirrorFollowUp.PostEdited({ postId: mirrorPostId.value }));
});
