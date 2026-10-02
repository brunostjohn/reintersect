import type {
  ActivityTransports,
  TaskChunkCallbacks,
  TaskChunkPage,
  TaskChunkPageReader,
  TaskChunkTransport,
  TaskOutputChunk,
  TaskOutputTarget,
  TaskPartChunk,
  TaskTarget,
} from "./types.ts";
import { Duration, Effect, Fiber, Match, Queue, Ref, Schedule } from "effect";
import { APIClient } from "$lib/effect/api";
import { ReintersectClientRuntime } from "$lib/effect/client";

export const TASK_CHUNK_POLL_INTERVAL = Duration.seconds(1);

const PAGE_RETRY = Schedule.exponential("500 millis").pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(4)),
);

type FollowOutcome = "read" | "failed" | "missing";

interface FollowChunksOptions<C> {
  readonly readPage: TaskChunkPageReader<C>;
  readonly callbacks: TaskChunkCallbacks<C>;
  readonly live: Ref.Ref<boolean>;
  readonly wakes: Queue.Queue<void>;
}

const followChunks = <C>({ readPage, callbacks, live, wakes }: FollowChunksOptions<C>) =>
  Effect.gen(function* () {
    const cursor = yield* Ref.make(0);

    const readNext = Effect.gen(function* () {
      const page = yield* readPage(yield* Ref.get(cursor)).pipe(
        Effect.retry({
          schedule: PAGE_RETRY,
          while: (error) => error._tag !== "NotFoundError" && error._tag !== "UnauthorizedError",
        }),
      );

      if (page.chunks.length > 0) callbacks.onChunks(page.chunks);

      yield* Ref.set(cursor, page.cursor);

      return page.hasMore;
    });

    const readAll = readNext.pipe(
      Effect.repeat({ while: (hasMore) => hasMore }),
      Effect.tap(() => Effect.sync(callbacks.onRead)),
      Effect.as<FollowOutcome>("read"),
      Effect.catchTag("NotFoundError", () =>
        Effect.sync(callbacks.onMissing).pipe(Effect.as<FollowOutcome>("missing")),
      ),
      Effect.catchAll(() =>
        Effect.sync(callbacks.onFailed).pipe(Effect.as<FollowOutcome>("failed")),
      ),
    );

    const pause = (outcome: FollowOutcome) =>
      Effect.flatMap(Ref.get(live), (polling) =>
        outcome === "read" && polling
          ? Effect.raceFirst(Effect.sleep(TASK_CHUNK_POLL_INTERVAL), Queue.take(wakes))
          : Queue.take(wakes),
      );

    yield* Queue.take(wakes);
    yield* readAll.pipe(
      Effect.tap((outcome) => (outcome === "missing" ? Effect.void : pause(outcome))),
      Effect.repeat({ until: (outcome) => outcome === "missing" }),
    );
  });

export const liveTaskChunkTransport =
  <C>(readPage: TaskChunkPageReader<C>): TaskChunkTransport<C> =>
  (callbacks) => {
    const live = Effect.runSync(Ref.make(false));
    const wakes = Effect.runSync(Queue.sliding<void>(1));
    const fiber = ReintersectClientRuntime.runFork(
      followChunks({ readPage, callbacks, live, wakes }).pipe(Effect.withSpan("agents.taskChunks")),
    );

    return {
      follow: (polling) => {
        Effect.runSync(Ref.set(live, polling));
        Queue.unsafeOffer(wakes, undefined);
      },
      stop: () => ReintersectClientRuntime.runFork(Fiber.interrupt(fiber)),
    };
  };

const taskPartsPage =
  ({ conversationId, taskId }: TaskTarget) =>
  (afterCursor: number) =>
    Effect.flatMap(APIClient, (client) =>
      client.ChatTasks.taskParts({
        path: { id: conversationId, taskId },
        urlParams: { afterCursor },
      }),
    ).pipe(Effect.map((page) => page as TaskChunkPage<TaskPartChunk>));

const taskOutputPage = (target: TaskOutputTarget) => (afterCursor: number) =>
  Effect.flatMap(APIClient, (client) =>
    Match.value(target).pipe(
      Match.when({ kind: "taskOutput" }, ({ conversationId, taskId }) =>
        client.ChatTasks.taskOutput({
          path: { id: conversationId, taskId },
          urlParams: { afterCursor },
        }),
      ),
      Match.when({ kind: "commandOutput" }, ({ conversationId, commandId }) =>
        client.Chat.codingCommandOutput({
          path: { id: conversationId, commandId },
          urlParams: { afterCursor },
        }),
      ),
      Match.exhaustive,
    ),
  );

export const LIVE_ACTIVITY_TRANSPORTS: ActivityTransports = {
  parts: (target) => liveTaskChunkTransport<TaskPartChunk>(taskPartsPage(target)),
  output: (target) => liveTaskChunkTransport<TaskOutputChunk>(taskOutputPage(target)),
};
