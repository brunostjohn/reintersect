import type { captureCheckIn } from "@sentry/node";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Equal, Exit, Schema } from "effect";
import { vi } from "vitest";
import { withCronCheckIn } from "./cronCheckIn";

const CRON = {
  pattern: "0 21 * * *",
  schedulerId: "nightly-test-job",
  tz: "America/Los_Angeles",
} as const;

const LOCAL_DEVELOPMENT_CRON = {
  ...CRON,
  monitorInLocalDevelopment: true,
  schedulerId: "nightly-test-job-local-five-minute",
} as const;

class TestJobError extends Schema.TaggedError<TestJobError>()("TestJobError", {
  message: Schema.String,
}) {}

const makeCapture = () => vi.fn<typeof captureCheckIn>(() => "check-in-1");

describe("withCronCheckIn", () => {
  it.effect("emits in-progress and ok check-ins around a successful job", () =>
    Effect.gen(function* () {
      const capture = makeCapture();

      const result = yield* withCronCheckIn({
        capture,
        cron: CRON,
        effect: Effect.succeed("done"),
        enabled: true,
      });

      expect(result).toBe("done");
      expect(capture).toHaveBeenNthCalledWith(
        1,
        { monitorSlug: CRON.schedulerId, status: "in_progress" },
        {
          checkinMargin: 30,
          failureIssueThreshold: 1,
          maxRuntime: 60,
          schedule: { type: "crontab", value: CRON.pattern },
          timezone: CRON.tz,
        },
      );
      expect(capture).toHaveBeenNthCalledWith(2, {
        checkInId: "check-in-1",
        monitorSlug: CRON.schedulerId,
        status: "ok",
      });
    }),
  );

  it.effect("emits an error check-in without changing the job failure", () =>
    Effect.gen(function* () {
      const capture = makeCapture();
      const expected = new TestJobError({ message: "retry me" });

      const exit = yield* withCronCheckIn({
        capture,
        cron: CRON,
        effect: Effect.fail(expected),
        enabled: true,
      }).pipe(Effect.exit);

      expect(Equal.equals(exit, Exit.fail(expected))).toBe(true);
      expect(capture).toHaveBeenLastCalledWith({
        checkInId: "check-in-1",
        monitorSlug: CRON.schedulerId,
        status: "error",
      });
    }),
  );

  it.effect("keeps one check-in open when a failed attempt will retry", () =>
    Effect.gen(function* () {
      const capture = makeCapture();
      const startedCheckIns: string[] = [];
      const expected = new TestJobError({ message: "retry me" });

      const firstExit = yield* withCronCheckIn({
        capture,
        cron: CRON,
        effect: Effect.fail(expected),
        enabled: true,
        isTerminalFailure: () => false,
        onCheckInStarted: (checkInId) =>
          Effect.sync(() => {
            startedCheckIns.push(checkInId);
          }),
      }).pipe(Effect.exit);

      const result = yield* withCronCheckIn({
        capture,
        checkInId: startedCheckIns[0],
        cron: CRON,
        effect: Effect.succeed("done"),
        enabled: true,
      });

      expect(Equal.equals(firstExit, Exit.fail(expected))).toBe(true);
      expect(result).toBe("done");
      expect(startedCheckIns).toEqual(["check-in-1"]);
      expect(capture).toHaveBeenCalledTimes(2);
      expect(capture).toHaveBeenNthCalledWith(
        1,
        { monitorSlug: CRON.schedulerId, status: "in_progress" },
        expect.any(Object),
      );
      expect(capture).toHaveBeenNthCalledWith(2, {
        checkInId: "check-in-1",
        monitorSlug: CRON.schedulerId,
        status: "ok",
      });
    }),
  );

  it.effect("closes the check-in when its ID cannot be persisted", () =>
    Effect.gen(function* () {
      const capture = makeCapture();
      const expected = new TestJobError({ message: "Redis unavailable" });
      const run = vi.fn(() => Effect.void);

      const exit = yield* withCronCheckIn({
        capture,
        cron: CRON,
        effect: Effect.suspend(run),
        enabled: true,
        onCheckInStarted: () => Effect.fail(expected),
      }).pipe(Effect.exit);

      expect(Equal.equals(exit, Exit.fail(expected))).toBe(true);
      expect(run).not.toHaveBeenCalled();
      expect(capture).toHaveBeenLastCalledWith({
        checkInId: "check-in-1",
        monitorSlug: CRON.schedulerId,
        status: "error",
      });
    }),
  );

  it.effect("emits an error check-in when the job exits with a defect", () =>
    Effect.gen(function* () {
      const capture = makeCapture();

      const exit = yield* withCronCheckIn({
        capture,
        cron: CRON,
        effect: Effect.dieMessage("unexpected defect"),
        enabled: true,
      }).pipe(Effect.exit);

      expect(Exit.isFailure(exit)).toBe(true);
      expect(capture).toHaveBeenLastCalledWith({
        checkInId: "check-in-1",
        monitorSlug: CRON.schedulerId,
        status: "error",
      });
    }),
  );

  it.effect("does not emit check-ins for ordinary jobs", () =>
    Effect.gen(function* () {
      const capture = makeCapture();

      yield* withCronCheckIn({ capture, effect: Effect.void, enabled: true });

      expect(capture).not.toHaveBeenCalled();
    }),
  );

  it.effect("emits check-ins for a locally monitored cron in local development", () =>
    Effect.gen(function* () {
      const capture = makeCapture();

      yield* withCronCheckIn({
        capture,
        cron: LOCAL_DEVELOPMENT_CRON,
        effect: Effect.void,
        localDevelopment: true,
      });

      expect(capture).toHaveBeenCalledTimes(2);
      expect(capture).toHaveBeenNthCalledWith(
        1,
        { monitorSlug: LOCAL_DEVELOPMENT_CRON.schedulerId, status: "in_progress" },
        expect.objectContaining({
          schedule: { type: "crontab", value: LOCAL_DEVELOPMENT_CRON.pattern },
        }),
      );
      expect(capture).toHaveBeenLastCalledWith({
        checkInId: "check-in-1",
        monitorSlug: LOCAL_DEVELOPMENT_CRON.schedulerId,
        status: "ok",
      });
    }),
  );

  it.effect("does not enable production cron monitors during local development", () =>
    Effect.gen(function* () {
      const capture = makeCapture();

      yield* withCronCheckIn({
        capture,
        cron: CRON,
        effect: Effect.void,
        localDevelopment: true,
      });

      expect(capture).not.toHaveBeenCalled();
    }),
  );

  it.effect("does not let a Sentry failure alter the job exit", () =>
    Effect.gen(function* () {
      const capture = vi.fn<typeof captureCheckIn>(() => {
        throw new Error("Sentry unavailable");
      });

      const result = yield* withCronCheckIn({
        capture,
        cron: CRON,
        effect: Effect.succeed("done"),
        enabled: true,
      });

      expect(result).toBe("done");
      expect(capture).toHaveBeenCalledOnce();
    }),
  );
});
