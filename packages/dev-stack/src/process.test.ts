import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Cause, Deferred, Effect, Exit, Fiber, Option } from "effect";
import { vi } from "vitest";
import {
  processIsAlive,
  readCommand,
  runCommandResult,
  signalProcess,
  startCommand,
} from "#process";

describe("managed processes", () => {
  it.effect("rejects nonzero exits instead of returning empty output", () =>
    Effect.gen(function* () {
      const error = yield* readCommand({
        command: "bun",
        args: ["-e", "process.exit(7)"],
        cwd: process.cwd(),
      }).pipe(Effect.flip);

      expect(error._tag).toBe("StackCommandError");
      expect(error.exitCode).toBe(7);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("trims successful command output", () =>
    Effect.gen(function* () {
      const output = yield* readCommand({
        command: "bun",
        args: ["-e", 'console.log("t")'],
        cwd: process.cwd(),
      });

      expect(output).toBe("t");
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("captures output from unsuccessful commands", () =>
    Effect.gen(function* () {
      const result = yield* runCommandResult({
        command: "bun",
        args: ["-e", 'console.log("out"); console.error("err"); process.exit(7)'],
        cwd: process.cwd(),
      });

      expect(result).toStrictEqual({ exitCode: 7, stderr: "err\n", stdout: "out\n" });
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("terminates a child when its supervisor scope is interrupted", () =>
    Effect.gen(function* () {
      const processId = yield* Deferred.make<number>();

      const supervisor = yield* Effect.scoped(
        Effect.gen(function* () {
          const child = yield* startCommand({
            command: "/bin/sleep",
            args: ["30"],
            cwd: process.cwd(),
          });

          yield* Deferred.succeed(processId, Number(child.pid));
          return yield* Effect.never;
        }),
      ).pipe(Effect.fork);
      const childPid = yield* Deferred.await(processId);

      yield* Fiber.interrupt(supervisor);

      const childIsAlive = yield* processIsAlive(childPid);
      expect(childIsAlive).toBe(false);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("classifies ESRCH as dead and EPERM as alive", () =>
    Effect.acquireUseRelease(
      Effect.sync(() => vi.spyOn(process, "kill")),
      (kill) =>
        Effect.gen(function* () {
          kill.mockImplementationOnce(() => {
            throw Object.assign(new Error("missing"), { code: "ESRCH" });
          });
          expect(yield* processIsAlive(123)).toBe(false);

          kill.mockImplementationOnce(() => {
            throw Object.assign(new Error("forbidden"), { code: "EPERM" });
          });
          expect(yield* processIsAlive(123)).toBe(true);
        }),
      (kill) => Effect.sync(() => kill.mockRestore()),
    ),
  );

  it.effect("preserves unexpected signal failures as tagged errors", () =>
    Effect.acquireUseRelease(
      Effect.sync(() =>
        vi.spyOn(process, "kill").mockImplementationOnce(() => {
          throw Object.assign(new Error("forbidden"), { code: "EPERM" });
        }),
      ),
      () =>
        Effect.gen(function* () {
          const exit = yield* signalProcess({ pid: 123, signal: "SIGTERM" }).pipe(Effect.exit);
          expect(Exit.isFailure(exit)).toBe(true);
          if (Exit.isFailure(exit)) {
            const failure = Cause.failureOption(exit.cause);
            expect(Option.isSome(failure)).toBe(true);
            if (Option.isSome(failure)) {
              expect(failure.value._tag).toBe("StackProcessError");
              expect(failure.value.code).toBe("EPERM");
            }
          }
        }),
      (kill) => Effect.sync(() => kill.mockRestore()),
    ),
  );
});
