import type { FoldChatChannel, ThreadCursor } from "#chatImport/chat/conversations";
import type { ChatCircleTarget, ChatSliceRow, PlannedComment } from "#chatImport/chat/types";
import type { CircleScope } from "#circleChat/types";
import { foldedTitleText } from "@reintersect/chat-import/fold";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, HashSet, Option, Record } from "effect";
import {
  fileImportedConversation,
  fileThread,
  foldRequestKey,
  importedConversationPostId,
  threadRequestKey,
} from "#chatImport/chat/conversations";
import { indexImportedConversations } from "#chatImport/chat/search";

export interface FileLateCommentsOptions {
  readonly target: ChatCircleTarget;
  readonly circle: CircleScope;
  readonly folds: ReadonlyArray<FoldChatChannel>;
  readonly rows: ReadonlyArray<ChatSliceRow>;
  readonly comments: ReadonlyArray<PlannedComment>;
}

export const fileLateComments = Effect.fn("chatImport.chat.fileLateComments")(function* ({
  target,
  circle,
  folds,
  rows,
  comments,
}: FileLateCommentsOptions) {
  const db = yield* PrismaService;

  const commentByArchiveId = HashMap.fromIterable(
    Array.map(comments, ({ archiveId, id }) => [archiveId, id] as const),
  );
  const written = Array.filterMap(rows, (row) =>
    Option.map(HashMap.get(commentByArchiveId, row.id), (commentId) => ({ row, commentId })),
  );
  const foldByChannel = HashMap.fromIterable(
    Array.map(folds, (channel) => [channel.sourceChannelId, channel] as const),
  );
  const [loose, folded] = Array.partition(written, ({ row }) =>
    HashMap.has(foldByChannel, row.sourceChannelId),
  );
  const foldPostIds = yield* Effect.forEach(
    Record.toEntries(Array.groupBy(folded, ({ row }) => row.sourceChannelId)),
    ([sourceChannelId, entries]) =>
      Option.match(
        Option.filter(
          HashMap.get(foldByChannel, sourceChannelId),
          ({ foldedPostId }) => foldedPostId !== null,
        ),
        {
          onNone: () => Effect.succeed(Option.none<string>()),
          onSome: (channel) =>
            fileImportedConversation({
              circle,
              requestKey: foldRequestKey(target, sourceChannelId),
              title: foldedTitleText({ name: channel.name, purpose: channel.purpose }),
              commentIds: Array.map(entries, ({ commentId }) => commentId),
            }).pipe(Effect.map(({ postId }) => postId)),
        },
      ),
  );

  const units = Array.dedupeWith(
    Array.filterMap(loose, ({ row }) =>
      Option.map(
        Option.fromNullable(row.sourceThreadId),
        (sourceThreadId): ThreadCursor => ({
          sourceChannelId: row.sourceChannelId,
          sourceThreadId,
        }),
      ),
    ),
    (left: ThreadCursor, right: ThreadCursor) =>
      left.sourceChannelId === right.sourceChannelId &&
      left.sourceThreadId === right.sourceThreadId,
  );
  const postIdOf = (unit: ThreadCursor) =>
    importedConversationPostId(threadRequestKey(target, unit));
  const existing = yield* db.teamMessageBoardPost.findMany({
    where: { id: { in: Array.map(units, postIdOf) } },
    select: { id: true },
  });
  const existingIds = HashSet.fromIterable(Array.map(existing, ({ id }) => id));
  const threads = yield* Effect.forEach(
    Array.filter(units, (unit) => HashSet.has(existingIds, postIdOf(unit))),
    (unit) => fileThread({ target, circle, unit }),
  );

  yield* indexImportedConversations([
    ...Array.getSomes(foldPostIds),
    ...Array.getSomes(Array.map(threads, ({ postId }) => postId)),
  ]);
});
