import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  VercelSandbox,
  VercelSandboxNotFoundError,
  VercelSandboxOperationFailedError,
} from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import {
  CodingSandboxRuntime,
  CodingSandboxRuntimeError,
} from "#exports/services/codingSandboxRuntime";
import { teardownCodingSandbox } from "./codingSandboxTeardown";

interface TeardownFixtureOptions {
  readonly sandboxRow?: Record<string, unknown> | null;
  readonly activeCommands?: ReadonlyArray<{ readonly id: string }>;
  readonly stopFails?: boolean;
  readonly deleteFailure?: "none" | "notFound" | "unavailable";
}

const teardownFixture = (options: TeardownFixtureOptions = {}) => {
  const updates: Array<Record<string, unknown>> = [];
  const taskUpdates: Array<Record<string, unknown>> = [];
  const sandboxUpdates: Array<Record<string, unknown>> = [];
  const stops: Array<string> = [];
  const deletions: Array<string> = [];
  const sandboxRow =
    options.sandboxRow === undefined
      ? { id: "sandbox-row", vercelSandboxName: "vercel-1", state: "Running" }
      : options.sandboxRow;
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      $transaction: (effect: Effect.Effect<unknown>) => effect,
      memberAgentConversationCodingSandbox: {
        findUnique: () => Effect.succeed(sandboxRow),
        updateMany: (request: Record<string, unknown>) => {
          sandboxUpdates.push(request);

          return Effect.succeed({ count: 1 });
        },
      },
      memberAgentConversationCodingPreview: { updateMany: () => Effect.succeed({ count: 0 }) },
      memberAgentConversationCodingCommand: {
        findMany: () => Effect.succeed(options.activeCommands ?? []),
        findUniqueOrThrow: () => Effect.succeed({ firstDiagnostic: null, task: null }),
        updateMany: (request: Record<string, unknown>) => {
          updates.push(request);

          return Effect.succeed({ count: 1 });
        },
      },
      memberAgentConversationTask: {
        updateMany: (request: Record<string, unknown>) => {
          taskUpdates.push(request);

          return Effect.succeed({ count: 1 });
        },
      },
      memberAgentConversationCodingCommandEnvironment: {
        deleteMany: () => Effect.succeed({ count: 1 }),
      },
      memberAgentConversationEvent: {
        findFirst: () => Effect.succeed(null),
        create: () => Effect.succeed({}),
      },
      memberAgentConversationSystemEvent: {
        create: () => Effect.succeed({ id: "system-event-1" }),
      },
      memberAgentConversation: {
        update: () => Effect.succeed({}),
      },
    } as unknown as PrismaService),
    Layer.succeed(CodingSandboxRuntime, {
      stopSandbox: (sandboxName: string) =>
        options.stopFails
          ? Effect.fail(new CodingSandboxRuntimeError({ operation: "stopSandbox", sandboxName }))
          : Effect.sync(() => {
              stops.push(sandboxName);
            }),
      inspectCommand: () => Effect.die("unused"),
      sendCommandInput: () => Effect.die("unused"),
      stopCommand: () => Effect.die("unused"),
    }),
    Layer.succeed(VercelSandbox, {
      deleteSandbox: (sandboxName: string) => {
        if (options.deleteFailure === "notFound") {
          return Effect.fail(
            new VercelSandboxNotFoundError({
              message: "The Vercel sandbox was not found",
              operation: "sandbox.delete",
              resourceId: sandboxName,
            }),
          );
        }
        if (options.deleteFailure === "unavailable") {
          return Effect.fail(
            new VercelSandboxOperationFailedError({
              message: "The Vercel sandbox operation failed",
              operation: "sandbox.delete",
              resourceId: sandboxName,
            }),
          );
        }

        return Effect.sync(() => {
          deletions.push(sandboxName);
        });
      },
    } as unknown as VercelSandbox),
  );

  return { deletions, layer, sandboxUpdates, stops, taskUpdates, updates };
};

const runTeardown = (fixture: ReturnType<typeof teardownFixture>) =>
  teardownCodingSandbox("conversation-1").pipe(Effect.provide(fixture.layer));

describe("teardownCodingSandbox", () => {
  it.effect("disables continuations, cancels commands, and expires the sandbox", () => {
    const fixture = teardownFixture({ activeCommands: [{ id: "command-1" }] });

    return Effect.gen(function* () {
      yield* runTeardown(fixture);

      expect(fixture.taskUpdates[0]).toMatchObject({
        where: {
          conversationId: "conversation-1",
          continuationState: { in: ["AwaitingCompletion", "Pending", "Claimed"] },
        },
        data: { continuationState: "Disabled" },
      });
      expect(fixture.taskUpdates).toContainEqual(
        expect.objectContaining({
          where: { conversationId: "conversation-1", kind: "RepositorySetup", state: "Running" },
          data: expect.objectContaining({
            state: "Cancelled",
            summary: "The sandbox stopped before setup finished.",
          }),
        }),
      );
      const cancelled = fixture.updates.find(
        (update) => (update.data as { state?: string }).state === "Cancelled",
      );
      expect(cancelled).toMatchObject({ where: { id: "command-1" } });
      expect(fixture.stops).toStrictEqual(["vercel-1"]);
      expect(fixture.deletions).toStrictEqual(["vercel-1"]);
      expect(fixture.sandboxUpdates).toStrictEqual([
        {
          where: { id: "sandbox-row" },
          data: {
            state: "Expired",
            previewIdleUntil: null,
            previewGatewayOrigin: null,
            terminalIdleUntil: null,
          },
        },
      ]);
    });
  });

  it.effect("does nothing without a sandbox row", () => {
    const fixture = teardownFixture({ sandboxRow: null });

    return Effect.gen(function* () {
      yield* runTeardown(fixture);

      expect(fixture.updates).toHaveLength(0);
      expect(fixture.taskUpdates).toHaveLength(0);
      expect(fixture.deletions).toHaveLength(0);
      expect(fixture.sandboxUpdates).toHaveLength(0);
    });
  });

  it.effect("does nothing for an already expired sandbox", () => {
    const fixture = teardownFixture({
      sandboxRow: { id: "sandbox-row", vercelSandboxName: "vercel-1", state: "Expired" },
    });

    return Effect.gen(function* () {
      yield* runTeardown(fixture);

      expect(fixture.updates).toHaveLength(0);
      expect(fixture.deletions).toHaveLength(0);
      expect(fixture.sandboxUpdates).toHaveLength(0);
    });
  });

  it.effect("continues past a failed sandbox stop", () => {
    const fixture = teardownFixture({ stopFails: true });

    return Effect.gen(function* () {
      yield* runTeardown(fixture);

      expect(fixture.sandboxUpdates).toStrictEqual([
        {
          where: { id: "sandbox-row" },
          data: {
            state: "Expired",
            previewIdleUntil: null,
            previewGatewayOrigin: null,
            terminalIdleUntil: null,
          },
        },
      ]);
    });
  });

  it.effect("treats an already deleted provider sandbox as removed", () => {
    const fixture = teardownFixture({ deleteFailure: "notFound" });

    return Effect.gen(function* () {
      yield* runTeardown(fixture);

      expect(fixture.sandboxUpdates).toStrictEqual([
        {
          where: { id: "sandbox-row" },
          data: {
            state: "Expired",
            previewIdleUntil: null,
            previewGatewayOrigin: null,
            terminalIdleUntil: null,
          },
        },
      ]);
    });
  });

  it.effect("fails without expiring when the provider deletion fails", () => {
    const fixture = teardownFixture({ deleteFailure: "unavailable" });

    return Effect.gen(function* () {
      const error = yield* runTeardown(fixture).pipe(Effect.flip);

      expect(error._tag).toBe("VercelSandboxOperationFailedError");
      expect(fixture.sandboxUpdates).toHaveLength(0);
    });
  });
});
