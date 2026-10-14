import type { ThreadCursor } from "#chatImport/chat/conversations";
import type { ChatCircleTarget, ChatSliceCursor } from "#chatImport/chat/types";
import type { ChatImportRow } from "#chatImport/types";
import type { CircleScope } from "#circleChat/types";
import { PrismaService } from "@reintersect/database";
import { MeilisearchService } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Duration, Effect, Option, Order, Predicate, Schedule } from "effect";
import { openImportCircle } from "#chatImport/chat/circle";
import { fileThreadsStep, foldIntoChat, skipStaleFold } from "#chatImport/chat/conversations";
import { loadMirroredMessages, loadMirrorPeers } from "#chatImport/chat/dedupe";
import { settleEmptyStreamHead } from "#chatImport/chat/head";
import { chunkCommentIds, planChatChunk } from "#chatImport/chat/plan";
import { loadChatChannels, loadChatSlice, loadChunkInputs } from "#chatImport/chat/slice";
import { writeChatChunk } from "#chatImport/chat/write";
import { advanceSmalltalkCursor, readSmalltalkCursor } from "#circleChat/smalltalk/cursor";
import { buildCommentDocument, COMMENT_SEARCH_INCLUDE } from "#jobs/meilisearch/commentDocuments";

export type ChatCirclePhase = "messages" | "threads";

export type ChatCircleStep =
  | { readonly _tag: "NotChat" }
  | { readonly _tag: "Done" }
  | {
      readonly _tag: "Continue";
      readonly phase: ChatCirclePhase;
      readonly after: Option.Option<ChatSliceCursor>;
      readonly threadAfter: Option.Option<ThreadCursor>;
    };

const CHUNK_RETRY = Schedule.exponential(Duration.millis(100)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(2)),
);

const isRetriedChunk = (error: unknown) =>
  Predicate.isTagged(error, "ChatChunkStale") || Predicate.isTagged(error, "ChatChunkConflict");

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

interface MaterializeSliceOptions {
  readonly chatImport: ChatImportRow;
  readonly target: ChatCircleTarget;
  readonly after: Option.Option<ChatSliceCursor>;
}

const materializeSlice = Effect.fn("chatImport.chat.materializeSlice")(function* ({
  chatImport,
  target,
  after,
}: MaterializeSliceOptions) {
  const channels = yield* loadChatChannels({
    importId: target.importId,
    teamId: target.teamId,
    windowStartAt: chatImport.windowStartAt,
  });
  const slice = yield* loadChatSlice({
    importId: target.importId,
    teamId: target.teamId,
    sourceChannelIds: Array.map(
      [...channels.open, ...channels.liveFolds],
      ({ sourceChannelId }) => sourceChannelId,
    ),
    after,
  });

  if (!Array.isNonEmptyReadonlyArray(slice.rows))
    return { written: 0, nextCursor: slice.nextCursor };

  const peers = yield* loadMirrorPeers(target);
  const commit = Effect.gen(function* () {
    const inputs = yield* loadChunkInputs({
      target,
      organizationId: chatImport.organizationId,
      rows: slice.rows,
      commentIds: chunkCommentIds(target, slice.rows),
    });
    const mirrored = yield* loadMirroredMessages({ peers, rows: slice.rows });
    const plan = yield* planChatChunk({ target, rows: slice.rows, ...inputs, mirrored });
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
  yield* Effect.annotateCurrentSpan({
    "chat_import.chat.slice_rows": slice.rows.length,
    "chat_import.chat.slice_unreadable": plan.unreadableArchiveIds.length,
  });

  return { written: plan.comments.length, nextCursor: slice.nextCursor };
});

interface FileConversationsOptions {
  readonly chatImport: ChatImportRow;
  readonly target: ChatCircleTarget;
  readonly circle: CircleScope;
  readonly threadAfter: Option.Option<ThreadCursor>;
}

const fileConversations = Effect.fn("chatImport.chat.fileConversations")(function* ({
  chatImport,
  target,
  circle,
  threadAfter,
}: FileConversationsOptions) {
  const channels = yield* loadChatChannels({
    importId: target.importId,
    teamId: target.teamId,
    windowStartAt: chatImport.windowStartAt,
  });

  yield* Effect.forEach(
    Option.isNone(threadAfter) ? channels.staleFolds : [],
    (channel) => skipStaleFold({ chatImport, channel }),
    { discard: true },
  );
  yield* Effect.forEach(
    Option.isNone(threadAfter) ? channels.liveFolds : [],
    (channel) => foldIntoChat({ chatImport, target, circle, channel }),
    { discard: true },
  );

  return yield* fileThreadsStep({ target, circle, after: threadAfter });
});

export interface RunChatCircleStepOptions {
  readonly chatImport: ChatImportRow;
  readonly teamId: string;
  readonly phase: ChatCirclePhase;
  readonly after: Option.Option<ChatSliceCursor>;
  readonly threadAfter: Option.Option<ThreadCursor>;
}

export const runChatCircleStep = Effect.fn("chatImport.chat.runCircleStep")(
  function* ({ chatImport, teamId, phase, after, threadAfter }: RunChatCircleStepOptions) {
    const circle = yield* openImportCircle(teamId);

    if (Option.isNone(circle)) return { _tag: "NotChat" } satisfies ChatCircleStep;

    const target: ChatCircleTarget = {
      importId: chatImport.id,
      teamId,
      scope: {
        provider: chatImport.provider,
        sourceWorkspaceId: chatImport.sourceWorkspaceId,
        importId: chatImport.id,
      },
    };

    yield* Effect.annotateCurrentSpan({
      "chat_import.id": chatImport.id,
      "chat_import.chat.team_id": teamId,
      "chat_import.chat.phase": phase,
    });

    if (phase === "messages") {
      const { nextCursor } = yield* materializeSlice({ chatImport, target, after });

      yield* settleEmptyStreamHead(teamId).pipe(Effect.when(() => Option.isNone(nextCursor)));

      return {
        _tag: "Continue",
        phase: Option.isSome(nextCursor) ? "messages" : "threads",
        after: nextCursor,
        threadAfter: Option.none(),
      } satisfies ChatCircleStep;
    }

    const filed = yield* fileConversations({
      chatImport,
      target,
      circle: circle.value,
      threadAfter,
    });

    return Option.match(filed.nextCursor, {
      onNone: (): ChatCircleStep => ({ _tag: "Done" }),
      onSome: (cursor): ChatCircleStep => ({
        _tag: "Continue",
        phase: "threads",
        after: Option.none(),
        threadAfter: Option.some(cursor),
      }),
    });
  },
  (effect) =>
    effect.pipe(
      Effect.catchTag("ChatCircleNotChatError", () =>
        Effect.succeed<ChatCircleStep>({ _tag: "NotChat" }),
      ),
    ),
);
