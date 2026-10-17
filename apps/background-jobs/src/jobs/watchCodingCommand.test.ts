import type { CodingCommandObservation } from "#exports/services/codingSandboxRuntime";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Cause, Duration, Effect, Layer, Option } from "effect";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import { CodingWorkspace } from "#services/codingWorkspace";
import { WatchCodingCommand } from "./watchCodingCommand";

interface WatchFixtureOptions {
  readonly command?: Record<string, unknown> | null;
  readonly sandbox?: Record<string, unknown> | null;
  readonly observation?: CodingCommandObservation;
  readonly outputBytes?: number;
  readonly terminalTransitionCount?: number;
}

const runningObservation: CodingCommandObservation = {
  state: "Running",
  cursor: 4,
  chunks: [{ cursor: 4, stream: "Stdout", content: "test" }],
  outputTruncated: false,
};

const commandRow = (overrides: Record<string, unknown> = {}) => ({
  id: "command-row",
  sandboxId: "sandbox-row",
  vercelSessionId: "session-1",
  vercelCommandId: "command-1",
  outputCursor: 0,
  outputBytes: 0,
  startedAt: new Date(0),
  finishedAt: null,
  exitCode: null,
  state: "Running",
  mode: "Background",
  watchAttempts: 0,
  task: { id: "task-1" },
  initiatedByMember: { id: "member-1", organizationId: "organization-1", userId: "user-1" },
  repository: { githubRepositoryId: "repository-1" },
  sandbox: { conversationId: "conversation-1", conversation: { deletedAt: null } },
  ...overrides,
});

const watchFixture = (options: WatchFixtureOptions = {}) => {
  const updates: Array<Record<string, unknown>> = [];
  const taskUpdates: Array<Record<string, unknown>> = [];
  const captured: Array<{ event: string; properties: Record<string, unknown> }> = [];
  const stopped: Array<string> = [];
  const continuations: Array<string> = [];
  const savedCaches: Array<string> = [];
  const environmentDeletes: Array<string> = [];
  const scheduled: Array<{ commandId: string; attempt: number; delay: Duration.Duration }> = [];
  const command = options.command === undefined ? commandRow() : options.command;
  const sandbox =
    options.sandbox === undefined
      ? { vercelSandboxName: "vercel-1", state: "Running" }
      : options.sandbox;
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      $transaction: (effect: Effect.Effect<unknown>) => effect,
      memberAgentConversationCodingPreview: { updateMany: () => Effect.succeed({ count: 0 }) },
      memberAgentConversationCodingCommand: {
        findFirst: () => Effect.succeed(command),
        findUnique: () =>
          Effect.succeed({
            outputBytes: options.outputBytes ?? 0,
            outputLines: 0,
            outputEndsWithNewline: true,
            firstDiagnostic: null,
          }),
        findUniqueOrThrow: () => Effect.succeed({ firstDiagnostic: null, task: { id: "task-1" } }),
        updateMany: (request: Record<string, unknown>) => {
          updates.push(request);
          const data = request.data as { state?: string };

          if (data.state !== undefined && data.state !== "Running") {
            return Effect.succeed({ count: options.terminalTransitionCount ?? 1 });
          }

          return Effect.succeed({ count: 1 });
        },
      },
      memberAgentConversationTask: {
        updateMany: (request: Record<string, unknown>) => {
          taskUpdates.push(request);

          return Effect.succeed({ count: 1 });
        },
        update: (request: Record<string, unknown>) => {
          taskUpdates.push(request);

          return Effect.succeed({});
        },
        findUniqueOrThrow: () =>
          Effect.succeed({
            id: "task-1",
            conversationId: "conversation-1",
            kind: "Command",
            description: "pnpm test",
            state: "Completed",
            summary: null,
            continuationState: "AwaitingCompletion",
          }),
      },
      memberAgentConversationCodingCommandOutputChunk: {
        createMany: () => Effect.succeed({ count: 1 }),
      },
      memberAgentConversationCodingCommandEnvironment: {
        deleteMany: ({ where }: { where: { commandId: string } }) =>
          Effect.sync(() => {
            environmentDeletes.push(where.commandId);

            return { count: 1 };
          }),
      },
      memberAgentConversationCodingSandbox: {
        findUnique: () => Effect.succeed(sandbox),
      },
      memberAgentConversationEvent: {
        findFirst: () => Effect.succeed(null),
        create: () => Effect.succeed({}),
      },
      memberAgentConversationSystemEvent: {
        create: () => Effect.succeed({ id: "system-event-1" }),
      },
      $queryRaw: () => Effect.succeed([{ created: 0 }]),
      memberAgentConversationState: {
        updateMany: () => Effect.succeed({ count: 1 }),
      },
    } as unknown as PrismaService),
    Layer.succeed(CodingSandboxRuntime, {
      stopSandbox: () => Effect.die("unused"),
      sendCommandInput: () => Effect.die("unused"),
      stopCommand: ({ commandId }) =>
        Effect.sync(() => {
          stopped.push(commandId);
        }),
      inspectCommand: () => Effect.succeed(options.observation ?? runningObservation),
    }),
    Layer.succeed(CodingRuntimeScheduling, {
      scheduleCommandWatch: (commandId, attempt, delay = Duration.zero) =>
        Effect.sync(() => {
          scheduled.push({ commandId, attempt, delay });
        }),
      deferSandboxStop: () => Effect.void,
      scheduleSandboxStop: () => Effect.void,
      scheduleCacheSave: () => Effect.void,
      scheduleReviewSnapshot: () => Effect.void,
      resumeCommandWatches: () => Effect.void,
      scheduleContinuations: (conversationId: string) =>
        Effect.sync(() => {
          continuations.push(conversationId);
        }),
      scheduleRepositorySetup: () => Effect.void,
    }),
    Layer.succeed(CodingEnvironmentVariables, {
      commandSensitiveValues: () => Effect.succeed([]),
    } as unknown as CodingEnvironmentVariables),
    Layer.succeed(CodingWorkspace, {
      saveRepositoryCaches: (repositoryId: string) =>
        Effect.sync(() => {
          savedCaches.push(repositoryId);
        }),
    } as unknown as CodingWorkspace),
    Layer.succeed(AnalyticsService, {
      forSubject: () => ({
        capture: (event: string, properties: Record<string, unknown>) =>
          Effect.sync(() => {
            captured.push({ event, properties });
          }),
        groupIdentify: () => Effect.void,
        identify: () => Effect.void,
      }),
    } as unknown as AnalyticsService),
  );

  return {
    captured,
    continuations,
    environmentDeletes,
    layer,
    savedCaches,
    scheduled,
    stopped,
    taskUpdates,
    updates,
  };
};

const runWatch = (fixture: ReturnType<typeof watchFixture>) =>
  WatchCodingCommand.run({ commandId: "command-row" }, Option.none()).pipe(
    Effect.provide(fixture.layer),
    Effect.scoped,
  );

describe("WatchCodingCommand", () => {
  it.effect("persists output and schedules one bounded follow-up while running", () => {
    const fixture = watchFixture();

    return Effect.gen(function* () {
      yield* runWatch(fixture);

      expect(fixture.updates).toHaveLength(2);
      expect(fixture.updates[0]).toMatchObject({
        where: { id: "command-row", outputCursor: { lt: 4 } },
        data: { outputCursor: 4, outputBytes: 4, outputEndsWithNewline: false },
      });
      expect(fixture.updates[1]).toMatchObject({
        where: { id: "command-row", watchAttempts: 0 },
        data: { state: "Running", watchAttempts: 1 },
      });
      expect(fixture.scheduled).toStrictEqual([
        { commandId: "command-row", attempt: 1, delay: Duration.seconds(1) },
      ]);
      expect(fixture.continuations).toHaveLength(0);
      expect(fixture.stopped).toHaveLength(0);
    });
  });

  it.effect("disables the continuation of a deleted conversation without observing", () => {
    const fixture = watchFixture({
      command: commandRow({
        sandbox: { conversationId: "conversation-1", conversation: { deletedAt: new Date(0) } },
      }),
    });

    return Effect.gen(function* () {
      yield* runWatch(fixture);

      expect(fixture.updates).toHaveLength(0);
      expect(fixture.taskUpdates).toStrictEqual([
        {
          where: {
            commandId: "command-row",
            continuationState: { in: ["AwaitingCompletion", "Pending", "Claimed"] },
          },
          data: { continuationState: "Disabled" },
        },
      ]);
      expect(fixture.scheduled).toHaveLength(0);
      expect(fixture.continuations).toHaveLength(0);
      expect(fixture.stopped).toHaveLength(0);
    });
  });

  it.effect("returns quietly when the command or sandbox is gone", () =>
    Effect.gen(function* () {
      const missingCommand = watchFixture({ command: null });
      yield* runWatch(missingCommand);
      expect(missingCommand.updates).toHaveLength(0);

      const terminalCommand = watchFixture({ command: commandRow({ state: "Completed" }) });
      yield* runWatch(terminalCommand);
      expect(terminalCommand.updates).toHaveLength(0);

      const missingSandbox = watchFixture({ sandbox: null });
      yield* runWatch(missingSandbox);
      expect(missingSandbox.updates).toHaveLength(0);

      const stoppedSandbox = watchFixture({
        sandbox: { vercelSandboxName: "vercel-1", state: "Stopped" },
      });
      yield* runWatch(stoppedSandbox);
      expect(stoppedSandbox.updates).toHaveLength(0);
      expect(stoppedSandbox.scheduled).toHaveLength(0);
    }),
  );

  it.effect("stops the runtime command and marks the output limit exceeded", () => {
    const fixture = watchFixture({ outputBytes: 16 * 1024 * 1024 });

    return Effect.gen(function* () {
      yield* runWatch(fixture);

      expect(fixture.stopped).toStrictEqual(["command-1"]);
      const terminal = fixture.updates.find(
        (update) => (update.data as { state?: string }).state === "OutputLimitExceeded",
      );
      expect(terminal).toMatchObject({
        data: { state: "OutputLimitExceeded", nextWatchAt: null },
      });
      expect(fixture.continuations).toStrictEqual(["conversation-1"]);
      expect(fixture.environmentDeletes).toStrictEqual(["command-row"]);
      expect(fixture.scheduled).toHaveLength(0);
    });
  });

  it.effect("marks a finished command terminal and saves detached caches", () => {
    const fixture = watchFixture({
      observation: {
        state: "Completed",
        cursor: 4,
        chunks: [{ cursor: 4, stream: "Stdout", content: "test" }],
        outputTruncated: false,
        exitCode: 0,
      },
    });

    return Effect.gen(function* () {
      yield* runWatch(fixture);

      const terminal = fixture.updates.find(
        (update) => (update.data as { state?: string }).state === "Completed",
      );
      expect(terminal).toMatchObject({
        where: { id: "command-row", state: { in: ["Queued", "Running"] } },
        data: { state: "Completed", exitCode: 0, nextWatchAt: null },
      });
      expect(fixture.savedCaches).toStrictEqual(["repository-1"]);
      expect(fixture.continuations).toStrictEqual(["conversation-1"]);
      expect(fixture.environmentDeletes).toStrictEqual(["command-row"]);
      expect(fixture.scheduled).toHaveLength(0);
      expect(fixture.captured).toHaveLength(1);
      expect(fixture.captured[0]).toMatchObject({
        event: "agent_coding_command_completed",
        properties: {
          conversation_id: "conversation-1",
          command_id: "command-row",
          task_id: "task-1",
          repository_id: "repository-1",
          mode: "Background",
          outcome: "completed",
          exit_code: 0,
          duration_ms: 0,
          output_bytes: 0,
          $insert_id: "coding-command-command-row",
        },
      });
    });
  });

  it.effect("skips the cache save for foreground commands and untransitioned marks", () =>
    Effect.gen(function* () {
      const foreground = watchFixture({
        command: commandRow({ mode: "Foreground" }),
        observation: { ...runningObservation, state: "Completed", exitCode: 0 },
      });
      yield* runWatch(foreground);
      expect(foreground.savedCaches).toHaveLength(0);
      expect(foreground.continuations).toStrictEqual(["conversation-1"]);

      const untransitioned = watchFixture({
        observation: { ...runningObservation, state: "Completed", exitCode: 0 },
        terminalTransitionCount: 0,
      });
      yield* runWatch(untransitioned);
      expect(untransitioned.savedCaches).toHaveLength(0);
      expect(untransitioned.continuations).toHaveLength(0);
      expect(untransitioned.captured).toHaveLength(0);
    }),
  );

  it.effect("loses an unobservable command after the final failure", () => {
    const fixture = watchFixture();

    return Effect.gen(function* () {
      yield* (
        WatchCodingCommand.onFinalFailure?.({ commandId: "command-row" }, Cause.empty) ??
        Effect.void
      ).pipe(Effect.provide(fixture.layer), Effect.scoped);

      const disabled = fixture.taskUpdates.find(
        (update) =>
          (update.data as { continuationState?: string }).continuationState === "Disabled",
      );
      expect(disabled).toMatchObject({ where: { commandId: "command-row" } });
      const lost = fixture.updates.find(
        (update) => (update.data as { state?: string }).state === "Lost",
      );
      expect(lost).toMatchObject({
        data: { state: "Lost", nextWatchAt: null },
      });
      expect(fixture.environmentDeletes).toStrictEqual(["command-row"]);
    });
  });
});
