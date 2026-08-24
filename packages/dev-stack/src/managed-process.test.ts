import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Console, Deferred, Duration, Effect, Fiber, Ref, Schedule } from "effect";
import { startManagedProcess } from "#managed-process";
import { descendantProcessIds, processIsAlive } from "#process";

const TERMINATION_TIMEOUT = 30_000;

const POLL_SCHEDULE = Schedule.spaced(Duration.millis(50)).pipe(
  Schedule.intersect(Schedule.recurs(200)),
);

const cwd = process.cwd();

const IGNORES_SIGTERM = 'trap "" TERM; /bin/sleep 30';

const IGNORES_SIGTERM_WITH_CHILD = 'trap "" TERM; /bin/sleep 30 & wait';

const recordingConsole = (captured: Ref.Ref<ReadonlyArray<string>>) =>
  Console.consoleWith((base) =>
    Effect.succeed<Console.Console>({
      ...base,
      log: (...args) => Ref.update(captured, (lines) => [...lines, args.map(String).join(" ")]),
    }),
  );

const superviseShell = (script: string, started: Deferred.Deferred<number>) =>
  Effect.scoped(
    Effect.gen(function* () {
      const managed = yield* startManagedProcess({
        label: "probe",
        command: "/bin/sh",
        args: ["-c", script],
        cwd,
      });
      yield* Deferred.succeed(started, Number(managed.pid));

      return yield* Effect.never;
    }),
  );

const runShell = (script: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      const managed = yield* startManagedProcess({
        label: "probe",
        command: "/bin/sh",
        args: ["-c", script],
        cwd,
      });

      return yield* managed.exitCode;
    }),
  );

describe("managed e2e processes", () => {
  it.live(
    "escalates to SIGKILL when a managed process ignores SIGTERM",
    () =>
      Effect.gen(function* () {
        const started = yield* Deferred.make<number>();
        const supervisor = yield* Effect.fork(superviseShell(IGNORES_SIGTERM, started));
        const childPid = yield* Deferred.await(started);

        yield* Fiber.interrupt(supervisor);

        expect(yield* processIsAlive(childPid)).toBe(false);
      }).pipe(Effect.provide(BunContext.layer)),
    TERMINATION_TIMEOUT,
  );

  it.live(
    "terminates descendants the direct child would otherwise orphan",
    () =>
      Effect.gen(function* () {
        const started = yield* Deferred.make<number>();
        const supervisor = yield* Effect.fork(superviseShell(IGNORES_SIGTERM_WITH_CHILD, started));
        const childPid = yield* Deferred.await(started);

        const descendants = yield* descendantProcessIds(cwd, childPid).pipe(
          Effect.repeat({ schedule: POLL_SCHEDULE, until: (found) => found.length > 0 }),
          Effect.zipRight(descendantProcessIds(cwd, childPid)),
        );

        yield* Fiber.interrupt(supervisor);

        expect(descendants.length).toBeGreaterThan(0);
        const alive = yield* Effect.forEach([childPid, ...descendants], processIsAlive);
        expect(alive).toStrictEqual(alive.map(() => false));
      }).pipe(Effect.provide(BunContext.layer)),
    TERMINATION_TIMEOUT,
  );

  it.live(
    "forwards labelled output instead of inheriting the supervisor's stdout",
    () =>
      Effect.gen(function* () {
        const captured = yield* Ref.make<ReadonlyArray<string>>([]);
        const recorder = yield* recordingConsole(captured);

        yield* Effect.scoped(
          Effect.gen(function* () {
            yield* startManagedProcess({
              label: "probe",
              command: "/bin/sh",
              args: ["-c", "echo reintersect-managed-marker"],
              cwd,
            });

            yield* Ref.get(captured).pipe(
              Effect.repeat({ schedule: POLL_SCHEDULE, until: (lines) => lines.length > 0 }),
            );
          }),
        ).pipe(Console.withConsole(recorder));

        expect(yield* Ref.get(captured)).toStrictEqual(["[probe] reintersect-managed-marker"]);
      }).pipe(Effect.provide(BunContext.layer)),
    TERMINATION_TIMEOUT,
  );

  it.live(
    "drains managed output instead of stalling the process on a full pipe",
    () =>
      Effect.gen(function* () {
        const captured = yield* Ref.make<ReadonlyArray<string>>([]);
        const recorder = yield* recordingConsole(captured);

        const exitCode = yield* runShell(
          "/usr/bin/head -c 400000 /dev/zero | /usr/bin/tr '\\0' 'x'",
        ).pipe(Console.withConsole(recorder));

        expect(Number(exitCode)).toBe(0);
      }).pipe(Effect.provide(BunContext.layer)),
    TERMINATION_TIMEOUT,
  );
});
