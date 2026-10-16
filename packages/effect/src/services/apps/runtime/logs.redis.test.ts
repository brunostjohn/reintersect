import type { ReintersectAppRuntimeTailEntry } from "@reintersect/api/apps/runtime";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Layer } from "effect";
import { RedisClientService } from "#services/redis";
import { RedisTestLayer } from "#testFixtures/redis/layer";
import { AppRuntimeLogs, appRuntimeLogKey } from "./logs";

const entry = (
  overrides: Partial<ReintersectAppRuntimeTailEntry> = {},
): ReintersectAppRuntimeTailEntry => ({
  deliveryId: "delivery1",
  appId: "app1",
  installId: "install1",
  versionId: "version1",
  scriptName: "app_app1_v3",
  outcome: "exception",
  eventTimestamp: 1_790_000_000_000,
  cpuTime: 4,
  wallTime: 12,
  truncated: false,
  logs: [{ level: "log", timestamp: 1_790_000_000_001, message: "rendering" }],
  exceptions: [{ name: "TypeError", message: "boom", timestamp: 1_790_000_000_002 }],
  droppedLogs: 0,
  ...overrides,
});

const LogsLayer = AppRuntimeLogs.Default.pipe(Layer.provideMerge(RedisTestLayer));

describe("AppRuntimeLogs over Redis", () => {
  it.live("keeps each app's newest entries, bounded per app and per entry", () =>
    Effect.gen(function* () {
      const logs = yield* AppRuntimeLogs;
      const redis = yield* RedisClientService;

      yield* logs.append(Array.makeBy(505, (index) => entry({ deliveryId: `delivery${index}` })));
      yield* logs.append([
        entry({
          appId: "app2",
          scriptName: "app_app2_v1",
          deliveryId: "noisy",
          logs: Array.makeBy(60, (index) => ({
            level: "log",
            timestamp: index,
            message: "x".repeat(1500),
          })),
        }),
      ]);

      const first = yield* logs.read({ appId: "app1", limit: 1000 });
      const [noisy] = yield* logs.read({ appId: "app2", limit: 10 });
      const ttl = yield* Effect.promise(() => redis.getConnection.pttl(appRuntimeLogKey("app1")));

      expect(first).toHaveLength(500);
      expect(first[0]?.deliveryId).toBe("delivery504");
      expect(first[0]?.receivedAt).toBeGreaterThan(0);
      expect(noisy?.logs).toHaveLength(50);
      expect(noisy?.logs[0]?.message).toHaveLength(1000);
      expect(noisy).toMatchObject({ truncated: true, droppedLogs: 10 });
      expect(ttl).toBeGreaterThan(0);
    }).pipe(Effect.provide(LogsLayer)),
  );
});
