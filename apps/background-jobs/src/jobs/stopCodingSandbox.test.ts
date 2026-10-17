import type { AgentCodingSandboxState } from "@reintersect/database";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Duration, Effect, Exit, Fiber, Layer, Option, Ref, TestClock } from "effect";
import {
  CodingSandboxRuntime,
  CodingSandboxRuntimeError,
} from "#exports/services/codingSandboxRuntime";
import { CodingReviewSnapshots } from "#services/codingReviewSnapshots";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import { HarnessSessions } from "#services/harnessSessions";
import { StopCodingSandbox } from "./stopCodingSandbox";

interface FixtureOptions {
  readonly idleUntil?: number;
  readonly terminalIdleUntil?: number;
  readonly renewDuringClaim?: boolean;
  readonly renewTerminalDuringClaim?: boolean;
  readonly failStop?: boolean;
  readonly failReviewSnapshot?: boolean;
  readonly hangReviewSnapshot?: boolean;
  readonly state?: AgentCodingSandboxState;
  readonly activeCommands?: ReadonlyArray<{
    readonly id: string;
    readonly vercelCommandId: string;
  }>;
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
      terminalIdleUntil:
        options.terminalIdleUntil === undefined ? null : new Date(options.terminalIdleUntil),
    });
    const stops = yield* Ref.make(0);
    const deferrals = yield* Ref.make<ReadonlyArray<number>>([]);
    const invalidations = yield* Ref.make(0);
    const taskUpdates = yield* Ref.make<ReadonlyArray<Record<string, unknown>>>([]);
    const sandboxUpdates = yield* Ref.make<ReadonlyArray<Record<string, unknown>>>([]);
    const revocations = yield* Ref.make<ReadonlyArray<string>>([]);
    const reviewSnapshots = yield* Ref.make<ReadonlyArray<number>>([]);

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
          updateMany: (request: { data: { state: AgentCodingSandboxState } }) =>
            Effect.gen(function* () {
              const { data } = request;
              yield* Ref.update(sandboxUpdates, (values) => [...values, request]);
              if (data.state === "Stopping" && options.renewDuringClaim) {
                yield* Ref.update(row, (current) => ({
                  ...current,
                  previewIdleUntil: new Date(1_800_000),
                }));
                return { count: 0 };
              }
              if (data.state === "Stopping" && options.renewTerminalDuringClaim) {
                yield* Ref.update(row, (current) => ({
                  ...current,
                  terminalIdleUntil: new Date(1_800_000),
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
          findMany: () => Effect.succeed(options.activeCommands ?? []),
          findUniqueOrThrow: () => Effect.succeed({ outputCursor: 12 }),
          updateMany: () => Effect.succeed({ count: 1 }),
        },
        memberAgentConversationCodingCommandOutputChunk: {
          create: () => Effect.succeed({}),
        },
        memberAgentConversationCodingCommandEnvironment: {
          deleteMany: () => Effect.succeed({ count: 1 }),
        },
        memberAgentConversationTask: {
          updateMany: (request: Record<string, unknown>) =>
            Ref.update(taskUpdates, (values) => [...values, request]).pipe(Effect.as({ count: 1 })),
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
        scheduleReviewSnapshot: () => Effect.void,
        scheduleCommandWatch: () => Effect.void,
        resumeCommandWatches: () => Effect.void,
        scheduleContinuations: () => Effect.void,
        scheduleRepositorySetup: () => Effect.void,
      }),
      Layer.succeed(HarnessSessions, {
        revokeRecallToken: (conversationId: string) =>
          Ref.update(revocations, (values) => [...values, conversationId]),
      } as unknown as HarnessSessions),
      Layer.succeed(CodingReviewSnapshots, {
        capture: () =>
          Effect.gen(function* () {
            const stopsSoFar = yield* Ref.get(stops);

            yield* Ref.update(reviewSnapshots, (values) => [...values, stopsSoFar]);
            if (options.failReviewSnapshot) return yield* Effect.die("the sandbox did not answer");
            if (options.hangReviewSnapshot) return yield* Effect.never;
          }),
      } as unknown as CodingReviewSnapshots),
    );
    return {
      row,
      stops,
      deferrals,
      invalidations,
      taskUpdates,
      sandboxUpdates,
      revocations,
      reviewSnapshots,
      layer,
    };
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
      expect(yield* Ref.get(test.revocations)).toEqual([]);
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
  it.effect("defers to a live terminal lease", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ terminalIdleUntil: 1_800_000 });
      yield* StopCodingSandbox.run(
        { conversationId: "conversation", lifecycleRevision: 1 },
        Option.none(),
      ).pipe(Effect.provide(test.layer));
      expect(yield* Ref.get(test.stops)).toBe(0);
      expect(yield* Ref.get(test.invalidations)).toBe(0);
      expect(yield* Ref.get(test.deferrals)).toEqual([1_800_000]);
    }),
  );
  it.effect("a terminal renewal winning the atomic claim prevents shutdown", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ renewTerminalDuringClaim: true });
      yield* StopCodingSandbox.run(
        { conversationId: "conversation", lifecycleRevision: 1 },
        Option.none(),
      ).pipe(Effect.provide(test.layer));
      expect(yield* Ref.get(test.stops)).toBe(0);
      expect((yield* Ref.get(test.row)).state).toBe("Running");
      expect(yield* Ref.get(test.deferrals)).toEqual([1_800_000]);
      expect((yield* Ref.get(test.sandboxUpdates))[0]).toMatchObject({
        where: {
          AND: [
            { OR: [{ previewIdleUntil: null }, { previewIdleUntil: { lte: new Date(0) } }] },
            { OR: [{ terminalIdleUntil: null }, { terminalIdleUntil: { lte: new Date(0) } }] },
          ],
        },
      });
    }),
  );
  it.effect("the stopped update clears an expired terminal lease", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ terminalIdleUntil: -1 });
      yield* StopCodingSandbox.run(
        { conversationId: "conversation", lifecycleRevision: 1 },
        Option.none(),
      ).pipe(Effect.provide(test.layer));
      expect(yield* Ref.get(test.stops)).toBe(1);
      expect(yield* Ref.get(test.row)).toMatchObject({
        state: "Stopped",
        terminalIdleUntil: null,
      });
      expect((yield* Ref.get(test.sandboxUpdates)).at(-1)).toMatchObject({
        data: { state: "Stopped", terminalIdleUntil: null },
      });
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
  it.effect("keeps the review snapshot while the sandbox can still answer, then stops it", () =>
    Effect.gen(function* () {
      const test = yield* fixture();

      yield* StopCodingSandbox.run(
        { conversationId: "conversation", lifecycleRevision: 1 },
        Option.none(),
      ).pipe(Effect.provide(test.layer));

      expect(yield* Ref.get(test.reviewSnapshots)).toEqual([0]);
      expect(yield* Ref.get(test.stops)).toBe(1);
    }),
  );
  it.effect("still stops the sandbox when the review snapshot cannot be taken", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ failReviewSnapshot: true });

      yield* StopCodingSandbox.run(
        { conversationId: "conversation", lifecycleRevision: 1 },
        Option.none(),
      ).pipe(Effect.provide(test.layer));

      expect(yield* Ref.get(test.stops)).toBe(1);
      expect((yield* Ref.get(test.row)).state).toBe("Stopped");
    }),
  );
  it.effect("gives up on a review snapshot that hangs and stops the sandbox anyway", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ hangReviewSnapshot: true });

      const stopping = yield* StopCodingSandbox.run(
        { conversationId: "conversation", lifecycleRevision: 1 },
        Option.none(),
      ).pipe(Effect.provide(test.layer), Effect.fork);

      yield* TestClock.adjust(Duration.seconds(20));
      yield* Fiber.join(stopping);

      expect(yield* Ref.get(test.stops)).toBe(1);
      expect((yield* Ref.get(test.row)).state).toBe("Stopped");
    }),
  );
  it.effect("revokes the harness recall token before the provider stop clears its rules", () =>
    Effect.gen(function* () {
      const test = yield* fixture({ failStop: true });
      yield* StopCodingSandbox.run(
        { conversationId: "conversation", lifecycleRevision: 1 },
        Option.none(),
      ).pipe(Effect.provide(test.layer), Effect.exit);
      expect(yield* Ref.get(test.revocations)).toEqual(["conversation"]);
      expect(yield* Ref.get(test.stops)).toBe(1);
    }),
  );
  it.effect("fails running command tasks and cancels running setup tasks", () =>
    Effect.gen(function* () {
      const test = yield* fixture({
        activeCommands: [{ id: "command-1", vercelCommandId: "provider-command-1" }],
      });
      yield* StopCodingSandbox.run(
        { conversationId: "conversation", lifecycleRevision: 1 },
        Option.none(),
      ).pipe(Effect.provide(test.layer));

      const updates = yield* Ref.get(test.taskUpdates);
      expect(updates[0]).toMatchObject({
        where: {
          conversationId: "conversation",
          state: "Running",
          continuationState: { in: ["AwaitingCompletion", "Pending", "Claimed"] },
        },
        data: { continuationState: "Disabled" },
      });
      expect(updates).toContainEqual(
        expect.objectContaining({
          where: { commandId: "command-1", state: "Running" },
          data: expect.objectContaining({
            state: "Failed",
            summary: "Timed out when the idle sandbox stopped.",
          }),
        }),
      );
      expect(updates).toContainEqual(
        expect.objectContaining({
          where: { conversationId: "conversation", kind: "RepositorySetup", state: "Running" },
          data: expect.objectContaining({
            state: "Cancelled",
            summary: "The sandbox stopped before setup finished.",
          }),
        }),
      );
      expect(updates).toContainEqual({
        where: {
          conversationId: "conversation",
          commandId: null,
          kind: { in: ["Subagent", "BackgroundCommand", "Monitor", "Command"] },
          state: "Running",
        },
        data: { state: "Lost", finishedAt: expect.any(Date) },
      });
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
