import type { TaskOutputChunk, TaskOutputTarget } from "./types";
import { Duration, Effect, Fiber, Match, Queue, Ref, Schedule } from "effect";
import { APIClient } from "@/lib/effect/api";
import { ReintersectClientRuntime } from "@/lib/effect/client";

const POLL_INTERVAL = Duration.seconds(1);

const PAGE_RETRY = Schedule.exponential("500 millis").pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(4)),
);

type FollowOutcome = "read" | "failed" | "missing";

export interface TaskOutputCallbacks {
  readonly onChunks: (chunks: ReadonlyArray<TaskOutputChunk>) => void;
  readonly onRead: () => void;
  readonly onMissing: () => void;
  readonly onFailed: () => void;
}

export interface TaskOutputHandle {
  readonly follow: (live: boolean) => void;
  readonly stop: () => void;
}

interface FollowOptions {
  readonly target: TaskOutputTarget;
  readonly callbacks: TaskOutputCallbacks;
  readonly live: Ref.Ref<boolean>;
  readonly wakes: Queue.Queue<void>;
}

const readPage = (target: TaskOutputTarget, afterCursor: number) =>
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

const followOutput = ({ target, callbacks, live, wakes }: FollowOptions) =>
  Effect.gen(function* () {
    const cursor = yield* Ref.make(0);

    const readNext = Effect.gen(function* () {
      const page = yield* readPage(target, yield* Ref.get(cursor)).pipe(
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
          ? Effect.raceFirst(Effect.sleep(POLL_INTERVAL), Queue.take(wakes))
          : Queue.take(wakes),
      );

    yield* Queue.take(wakes);
    yield* readAll.pipe(
      Effect.tap((outcome) => (outcome === "missing" ? Effect.void : pause(outcome))),
      Effect.repeat({ until: (outcome) => outcome === "missing" }),
    );
  });

export const openTaskOutput = (
  target: TaskOutputTarget,
  callbacks: TaskOutputCallbacks,
): TaskOutputHandle => {
  const live = Effect.runSync(Ref.make(false));
  const wakes = Effect.runSync(Queue.sliding<void>(1));
  const fiber = ReintersectClientRuntime.runFork(
    followOutput({ target, callbacks, live, wakes }).pipe(Effect.withSpan("agents.taskOutput")),
  );

  return {
    follow: (polling) => {
      Effect.runSync(Ref.set(live, polling));
      Queue.unsafeOffer(wakes, undefined);
    },
    stop: () => {
      ReintersectClientRuntime.runFork(Fiber.interrupt(fiber));
    },
  };
};
