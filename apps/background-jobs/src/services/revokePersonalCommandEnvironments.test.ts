import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import { revokePersonalCommandEnvironments } from "./revokePersonalCommandEnvironments";

const revokeFixture = (commands: ReadonlyArray<Record<string, unknown>>) => {
  const stopped: Array<string> = [];
  const systemEvents: Array<Record<string, unknown>> = [];
  const taskUpdates: Array<Record<string, unknown>> = [];
  const continuations: Array<string> = [];
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      $transaction: (effect: Effect.Effect<unknown>) => effect,
      memberAgentConversationCodingPreview: { updateMany: () => Effect.succeed({ count: 0 }) },
      memberAgentConversationCodingCommand: {
        findMany: () => Effect.succeed(commands),
        findUniqueOrThrow: () => Effect.succeed({ firstDiagnostic: null, task: null }),
        updateMany: () => Effect.succeed({ count: 1 }),
      },
      memberAgentConversationTask: {
        updateMany: (request: Record<string, unknown>) =>
          Effect.sync(() => {
            taskUpdates.push(request);

            return { count: 1 };
          }),
      },
      memberAgentConversationCodingSandbox: {
        findUnique: () => Effect.succeed({ vercelSandboxName: "vercel-1" }),
      },
      memberAgentConversationCodingCommandEnvironment: {
        deleteMany: () => Effect.succeed({ count: 1 }),
      },
      memberAgentConversationEvent: {
        findFirst: () => Effect.succeed(null),
        create: () => Effect.succeed({}),
      },
      memberAgentConversationSystemEvent: {
        create: ({ data }: { data: Record<string, unknown> }) =>
          Effect.sync(() => {
            systemEvents.push(data);

            return { id: "system-event-1" };
          }),
      },
      $queryRaw: () => Effect.succeed([{ created: 0 }]),
      memberAgentConversationState: {
        updateMany: () => Effect.succeed({ count: 1 }),
      },
    } as unknown as PrismaService),
    Layer.succeed(CodingRuntimeScheduling, {
      deferSandboxStop: () => Effect.void,
      scheduleCommandWatch: () => Effect.void,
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
    Layer.succeed(CodingSandboxRuntime, {
      stopSandbox: () => Effect.die("unused"),
      inspectCommand: () => Effect.die("unused"),
      sendCommandInput: () => Effect.die("unused"),
      stopCommand: ({ commandId }: { readonly commandId: string }) =>
        Effect.sync(() => {
          stopped.push(commandId);
        }),
    }),
  );

  return { continuations, layer, stopped, systemEvents, taskUpdates };
};

describe("revokePersonalCommandEnvironments", () => {
  it.effect("stops personal-environment commands and records one system event", () => {
    const fixture = revokeFixture([
      { id: "command-1", sandboxId: "sandbox-row", vercelCommandId: "vercel-command-1" },
    ]);

    return Effect.gen(function* () {
      yield* revokePersonalCommandEnvironments("conversation-1").pipe(
        Effect.provide(fixture.layer),
      );

      expect(fixture.stopped).toStrictEqual(["vercel-command-1"]);
      expect(fixture.taskUpdates[0]).toMatchObject({
        where: { commandId: "command-1" },
        data: { continuationState: "Disabled" },
      });
      expect(fixture.continuations).toStrictEqual(["conversation-1"]);
      expect(fixture.systemEvents).toContainEqual(
        expect.objectContaining({
          conversationId: "conversation-1",
          kind: "coding-personal-environment-revoked",
        }),
      );
    });
  });

  it.effect("records no system event when nothing was revoked", () => {
    const fixture = revokeFixture([]);

    return Effect.gen(function* () {
      yield* revokePersonalCommandEnvironments("conversation-1").pipe(
        Effect.provide(fixture.layer),
      );

      expect(fixture.stopped).toHaveLength(0);
      expect(fixture.continuations).toHaveLength(0);
      expect(fixture.systemEvents).toHaveLength(0);
    });
  });
});
