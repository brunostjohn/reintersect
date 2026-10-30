import type { ChatCircleTarget, ChatSliceRow } from "#chatImport/chat/types";
import type { ChatImportRow } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { MeilisearchService } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import {
  Array,
  Clock,
  Duration,
  Effect,
  HashSet,
  Option,
  Order,
  Predicate,
  Schedule,
} from "effect";
import { loadMirroredMessages, loadMirrorPeers } from "#chatImport/chat/dedupe";
import { chunkCommentIds, planChatChunk } from "#chatImport/chat/plan";
import { loadChunkInputs } from "#chatImport/chat/slice";
import { writeChatChunk } from "#chatImport/chat/write";
import { advanceSmalltalkCursor, readSmalltalkCursor } from "#circleChat/smalltalk/cursor";
import { buildCommentDocument, COMMENT_SEARCH_INCLUDE } from "#jobs/meilisearch/commentDocuments";

const CHUNK_RETRY = Schedule.exponential(Duration.millis(100)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(2)),
);

const isRetriedChunk = (error: unknown) =>
  Predicate.isTagged(error, "ChatChunkStale") || Predicate.isTagged(error, "ChatChunkConflict");

export const chatCircleTarget = (chatImport: ChatImportRow, teamId: string) => ({
  importId: chatImport.id,
  teamId,
  scope: {
    provider: chatImport.provider,
    sourceWorkspaceId: chatImport.sourceWorkspaceId,
    importId: chatImport.id,
  },
});

const indexChatRows = Effect.fn("chatImport.chat.indexRows")(function* (
  commentIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;
  const meilisearch = yield* MeilisearchService;

  if (!Array.isNonEmptyReadonlyArray(commentIds)) return;

  const comments = yield* db.teamMessageBoardPostComment.findMany({
    where: { id: { in: [...commentIds] } },
    include: COMMENT_SEARCH_INCLUDE,
  });
  const documents = yield* Effect.forEach(comments, (comment) =>
    buildCommentDocument(comment).pipe(
      Effect.catchTags({
        ConvertToTextError: () => Effect.succeedNone,
        MarkdownConvertError: () => Effect.succeedNone,
      }),
    ),
  ).pipe(Effect.map(Array.getSomes));

  if (!Array.isNonEmptyReadonlyArray(documents)) return;

  const task = yield* meilisearch.comments.updateDocuments(documents);

  yield* meilisearch.waitForTask(task.taskUid);
});

export interface MaterializeChatRowsOptions {
  readonly chatImport: ChatImportRow;
  readonly target: ChatCircleTarget;
  readonly rows: ReadonlyArray<ChatSliceRow>;
}

export const materializeChatRows = Effect.fn("chatImport.chat.materializeRows")(function* ({
  chatImport,
  target,
  rows,
}: MaterializeChatRowsOptions) {
  const db = yield* PrismaService;

  const peers = yield* loadMirrorPeers(target);
  const commit = Effect.gen(function* () {
    const open = yield* db.chatArchiveMessage.findMany({
      where: {
        id: { in: Array.map(rows, ({ id }) => id) },
        materializedAt: null,
        promotedAt: null,
      },
      select: { id: true },
    });
    const openIds = HashSet.fromIterable(Array.map(open, ({ id }) => id));
    const pending = Array.filter(rows, ({ id }) => HashSet.has(openIds, id));
    const inputs = yield* loadChunkInputs({
      target,
      organizationId: chatImport.organizationId,
      rows: pending,
      commentIds: chunkCommentIds(target, pending),
    });
    const mirrored = yield* loadMirroredMessages({ peers, rows: pending });
    const plan = yield* planChatChunk({ target, rows: pending, ...inputs, mirrored });
    const materializedAt = new Date(yield* Clock.currentTimeMillis);

    yield* writeChatChunk({
      importId: target.importId,
      teamId: target.teamId,
      plan,
      materializedAt,
    });

    return plan;
  });
  const plan = yield* commit.pipe(Effect.retry({ schedule: CHUNK_RETRY, while: isRetriedChunk }));

  yield* indexChatRows(Array.map(plan.comments, ({ id }) => id)).pipe(
    logAndIgnoreFailure({
      label: "Failed to index imported chat messages",
      context: { importId: target.importId, teamId: target.teamId },
    }),
  );

  const cursor = yield* readSmalltalkCursor(target.teamId);
  const newest = Array.match(plan.entries, {
    onEmpty: () => Option.none<string>(),
    onNonEmpty: (entries) =>
      Option.some(
        Array.max(
          Array.map(entries, ({ id }) => id),
          Order.string,
        ),
      ),
  });

  yield* Effect.transposeMapOption(
    Option.filter(newest, () => Option.isNone(cursor)),
    (entryId) => advanceSmalltalkCursor({ teamId: target.teamId, entryId }),
  );

  return plan;
});
