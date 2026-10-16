import type { AppRuntimeLogEntry } from "@reintersect/effect/services";
import { NodeContext } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { AppRuntimeLogs, AppWebhookSigner } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import {
  cliBetterAuth,
  MEMBER_KEY,
  makeCliHttpClient,
  memoryRedis,
  RateLimiterTestLayer,
} from "#cli/testFixtures";
import { RegistryTestLayer, seedRegistryApp } from "./testFixtures";

vi.mock("#services/index", async () => {
  const { Context: MockContext } = await import("effect");

  return {
    BetterAuth: MockContext.GenericTag("@reintersect/backend/services/betterAuth/BetterAuth"),
  };
});

const entry = (receivedAt: number, message: string): AppRuntimeLogEntry => ({
  deliveryId: `delivery_${receivedAt}`,
  appId: "app_1",
  installId: "install_1",
  versionId: "version_1",
  scriptName: "app_app_1_v1",
  outcome: "ok",
  eventTimestamp: receivedAt - 5,
  cpuTime: 3,
  wallTime: 12,
  truncated: false,
  logs: [{ level: "log", timestamp: receivedAt - 4, message }],
  exceptions: [],
  droppedLogs: 0,
  receivedAt,
});

const logsLayer = (limits: Array<number>) =>
  Layer.mergeAll(
    RegistryTestLayer,
    memoryRedis(new Map()),
    cliBetterAuth({ created: [] }),
    RateLimiterTestLayer,
    AppWebhookSigner.Default,
    NodeContext.layer,
    Layer.succeed(
      AppRuntimeLogs,
      AppRuntimeLogs.make({
        append: () => Effect.void,
        read: ({ limit }) =>
          Effect.sync(() => {
            limits.push(limit);

            return [entry(3000, "third"), entry(2000, "second"), entry(1000, "first")];
          }),
      }),
    ),
  );

const bearer = { headers: { authorization: `Bearer ${MEMBER_KEY}` } };

describe("GET /v0/apps/:appId/logs", () => {
  it.scoped("returns runtime logs oldest first and only newer entries after a cursor", () => {
    const limits: Array<number> = [];

    return Effect.gen(function* () {
      const send = yield* makeCliHttpClient;

      const app = yield* seedRegistryApp({ hosting: "Hosted" });
      const all = yield* send(`/v0/apps/${app.id}/logs?limit=50`, bearer);
      const newer = yield* send(
        `/v0/apps/${app.id}/logs?after=${new Date(2000).toISOString()}`,
        bearer,
      );

      expect(all.status).toBe(200);
      expect(all.body).toMatchObject({
        items: [
          { receivedAt: new Date(1000).toISOString(), logs: [{ message: "first", level: "log" }] },
          { receivedAt: new Date(2000).toISOString() },
          { receivedAt: new Date(3000).toISOString(), cpuTimeMs: 3, wallTimeMs: 12 },
        ],
      });
      expect(newer.body).toMatchObject({ items: [{ deliveryId: "delivery_3000" }] });
      expect(newer.body.items).toHaveLength(1);
      expect(limits).toStrictEqual([50, 200]);
    }).pipe(Effect.provide(logsLayer(limits)));
  });

  it.scoped("refuses self-hosted, unknown and anonymous requests", () =>
    Effect.gen(function* () {
      const send = yield* makeCliHttpClient;

      const app = yield* seedRegistryApp({ slug: "self-hosted-app" });
      const selfHosted = yield* send(`/v0/apps/${app.id}/logs`, bearer);
      const unknown = yield* send("/v0/apps/app_missing/logs", bearer);
      const anonymous = yield* send(`/v0/apps/${app.id}/logs`);

      expect(selfHosted.status).toBe(422);
      expect(selfHosted.body).toMatchObject({ _tag: "ReintersectAppNotHostedError" });
      expect(unknown.status).toBe(404);
      expect(anonymous.status).toBe(401);
    }).pipe(Effect.provide(logsLayer([]))),
  );
});
