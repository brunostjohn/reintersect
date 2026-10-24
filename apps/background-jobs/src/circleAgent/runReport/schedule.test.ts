import type { CircleAgentRunReportPayload } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Layer, Ref } from "effect";
import { scheduleRunReport } from "./schedule";
import { CircleAgentRunReportScheduling } from "./types";

const recordingScheduler = Effect.gen(function* () {
  const scheduled = yield* Ref.make<ReadonlyArray<CircleAgentRunReportPayload>>([]);
  const layer = Layer.succeed(CircleAgentRunReportScheduling, {
    scheduleRunReport: (payload) => Ref.update(scheduled, Array.append(payload)),
    scheduleRunReportAfterBusyThread: () => Effect.void,
  });

  return { scheduled: Ref.get(scheduled), layer };
});

const ended = { runId: "run-1", streamId: "stream-1", postId: "post-1" };

describe("scheduleRunReport", () => {
  it.effect("schedules a report when a conversation's run succeeds", () =>
    Effect.gen(function* () {
      const recorder = yield* recordingScheduler;

      yield* scheduleRunReport({ ...ended, failed: false, cancelled: false }).pipe(
        Effect.provide(recorder.layer),
      );

      expect(yield* recorder.scheduled).toEqual([
        { runId: "run-1", streamId: "stream-1", postId: "post-1", failed: false },
      ]);
    }),
  );

  it.effect("schedules a report that carries the failure when the run fails", () =>
    Effect.gen(function* () {
      const recorder = yield* recordingScheduler;

      yield* scheduleRunReport({ ...ended, failed: true, cancelled: false }).pipe(
        Effect.provide(recorder.layer),
      );

      expect(yield* recorder.scheduled).toEqual([
        { runId: "run-1", streamId: "stream-1", postId: "post-1", failed: true },
      ]);
    }),
  );

  it.effect("schedules nothing when a person stopped the run", () =>
    Effect.gen(function* () {
      const recorder = yield* recordingScheduler;

      yield* scheduleRunReport({ ...ended, failed: false, cancelled: true }).pipe(
        Effect.provide(recorder.layer),
      );

      expect(yield* recorder.scheduled).toEqual([]);
    }),
  );

  it.effect("schedules nothing for a run that no conversation started", () =>
    Effect.gen(function* () {
      const recorder = yield* recordingScheduler;

      yield* scheduleRunReport({ ...ended, postId: null, failed: false, cancelled: false }).pipe(
        Effect.provide(recorder.layer),
      );

      expect(yield* recorder.scheduled).toEqual([]);
    }),
  );

  it.effect("ignores a failed enqueue so the generation still finishes", () =>
    Effect.gen(function* () {
      const failing = Layer.succeed(CircleAgentRunReportScheduling, {
        scheduleRunReport: () => Effect.die("queue down"),
        scheduleRunReportAfterBusyThread: () => Effect.void,
      });

      const exit = yield* scheduleRunReport({ ...ended, failed: false, cancelled: false }).pipe(
        Effect.provide(failing),
        Effect.exit,
      );

      expect(exit._tag).toBe("Success");
    }),
  );
});
