import type { CommandOptions } from "#services/codingWorkspaceTypes";
import type { CommandResult } from "./schemas";
import { describe, expect, it } from "@effect/vitest";
import { CurrentUser } from "@reintersect/effect/services";
import { Chunk, Effect, Exit, Fiber, Layer, Stream, TestClock } from "effect";
import { CANCELLABLE_CONTINUATION_STATES } from "#exports/services/agentTaskContinuations";
import { CodingWorkspace } from "#services/codingWorkspace";
import { agentTaskFixture } from "#testFixtures/agentTasks";
import { RUN_COMMAND_HANDOFF_WARNING, RunCodeLive, runCommandStream } from "./commandHandlers";
import { CodingConversationContext } from "./context";
import { CodingEnvironmentUnavailableError } from "./errors";

const REPOSITORY_WORK_DIR = "/reintersect/sandbox/repositories/acme-widget";

const workspaceLayer = (started: Array<CommandOptions>) =>
  Layer.mergeAll(
    Layer.succeed(CodingWorkspace, {
      startCommand: (options: CommandOptions) =>
        Effect.sync(() => {
          started.push(options);

          return { commandId: "command-1", command: options.command, status: "running" };
        }),
    } as unknown as CodingWorkspace),
    Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
    Layer.succeed(CodingConversationContext, { conversationId: "conversation-1" }),
  );

describe("RunCodeLive", () => {
  it.effect("forwards the requested working directory to the started command", () =>
    Effect.gen(function* () {
      const started: Array<CommandOptions> = [];

      yield* RunCodeLive({
        language: "typescript",
        code: "console.log(1);",
        cwd: REPOSITORY_WORK_DIR,
      }).pipe(Effect.scoped, Effect.provide(workspaceLayer(started)));

      expect(started[0]).toMatchObject({
        cwd: REPOSITORY_WORK_DIR,
        background: false,
        displayCommand: "Run typescript code",
      });
      expect(started[0]?.command).toContain("bun ");
    }),
  );

  it.effect("omits the working directory when the model does not choose one", () =>
    Effect.gen(function* () {
      const started: Array<CommandOptions> = [];

      yield* RunCodeLive({ language: "python", code: "print(1)" }).pipe(
        Effect.scoped,
        Effect.provide(workspaceLayer(started)),
      );

      expect(started[0]?.cwd).toBeUndefined();
    }),
  );
});

const STARTED: CommandResult = {
  commandId: "command-1",
  taskId: "task-1",
  command: "pnpm build",
  status: "running",
  startedAt: "2026-09-22T10:15:41.000Z",
  totalBytes: 0,
  totalLines: 0,
  omittedBytes: 0,
  omittedLines: 0,
  modelOutputTruncated: false,
};

const PROMOTE_PAYLOAD = {
  where: {
    commandId: "command-1",
    state: "Running",
    continuationState: "Disabled",
    command: { state: { in: ["Queued", "Running"] } },
  },
  data: { continuationState: "AwaitingCompletion" },
};

const DISABLE_PAYLOAD = {
  where: {
    commandId: "command-1",
    continuationState: { in: CANCELLABLE_CONTINUATION_STATES },
  },
  data: { continuationState: "Disabled" },
};

const streamFixture = (statuses: ReadonlyArray<CommandResult["status"]>, failAt?: number) => {
  const attempts: Array<string> = [];
  const reads: Array<string> = [];
  const tasks = agentTaskFixture();
  const layer = Layer.mergeAll(
    tasks.layer,
    Layer.succeed(CodingWorkspace, {
      startCommand: () => Effect.succeed(STARTED),
      commandResult: (commandId: string) =>
        Effect.suspend(() => {
          attempts.push(commandId);

          if (attempts.length === failAt) {
            return Effect.fail(
              new CodingEnvironmentUnavailableError({ message: "The sandbox blinked." }),
            );
          }

          reads.push(commandId);

          return Effect.succeed({
            ...STARTED,
            status: statuses[reads.length - 1] ?? statuses.at(-1) ?? "running",
          });
        }),
    } as unknown as CodingWorkspace),
    Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
    Layer.succeed(CodingConversationContext, { conversationId: "conversation-1" }),
  );

  return { layer, reads, updates: tasks.updates };
};

const runCommand = (waitMilliseconds?: number) =>
  runCommandStream({ command: "pnpm build", interactive: false, waitMilliseconds });

describe("runCommandStream", () => {
  it.scoped("returns as soon as the command exits", () => {
    const fixture = streamFixture(["completed"]);

    return Effect.gen(function* () {
      const results = Chunk.toReadonlyArray(yield* Stream.runCollect(yield* runCommand(3000)));

      expect(results.map(({ status }) => status)).toEqual(["running", "completed"]);
      expect(fixture.reads).toHaveLength(1);
      expect(fixture.updates).toEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.scoped("hands a still-running command over when the wait elapses", () => {
    const fixture = streamFixture(["running"]);

    return Effect.gen(function* () {
      const stream = yield* runCommand(3000);
      const fiber = yield* Effect.fork(Stream.runCollect(stream));

      yield* TestClock.adjust("3 seconds");
      const results = Chunk.toReadonlyArray(yield* Fiber.join(fiber));

      expect(results).toHaveLength(2);
      expect(results.at(-1)).toMatchObject({
        status: "running",
        warnings: [RUN_COMMAND_HANDOFF_WARNING],
      });
      expect(fixture.reads).toHaveLength(5);
      expect(fixture.updates).toStrictEqual([PROMOTE_PAYLOAD]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.scoped("returns the terminal result when the command exits during the handoff", () => {
    const fixture = streamFixture(["running", "running", "running", "running", "completed"]);

    return Effect.gen(function* () {
      const stream = yield* runCommand(3000);
      const fiber = yield* Effect.fork(Stream.runCollect(stream));

      yield* TestClock.adjust("3 seconds");
      const results = Chunk.toReadonlyArray(yield* Fiber.join(fiber));

      expect(results).toHaveLength(2);
      expect(results.at(-1)).toMatchObject({ status: "completed" });
      expect(results.at(-1)).not.toHaveProperty("warnings");
      expect(fixture.updates).toStrictEqual([PROMOTE_PAYLOAD, DISABLE_PAYLOAD]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.scoped("retries a transient poll read and still reports the exit", () => {
    const fixture = streamFixture(["running", "completed"], 2);

    return Effect.gen(function* () {
      const stream = yield* runCommand(3000);
      const fiber = yield* Effect.fork(Stream.runCollect(stream));

      yield* TestClock.adjust("3 seconds");
      const results = Chunk.toReadonlyArray(yield* Fiber.join(fiber));

      expect(results.map(({ status }) => status)).toEqual(["running", "completed"]);
      expect(fixture.updates).toEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.scoped("slows the poll down after the first thirty seconds", () => {
    const fixture = streamFixture(["running"]);

    return Effect.gen(function* () {
      const stream = yield* runCommand(60_000);
      const fiber = yield* Effect.fork(Stream.runCollect(stream));

      yield* TestClock.adjust("60 seconds");
      yield* Fiber.join(fiber);

      expect(fixture.reads).toHaveLength(38);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.scoped("is interruptible while it waits", () => {
    const fixture = streamFixture(["running"]);

    return Effect.gen(function* () {
      const stream = yield* runCommand(600_000);
      const fiber = yield* Effect.fork(Stream.runCollect(stream));

      yield* TestClock.adjust("2 seconds");
      const exit = yield* Fiber.interrupt(fiber);

      expect(Exit.isInterrupted(exit)).toBe(true);
      expect(fixture.reads.length).toBeLessThan(10);
      expect(fixture.updates).toEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });
});
