import type { MemberAgentConversationCodingSandbox } from "@reintersect/database";
import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { PREVIEW_MAX_SESSION_MS } from "@reintersect/effect/previewUrls";
import { Effect, Layer } from "effect";
import { synchronizeCodingRuntimeSession } from "./codingWorkspaceSession";

const sessionCreatedAt = new Date(1000);

const fixture = () => {
  const sandboxUpdates: unknown[] = [];

  const layer = Layer.succeed(PrismaService, {
    $transaction: (effect: Effect.Effect<unknown>) => effect,
    memberAgentConversationCodingCommand: {
      findMany: () => Effect.succeed([]),
    },
    memberAgentConversationCodingPreview: {
      updateMany: () => Effect.succeed({ count: 0 }),
    },
    memberAgentConversationCodingSandbox: {
      update: (request: unknown) =>
        Effect.sync(() => sandboxUpdates.push(request)).pipe(Effect.as({})),
    },
  } as unknown as PrismaService);

  return { sandboxUpdates, layer };
};

const wrapper = {
  runtimeSession: Effect.succeed({ id: "session-2", createdAt: sessionCreatedAt }),
} as unknown as VercelSandboxInstance;

const row = (runtimeSessionId: string) =>
  ({ id: "sandbox", runtimeSessionId }) as MemberAgentConversationCodingSandbox;

describe("synchronizeCodingRuntimeSession", () => {
  it.effect("clears preview and terminal leases when the runtime session changes", () =>
    Effect.gen(function* () {
      const test = fixture();

      yield* synchronizeCodingRuntimeSession(row("session-1"), wrapper).pipe(
        Effect.provide(test.layer),
      );

      expect(test.sandboxUpdates).toStrictEqual([
        {
          where: { id: "sandbox" },
          data: {
            runtimeSessionId: "session-2",
            previewMaxUntil: new Date(sessionCreatedAt.getTime() + PREVIEW_MAX_SESSION_MS),
            previewIdleUntil: null,
            previewGatewayOrigin: null,
            terminalIdleUntil: null,
          },
        },
      ]);
    }),
  );

  it.effect("keeps the leases while the runtime session is unchanged", () =>
    Effect.gen(function* () {
      const test = fixture();

      yield* synchronizeCodingRuntimeSession(row("session-2"), wrapper).pipe(
        Effect.provide(test.layer),
      );

      expect(test.sandboxUpdates).toStrictEqual([]);
    }),
  );
});
