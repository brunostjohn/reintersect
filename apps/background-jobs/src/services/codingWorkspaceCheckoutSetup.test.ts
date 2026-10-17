import type { WorkspaceSetupTarget } from "#services/codingWorkspaceSetup";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  CurrentUser,
  VercelSandboxFileNotFoundError,
  type VercelSandboxInstance,
} from "@reintersect/effect/services";
import { Effect, Exit, Layer, Option } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingActionableError } from "#ai/tools/coding/errors";
import { CodingWorkspaceSetup, CodingWorkspaceSetupError } from "#services/codingWorkspaceSetup";
import { runCheckoutSetup } from "./codingWorkspaceCheckoutSetup";

const CLONE = "/reintersect/sandbox/reintersect-apps/oncall-handover";

interface TaskRow {
  id: string;
  kind: string;
  description: string;
  state: string;
  summary: string | null;
  continuationState: string;
  conversationId: string;
}

interface FixtureOptions {
  readonly configured: boolean;
  readonly prepare: (target: WorkspaceSetupTarget) => Effect.Effect<unknown, unknown>;
}

const checkoutFixture = ({ configured, prepare }: FixtureOptions) => {
  const tasks: Array<TaskRow> = [];
  const prepared: Array<WorkspaceSetupTarget> = [];
  const events: Array<string> = [];
  const sandbox = {
    readFile: ({ path }: { readonly path: string }) =>
      configured
        ? Effect.succeed('version = 1\n\n[workspace]\ninit = ["npm ci"]\n')
        : Effect.fail(
            new VercelSandboxFileNotFoundError({
              operation: "filesystem.read",
              resourceId: path,
              message: "The sandbox file was not found.",
            }),
          ),
  } as unknown as VercelSandboxInstance;
  const taskOf = (id: string) => tasks.find((task) => task.id === id);
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      $transaction: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
      memberAgentConversationTask: {
        create: ({ data }: { readonly data: Omit<TaskRow, "id" | "state" | "summary"> }) =>
          Effect.sync(() => {
            const task = {
              ...data,
              id: `task-${tasks.length + 1}`,
              state: "Running",
              summary: null,
              continuationState: "Disabled",
            };

            tasks.push(task);

            return task;
          }),
        findUniqueOrThrow: ({ where }: { readonly where: { readonly id: string } }) =>
          Effect.succeed(taskOf(where.id)),
        updateMany: ({
          where,
          data,
        }: {
          readonly where: { readonly id: string; readonly state?: string };
          readonly data: Record<string, unknown>;
        }) =>
          Effect.sync(() => {
            const task = taskOf(where.id);

            if (task === undefined) return { count: 0 };
            if (where.state !== undefined && task.state !== where.state) return { count: 0 };

            Object.assign(task, data);

            return { count: 1 };
          }),
      },
    } as unknown as PrismaService),
    Layer.succeed(CodingWorkspaceSetup, {
      prepare: (target: WorkspaceSetupTarget) => {
        prepared.push(target);

        return prepare(target);
      },
    } as unknown as CodingWorkspaceSetup),
    Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
    Layer.succeed(CodingConversationContext, { conversationId: "conversation-1" }),
    Layer.succeed(AnalyticsService, {
      forSubject: () => ({
        capture: (event: string) =>
          Effect.sync(() => {
            events.push(event);
          }),
        groupIdentify: () => Effect.void,
        identify: () => Effect.void,
      }),
    } as unknown as AnalyticsService),
  );
  const run = runCheckoutSetup({
    sandbox,
    repositoryId: "hosted-repository-1",
    name: "oncall-handover",
    path: CLONE,
  });

  return { events, layer, prepared, run, tasks };
};

describe("runCheckoutSetup", () => {
  it.effect("runs nothing when the clone has no reintersect.toml", () => {
    const fixture = checkoutFixture({
      configured: false,
      prepare: () => Effect.die("setup should not run"),
    });

    return Effect.gen(function* () {
      expect(Option.isNone(yield* fixture.run)).toBe(true);
      expect(fixture.tasks).toEqual([]);
      expect(fixture.prepared).toEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("runs the repository's setup as a task and reports it completed", () => {
    const fixture = checkoutFixture({
      configured: true,
      prepare: () =>
        Effect.succeed({
          cache: [],
          configuration: undefined,
          steps: [{ command: "npm ci", output: "added 214 packages", state: "completed" }],
          warnings: [],
        }),
    });

    return Effect.gen(function* () {
      const setup = yield* fixture.run;

      expect(Option.getOrThrow(setup)).toMatchObject({
        taskId: "task-1",
        state: "completed",
        steps: [{ command: "npm ci", output: "added 214 packages", state: "completed" }],
        warnings: [],
      });
      expect(fixture.prepared).toMatchObject([
        { repositoryId: "hosted-repository-1", repositoryPath: CLONE, bypassCache: false },
      ]);
      expect(fixture.tasks).toMatchObject([
        { kind: "RepositorySetup", description: "Set up oncall-handover", state: "Completed" },
      ]);
      expect(fixture.events).toEqual(["agent_task_completed"]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("fails with OpenRepository's setup failure and fails the task", () => {
    const fixture = checkoutFixture({
      configured: true,
      prepare: () =>
        Effect.fail(
          new CodingWorkspaceSetupError({
            operation: "initialize workspace",
            message: "A setup command failed.",
            command: "npm ci",
            output: "npm ERR! missing lockfile",
          }),
        ),
    });

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(fixture.run);

      expect(exit).toStrictEqual(
        Exit.fail(
          new CodingActionableError({
            code: "SETUP_FAILED",
            message:
              "Repository setup couldn't run the workspace init commands. This command failed: npm ci",
            context: "npm ERR! missing lockfile",
            suggestedRecovery:
              "Read the setup output above, then fix reintersect.toml or the failing command and open the repository again.",
          }),
        ),
      );
      expect(fixture.tasks).toMatchObject([{ state: "Failed" }]);
      expect(fixture.events).toEqual(["agent_coding_setup_failed"]);
    }).pipe(Effect.provide(fixture.layer));
  });
});
