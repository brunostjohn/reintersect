import type { Cause } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Logger } from "effect";
import { logAndIgnoreFailure, runAndIgnoreFailure } from "./logAndIgnoreFailure";

interface CapturedLog {
  context: unknown;
  level: string;
  message: unknown;
}

const captureLogs = (logs: CapturedLog[]) =>
  Logger.replace(
    Logger.defaultLogger,
    Logger.make(({ context, logLevel, message }) => {
      logs.push({ context, level: logLevel.label, message });
    }),
  );

describe("logAndIgnoreFailure", () => {
  it.effect(
    "turns successful effects into void without running failure hooks",
    Effect.fn(function* () {
      const logs: CapturedLog[] = [];
      let reported = false;

      const result = yield* Effect.succeed("ok").pipe(
        logAndIgnoreFailure({
          label: "should not log",
          onFailure: () =>
            Effect.sync(() => {
              reported = true;
            }),
        }),
        Effect.provide(captureLogs(logs)),
      );

      expect(result).toBeUndefined();
      expect(reported).toBe(false);
      expect(logs).toHaveLength(0);
    }),
  );

  it.effect(
    "logs and swallows failures before running the failure hook",
    Effect.fn(function* () {
      const logs: CapturedLog[] = [];
      const failures: Cause.Cause<string>[] = [];

      const result = yield* Effect.fail("boom").pipe(
        logAndIgnoreFailure({
          label: "Side effect failed",
          context: { jobId: "job_1" },
          onFailure: (cause) =>
            Effect.sync(() => {
              failures.push(cause);
            }),
        }),
        Effect.as("continued"),
        Effect.provide(captureLogs(logs)),
      );

      expect(result).toBe("continued");
      expect(failures).toHaveLength(1);
      expect(logs).toHaveLength(1);
      expect(logs[0]?.level).toBe("WARN");
      expect(logs[0]?.message).toEqual([
        "Side effect failed",
        expect.objectContaining({ cause: expect.any(Object), jobId: "job_1" }),
      ]);
    }),
  );
});

describe("runAndIgnoreFailure", () => {
  it("runs the protected effect through the provided async runner", async () => {
    const logs: CapturedLog[] = [];
    let reported = false;
    let runnerCalled = false;

    await runAndIgnoreFailure(
      Effect.fail("boom"),
      {
        label: "Runner side effect failed",
        context: { jobId: "job_2" },
        onFailure: () =>
          Effect.sync(() => {
            reported = true;
          }),
      },
      (effect) => {
        runnerCalled = true;
        return Effect.runPromise(effect.pipe(Effect.provide(captureLogs(logs))));
      },
    );

    expect(runnerCalled).toBe(true);
    expect(reported).toBe(true);
    expect(logs[0]?.level).toBe("WARN");
    expect(logs[0]?.message).toEqual([
      "Runner side effect failed",
      expect.objectContaining({ cause: expect.any(Object), jobId: "job_2" }),
    ]);
  });
});
