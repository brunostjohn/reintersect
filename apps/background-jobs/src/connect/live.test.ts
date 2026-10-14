import { FileSystem, HttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaClientService, PrismaService } from "@reintersect/database";
import {
  AgentEnvironmentEncryption,
  AnalyticsService,
  RedisClientService,
  S3Service,
  Slack,
} from "@reintersect/effect/services";
import { Context, Deferred, Effect, Layer, Logger, Stream } from "effect";
import { beforeEach, vi } from "vitest";
import { ConnectLive } from "#connect/live";
import { DbObjectsDriftError } from "#dbObjectsCheck";
import { BackgroundJobs } from "#exports/services/backgroundJobs";

const gate = vi.hoisted(() => ({ check: vi.fn() }));

vi.mock("#dbObjectsCheck", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#dbObjectsCheck")>();
  const { Effect: E, Layer: L } = await import("effect");

  return { ...actual, DbObjectsGateLive: L.effectDiscard(E.suspend(() => gate.check())) };
});

class Sibling extends Context.Tag("test/connect/live/Sibling")<Sibling, string>() {}

const stubs = (drainStarted: Deferred.Deferred<void>) =>
  Layer.mergeAll(
    Layer.succeed(PrismaService, {
      $queryRaw: () =>
        Deferred.succeed(drainStarted, undefined).pipe(Effect.zipRight(Effect.never)),
    } as never),
    Layer.succeed(PrismaClientService, {} as never),
    Layer.succeed(BackgroundJobs, {} as never),
    Layer.succeed(AnalyticsService, {} as never),
    Layer.succeed(Slack, {} as never),
    Layer.succeed(AgentEnvironmentEncryption, {} as never),
    Layer.succeed(S3Service, {} as never),
    Layer.succeed(RedisClientService, {
      subscribe: () => Effect.succeed({ subscribe: Effect.succeed(Stream.never) }),
    } as never),
    Layer.succeed(HttpClient.HttpClient, {} as never),
    FileSystem.layerNoop({}),
  );

const captureLogs = (logs: unknown[]) =>
  Logger.replace(
    Logger.defaultLogger,
    Logger.make(({ message }) => {
      logs.push(message);
    }),
  );

beforeEach(() => {
  gate.check.mockReset();
});

describe("ConnectLive", () => {
  it.scoped("starts the drain once the database object gate passes", () =>
    Effect.gen(function* () {
      const drainStarted = yield* Deferred.make<void>();

      gate.check.mockReturnValue(Effect.void);

      yield* Layer.build(ConnectLive.pipe(Layer.provide(stubs(drainStarted))));
      yield* Deferred.await(drainStarted);

      expect(gate.check).toHaveBeenCalledOnce();
    }),
  );

  it.scoped("keeps the drain stopped and siblings running when the gate fails", () =>
    Effect.gen(function* () {
      const drainStarted = yield* Deferred.make<void>();
      const logs: unknown[] = [];

      gate.check.mockReturnValue(
        new DbObjectsDriftError({
          findings: [{ kind: "trigger", name: "connect_capture_post", problem: "missing" }],
        }),
      );

      const context = yield* Layer.build(
        Layer.merge(ConnectLive, Layer.succeed(Sibling, "ready")).pipe(
          Layer.provide(stubs(drainStarted)),
        ),
      ).pipe(Effect.provide(captureLogs(logs)));
      const started = yield* Deferred.isDone(drainStarted);

      expect(Context.get(context, Sibling)).toBe("ready");
      expect(started).toBe(false);
      expect(logs).toContainEqual([
        "Connect drain disabled at boot",
        { error: expect.objectContaining({ _tag: "DbObjectsDriftError" }) },
      ]);
    }),
  );
});
