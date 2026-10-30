import type {
  ChatChunkPlan,
  ChatCircleTarget,
  ChatSliceRow,
  PlannedComment,
  PlannedReaction,
} from "#chatImport/chat/types";
import type { PromotionFile } from "#chatImport/promotionContent";
import { customReactionKey } from "@reintersect/effect/schema";
import { normalizeSlackEmojiName } from "@reintersect/slack-export/emoji";
import { Array, Effect, HashMap, HashSet, Option, pipe, Schema } from "effect";
import { chatMessageDocument } from "#chatImport/chat/document";
import { importedCommentId, importedEntryId, importedReactionId } from "#chatImport/chat/ids";

const THREAD_REPLY_KINDS: ReadonlyArray<string> = ["threadReply", "broadcast"];

const ArchiveReactionsSchema = Schema.Array(
  Schema.Struct({
    name: Schema.String,
    unicode: Schema.NullOr(Schema.String),
    sourceUserIds: Schema.Array(Schema.String),
  }),
);

export interface ChunkFile extends PromotionFile {
  readonly sourceFileId: string;
}

export const mirrorKey = (sourceChannelId: string, sourceMessageId: string) =>
  `${sourceChannelId}/${sourceMessageId}`;

export const commentIdOf = (target: ChatCircleTarget, row: ChatSliceRow) =>
  importedCommentId({
    scope: target.scope,
    teamId: target.teamId,
    sourceChannelId: row.sourceChannelId,
    sourceMessageId: row.sourceMessageId,
  });

export const replySourceOf = (row: ChatSliceRow) =>
  pipe(
    Option.fromNullable(row.replyToSourceMessageId),
    Option.orElse(() =>
      Option.filter(
        Option.fromNullable(row.sourceThreadId),
        () => row.provider === "slack" && Array.contains(THREAD_REPLY_KINDS, row.kind),
      ),
    ),
    Option.filter((sourceMessageId) => sourceMessageId !== row.sourceMessageId),
  );

export const replyTargetOf = (target: ChatCircleTarget, row: ChatSliceRow) =>
  Option.map(replySourceOf(row), (sourceMessageId) =>
    importedCommentId({
      scope: target.scope,
      teamId: target.teamId,
      sourceChannelId: row.sourceChannelId,
      sourceMessageId,
    }),
  );

export const chunkCommentIds = (target: ChatCircleTarget, rows: ReadonlyArray<ChatSliceRow>) =>
  Array.dedupe([
    ...Array.map(rows, (row) => commentIdOf(target, row)),
    ...Array.filterMap(rows, (row) => replyTargetOf(target, row)),
  ]);

export const reactorIdsOf = (rows: ReadonlyArray<ChatSliceRow>) =>
  pipe(
    Array.flatMap(rows, ({ reactions }) =>
      Option.getOrElse(Schema.decodeUnknownOption(ArchiveReactionsSchema)(reactions), () => []),
    ),
    Array.flatMap(({ sourceUserIds }) => sourceUserIds),
    Array.dedupe,
  );

export const reactionNamesOf = (rows: ReadonlyArray<ChatSliceRow>) =>
  pipe(
    Array.flatMap(rows, ({ reactions }) =>
      Option.getOrElse(Schema.decodeUnknownOption(ArchiveReactionsSchema)(reactions), () => []),
    ),
    Array.filter(({ unicode }) => unicode === null),
    Array.filterMap(({ name }) => normalizeSlackEmojiName(name)),
    Array.dedupe,
  );

export interface PlanChatChunkOptions {
  readonly target: ChatCircleTarget;
  readonly rows: ReadonlyArray<ChatSliceRow>;
  readonly files: ReadonlyArray<ChunkFile>;
  readonly authors: HashMap.HashMap<string, string>;
  readonly reactors: HashMap.HashMap<string, string>;
  readonly customEmoji: HashMap.HashMap<string, string>;
  readonly existingCommentIds: HashSet.HashSet<string>;
  readonly mirrored: HashSet.HashSet<string>;
}

interface ReactionsOfOptions {
  readonly row: ChatSliceRow;
  readonly commentId: string;
  readonly reactors: HashMap.HashMap<string, string>;
  readonly customEmoji: HashMap.HashMap<string, string>;
}

const reactionsOf = ({ row, commentId, reactors, customEmoji }: ReactionsOfOptions) =>
  pipe(
    Option.getOrElse(Schema.decodeUnknownOption(ArchiveReactionsSchema)(row.reactions), () => []),
    Array.flatMap(({ name, unicode, sourceUserIds }) => {
      const emoji = Option.orElse(Option.fromNullable(unicode), () =>
        pipe(
          normalizeSlackEmojiName(name),
          Option.flatMap((normalized) => HashMap.get(customEmoji, normalized)),
          Option.map(customReactionKey),
        ),
      );

      return Option.match(emoji, {
        onNone: () => Array.empty<PlannedReaction>(),
        onSome: (key) =>
          Array.filterMap(sourceUserIds, (sourceUserId) =>
            Option.map(
              HashMap.get(reactors, sourceUserId),
              (actorId): PlannedReaction => ({
                id: importedReactionId({ commentId, emoji: key, actorId }),
                commentId,
                emoji: key,
                actorId,
                createdAt: row.createdAt,
              }),
            ),
          ),
      });
    }),
    Array.dedupeWith((left, right) => left.id === right.id),
  );

export const planChatChunk = Effect.fn("chatImport.chat.planChunk")(function* ({
  target,
  rows,
  files,
  authors,
  reactors,
  customEmoji,
  existingCommentIds,
  mirrored,
}: PlanChatChunkOptions) {
  const [fresh, duplicates] = Array.partition(
    rows,
    (row) =>
      HashSet.has(existingCommentIds, commentIdOf(target, row)) ||
      HashSet.has(mirrored, mirrorKey(row.sourceChannelId, row.sourceMessageId)),
  );
  const documents = yield* Effect.forEach(fresh, (row) =>
    chatMessageDocument({ message: row, files }).pipe(Effect.map((content) => ({ row, content }))),
  );
  const [unreadable, readable] = Array.partition(documents, ({ content }) =>
    Option.isSome(content),
  );
  const drafted = Array.filterMap(readable, ({ row, content }) =>
    Option.all({
      content,
      authorId: HashMap.get(authors, row.author.id),
    }).pipe(Option.map((resolved) => ({ row, id: commentIdOf(target, row), ...resolved }))),
  );
  const reachable = HashSet.union(
    existingCommentIds,
    HashSet.fromIterable(Array.map(drafted, ({ id }) => id)),
  );
  const comments = Array.map(
    drafted,
    ({ row, id, content, authorId }): PlannedComment => ({
      id,
      archiveId: row.id,
      content,
      replyToMessageId: Option.getOrNull(
        Option.filter(replyTargetOf(target, row), (replyId) => HashSet.has(reachable, replyId)),
      ),
      authorId,
      createdAt: row.createdAt,
      editedAt: row.editedAt,
    }),
  );
  const linked = HashSet.fromIterable(Array.map(comments, ({ archiveId }) => archiveId));
  const commentByArchiveId = HashMap.fromIterable(
    Array.map(comments, ({ archiveId, id }) => [archiveId, id] as const),
  );
  const linkedFiles = Array.filter(files, ({ messageId }) => HashSet.has(linked, messageId));

  return {
    comments,
    entries: Array.map(comments, ({ id, createdAt }) => ({
      id: importedEntryId({ createdAtMs: createdAt.getTime(), commentId: id }),
      messageId: id,
      createdAt,
    })),
    reactions: Array.flatMap(drafted, ({ row, id }) =>
      reactionsOf({ row, commentId: id, reactors, customEmoji }),
    ),
    uploads: Array.filterMap(linkedFiles, ({ messageId, status, fileUploadId }) =>
      Option.all({
        fileUploadId: Option.filter(Option.fromNullable(fileUploadId), () => status === "uploaded"),
        commentId: HashMap.get(commentByArchiveId, messageId),
      }),
    ),
    duplicateArchiveIds: Array.map(duplicates, ({ id }) => id),
    unreadableArchiveIds: [
      ...Array.map(unreadable, ({ row }) => row.id),
      ...Array.filterMap(readable, ({ row }) =>
        Option.liftPredicate(row.id, (archiveId) => !HashSet.has(linked, archiveId)),
      ),
    ],
    sourceFileIds: Array.dedupe(Array.map(linkedFiles, ({ sourceFileId }) => sourceFileId)),
    uploadedFiles: linkedFiles,
  } satisfies ChatChunkPlan;
});
