import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  S3Service,
  VercelSandbox,
  VercelSandboxOperationFailedError,
} from "@reintersect/effect/services";
import { ConfigProvider, Effect, Layer, Option } from "effect";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { HarnessSessions } from "#services/harnessSessions";
import { SweepExpiredCodingSandboxes } from "./sweepExpiredCodingSandboxes";

const IMAGE = "registry.example.com/reintersect-sandbox:staging-b5add12cec56";
const CONFIGURATION = ConfigProvider.fromMap(new Map([["CODING_SANDBOX_IMAGE", IMAGE]]));

describe("SweepExpiredCodingSandboxes", () => {
  it.effect("tears down every due sandbox even when one teardown fails", () => {
    const selections: Array<Record<string, unknown>> = [];
    const sandboxUpdates: Array<Record<string, unknown>> = [];
    const layer = Layer.mergeAll(
      Layer.succeed(PrismaService, {
        memberAgentConversationCodingPreview: { updateMany: () => Effect.succeed({ count: 0 }) },
        memberAgentConversationCodingReviewSnapshot: {
          deleteMany: () => Effect.succeed({ count: 0 }),
        },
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
              expiresAt: new Date(0),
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
        memberAgentConversationTask: {
          updateMany: () => Effect.succeed({ count: 0 }),
        },
        memberAgentConversation: {
          findUnique: () => Effect.succeed({ deletedAt: null }),
        },
        memberAgentConversationHarnessSession: {
          findUnique: () => Effect.succeed(null),
          deleteMany: () => Effect.succeed({ count: 0 }),
        },
      } as unknown as PrismaService),
      Layer.succeed(S3Service, {} as unknown as S3Service),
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
      Layer.succeed(HarnessSessions, {
        revokeRecallToken: () => Effect.void,
      } as unknown as HarnessSessions),
    );

    return Effect.gen(function* () {
      yield* SweepExpiredCodingSandboxes.run({}, Option.none()).pipe(
        Effect.provide(layer),
        Effect.scoped,
        Effect.withConfigProvider(CONFIGURATION),
      );

      expect(selections[0]?.where).toStrictEqual({
        state: { not: "Expired" },
        OR: [
          { expiresAt: { lt: expect.any(Date) } },
          { conversation: { deletedAt: { not: null } } },
          { imageRef: { not: IMAGE }, state: { in: ["Stopped", "Stopping"] } },
        ],
      });
      expect(selections[0]).toMatchObject({ take: 50 });
      expect(sandboxUpdates).toStrictEqual([
        {
          where: { id: "sandbox-conversation-due" },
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
});
