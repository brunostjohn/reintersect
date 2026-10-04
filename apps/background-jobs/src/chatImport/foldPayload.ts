import type { JSONContent } from "@tiptap/core";
import type { FoldChannelText } from "#chatImport/foldContent";
import type { FoldAuthor, FoldEntry, FoldPlan, FoldRow } from "#chatImport/foldPlan";
import type { PromotionFile, PromotionMessage } from "#chatImport/promotionContent";
import { createId } from "@paralleldrive/cuid2";
import { buildSortPath, deterministicUlid } from "@reintersect/database/ulid";
import { slugifyPostTitle } from "@reintersect/tiptap/utils";
import { Array, Effect, Equal, HashMap, HashSet, Option, pipe } from "effect";
import { buildFoldDocuments } from "#chatImport/foldContent";
import { isTopLevelKind } from "#chatImport/foldPlan";
import { replyEventIds } from "#chatImport/promotion";

export interface FoldMessage extends PromotionMessage {
  readonly pinned: boolean;
}

export interface FoldFile extends PromotionFile {
  readonly sourceFileId: string;
}

interface Placement {
  readonly index: number;
  readonly commentId: string;
  readonly eventId: string;
}

interface PlacedComment extends Placement {
  readonly sortPath: string;
  readonly parent: Option.Option<Placement>;
  readonly row: FoldRow;
  readonly content: JSONContent;
}

interface FoldLocation {
  readonly messageId: string;
  readonly uploadLocation: "Post" | "Comment";
  readonly locationId: string;
}

const uploadedId = (file: FoldFile) =>
  Option.filter(Option.fromNullable(file.fileUploadId), () => file.status === "uploaded");

const uploadFingerprints = (files: ReadonlyArray<FoldFile>) =>
  HashSet.fromIterable(
    Array.map(
      files,
      (file) =>
        `${file.messageId}/${file.sourceFileId}/${Option.getOrElse(uploadedId(file), () => "")}`,
    ),
  );

export const sameUploads = (left: ReadonlyArray<FoldFile>, right: ReadonlyArray<FoldFile>) =>
  Equal.equals(uploadFingerprints(left), uploadFingerprints(right));

interface PlaceCommentsOptions {
  readonly entries: ReadonlyArray<FoldEntry>;
  readonly eventIds: ReadonlyArray<string>;
  readonly documents: HashMap.HashMap<string, JSONContent>;
}

const placeComments = ({ entries, eventIds, documents }: PlaceCommentsOptions) => {
  const placed = Array.map(Array.zip(entries, eventIds), ([entry, eventId], index) => ({
    entry,
    placement: { index, commentId: createId(), eventId },
  }));
  const parents = HashMap.fromIterable(
    pipe(
      placed,
      Array.filter(({ entry }) => isTopLevelKind(entry.row.kind)),
      Array.map(({ entry, placement }) => [entry.row.sourceMessageId, placement] as const),
    ),
  );

  return Array.map(
    placed,
    ({ entry: { row, parentSourceMessageId }, placement }): PlacedComment => {
      const parent = pipe(
        parentSourceMessageId,
        Option.flatMap((id) => HashMap.get(parents, id)),
        Option.filter(({ index }) => index < placement.index),
      );

      return {
        ...placement,
        sortPath: Option.match(parent, {
          onNone: () => placement.eventId,
          onSome: ({ eventId }) => buildSortPath(eventId, placement.eventId),
        }),
        parent,
        row,
        content: HashMap.unsafeGet(documents, row.id),
      };
    },
  );
};

const foldUploads = (files: ReadonlyArray<FoldFile>, locations: ReadonlyArray<FoldLocation>) => {
  const filesByMessage = HashMap.fromIterable(
    Object.entries(Array.groupBy(files, ({ messageId }) => messageId)),
  );
  const uploads = pipe(
    locations,
    Array.flatMap((location) =>
      pipe(
        HashMap.get(filesByMessage, location.messageId),
        Option.getOrElse(() => Array.empty<FoldFile>()),
        Array.filterMap((file) =>
          Option.map(uploadedId(file), (fileUploadId) => ({ ...location, fileUploadId })),
        ),
      ),
    ),
    Array.dedupeWith((left, right) => left.fileUploadId === right.fileUploadId),
  );

  return {
    fileUploadIds: Array.map(uploads, ({ fileUploadId }) => fileUploadId),
    uploadLocations: Array.map(uploads, ({ uploadLocation }) => uploadLocation),
    locationIds: Array.map(uploads, ({ locationId }) => locationId),
  };
};

interface BuildFoldPayloadOptions {
  readonly channel: FoldChannelText;
  readonly plan: FoldPlan;
  readonly messages: HashMap.HashMap<string, FoldMessage>;
  readonly files: ReadonlyArray<FoldFile>;
  readonly authors: HashMap.HashMap<string, string>;
}

export const buildFoldPayload = Effect.fn("chatImport.buildFoldPayload")(function* ({
  channel,
  plan,
  messages,
  files,
  authors,
}: BuildFoldPayloadOptions) {
  const messageOf = ({ id }: FoldRow) => HashMap.unsafeGet(messages, id);
  const authorOf = (author: FoldAuthor) => HashMap.unsafeGet(authors, author.id);
  const kickoff = messageOf(plan.kickoff);
  const replies = Array.map(plan.entries, ({ row }) => messageOf(row));
  const documents = yield* buildFoldDocuments({
    channel,
    kickoff,
    replies,
    files,
    pinned: Array.filter([kickoff, ...replies], ({ pinned }) => pinned),
  });

  if (Option.isNone(documents)) return Option.none();

  const { title, content, replies: replyDocuments } = documents.value;
  const replyContent = HashMap.fromIterable(
    Array.map(replyDocuments, ({ messageId, content: reply }) => [messageId, reply] as const),
  );
  const entries = Array.filter(plan.entries, ({ row }) => HashMap.has(replyContent, row.id));
  const postSlug = yield* slugifyPostTitle(title);
  const postEventId = deterministicUlid(plan.startedAt.getTime(), `slack-fold:${plan.kickoff.id}`);
  const postId = `${postSlug}-${postEventId.slice(-8).toLowerCase()}`;
  const eventIds = replyEventIds(
    postEventId,
    Array.map(entries, ({ row }) => row),
  );
  const comments = placeComments({ entries, eventIds, documents: replyContent });

  return Option.some({
    post: {
      id: postId,
      messageId: plan.kickoff.id,
      title,
      content,
      authorId: authorOf(plan.kickoff.author),
      createdAt: plan.startedAt,
      eventId: postEventId,
      activitySortPath: Option.getOrElse(Array.last(eventIds), () => postEventId),
    },
    comments: Array.map(comments, (comment) => ({
      id: comment.commentId,
      content: comment.content,
      postId,
      createdAt: comment.row.createdAt,
      updatedAt: comment.row.createdAt,
      authorId: authorOf(comment.row.author),
      repliesToId: Option.getOrNull(Option.map(comment.parent, ({ commentId }) => commentId)),
    })),
    events: Array.map(comments, (comment) => ({
      id: comment.eventId,
      kind: "reply" as const,
      rootPostId: postId,
      parentId: Option.getOrNull(Option.map(comment.parent, ({ eventId }) => eventId)),
      sortPath: comment.sortPath,
      replyId: comment.commentId,
    })),
    links: {
      messageIds: Array.map(comments, ({ row }) => row.id),
      commentIds: Array.map(comments, ({ commentId }) => commentId),
    },
    uploads: foldUploads(files, [
      { messageId: plan.kickoff.id, uploadLocation: "Post", locationId: postId },
      ...Array.map(comments, ({ row, commentId }) => ({
        messageId: row.id,
        uploadLocation: "Comment" as const,
        locationId: commentId,
      })),
    ]),
    sourceFileIds: Array.fromIterable(
      HashSet.fromIterable(Array.map(files, ({ sourceFileId }) => sourceFileId)),
    ),
    files,
    replies: comments.length,
    botReplies: Array.filter(comments, ({ row }) => row.author.isBot).length,
    memberReplied: Array.some(comments, ({ row }) => row.author.matchedMemberId !== null),
  });
});

export type FoldPayload = Option.Option.Value<
  Effect.Effect.Success<ReturnType<typeof buildFoldPayload>>
>;
