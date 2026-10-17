import type { CodingRuntimeSchedulingService } from "#services/codingRuntimeScheduling";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Cause, Effect, Layer, Option } from "effect";
import {
  CodingActionableError,
  CodingEnvironmentUnavailableError,
  CodingGithubUnavailableError,
} from "#ai/tools/coding/errors";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import { CodingWorkspace } from "#services/codingWorkspace";
import { RunRepositorySetup } from "./runRepositorySetup";

const payload = {
  conversationId: "conversation-1",
  repositoryId: "123",
  taskId: "task-1",
  bypassCache: false,
  memberId: "member-1",
  orgId: "org-1",
  userId: "user-1",
};

interface TaskRow {
  id: string;
  state: string;
  summary: string | null;
  startedAt: Date;
  continuationState: string;
  conversationId: string;
}

interface FixtureOptions {
  readonly conversationDeletedAt?: Date | null;
  readonly setup?: Effect.Effect<unknown, unknown>;
  readonly taskState?: string;
}

const fixture = ({
  conversationDeletedAt = null,
  setup = Effect.succeed({ cache: [], steps: [], warnings: [], durationMilliseconds: 1000 }),
  taskState = "Running",
}: FixtureOptions = {}) => {
  const continuations: Array<string> = [];
  const events: Array<{ event: string; properties: unknown }> = [];
  const runs: Array<unknown> = [];
  const task: TaskRow = {
    id: "task-1",
    state: taskState,
    summary: null,
    startedAt: new Date(1000),
    continuationState: "AwaitingCompletion",
    conversationId: "conversation-1",
  };
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      $transaction: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
      memberAgentConversationTask: {
        findUnique: () =>
          Effect.succeed({ ...task, conversation: { deletedAt: conversationDeletedAt } }),
        findUniqueOrThrow: () =>
          Effect.succeed({ ...task, kind: "RepositorySetup", description: "Set up acme/widget" }),
        updateMany: ({
          where,
          data,
        }: {
          readonly where: { readonly state?: string };
          readonly data: Record<string, unknown>;
        }) =>
          Effect.sync(() => {
            if (where.state !== undefined && task.state !== where.state) return { count: 0 };
            Object.assign(task, data);

            return { count: 1 };
          }),
        update: () => Effect.succeed(task),
      },
      memberAgentConversationEvent: {
        findFirst: () => Effect.succeed(null),
        create: () => Effect.succeed({ id: "event-1" }),
      },
      memberAgentConversationSystemEvent: {
        create: () => Effect.succeed({ id: "system-event-1" }),
      },
      $queryRaw: () => Effect.succeed([{ created: 0 }]),
      memberAgentConversationState: {
        updateMany: () => Effect.succeed({ count: 1 }),
      },
    } as unknown as PrismaService),
    Layer.succeed(CodingWorkspace, {
      runRepositorySetup: (options: unknown) =>
        Effect.suspend(() => {
          runs.push(options);

          return setup;
        }),
    } as unknown as CodingWorkspace),
    Layer.succeed(CodingRuntimeScheduling, {
      scheduleContinuations: (conversationId: string) =>
        Effect.sync(() => {
          continuations.push(conversationId);
        }),
    } as unknown as CodingRuntimeSchedulingService),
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

  return { continuations, events, layer, runs, task };
};

const run = (test: ReturnType<typeof fixture>) =>
  RunRepositorySetup.run(payload, Option.none()).pipe(Effect.provide(test.layer));

describe("RunRepositorySetup", () => {
  it.effect("does nothing when the task is no longer running", () =>
    Effect.gen(function* () {
      const test = fixture({ taskState: "Cancelled" });

      yield* run(test);

      expect(test.runs).toStrictEqual([]);
      expect(test.events).toStrictEqual([]);
      expect(test.continuations).toStrictEqual([]);
    }),
  );

  it.effect("does nothing when the conversation was deleted", () =>
    Effect.gen(function* () {
      const test = fixture({ conversationDeletedAt: new Date(0) });

      yield* run(test);

      expect(test.runs).toStrictEqual([]);
      expect(test.continuations).toStrictEqual([]);
    }),
  );

  it.effect("completes the task and drives continuations on success", () =>
    Effect.gen(function* () {
      const test = fixture();

      yield* run(test);

      expect(test.runs).toStrictEqual([
        { bypassCache: false, repositoryId: "123", taskId: "task-1" },
      ]);
      expect(test.events).toStrictEqual([
        {
          event: "agent_task_completed",
          properties: {
            conversation_id: "conversation-1",
            task_id: "task-1",
            kind: "repository_setup",
            outcome: "completed",
            duration_ms: expect.any(Number),
            repository_id: "123",
            async: true,
            $insert_id: "agent-task-task-1",
          },
        },
      ]);
      expect(test.continuations).toStrictEqual(["conversation-1"]);
    }),
  );

  it.effect("succeeds after a setup failure that already marked the task failed", () =>
    Effect.gen(function* () {
      const test = fixture({
        setup: Effect.fail(
          new CodingActionableError({ code: "SETUP_FAILED", message: "Setup failed." }),
        ),
      });

      yield* run(test);

      expect(test.events.at(0)?.properties).toMatchObject({ outcome: "failed" });
      expect(test.continuations).toStrictEqual(["conversation-1"]);
    }),
  );

  it.effect("fails the task and succeeds when the sandbox lease is gone", () =>
    Effect.gen(function* () {
      const test = fixture({
        setup: Effect.fail(
          new CodingEnvironmentUnavailableError({
            message: "This conversation has no coding environment to reopen.",
          }),
        ),
      });

      yield* run(test);

      expect(test.task.state).toBe("Failed");
      expect(test.task.summary).toBe("The sandbox stopped before setup finished.");
      expect(test.events.at(0)?.properties).toMatchObject({ outcome: "failed" });
      expect(test.continuations).toStrictEqual(["conversation-1"]);
    }),
  );

  it.effect("marks the task lost when the job exhausts its attempts", () =>
    Effect.gen(function* () {
      const test = fixture();

      yield* RunRepositorySetup.onFinalFailure?.(
        payload,
        Cause.fail(new CodingGithubUnavailableError({ operation: "setup", message: "gone" })),
      ).pipe(Effect.provide(test.layer)) ?? Effect.void;

      expect(test.task.state).toBe("Lost");
      expect(test.task.summary).toBe(
        "The setup job stopped unexpectedly. Call OpenRepository again to rerun setup.",
      );
      expect(test.events.at(0)?.properties).toMatchObject({ outcome: "lost", async: true });
      expect(test.continuations).toStrictEqual(["conversation-1"]);
    }),
  );
});
