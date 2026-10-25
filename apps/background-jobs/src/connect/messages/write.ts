import type { JSONContent } from "@tiptap/core";
import type { ChatConvertedInbound, ChatStagedAttachment } from "#connect/chat/types";
import type { InboundMessageFiling } from "#connect/messages/types";
import type { ApplyContext } from "#connect/reintersect/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { messageDocument } from "#connect/chat/content";
import { attachStaged } from "#connect/chat/files";
import { InboundMessagePlacement } from "#connect/messages/types";
import { delivered, mirrorEventId, skipped, targetCircle } from "#connect/reintersect/mirror";
import { MirrorFollowUp } from "#connect/reintersect/types";
import { ensureReplica, findReplica } from "#connect/replicas";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

type PlacedMessage = Extract<InboundMessagePlacement, { readonly _tag: "Placed" }>;

const UNFILED: InboundMessageFiling = {
  postId: null,
  replyToMessageId: null,
  pinnedRootId: Option.none(),
};

const liveReplica = Effect.fn("connect.messages.liveReplica")(function* (
  objectId: string,
  targetPeerId: string,
) {
  const replica = yield* findReplica({ objectId, peerId: targetPeerId });

  return Option.filter(replica, ({ state }) => state === "live");
});

const threadFiling = Effect.fn("connect.messages.threadFiling")(function* (
  objectId: string,
  targetPeerId: string,
) {
  const db = yield* PrismaService;

  const replica = yield* liveReplica(objectId, targetPeerId);
  const rootCommentId = Option.flatMap(replica, ({ commentId }) => Option.fromNullable(commentId));
  const root = yield* Effect.transposeMapOption(rootCommentId, (id) =>
    db.teamMessageBoardPostComment.findUnique({
      where: { id, ...PUBLISHED_COMMENT },
      select: { id: true, postId: true, filing: true },
    }),
  ).pipe(Effect.map(Option.flatMap(Option.fromNullable)));

  if (Option.isSome(root)) {
    const { id, postId, filing } = root.value;

    return Option.some<InboundMessageFiling>({
      postId,
      replyToMessageId: id,
      pinnedRootId: Option.liftPredicate(id, () => postId !== null && filing === "machine"),
    });
  }

  return Option.map(
    Option.flatMap(replica, ({ postId }) => Option.fromNullable(postId)),
    (postId): InboundMessageFiling => ({ ...UNFILED, postId }),
  );
});

const referenceFiling = Effect.fn("connect.messages.referenceFiling")(function* (
  objectId: string,
  targetPeerId: string,
) {
  const replica = yield* liveReplica(objectId, targetPeerId);

  return Option.flatMap(replica, ({ commentId, postId }) =>
    Option.orElse(
      Option.map(
        Option.fromNullable(commentId),
        (replyToMessageId): InboundMessageFiling => ({ ...UNFILED, replyToMessageId }),
      ),
      () =>
        Option.map(
          Option.fromNullable(postId),
          (filedPostId): InboundMessageFiling => ({ ...UNFILED, postId: filedPostId }),
        ),
    ),
  );
});

interface InboundFilingOptions {
  readonly targetPeerId: string;
  readonly threadRootObjectId: Option.Option<string>;
  readonly referenceObjectId: Option.Option<string>;
}

const inboundFiling = Effect.fn("connect.messages.inboundFiling")(function* ({
  targetPeerId,
  threadRootObjectId,
  referenceObjectId,
}: InboundFilingOptions) {
  const thread = yield* Effect.transposeMapOption(threadRootObjectId, (objectId) =>
    threadFiling(objectId, targetPeerId),
  ).pipe(Effect.map(Option.flatten));

  if (Option.isSome(thread)) return thread.value;

  const reference = yield* Effect.transposeMapOption(referenceObjectId, (objectId) =>
    referenceFiling(objectId, targetPeerId),
  ).pipe(Effect.map(Option.flatten));

  return Option.getOrElse(reference, () => UNFILED);
});

export interface WriteInboundMessageOptions {
  readonly context: ApplyContext;
  readonly placement: InboundMessagePlacement;
  readonly createdAt: Date;
  readonly authorActorId: string;
  readonly converted: ChatConvertedInbound;
  readonly staged: ReadonlyArray<ChatStagedAttachment>;
  readonly standIn: JSONContent;
}

const writePlaced = Effect.fn("connect.messages.writePlaced")(function* (
  { context, createdAt, authorActorId, converted, staged, standIn }: WriteInboundMessageOptions,
  { objectId, threadRootObjectId, referenceObjectId }: PlacedMessage,
) {
  const db = yield* PrismaService;
  const writer = yield* CircleTimelineWriter;

  const { tx, targetPeer } = context;
  const existing = yield* findReplica({ objectId, peerId: targetPeer.id });

  if (Option.isSome(existing)) return skipped("already_applied");

  const circle = yield* targetCircle(context);
  const filing = yield* inboundFiling({
    targetPeerId: targetPeer.id,
    threadRootObjectId,
    referenceObjectId,
  });
  const content = yield* messageDocument({
    type: "comments",
    converted,
    attachments: Array.map(staged, ({ node }) => node),
    standIn,
  });
  const created = yield* writer.appendChatMessage({
    tx,
    teamId: circle.teamId,
    authorActorId,
    content,
    createdAt,
    eventId: mirrorEventId(context, createdAt),
    postId: filing.postId,
    replyToMessageId: filing.replyToMessageId,
  });

  yield* Effect.transposeMapOption(filing.pinnedRootId, (id) =>
    db.teamMessageBoardPostComment.updateMany({
      where: { id, postId: filing.postId, filing: "machine" },
      data: { filing: "explicit" },
    }),
  );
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

  return delivered(
    MirrorFollowUp.MessageCreated({
      ...circle,
      commentId: created.commentId,
      postId: filing.postId,
      entryId: created.entryId,
      createdAt: created.createdAt,
      actorId: authorActorId,
    }),
  );
});

export const writeInboundMessage = (options: WriteInboundMessageOptions) =>
  InboundMessagePlacement.$match(options.placement, {
    Placed: (placed) => writePlaced(options, placed),
    Unplaced: ({ reason }) => Effect.succeed(skipped(reason)),
  });
