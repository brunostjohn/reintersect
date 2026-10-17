import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { S3Service, VercelSandbox } from "@reintersect/effect/services";
import { Array, Duration, Effect, Fiber, Layer, Option, TestClock } from "effect";
import { BackupHarnessSession } from "./backupHarnessSession";

interface FixtureOptions {
  readonly conversationType: "reintersect" | "claudeCode" | "codex";
}

const fixture = ({ conversationType }: FixtureOptions) => {
  const lifecycleReads: Array<string> = [];
  const sandboxLookups: Array<string> = [];

  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      memberAgentConversation: {
        findUnique: ({ select }: { readonly select: Record<string, boolean> }) =>
          Effect.sync(() => {
            if (select.conversationType)
              return { organizationId: "org-1", conversationType } as const;

            lifecycleReads.push("lifecycle");

            return { state: { ongoingStreamId: "stream-1", generationRequestedAt: null } };
          }),
      },
      memberAgentConversationHarnessSession: { findUnique: () => Effect.succeed(null) },
    } as unknown as PrismaService),
    Layer.succeed(S3Service, {} as unknown as S3Service),
    Layer.succeed(VercelSandbox, {
      getSandboxWithoutResume: (name: string) =>
        Effect.sync(() => {
          sandboxLookups.push(name);
        }),
    } as unknown as VercelSandbox),
  );

  return { layer, lifecycleReads, sandboxLookups };
};

describe("BackupHarnessSession", () => {
  it.effect("ignores a Reintersect agent conversation", () => {
    const test = fixture({ conversationType: "reintersect" });

    return Effect.gen(function* () {
      yield* BackupHarnessSession.run({ conversationId: "conversation-1" }, Option.none()).pipe(
        Effect.provide(test.layer),
      );

      expect(test.lifecycleReads).toStrictEqual([]);
    });
  });

  it.effect("hands a harness conversation to the backup, which waits out a running turn", () => {
    const test = fixture({ conversationType: "codex" });

    return Effect.gen(function* () {
      const fiber = yield* BackupHarnessSession.run(
        { conversationId: "conversation-1" },
        Option.none(),
      ).pipe(Effect.provide(test.layer), Effect.fork);

      yield* TestClock.adjust(Duration.minutes(5));
      yield* Fiber.join(fiber);

      expect(test.lifecycleReads).toStrictEqual(Array.replicate("lifecycle", 5));
      expect(test.sandboxLookups).toStrictEqual([]);
    });
  });
});
