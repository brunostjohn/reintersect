import type { AgentCodingSandboxState } from "@reintersect/database";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services";
import { Effect, Exit, Layer, Option, Ref } from "effect";
import {
  CodingSandboxRuntime,
  CodingSandboxRuntimeError,
} from "#exports/services/codingSandboxRuntime";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import { StopCodingSandbox } from "./stopCodingSandbox";

interface FixtureOptions {
  readonly idleUntil?: number;
  readonly renewDuringClaim?: boolean;
  readonly failStop?: boolean;
  readonly state?: AgentCodingSandboxState;
}

const fixture = (options: FixtureOptions = {}) =>
  Effect.gen(function* () {
    const row = yield* Ref.make({
      id: "sandbox",
      conversationId: "conversation",
      vercelSandboxName: "provider-name",
      lifecycleRevision: 1,
      state: options.state ?? "Running",
      lastTurnAt: new Date(-3_600_000),
      previewIdleUntil: options.idleUntil === undefined ? null : new Date(options.idleUntil),
    });
    const stops = yield* Ref.make(0);
    const deferrals = yield* Ref.make<ReadonlyArray<number>>([]);
    const invalidations = yield* Ref.make(0);

    const layer = Layer.mergeAll(
      Layer.succeed(PrismaService, {
        $transaction: (effect: Effect.Effect<unknown>) => effect,
        memberAgentConversationCodingSandbox: {
          findFirst: ({ where }: { where: { lifecycleRevision?: number } }) =>
            Ref.get(row).pipe(
              Effect.map((current) =>
                where.lifecycleRevision === current.lifecycleRevision ? current : null,
              ),
            ),
          updateMany: ({ data }: { data: { state: AgentCodingSandboxState } }) =>
            Effect.gen(function* () {
              if (data.state === "Stopping" && options.renewDuringClaim) {
                yield* Ref.update(row, (current) => ({
                  ...current,
                  previewIdleUntil: new Date(1_800_000),
                }));
                return { count: 0 };
              }
              yield* Ref.update(row, (current) => ({ ...current, ...data }));
              return { count: 1 };
            }),
        },
        memberAgentConversationCodingPreview: {
          updateMany: () =>
            Ref.update(invalidations, (count) => count + 1).pipe(Effect.as({ count: 1 })),
        },
        memberAgentConversationCodingCommand: {
          findMany: () => Effect.succeed([]),
          updateMany: () => Effect.succeed({ count: 0 }),
        },
      } as unknown as PrismaService),
      Layer.succeed(RedisClientService, {
        synchronizedMutex: () => ({ unsafeLock: Effect.void, unlock: Effect.void }),
      } as unknown as RedisClientService),
      Layer.succeed(CodingSandboxRuntime, {
        stopSandbox: () =>
          Effect.gen(function* () {
            expect((yield* Ref.get(row)).state).toBe("Stopping");
            yield* Ref.update(stops, (count) => count + 1);
            if (options.failStop)
              return yield* new CodingSandboxRuntimeError({
                operation: "stopSandbox",
                sandboxName: "provider-name",
              });
          }),
        stopCommand: () => Effect.void,
        inspectCommand: () => Effect.die("unused"),
        sendCommandInput: () => Effect.void,
      }),
      Layer.succeed(CodingRuntimeScheduling, {
        deferSandboxStop: ({ deadline }) =>
          Ref.update(deferrals, (values) => [...values, deadline]),
        scheduleSandboxStop: () => Effect.void,
        scheduleCacheSave: () => Effect.void,
        scheduleCommandWatch: () => Effect.void,
        resumeCommandWatches: () => Effect.void,
        scheduleContinuation: () => Effect.void,
        schedulePendingContinuations: () => Effect.void,
      }),
    );
    return { row, stops, deferrals, invalidations, layer };
  });

describe("preview-aware sandbox stop", () => {
  it.effect("defers to the renewed deadline without touching commands", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ idleUntil: 1_800_000 });
      yield* StopCodingSandbox.run(
        { conversationId: "conversation", lifecycleRevision: 1 },
        Option.none(),
      ).pipe(Effect.provide(test.layer));
      expect(yield* Ref.get(test.stops)).toBe(0);
      expect(yield* Ref.get(test.invalidations)).toBe(0);
      expect(yield* Ref.get(test.deferrals)).toEqual([1_800_000]);
    }),
  );
  it.effect("a renewal winning the atomic claim prevents shutdown", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ renewDuringClaim: true });
      yield* StopCodingSandbox.run(
        { conversationId: "conversation", lifecycleRevision: 1 },
        Option.none(),
      ).pipe(Effect.provide(test.layer));
      expect(yield* Ref.get(test.stops)).toBe(0);
      expect((yield* Ref.get(test.row)).state).toBe("Running");
      expect(yield* Ref.get(test.deferrals)).toEqual([1_800_000]);
    }),
  );
  it.effect("claims before provider stop and preserves the fence on failure", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ failStop: true });
      const exit = yield* StopCodingSandbox.run(
        { conversationId: "conversation", lifecycleRevision: 1 },
        Option.none(),
      ).pipe(Effect.provide(test.layer), Effect.exit);
      expect(Exit.isFailure(exit)).toBe(true);
      expect((yield* Ref.get(test.row)).state).toBe("Stopping");
      expect(yield* Ref.get(test.invalidations)).toBe(1);
    }),
  );
  it.effect("retries an already claimed stop and ignores obsolete revisions", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ state: "Stopping" });
      yield* StopCodingSandbox.run(
        { conversationId: "conversation", lifecycleRevision: 0 },
        Option.none(),
      ).pipe(Effect.provide(test.layer));
      expect(yield* Ref.get(test.stops)).toBe(0);
      yield* StopCodingSandbox.run(
        { conversationId: "conversation", lifecycleRevision: 1 },
        Option.none(),
      ).pipe(Effect.provide(test.layer));
      expect((yield* Ref.get(test.row)).state).toBe("Stopped");
      expect(yield* Ref.get(test.stops)).toBe(1);
    }),
  );
});
