import type { PromotionThread, ThreadMessage } from "#chatImport/promotion";
import type {
  PromotedReplyDocument,
  PromotionFile,
  ThreadDocuments,
} from "#chatImport/promotionContent";
import type { ChainRowKind } from "#chatImport/replyChains/types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  buildSortPath,
  decodeUlidTime,
  deterministicUlid,
  withUlidTimestamp,
} from "@reintersect/database/ulid";
import { slugifyPostTitle } from "@reintersect/tiptap/utils";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { resolvePromotionAuthor } from "#chatImport/authorResolver";
import { buildThreadDocuments } from "#chatImport/promotionContent";
import { nestOneLevel } from "#chatImport/replyChains/nesting";

export const FILE_SELECT = {
  messageId: true,
  sourceFileId: true,
  position: true,
  name: true,
  mimetype: true,
  sizeBytes: true,
  permalink: true,
  status: true,
  fileUploadId: true,
} as const;

export interface PromotedComment {
  readonly id: string;
  readonly eventId: string;
  readonly sortPath: string;
  readonly repliesToId: string | null;
  readonly parentEventId: string | null;
  readonly messageId: string;
  readonly content: PromotedReplyDocument["content"];
  readonly createdAt: Date;
  readonly authorId: string;
}

export interface UploadPlacement {
  readonly fileUploadId: string;
  readonly uploadLocation: "Post" | "Comment";
  readonly locationId: string;
}

export interface ThreadPromotionPlan {
  readonly parentId: string;
  readonly postId: string;
  readonly postEventId: string;
  readonly title: ThreadDocuments["title"];
  readonly content: ThreadDocuments["content"];
  readonly authorId: string;
  readonly createdAt: Date;
  readonly activitySortPath: string;
  readonly comments: ReadonlyArray<PromotedComment>;
  readonly uploads: ReadonlyArray<UploadPlacement>;
  readonly uploadedFiles: HashSet.HashSet<string>;
  readonly sourceFileIds: ReadonlyArray<string>;
  readonly memberReplied: boolean;
}

type UploadedFileSource = Pick<PromotionFile, "messageId" | "status" | "fileUploadId">;

interface PromotedLocation {
  readonly messageId: string;
  readonly uploadLocation: UploadPlacement["uploadLocation"];
  readonly locationId: string;
}

const uploadIdOf = ({ status, fileUploadId }: UploadedFileSource) =>
  pipe(
    Option.fromNullable(fileUploadId),
    Option.filter(() => status === "uploaded"),
  );

export const uploadedFileKeys = (files: ReadonlyArray<UploadedFileSource>) =>
  HashSet.fromIterable(
    Array.filterMap(files, (file) =>
      Option.map(uploadIdOf(file), (fileUploadId) => `${file.messageId}:${fileUploadId}`),
    ),
  );

const placeUploads = (
  files: ReadonlyArray<UploadedFileSource>,
  locations: ReadonlyArray<PromotedLocation>,
) =>
  pipe(
    locations,
    Array.flatMap(({ messageId, uploadLocation, locationId }) =>
      Array.filterMap(files, (file) =>
        pipe(
          uploadIdOf(file),
          Option.filter(() => file.messageId === messageId),
          Option.map(
            (fileUploadId) => [fileUploadId, { fileUploadId, uploadLocation, locationId }] as const,
          ),
        ),
      ),
    ),
    HashMap.fromIterable,
    HashMap.toValues,
  );

export const replyEventIds = (
  postEventId: string,
  replies: ReadonlyArray<Pick<ThreadMessage, "id" | "createdAt">>,
) =>
  Array.reduce(replies, Array.empty<string>(), (ids, reply) => {
    const previous = Option.getOrElse(Array.last(ids), () => postEventId);
    const candidate = deterministicUlid(reply.createdAt.getTime(), `slack-reply:${reply.id}`);

    return Array.append(
      ids,
      candidate > previous ? candidate : withUlidTimestamp(candidate, decodeUlidTime(previous) + 1),
    );
  });

interface NestingSource {
  readonly sourceMessageId: string;
  readonly replyToSourceMessageId: string | null;
  readonly kind: ChainRowKind;
}

interface CommentDraft {
  readonly id: string;
  readonly eventId: string;
  readonly source: NestingSource;
}

const nestComments = (drafts: ReadonlyArray<CommentDraft>) => {
  const bySource = HashMap.fromIterable(
    Array.map(drafts, (draft) => [draft.source.sourceMessageId, draft] as const),
  );
  const parents = nestOneLevel(
    Array.map(drafts, ({ source }) => ({
      sourceMessageId: source.sourceMessageId,
      threadParent: Option.none(),
      replyTo: Option.filter(
        Option.fromNullable(source.replyToSourceMessageId),
        () => source.kind === "message",
      ),
    })),
  );

  return Array.map(Array.zip(drafts, parents), ([draft, parentSource]) => {
    const parent = Option.flatMap(parentSource, (id) => HashMap.get(bySource, id));

    return {
      id: draft.id,
      eventId: draft.eventId,
      repliesToId: Option.getOrNull(Option.map(parent, ({ id }) => id)),
      parentEventId: Option.getOrNull(Option.map(parent, ({ eventId }) => eventId)),
      sortPath: Option.match(parent, {
        onNone: () => draft.eventId,
        onSome: ({ eventId }) => buildSortPath(eventId, draft.eventId),
      }),
    };
  });
};

const resolveThreadAuthors = Effect.fn("chatImport.resolveThreadAuthors")(function* (
  thread: PromotionThread,
) {
  const people = pipe(
    [thread.parent, ...thread.replies],
    Array.map(({ author }) => author),
    Array.dedupeWith((left, right) => left.id === right.id),
  );
  const resolved = yield* Effect.forEach(people, (person) =>
    resolvePromotionAuthor(person).pipe(
      Effect.map(({ authorId }) => [person.id, authorId] as const),
    ),
  );

  return HashMap.fromIterable(resolved);
});

export const planThreadPromotion = Effect.fn("chatImport.planThreadPromotion")(function* (
  thread: PromotionThread,
) {
  const db = yield* PrismaService;

  const authors = yield* resolveThreadAuthors(thread);
  const authorOf = (message: ThreadMessage) => HashMap.unsafeGet(authors, message.author.id);
  const messageIds = [thread.parent.id, ...Array.map(thread.replies, ({ id }) => id)];
  const rows = yield* db.chatArchiveMessage.findMany({
    where: { id: { in: messageIds }, promotedAt: null },
    select: {
      id: true,
      provider: true,
      kind: true,
      sourceMessageId: true,
      replyToSourceMessageId: true,
      content: true,
      plainText: true,
      threadTitle: true,
      createdAt: true,
    },
  });
  const byId = HashMap.fromIterable(Array.map(rows, (row) => [row.id, row] as const));
  const replies = Array.filter(thread.replies, ({ id }) => HashMap.has(byId, id));

  if (!HashMap.has(byId, thread.parent.id)) return Option.none();
  if (replies.length === 0 && thread.standalone !== true) return Option.none();

  const files = yield* db.chatArchiveMessageFile.findMany({
    where: { messageId: { in: messageIds } },
    select: FILE_SELECT,
  });
  const parent = HashMap.unsafeGet(byId, thread.parent.id);
  const documents = yield* buildThreadDocuments({
    parent,
    threadTitle: Option.fromNullable(parent.threadTitle),
    replies: Array.map(replies, ({ id }) => HashMap.unsafeGet(byId, id)),
    files,
  });

  if (Option.isNone(documents)) {
    yield* Effect.annotateCurrentSpan({ "slack_import.skip_reason": "invalid_content" });
    return Option.none();
  }

  const { title, content, replies: replyDocuments } = documents.value;
  const documented = HashSet.fromIterable(Array.map(replyDocuments, ({ messageId }) => messageId));
  const promotedReplies = Array.filter(replies, ({ id }) => HashSet.has(documented, id));
  const postSlug = yield* slugifyPostTitle(title);
  const postEventId = deterministicUlid(
    thread.parent.createdAt.getTime(),
    `slack-post:${thread.parent.id}`,
  );
  const postId = `${postSlug}-${postEventId.slice(-8).toLowerCase()}`;
  const eventIds = replyEventIds(postEventId, promotedReplies);
  const placements = nestComments(
    Array.zipWith(promotedReplies, eventIds, (reply, eventId) => ({
      id: createId(),
      eventId,
      source: HashMap.unsafeGet(byId, reply.id),
    })),
  );
  const comments = Array.zipWith(
    Array.zip(promotedReplies, replyDocuments),
    placements,
    ([reply, document], placement) => ({
      ...placement,
      messageId: reply.id,
      content: document.content,
      createdAt: reply.createdAt,
      authorId: authorOf(reply),
    }),
  );
  const linked = HashSet.fromIterable([
    thread.parent.id,
    ...Array.map(comments, ({ messageId }) => messageId),
  ]);
  const linkedFiles = Array.filter(files, ({ messageId }) => HashSet.has(linked, messageId));
  const locations = [
    { messageId: thread.parent.id, uploadLocation: "Post" as const, locationId: postId },
    ...Array.map(comments, ({ id, messageId }) => ({
      messageId,
      uploadLocation: "Comment" as const,
      locationId: id,
    })),
  ];

  return Option.some<ThreadPromotionPlan>({
    parentId: thread.parent.id,
    postId,
    postEventId,
    title,
    content,
    authorId: authorOf(thread.parent),
    createdAt: thread.parent.createdAt,
    activitySortPath: Option.getOrElse(Array.last(eventIds), () => postEventId),
    comments,
    uploads: placeUploads(linkedFiles, locations),
    uploadedFiles: uploadedFileKeys(linkedFiles),
    sourceFileIds: Array.map(files, ({ sourceFileId }) => sourceFileId),
    memberReplied: Array.some(promotedReplies, ({ author }) => author.matchedMemberId !== null),
  });
});
