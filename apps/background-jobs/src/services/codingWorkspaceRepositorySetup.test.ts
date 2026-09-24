import type { WorkspaceSetupStep, WorkspaceSetupTarget } from "#services/codingWorkspaceSetup";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { decodeRepositorySetupProgress } from "@reintersect/effect/schema";
import {
  AnalyticsService,
  CurrentUser,
  type VercelSandboxInstance,
} from "@reintersect/effect/services";
import { Deferred, Effect, Exit, Fiber, FiberId, Layer, Option } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingActionableError } from "#ai/tools/coding/errors";
import { CodingWorkspaceSetup, CodingWorkspaceSetupError } from "#services/codingWorkspaceSetup";
import { runRepositorySetup } from "./codingWorkspaceRepositorySetup";

const SETUP_TASK_ID = "task-1";

const repositoryTarget = {
  githubRepositoryId: "123",
  localPath: "/reintersect/sandbox/repositories/acme-widget",
};

interface TaskRow {
  id: string;
  state: string;
  summary: string | null;
  continuationState: string;
  conversationId: string;
}

const setupFixture = (
  prepare: (target: WorkspaceSetupTarget) => Effect.Effect<unknown, unknown>,
) => {
  const summaries: Array<string> = [];
  const events: Array<{ event: string; properties: unknown }> = [];
  const task: TaskRow = {
    id: SETUP_TASK_ID,
    state: "Running",
    summary: null,
    continuationState: "Disabled",
    conversationId: "conversation-1",
  };
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      $transaction: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
      memberAgentConversationTask: {
        findUniqueOrThrow: () => Effect.succeed(task),
        updateMany: ({
          where,
          data,
        }: {
          readonly where: { readonly state?: string };
          readonly data: Record<string, unknown>;
        }) =>
          Effect.sync(() => {
            if (where.state !== undefined && task.state !== where.state) return { count: 0 };
            if (typeof data.summary === "string") summaries.push(data.summary);
            Object.assign(task, data);

            return { count: 1 };
          }),
        update: () => Effect.succeed(task),
      },
    } as unknown as PrismaService),
    Layer.succeed(CodingWorkspaceSetup, { prepare } as unknown as CodingWorkspaceSetup),
    Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
    Layer.succeed(CodingConversationContext, { conversationId: "conversation-1" }),
    Layer.succeed(AnalyticsService, {
      forSubject: () => ({
        capture: (event: string, properties: unknown) =>
          Effect.sync(() => {
            events.push({ event, properties });
          }),
        groupIdentify: () => Effect.void,
        identify: () => Effect.void,
      }),
    } as unknown as AnalyticsService),
  );

  return { events, layer, summaries, task };
};

const step = (command: string, state: WorkspaceSetupStep["state"]): WorkspaceSetupStep => ({
  command,
  output: "",
  state,
});

const progressSteps = (summary: string) =>
  Option.getOrThrowWith(
    decodeRepositorySetupProgress(summary),
    () => new Error("expected a progress summary"),
  ).steps;

describe("runRepositorySetup", () => {
  it.effect("updates the task summary only when the step-state signature changes", () => {
    const fixture = setupFixture((target) =>
      Effect.gen(function* () {
        const publish = target.onProgress ?? (() => Effect.void);

        yield* publish([step("pnpm install", "running")]);
        yield* publish([step("pnpm install", "running")]);
        yield* publish([step("pnpm install", "completed")]);

        return { cache: [], configuration: undefined, steps: [], warnings: [] };
      }),
    );

    return Effect.gen(function* () {
      yield* runRepositorySetup({
        bypassCache: false,
        repository: repositoryTarget,
        taskId: SETUP_TASK_ID,
        wrapper: {} as unknown as VercelSandboxInstance,
      });

      expect(fixture.summaries.slice(0, 2).map(progressSteps)).toStrictEqual([
        [{ command: "pnpm install", state: "running" }],
        [{ command: "pnpm install", state: "completed", durationMilliseconds: 0 }],
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("completes the task with a step, duration and cache summary", () => {
    const fixture = setupFixture(() =>
      Effect.succeed({
        cache: [{ cacheName: "build", state: "restored", bytes: 2048 }],
        configuration: undefined,
        steps: [step("pnpm install", "completed"), step("pnpm build", "completed")],
        warnings: [
          "The saved cache couldn't be restored, so setup ran without it.",
          "The saved cache couldn't be restored, so setup ran without it.",
        ],
      }),
    );

    return Effect.gen(function* () {
      const result = yield* runRepositorySetup({
        bypassCache: false,
        repository: repositoryTarget,
        taskId: SETUP_TASK_ID,
        wrapper: {} as unknown as VercelSandboxInstance,
      });

      expect(result.durationMilliseconds).toBeGreaterThanOrEqual(0);
      expect(fixture.task.state).toBe("Completed");
      expect(fixture.task.summary).toContain("2 setup steps completed in");
      expect(fixture.task.summary).toContain("caches: build restored (2048 bytes)");
      expect(fixture.task.summary).toContain("Toolchain and dependencies are ready.");
      expect(fixture.task.summary).toContain(
        "Toolchain and dependencies are ready. The saved cache couldn't be restored, so setup ran without it.",
      );
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("fails the task with the failing step and a bounded output tail", () => {
    const output = "x".repeat(3000);
    const fixture = setupFixture(() =>
      Effect.fail(
        new CodingWorkspaceSetupError({
          operation: "run toolchain setup",
          message: "A setup command failed.",
          command: "pnpm install",
          output,
        }),
      ),
    );

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(
        runRepositorySetup({
          bypassCache: false,
          repository: repositoryTarget,
          taskId: SETUP_TASK_ID,
          wrapper: {} as unknown as VercelSandboxInstance,
        }),
      );

      expect(Exit.isFailure(exit)).toBe(true);
      expect(exit).toStrictEqual(
        Exit.fail(
          new CodingActionableError({
            code: "SETUP_FAILED",
            message:
              "Repository setup couldn't run the toolchain setup commands. This command failed: pnpm install",
            context: output,
            suggestedRecovery:
              "Read the setup output above, then fix reintersect.toml or the failing command and open the repository again.",
          }),
        ),
      );
      expect(fixture.task.state).toBe("Failed");
      expect(fixture.task.summary).toBe(
        `Setup failed at step "pnpm install". Last output:\n${output.slice(-2048)}`,
      );
      expect(fixture.events.map(({ event }) => event)).toStrictEqual(["agent_coding_setup_failed"]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("cancels the task when the setup is interrupted", () => {
    const started = Deferred.unsafeMake<void>(FiberId.none);
    const fixture = setupFixture(() =>
      Deferred.succeed(started, undefined).pipe(Effect.zipRight(Effect.never)),
    );

    return Effect.gen(function* () {
      const fiber = yield* Effect.fork(
        runRepositorySetup({
          bypassCache: false,
          repository: repositoryTarget,
          taskId: SETUP_TASK_ID,
          wrapper: {} as unknown as VercelSandboxInstance,
        }),
      );
      yield* Deferred.await(started);
      yield* Fiber.interrupt(fiber);

      expect(fixture.task.state).toBe("Cancelled");
      expect(fixture.task.summary).toBe("Setup was interrupted when the turn was cancelled.");
    }).pipe(Effect.provide(fixture.layer));
  });
});
