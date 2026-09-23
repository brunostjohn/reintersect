import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  CurrentUser,
  RedisClientService,
  VercelSandboxRateLimitedError,
} from "@reintersect/effect/services";
import { Cause, Effect, Exit, Layer, Option, TestClock } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingActionableError, CodingEnvironmentUnavailableError } from "#ai/tools/coding/errors";
import {
  CodingRuntimeScheduling,
  type CodingRuntimeSchedulingService,
} from "#services/codingRuntimeScheduling";
import { CodingWorkspace } from "#services/codingWorkspace";
import { WakeCodingSandbox, WakeLockBusyError } from "./wakeCodingSandbox";

interface FixtureOptions {
  readonly lockHeld?: boolean;
  readonly sandboxState?: "Provisioning" | "Running" | "Stopped" | null;
  readonly wake?: Effect.Effect<void, unknown>;
  readonly analyticsFails?: boolean;
  readonly provisioningSince?: Date;
}

interface WakeFailure {
  readonly reason: string;
  readonly wake: Effect.Effect<never, unknown>;
}

interface Capture {
  readonly event: string;
  readonly subject: unknown;
  readonly properties: Record<string, unknown>;
}

const payload = {
  conversationId: "conversation",
  memberId: "member",
  orgId: "org",
  userId: "user",
};

const fixture = ({
  lockHeld = false,
  sandboxState = "Provisioning",
  wake = TestClock.adjust("1500 millis"),
  analyticsFails = false,
  provisioningSince = new Date(0),
}: FixtureOptions = {}) => {
  const wakes: Array<{
    readonly options: unknown;
    readonly context: unknown;
    readonly user: unknown;
  }> = [];
  const reverts: Array<Record<string, unknown>> = [];
  const cleared: string[] = [];
  const scheduledStops: string[] = [];
  const captures: Capture[] = [];

  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      memberAgentConversationCodingSandbox: {
        findFirst: () =>
          Effect.succeed(sandboxState === "Provisioning" ? { updatedAt: provisioningSince } : null),
        updateMany: (request: Record<string, unknown>) =>
          Effect.sync(() => reverts.push(request)).pipe(Effect.as({ count: 1 })),
      },
    } as unknown as PrismaService),
    Layer.succeed(RedisClientService, {
      synchronizedMutex: () => ({
        unsafeLock: lockHeld ? Effect.fail({ _tag: "MutexLockAlreadyHeldError" }) : Effect.void,
        unlock: Effect.void,
      }),
    } as unknown as RedisClientService),
    Layer.succeed(CodingWorkspace, {
      sandbox: (options: unknown) =>
        Effect.gen(function* () {
          const context = yield* CodingConversationContext;
          const user = yield* CurrentUser;

          wakes.push({ options, context, user });
          yield* wake;
        }),
      clearTouchedRepositories: (conversationId: string) =>
        Effect.sync(() => cleared.push(conversationId)),
    } as unknown as CodingWorkspace),
    Layer.succeed(CodingRuntimeScheduling, {
      scheduleSandboxStop: (conversationId: string) =>
        Effect.sync(() => scheduledStops.push(conversationId)),
    } as unknown as CodingRuntimeSchedulingService),
    Layer.succeed(AnalyticsService, {
      forSubject: (subject: unknown) => ({
        capture: (event: string, properties: Record<string, unknown>) =>
          analyticsFails
            ? Effect.die("analytics unavailable")
            : Effect.sync(() => captures.push({ event, subject, properties })),
      }),
    } as unknown as AnalyticsService),
  );

  return { wakes, reverts, cleared, scheduledStops, captures, layer };
};

const run = (test: ReturnType<typeof fixture>) =>
  WakeCodingSandbox.run(payload, Option.none()).pipe(Effect.provide(test.layer), Effect.exit);

describe("WakeCodingSandbox", () => {
  it.effect("wakes a provisioning sandbox without extending its retention", () =>
    Effect.gen(function* () {
      const test = fixture();

      const exit = yield* run(test);

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(test.wakes).toStrictEqual([
        {
          options: { retention: "keep" },
          context: { conversationId: "conversation" },
          user: { memberId: "member", orgId: "org", userId: "user" },
        },
      ]);
      expect(test.cleared).toStrictEqual(["conversation"]);
      expect(test.scheduledStops).toStrictEqual(["conversation"]);
      expect(test.reverts).toStrictEqual([]);
      expect(test.captures).toStrictEqual([
        {
          event: "agent_coding_sandbox_woken",
          subject: { memberId: "member", orgId: "org", userId: "user" },
          properties: { conversation_id: "conversation", duration_ms: 1500, outcome: "running" },
        },
      ]);
    }),
  );

  it.effect("fails with a retryable lock error and keeps the row while a turn holds the lock", () =>
    Effect.gen(function* () {
      const test = fixture({ lockHeld: true });

      const exit = yield* run(test);

      expect(exit).toStrictEqual(
        Exit.fail(new WakeLockBusyError({ conversationId: "conversation" })),
      );
      expect(test.wakes).toStrictEqual([]);
      expect(test.reverts).toStrictEqual([]);
      expect(test.captures).toStrictEqual([]);
    }),
  );

  it.effect("reverts to stopped and records the failure when the final attempt fails", () =>
    Effect.gen(function* () {
      const test = fixture({ lockHeld: true, provisioningSince: new Date(0) });

      yield* TestClock.adjust("30 seconds");
      yield* WakeCodingSandbox.onFinalFailure?.(
        payload,
        Cause.fail(new WakeLockBusyError({ conversationId: "conversation" })),
      ).pipe(Effect.provide(test.layer)) ?? Effect.void;

      expect(test.reverts).toStrictEqual([
        {
          where: { conversationId: "conversation", state: "Provisioning" },
          data: { state: "Stopped", wakeFailedAt: new Date(30_000) },
        },
      ]);
      expect(test.captures.map(({ properties }) => properties)).toStrictEqual([
        {
          conversation_id: "conversation",
          duration_ms: 30_000,
          outcome: "failed",
          failure_reason: "unexpected",
        },
      ]);
    }),
  );

  it.effect("leaves an already reverted or running row alone on the final failure", () =>
    Effect.gen(function* () {
      const stopped = fixture({ sandboxState: "Stopped" });
      const running = fixture({ sandboxState: "Running" });

      yield* Effect.forEach([stopped, running], (test) =>
        (WakeCodingSandbox.onFinalFailure?.(payload, Cause.die("boom")) ?? Effect.void).pipe(
          Effect.provide(test.layer),
        ),
      );

      expect([...stopped.reverts, ...running.reverts]).toStrictEqual([]);
      expect([...stopped.captures, ...running.captures]).toStrictEqual([]);
    }),
  );

  it.effect("skips rows that are no longer provisioning", () =>
    Effect.gen(function* () {
      const running = fixture({ sandboxState: "Running" });
      const stopped = fixture({ sandboxState: "Stopped" });
      const missing = fixture({ sandboxState: null });

      yield* run(running);
      yield* run(stopped);
      yield* run(missing);

      expect([...running.wakes, ...stopped.wakes, ...missing.wakes]).toStrictEqual([]);
      expect([...running.reverts, ...stopped.reverts, ...missing.reverts]).toStrictEqual([]);
    }),
  );

  it.effect.each<WakeFailure>([
    {
      reason: "environment_unavailable",
      wake: Effect.fail(new CodingEnvironmentUnavailableError({ message: "unavailable" })),
    },
    {
      reason: "actionable",
      wake: Effect.fail(
        new CodingActionableError({ code: "GITHUB_NOT_CONNECTED", message: "reconnect" }),
      ),
    },
    {
      reason: "provider",
      wake: Effect.fail(
        new VercelSandboxRateLimitedError({ message: "slow down", operation: "sandbox.start" }),
      ),
    },
    { reason: "unexpected", wake: Effect.die("boom") },
  ])("reverts to stopped and records a $reason failure", ({ reason, wake }) =>
    Effect.gen(function* () {
      const test = fixture({ wake: TestClock.adjust("200 millis").pipe(Effect.zipRight(wake)) });

      const exit = yield* run(test);

      expect(Exit.isFailure(exit)).toBe(true);
      expect(test.reverts).toStrictEqual([
        {
          where: { conversationId: "conversation", state: "Provisioning" },
          data: { state: "Stopped", wakeFailedAt: new Date(200) },
        },
      ]);
      expect(test.cleared).toStrictEqual(["conversation"]);
      expect(test.scheduledStops).toStrictEqual([]);
      expect(test.captures.map(({ properties }) => properties)).toStrictEqual([
        {
          conversation_id: "conversation",
          duration_ms: 200,
          outcome: "failed",
          failure_reason: reason,
        },
      ]);
    }),
  );

  it.effect("keeps the wake successful when analytics delivery fails", () =>
    Effect.gen(function* () {
      const test = fixture({ analyticsFails: true });

      const exit = yield* run(test);

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(test.scheduledStops).toStrictEqual(["conversation"]);
    }),
  );
});
