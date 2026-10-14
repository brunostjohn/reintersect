import type { ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { writeAppStreamLogEntries } from "@reintersect/database/appStreamLog";
import { deterministicUlid, isUlid } from "@reintersect/database/ulid";
import { Array, Effect, HashSet, Option, pipe, Schema } from "effect";
import { workspaceFilter } from "./mediaDiscovery";

export const APP_LOG_ROWS_PER_STEP = 500;

const APP_LOG_STEP_TIMEOUT_MS = 60_000;

const LogCheckpointSchema = Schema.Struct({
  phase: Schema.Literal("threads", "events"),
  after: Schema.NullOr(Schema.String),
  threads: Schema.Number,
  events: Schema.Number,
});

type LogCheckpoint = typeof LogCheckpointSchema.Type;

const UNSTARTED: LogCheckpoint = { phase: "threads", after: null, threads: 0, events: 0 };

interface LogStepOptions {
  readonly stream: { readonly id: string; readonly teamId: string };
  readonly cutoff: Date;
  readonly checkpoint: LogCheckpoint;
}

const lastIdOr = (rows: ReadonlyArray<{ readonly id: string }>, fallback: string | null) =>
  pipe(
    Array.last(rows),
    Option.map(({ id }) => id),
    Option.getOrElse(() => fallback),
  );

const logThreadStarts = Effect.fn("backfills.appStreamLog.threadStarts")(function* ({
  stream,
  cutoff,
  checkpoint,
}: LogStepOptions) {
  const db = yield* PrismaService;

  const posts = yield* db.teamMessageBoardPost.findMany({
    where: {
      appStreamId: stream.id,
      createdAt: { lte: cutoff },
      id: checkpoint.after === null ? undefined : { gt: checkpoint.after },
    },
    select: { id: true, createdAt: true },
    orderBy: { id: "asc" },
    take: APP_LOG_ROWS_PER_STEP,
  });
  const logged = yield* db.appStreamLogEntry.findMany({
    where: { postId: { in: Array.map(posts, ({ id }) => id) }, commentId: null },
    select: { postId: true },
  });
  const loggedPostIds = HashSet.fromIterable(Array.map(logged, ({ postId }) => postId));
  const written = yield* writeAppStreamLogEntries(
    Array.filterMap(posts, ({ id, createdAt }) =>
      HashSet.has(loggedPostIds, id)
        ? Option.none()
        : Option.some({
            id: deterministicUlid(createdAt.getTime(), id),
            teamId: stream.teamId,
            appStreamId: stream.id,
            postId: id,
            commentId: null,
            createdAt,
          }),
    ),
  );
  const threads = checkpoint.threads + written;

  return {
    finished: false,
    checkpoint:
      posts.length === APP_LOG_ROWS_PER_STEP
        ? { ...checkpoint, after: lastIdOr(posts, checkpoint.after), threads }
        : { ...checkpoint, phase: "events" as const, after: null, threads },
  };
});

const logLaterEvents = Effect.fn("backfills.appStreamLog.laterEvents")(function* ({
  stream,
  cutoff,
  checkpoint,
}: LogStepOptions) {
  const db = yield* PrismaService;

  const replies = yield* db.teamMessageBoardPostComment.findMany({
    where: {
      post: { appStreamId: stream.id },
      author: { kind: "app", appStreamId: stream.id },
      createdAt: { lte: cutoff },
      id: checkpoint.after === null ? undefined : { gt: checkpoint.after },
    },
    select: { id: true, postId: true, createdAt: true, event: { select: { id: true } } },
    orderBy: { id: "asc" },
    take: APP_LOG_ROWS_PER_STEP,
  });
  const written = yield* writeAppStreamLogEntries(
    Array.filterMap(replies, ({ id, postId, createdAt, event }) =>
      Option.map(Option.fromNullable(postId), (threadId) => ({
        id: pipe(
          Option.fromNullable(event?.id),
          Option.filter(isUlid),
          Option.getOrElse(() => deterministicUlid(createdAt.getTime(), id)),
        ),
        teamId: stream.teamId,
        appStreamId: stream.id,
        postId: threadId,
        commentId: id,
        createdAt,
      })),
    ),
  );

  return {
    finished: replies.length < APP_LOG_ROWS_PER_STEP,
    checkpoint: {
      ...checkpoint,
      after: lastIdOr(replies, checkpoint.after),
      events: checkpoint.events + written,
    },
  };
});

export const processAppStreamLog = Effect.fn("backfills.appStreamLog.process")(function* (
  request: ProcessBackfillOptions,
) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan("appStreamId", request.target.id);

  const checkpoint = yield* Schema.decodeUnknown(Schema.NullOr(LogCheckpointSchema))(
    request.checkpoint,
  );

  return yield* db.$transaction(
    Effect.gen(function* () {
      const stream = yield* db.appStream
        .findFirst({
          where: {
            id: request.target.id,
            createdAt: { lte: request.cutoff },
            team: { orgId: workspaceFilter(request.scope) },
          },
          select: { id: true, teamId: true },
        })
        .pipe(Effect.map(Option.fromNullable));

      if (Option.isNone(stream))
        return { status: "skipped", reason: "missing_or_out_of_scope" } as const;

      const options = {
        stream: stream.value,
        cutoff: request.cutoff,
        checkpoint: checkpoint ?? UNSTARTED,
      };
      const step = yield* Effect.if(options.checkpoint.phase === "threads", {
        onTrue: () => logThreadStarts(options),
        onFalse: () => logLaterEvents(options),
      });

      if (!step.finished) return { status: "pending", checkpoint: step.checkpoint } as const;

      const { threads, events } = step.checkpoint;

      if (threads + events === 0) return { status: "skipped", reason: "nothing_to_write" } as const;

      return { status: "succeeded", metrics: { threads, events } } as const;
    }),
    { timeout: APP_LOG_STEP_TIMEOUT_MS },
  );
});
