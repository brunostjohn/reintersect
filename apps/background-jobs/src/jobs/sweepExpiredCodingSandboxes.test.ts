import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { VercelSandbox, VercelSandboxOperationFailedError } from "@reintersect/effect/services";
import { Effect, Layer, Option } from "effect";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { SweepExpiredCodingSandboxes } from "./sweepExpiredCodingSandboxes";

describe("SweepExpiredCodingSandboxes", () => {
  it.effect("tears down every due sandbox even when one teardown fails", () => {
    const selections: Array<Record<string, unknown>> = [];
    const sandboxUpdates: Array<Record<string, unknown>> = [];
    const layer = Layer.mergeAll(
      Layer.succeed(PrismaService, {
        memberAgentConversationCodingPreview: { updateMany: () => Effect.succeed({ count: 0 }) },
        memberAgentConversationCodingSandbox: {
          findMany: (request: Record<string, unknown>) => {
            selections.push(request);

            return Effect.succeed([
              { conversationId: "conversation-broken" },
              { conversationId: "conversation-due" },
            ]);
          },
          findUnique: ({ where }: { where: { conversationId: string } }) =>
            Effect.succeed({
              id: `sandbox-${where.conversationId}`,
              vercelSandboxName: `vercel-${where.conversationId}`,
              state: "Running",
            }),
          updateMany: (request: Record<string, unknown>) => {
            sandboxUpdates.push(request);

            return Effect.succeed({ count: 1 });
          },
        },
        memberAgentConversationCodingCommand: {
          findMany: () => Effect.succeed([]),
          updateMany: () => Effect.succeed({ count: 1 }),
        },
      } as unknown as PrismaService),
      Layer.succeed(CodingSandboxRuntime, {
        stopSandbox: () => Effect.void,
        inspectCommand: () => Effect.die("unused"),
        sendCommandInput: () => Effect.die("unused"),
        stopCommand: () => Effect.die("unused"),
      }),
      Layer.succeed(VercelSandbox, {
        deleteSandbox: (sandboxName: string) =>
          sandboxName === "vercel-conversation-broken"
            ? Effect.fail(
                new VercelSandboxOperationFailedError({
                  message: "The Vercel sandbox operation failed",
                  operation: "sandbox.delete",
                  resourceId: sandboxName,
                }),
              )
            : Effect.void,
      } as unknown as VercelSandbox),
    );

    return Effect.gen(function* () {
      yield* SweepExpiredCodingSandboxes.run({}, Option.none()).pipe(
        Effect.provide(layer),
        Effect.scoped,
      );

      expect(selections[0]).toMatchObject({
        where: {
          state: { not: "Expired" },
          OR: [
            { expiresAt: { lt: expect.any(Date) } },
            { conversation: { deletedAt: { not: null } } },
          ],
        },
        take: 50,
      });
      expect(sandboxUpdates).toStrictEqual([
        {
          where: { id: "sandbox-conversation-due" },
          data: { state: "Expired", previewIdleUntil: null, previewGatewayOrigin: null },
        },
      ]);
    });
  });
});
