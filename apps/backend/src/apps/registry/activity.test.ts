import type {
  AppRuntimeLogEntry,
  CloudflareAppsClient,
  PutAppScriptOptions,
} from "@reintersect/effect/services";
import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { RedisError, RedisGetCause } from "@reintersect/effect/errors";
import {
  AppRuntime,
  AppRuntimeLogs,
  AppVersionNotDeployableError,
} from "@reintersect/effect/services";
import { AppSecretsEncryptionTestLayer, S3TestLayer } from "@reintersect/effect/test";
import { Array, Effect, Exit, Layer } from "effect";
import { vi } from "vitest";
import { githubRepositoriesTestLayer } from "#apps/deploy/testFixtures";
import {
  recordingCloudflare,
  seedHostedApp,
  seedHostedVersion,
  UnavailableCloudflareLayer,
} from "#apps/runtime/testFixtures";
import { UnauthorizedError } from "#errors/index";
import { APP_DELIVERIES_PAGE_SIZE } from "./activitySchemas";
import {
  AppDeliveryNotFoundError,
  AppDeliveryNotReplayableError,
  AppMcpHostUnverifiedError,
  AppNotHostedError,
  AppRollbackFailedError,
  AppRuntimeLogsUnavailableError,
} from "./errors";
import { AppsRPCLive } from "./handlers";
import { AppsRPC } from "./rpc";
import {
  actingAs,
  MEMBER,
  OWNER,
  RegistryTestLayer,
  seedRegistryApp,
  seedRegistryInstall,
} from "./testFixtures";

vi.mock("./flag", () => ({
  integrationsEnabled: () => Effect.succeed(true),
}));

const LOG_ENTRY: AppRuntimeLogEntry = {
  deliveryId: "delivery-1",
  appId: "app-1",
  installId: null,
  versionId: "version-1",
  scriptName: "app_app-1_v1",
  outcome: "exception",
  eventTimestamp: 1_760_000_000_000,
  cpuTime: 4,
  wallTime: 31,
  truncated: false,
  logs: [{ level: "error", timestamp: 1_760_000_000_001, message: "Linear answered 401" }],
  exceptions: [{ name: "Error", message: "Unauthorized", timestamp: 1_760_000_000_002 }],
  droppedLogs: 0,
  receivedAt: 1_760_000_000_500,
};

const logsLayer = (read: AppRuntimeLogs["read"]) =>
  Layer.succeed(AppRuntimeLogs, AppRuntimeLogs.make({ append: () => Effect.void, read }));

const testLayer = (
  cloudflare: Layer.Layer<CloudflareAppsClient>,
  logs: Layer.Layer<AppRuntimeLogs> = logsLayer(() => Effect.succeed([])),
) =>
  Layer.mergeAll(
    AppRuntime.DefaultWithoutDependencies.pipe(
      Layer.provide(Layer.merge(cloudflare, AppSecretsEncryptionTestLayer)),
      Layer.provideMerge(RegistryTestLayer),
    ),
    S3TestLayer,
    githubRepositoriesTestLayer(),
    logs,
  );

const ActivityTestLayer = testLayer(recordingCloudflare([]));

const listDeliveries = AppsRPC.accessHandler("ListAppDeliveries").pipe(Effect.provide(AppsRPCLive));
const replayDelivery = AppsRPC.accessHandler("ReplayAppDelivery").pipe(Effect.provide(AppsRPCLive));
const resumeDeliveries = AppsRPC.accessHandler("ResumeAppDeliveries").pipe(
  Effect.provide(AppsRPCLive),
);
const readLogs = AppsRPC.accessHandler("ReadAppRuntimeLogs").pipe(Effect.provide(AppsRPCLive));
const rollback = AppsRPC.accessHandler("RollbackAppVersion").pipe(Effect.provide(AppsRPCLive));

interface SeedDeliveryOptions {
  readonly appId: string;
  readonly versionId: string;
  readonly installId?: string;
  readonly status: "Pending" | "Delivered" | "Failed" | "Dead";
  readonly deliveryClass?: "Interactive" | "Lifecycle";
  readonly createdAt: Date;
  readonly lastError?: string;
}

const seedDelivery = Effect.fn("test.seedDelivery")(function* ({
  appId,
  versionId,
  installId,
  status,
  deliveryClass = "Lifecycle",
  createdAt,
  lastError,
}: SeedDeliveryOptions) {
  const db = yield* PrismaService;

  return yield* db.appDelivery.create({
    data: {
      appId,
      versionId,
      installId: installId ?? null,
      class: deliveryClass,
      type: "decision.published",
      payload: { decisionId: "decision-1", installToken: { token: "reiapp_secret" } },
      status,
      attempts: status === "Dead" ? 20 : 1,
      lastError: lastError ?? null,
      responseStatus: status === "Dead" ? 500 : 200,
      latencyMs: 120,
      createdAt,
    },
    select: { id: true },
  });
});

const seedVersion = Effect.fn("test.seedVersion")(function* (appId: string) {
  const db = yield* PrismaService;

  return yield* db.appVersion.create({
    data: {
      appId,
      number: 1,
      manifest: {},
      manifestHash: "hash",
      accessDigest: "digest",
      status: "Published",
      createdVia: "Member",
    },
    select: { id: true },
  });
});

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);

describe("AppsRPC deliveries", () => {
  it.effect("pages deliveries newest first without their payloads", () =>
    Effect.gen(function* () {
      const app = yield* seedRegistryApp();
      const version = yield* seedVersion(app.id);
      const list = yield* listDeliveries.pipe(Effect.provide(actingAs(OWNER)));

      yield* Effect.forEach(Array.range(1, APP_DELIVERIES_PAGE_SIZE + 2), (minutes) =>
        seedDelivery({
          appId: app.id,
          versionId: version.id,
          status: minutes === 1 ? "Dead" : "Delivered",
          createdAt: minutesAgo(minutes),
          lastError: minutes === 1 ? "http_status" : undefined,
        }),
      );

      const first = yield* list({ appId: app.id }, Headers.empty);
      const second = yield* list(
        { appId: app.id, cursor: first.nextCursor ?? undefined },
        Headers.empty,
      );
      const dead = yield* list({ appId: app.id, status: "dead" }, Headers.empty);

      expect(first.deliveries).toHaveLength(APP_DELIVERIES_PAGE_SIZE);
      expect(first.deliveries[0]).toMatchObject({
        class: "lifecycle",
        type: "decision.published",
        status: "dead",
        failure: "http_status",
        responseStatus: 500,
      });
      expect(first.deliveries[0]).not.toHaveProperty("payload");
      expect(JSON.stringify(first)).not.toContain("reiapp_secret");
      expect(second.deliveries).toHaveLength(2);
      expect(second.nextCursor).toBeNull();
      expect(
        Array.intersection(
          Array.map(first.deliveries, ({ id }) => id),
          Array.map(second.deliveries, ({ id }) => id),
        ),
      ).toEqual([]);
      expect(Array.map(dead.deliveries, ({ status }) => status)).toEqual(["dead"]);
    }).pipe(Effect.provide(ActivityTestLayer)),
  );

  it.effect("refuses members who neither own the app nor administer the workspace", () =>
    Effect.gen(function* () {
      const app = yield* seedRegistryApp();
      const list = yield* listDeliveries.pipe(Effect.provide(actingAs(MEMBER)));

      const refused = yield* Effect.exit(list({ appId: app.id }, Headers.empty));

      expect(refused).toStrictEqual(
        Exit.fail(
          new UnauthorizedError({
            message: "Only the app owner and workspace admins can manage this app",
          }),
        ),
      );
    }).pipe(Effect.provide(ActivityTestLayer)),
  );

  it.effect("replays only dead lifecycle deliveries of the same app", () =>
    Effect.gen(function* () {
      const app = yield* seedRegistryApp();
      const other = yield* seedRegistryApp({ slug: "other-app" });
      const version = yield* seedVersion(app.id);
      const otherVersion = yield* seedVersion(other.id);
      const replay = yield* replayDelivery.pipe(Effect.provide(actingAs(OWNER)));
      const dead = yield* seedDelivery({
        appId: app.id,
        versionId: version.id,
        status: "Dead",
        createdAt: minutesAgo(2),
        lastError: "timeout",
      });
      const delivered = yield* seedDelivery({
        appId: app.id,
        versionId: version.id,
        status: "Delivered",
        createdAt: minutesAgo(1),
      });
      const foreign = yield* seedDelivery({
        appId: other.id,
        versionId: otherVersion.id,
        status: "Dead",
        createdAt: minutesAgo(1),
      });

      const replayed = yield* replay({ appId: app.id, deliveryId: dead.id }, Headers.empty);
      const again = yield* Effect.exit(
        replay({ appId: app.id, deliveryId: dead.id }, Headers.empty),
      );
      const notDead = yield* Effect.exit(
        replay({ appId: app.id, deliveryId: delivered.id }, Headers.empty),
      );
      const elsewhere = yield* Effect.exit(
        replay({ appId: app.id, deliveryId: foreign.id }, Headers.empty),
      );

      expect(replayed).toMatchObject({ status: "pending", attempts: 0, failure: null });
      expect(replayed.nextAttemptAt).toBeInstanceOf(Date);
      expect(again).toStrictEqual(
        Exit.fail(new AppDeliveryNotReplayableError({ deliveryId: dead.id })),
      );
      expect(notDead).toStrictEqual(
        Exit.fail(new AppDeliveryNotReplayableError({ deliveryId: delivered.id })),
      );
      expect(elsewhere).toStrictEqual(
        Exit.fail(new AppDeliveryNotFoundError({ deliveryId: foreign.id })),
      );
    }).pipe(Effect.provide(ActivityTestLayer)),
  );

  it.effect("reports and resumes installs whose deliveries were paused", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const app = yield* seedRegistryApp();
      const version = yield* seedVersion(app.id);
      const list = yield* listDeliveries.pipe(Effect.provide(actingAs(OWNER)));
      const resume = yield* resumeDeliveries.pipe(Effect.provide(actingAs(OWNER)));
      const install = yield* seedRegistryInstall({
        appId: app.id,
        versionId: version.id,
        kind: "Workspace",
        scopes: [],
      });

      yield* db.appInstall.update({
        where: { id: install.id },
        data: { deliveryDisabledAt: minutesAgo(5), deliveryFailingSince: minutesAgo(4320) },
      });

      const paused = yield* list({ appId: app.id }, Headers.empty);
      const resumed = yield* resume({ appId: app.id }, Headers.empty);
      const after = yield* list({ appId: app.id }, Headers.empty);
      const stored = yield* db.appInstall.findUniqueOrThrow({ where: { id: install.id } });

      expect(paused.pausedInstalls).toBe(1);
      expect(resumed).toEqual({ resumed: 1 });
      expect(after.pausedInstalls).toBe(0);
      expect(stored.deliveryDisabledAt).toBeNull();
      expect(stored.deliveryFailingSince).toBeNull();
    }).pipe(Effect.provide(ActivityTestLayer)),
  );
});

describe("AppsRPC runtime logs", () => {
  it.effect("reads a hosted app's logs and refuses self-hosted apps", () =>
    Effect.gen(function* () {
      const hosted = yield* seedHostedApp();
      const selfHosted = yield* seedRegistryApp({ slug: "self-hosted" });
      const read = yield* readLogs.pipe(Effect.provide(actingAs(OWNER)));

      const logs = yield* read({ appId: hosted.id, limit: 20 }, Headers.empty);
      const refused = yield* Effect.exit(read({ appId: selfHosted.id }, Headers.empty));

      expect(logs).toEqual([LOG_ENTRY]);
      expect(refused).toStrictEqual(Exit.fail(new AppNotHostedError({ appId: selfHosted.id })));
    }).pipe(
      Effect.provide(
        testLayer(
          recordingCloudflare([]),
          logsLayer(({ limit }) => Effect.succeed(Array.take([LOG_ENTRY], limit))),
        ),
      ),
    ),
  );

  it.effect("reports unavailable logs when the log store cannot be read", () =>
    Effect.gen(function* () {
      const hosted = yield* seedHostedApp();
      const read = yield* readLogs.pipe(Effect.provide(actingAs(OWNER)));

      const result = yield* Effect.exit(read({ appId: hosted.id }, Headers.empty));

      expect(result).toStrictEqual(Exit.fail(new AppRuntimeLogsUnavailableError()));
    }).pipe(
      Effect.provide(
        testLayer(
          recordingCloudflare([]),
          logsLayer(() =>
            Effect.fail(new RedisError({ cause: new RedisGetCause({ message: "down" }) })),
          ),
        ),
      ),
    ),
  );
});

describe("AppsRPC rollback", () => {
  it.effect("rolls a hosted app back to an earlier published version", () => {
    const scripts: Array<PutAppScriptOptions> = [];

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const app = yield* seedHostedApp();
      const earlier = yield* seedHostedVersion({ appId: app.id, number: 1, status: "Superseded" });
      const current = yield* seedHostedVersion({ appId: app.id, number: 2, status: "Published" });
      const preview = yield* seedHostedVersion({ appId: app.id, number: 3, status: "Preview" });
      const roll = yield* rollback.pipe(Effect.provide(actingAs(OWNER)));

      yield* seedRegistryInstall({
        appId: app.id,
        versionId: current.id,
        kind: "Workspace",
        scopes: ["replies:write"],
      });

      const rolled = yield* roll({ appId: app.id, versionId: earlier.id }, Headers.empty);
      const refused = yield* Effect.exit(
        roll({ appId: app.id, versionId: preview.id }, Headers.empty),
      );
      const statuses = yield* db.appVersion.findMany({
        where: { appId: app.id },
        orderBy: { number: "asc" },
        select: { status: true },
      });

      expect(rolled).toEqual({
        versionId: earlier.id,
        versionNumber: 1,
        installsUpdated: 1,
        installsAwaitingReconsent: 0,
      });
      expect(refused).toStrictEqual(
        Exit.fail(new AppVersionNotDeployableError({ versionId: preview.id, reason: "NotFound" })),
      );
      expect(Array.map(statuses, ({ status }) => status)).toEqual([
        "Published",
        "Superseded",
        "Preview",
      ]);
      expect(scripts).toHaveLength(1);
    }).pipe(Effect.provide(testLayer(recordingCloudflare(scripts))));
  });

  it.effect("keeps the published version when the runtime cannot deploy", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const app = yield* seedHostedApp();
      const earlier = yield* seedHostedVersion({ appId: app.id, number: 1, status: "Superseded" });
      const selfHosted = yield* seedRegistryApp({ slug: "self-hosted" });
      const roll = yield* rollback.pipe(Effect.provide(actingAs(OWNER)));

      yield* seedHostedVersion({ appId: app.id, number: 2, status: "Published" });

      const failed = yield* Effect.exit(
        roll({ appId: app.id, versionId: earlier.id }, Headers.empty),
      );
      const notHosted = yield* Effect.exit(
        roll({ appId: selfHosted.id, versionId: earlier.id }, Headers.empty),
      );
      const stored = yield* db.appVersion.findUniqueOrThrow({ where: { id: earlier.id } });

      expect(failed).toStrictEqual(
        Exit.fail(new AppRollbackFailedError({ versionId: earlier.id })),
      );
      expect(notHosted).toStrictEqual(Exit.fail(new AppNotHostedError({ appId: selfHosted.id })));
      expect(stored.status).toBe("Superseded");
    }).pipe(Effect.provide(testLayer(UnavailableCloudflareLayer))),
  );

  it.effect("refuses to roll a link app back to a version whose MCP host is unverified", () => {
    const scripts: Array<PutAppScriptOptions> = [];

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const app = yield* seedHostedApp();
      const earlier = yield* seedHostedVersion({ appId: app.id, number: 1, status: "Superseded" });
      const roll = yield* rollback.pipe(Effect.provide(actingAs(OWNER)));

      yield* seedHostedVersion({ appId: app.id, number: 2, status: "Published" });
      yield* db.app.update({ where: { id: app.id }, data: { distribution: "Link" } });

      yield* db.appVersion.update({
        where: { id: earlier.id },
        data: {
          manifest: {
            schemaVersion: 1,
            name: "Launchpad",
            slug: "launchpad",
            hosting: "reintersect",
            scopes: ["replies:write"],
            egressHosts: ["api.vercel.com"],
            domains: [],
            env: [],
            blocks: [],
            references: [],
            messageActions: [],
            events: [],
            mcp: { url: "https://mcp.elsewhere.example/mcp", auth: "none" },
          },
        },
      });

      const refused = yield* Effect.exit(
        roll({ appId: app.id, versionId: earlier.id }, Headers.empty),
      );
      const statuses = yield* db.appVersion.findMany({
        where: { appId: app.id },
        orderBy: { number: "asc" },
        select: { status: true },
      });

      expect(refused).toStrictEqual(Exit.fail(new AppMcpHostUnverifiedError({ appId: app.id })));
      expect(Array.map(statuses, ({ status }) => status)).toEqual(["Superseded", "Published"]);
      expect(scripts).toHaveLength(0);
    }).pipe(Effect.provide(testLayer(recordingCloudflare(scripts))));
  });
});
