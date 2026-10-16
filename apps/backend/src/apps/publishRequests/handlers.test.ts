import type { CloudflareAppsClient, PutAppScriptOptions } from "@reintersect/effect/services";
import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  AUSTIN_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { NotificationKeys } from "@reintersect/effect/schema";
import { AppRuntime } from "@reintersect/effect/services";
import { AppSecretsEncryptionTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Effect, Exit, Layer } from "effect";
import { vi } from "vitest";
import { AppInstallConfigInvalidError } from "#apps/install/errors";
import {
  ADMIN,
  actingAs,
  MEMBER,
  RegistryRpcServicesTestLayer,
  RegistryTestLayer,
} from "#apps/registry/testFixtures";
import {
  BUNDLE_SHA,
  recordingCloudflare,
  seedHostedApp,
  UnavailableCloudflareLayer,
} from "#apps/runtime/testFixtures";
import {
  AppPublishFailedError,
  AppPublishRequestBlockedError,
  AppPublishRequestDecidedError,
  AppPublishRequestNotFoundError,
  AppPublishRequestNotPermittedError,
} from "./errors";
import { AppPublishRequestsRPCLive } from "./handlers";
import { AppPublishRequestsRPC } from "./rpc";

vi.mock("#apps/registry/flag", () => ({
  integrationsEnabled: () => Effect.succeed(true),
}));

interface SeedRequestOptions {
  readonly requestedBy: string;
  readonly name?: string;
  readonly env?: ReadonlyArray<{ key: string; secret: boolean; required: boolean }>;
  readonly installConfig?: Record<string, unknown>;
}

interface SeedLiveVersionOptions {
  readonly appId: string;
  readonly scopes: ReadonlyArray<string>;
}

const runtimeLayer = (cloudflare: Layer.Layer<CloudflareAppsClient>) =>
  AppRuntime.DefaultWithoutDependencies.pipe(
    Layer.provide(Layer.merge(cloudflare, AppSecretsEncryptionTestLayer)),
    Layer.provideMerge(Layer.merge(RegistryTestLayer, RegistryRpcServicesTestLayer)),
  );

const getRequest = AppPublishRequestsRPC.accessHandler("GetAppPublishRequest").pipe(
  Effect.provide(AppPublishRequestsRPCLive),
);

const approve = AppPublishRequestsRPC.accessHandler("ApproveAppPublishRequest").pipe(
  Effect.provide(AppPublishRequestsRPCLive),
);

const decline = AppPublishRequestsRPC.accessHandler("DeclineAppPublishRequest").pipe(
  Effect.provide(AppPublishRequestsRPCLive),
);

const seedRequest = Effect.fn("test.seedPublishRequest")(function* ({
  requestedBy,
  name = "Launchpad",
  env = [],
  installConfig,
}: SeedRequestOptions) {
  const db = yield* PrismaService;

  const app = yield* seedHostedApp();

  yield* db.app.update({ where: { id: app.id }, data: { ownerMemberId: requestedBy } });

  const preview = yield* db.appVersion.create({
    data: {
      appId: app.id,
      number: 1,
      status: "Preview",
      manifest: {
        schemaVersion: 1,
        name,
        slug: "launchpad",
        hosting: "reintersect",
        scopes: ["replies:write", "blocks:write"],
        egressHosts: ["api.linear.app"],
        domains: [],
        env: [...env],
        ...(installConfig === undefined ? {} : { installConfig }),
        blocks: [],
        references: [],
        messageActions: [],
        events: [],
      },
      manifestHash: "hash-preview",
      accessDigest: "digest-preview",
      bundleSha: BUNDLE_SHA,
      compatDate: "2026-10-01",
      createdVia: "Member",
      createdByMemberId: requestedBy,
    },
    select: { id: true },
  });
  const request = yield* db.appPublishRequest.create({
    data: {
      appId: app.id,
      versionId: preview.id,
      organizationId: REINTERSECT_ORG_ID,
      requestedByMemberId: requestedBy,
      conversationId: "builder-chat",
    },
    select: { id: true },
  });

  return { appId: app.id, previewId: preview.id, requestId: request.id };
});

const seedLiveVersion = Effect.fn("test.seedLiveVersion")(function* ({
  appId,
  scopes,
}: SeedLiveVersionOptions) {
  const db = yield* PrismaService;

  const version = yield* db.appVersion.create({
    data: {
      appId,
      number: 2,
      status: "Published",
      publishedAt: new Date(),
      manifest: {
        schemaVersion: 1,
        name: "Launchpad",
        slug: "launchpad",
        hosting: "reintersect",
        scopes: [...scopes],
        egressHosts: ["api.linear.app"],
        domains: [],
        env: [],
        blocks: [],
        references: [],
        messageActions: [],
        events: [],
      },
      manifestHash: "hash-live",
      accessDigest: "digest-live",
      bundleSha: BUNDLE_SHA,
      compatDate: "2026-10-01",
      createdVia: "Member",
    },
    select: { id: true },
  });
  const install = yield* db.appInstall.create({
    data: {
      appId,
      versionId: version.id,
      organizationId: REINTERSECT_ORG_ID,
      kind: "Workspace",
      scopes: [...scopes],
    },
    select: { id: true },
  });

  return { liveId: version.id, installId: install.id };
});

const notificationCleanups = Effect.flatMap(
  BackgroundJobsTest,
  (jobs) => jobs.getScheduledJobs,
).pipe(Effect.map((jobs) => jobs.filter(({ jobId }) => jobId === "remove-notifications")));

const clearedRequest = (requestId: string) =>
  expect.objectContaining({
    payload: { deleteKey: NotificationKeys.appPublishRequest(requestId) },
    idempotencyKey: requestId,
  });

const capturedEvent = (name: string) =>
  Effect.flatMap(PosthogTest, ({ getCapturedEvents }) => getCapturedEvents).pipe(
    Effect.map((events) => events.filter(({ event }) => event === name)),
  );

describe("AppPublishRequestsRPC", () => {
  it.effect(
    "an admin publishes the preview to production and installs it for the workspace",
    () => {
      const scripts: Array<PutAppScriptOptions> = [];

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        const { appId, previewId, requestId } = yield* seedRequest({
          requestedBy: FABIA_MEMBER_ID,
          installConfig: {
            type: "object",
            properties: { project: { type: "string", title: "Project" } },
            required: ["project"],
          },
        });
        const asMember = yield* getRequest.pipe(
          Effect.flatMap((handle) => handle({ requestId }, Headers.empty)),
          Effect.provide(actingAs(MEMBER)),
        );
        const memberApproval = yield* approve.pipe(
          Effect.flatMap((handle) => handle({ requestId }, Headers.empty)),
          Effect.provide(actingAs(MEMBER)),
          Effect.exit,
        );
        const missingConfig = yield* approve.pipe(
          Effect.flatMap((handle) => handle({ requestId }, Headers.empty)),
          Effect.provide(actingAs(ADMIN)),
          Effect.exit,
        );
        const approved = yield* approve.pipe(
          Effect.flatMap((handle) =>
            handle({ requestId, config: { project: "Website" } }, Headers.empty),
          ),
          Effect.provide(actingAs(ADMIN)),
        );
        const again = yield* approve.pipe(
          Effect.flatMap((handle) =>
            handle({ requestId, config: { project: "Website" } }, Headers.empty),
          ),
          Effect.provide(actingAs(ADMIN)),
          Effect.exit,
        );
        const published = yield* db.appVersion.findFirstOrThrow({
          where: { appId, status: "Published" },
          select: {
            id: true,
            number: true,
            createdVia: true,
            createdByMemberId: true,
            bundleSha: true,
          },
        });
        const install = yield* db.appInstall.findFirstOrThrow({
          where: { appId, kind: "Workspace" },
          select: { status: true, versionId: true, installedByMemberId: true },
        });
        const stored = yield* db.appPublishRequest.findUniqueOrThrow({ where: { id: requestId } });

        expect(asMember).toMatchObject({
          status: "pending",
          canDecide: false,
          version: { id: previewId, number: 1 },
          published: null,
          added: { scopes: ["replies:write", "blocks:write"], egressHosts: ["api.linear.app"] },
          workspaceInstall: "none",
          missingEnv: [],
        });
        expect(memberApproval).toStrictEqual(
          Exit.fail(new AppPublishRequestNotPermittedError({ requestId })),
        );
        expect(missingConfig).toStrictEqual(
          Exit.fail(
            new AppInstallConfigInvalidError({ issues: [{ key: "project", problem: "missing" }] }),
          ),
        );
        expect(approved).toMatchObject({
          status: "approved",
          canDecide: false,
          decision: { by: { memberId: AUSTIN_MEMBER_ID }, publishedVersionNumber: 2 },
          workspaceInstall: "active",
        });
        expect(again).toStrictEqual(
          Exit.fail(new AppPublishRequestDecidedError({ requestId, status: "approved" })),
        );
        expect(published).toEqual({
          id: stored.publishedVersionId,
          number: 2,
          createdVia: "Member",
          createdByMemberId: AUSTIN_MEMBER_ID,
          bundleSha: BUNDLE_SHA,
        });
        expect(install).toEqual({
          status: "Active",
          versionId: published.id,
          installedByMemberId: AUSTIN_MEMBER_ID,
        });
        expect(scripts.map(({ script }) => script)).toEqual([`app_${appId}_v2`]);
        expect(
          (yield* capturedEvent("app_publish_decided")).map(({ properties }) => properties),
        ).toEqual([
          expect.objectContaining({
            app_id: appId,
            request_id: requestId,
            decision: "approved",
            decided_by_requester: false,
          }),
        ]);
        expect((yield* capturedEvent("app_version_published"))[0]?.properties).toMatchObject({
          version_id: published.id,
          created_via: "agent_builder",
        });
        expect((yield* capturedEvent("app_hosted_deployed"))[0]?.properties).toMatchObject({
          version_id: published.id,
          created_via: "agent_builder",
        });
        expect(yield* capturedEvent("app_installed")).toHaveLength(1);
        expect(yield* notificationCleanups).toEqual([clearedRequest(requestId)]);
      }).pipe(Effect.provide(runtimeLayer(recordingCloudflare(scripts))));
    },
  );

  it.effect(
    "keeps the request pending while production env is missing or the runtime is down",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { appId, requestId } = yield* seedRequest({
          requestedBy: FABIA_MEMBER_ID,
          env: [{ key: "LINEAR_API_KEY", secret: true, required: true }],
        });
        const view = yield* getRequest.pipe(
          Effect.flatMap((handle) => handle({ requestId }, Headers.empty)),
          Effect.provide(actingAs(ADMIN)),
        );
        const blocked = yield* approve.pipe(
          Effect.flatMap((handle) => handle({ requestId }, Headers.empty)),
          Effect.provide(actingAs(ADMIN)),
          Effect.exit,
        );

        yield* db.appEnvVar.create({
          data: { appId, environment: "Production", key: "LINEAR_API_KEY", valueEnvelope: "{}" },
        });

        const failed = yield* approve.pipe(
          Effect.flatMap((handle) => handle({ requestId }, Headers.empty)),
          Effect.provide(actingAs(ADMIN)),
          Effect.exit,
        );
        const stored = yield* db.appPublishRequest.findUniqueOrThrow({ where: { id: requestId } });

        expect(view).toMatchObject({ canDecide: true, missingEnv: ["LINEAR_API_KEY"] });
        expect(Exit.isFailure(blocked)).toBe(true);
        expect(blocked).toStrictEqual(
          Exit.fail(
            new AppPublishRequestBlockedError({
              requestId,
              reason: "env-missing",
              message: 'Set "LINEAR_API_KEY" for Production before deploying',
            }),
          ),
        );
        expect(failed).toStrictEqual(Exit.fail(new AppPublishFailedError({ requestId })));
        expect(stored).toMatchObject({
          status: "Pending",
          decidedByMemberId: null,
          decidedAt: null,
          publishedVersionId: null,
        });
        expect(yield* capturedEvent("app_publish_decided")).toEqual([]);
        expect(yield* notificationCleanups).toEqual([]);
      }).pipe(Effect.provide(runtimeLayer(UnavailableCloudflareLayer))),
  );

  it.effect(
    "deploys before publishing, so a failed deploy leaves the live version and installs alone",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { appId, requestId } = yield* seedRequest({ requestedBy: FABIA_MEMBER_ID });
        const { liveId, installId } = yield* seedLiveVersion({
          appId,
          scopes: ["replies:write", "blocks:write"],
        });
        const failed = yield* approve.pipe(
          Effect.flatMap((handle) => handle({ requestId }, Headers.empty)),
          Effect.provide(actingAs(ADMIN)),
          Effect.exit,
        );
        const versions = yield* db.appVersion.findMany({
          where: { appId, status: { not: "Preview" } },
          orderBy: { number: "asc" },
          select: { id: true, number: true, status: true, publishedAt: true },
        });
        const install = yield* db.appInstall.findUniqueOrThrow({
          where: { id: installId },
          select: { versionId: true, status: true },
        });
        const stored = yield* db.appPublishRequest.findUniqueOrThrow({ where: { id: requestId } });

        expect(failed).toStrictEqual(Exit.fail(new AppPublishFailedError({ requestId })));
        expect(versions).toEqual([
          { id: liveId, number: 2, status: "Published", publishedAt: expect.any(Date) },
          { id: expect.any(String), number: 3, status: "Superseded", publishedAt: null },
        ]);
        expect(install).toEqual({ versionId: liveId, status: "Active" });
        expect(stored).toMatchObject({ status: "Pending", publishedVersionId: null });
        expect(yield* capturedEvent("app_version_published")).toEqual([]);
      }).pipe(Effect.provide(runtimeLayer(UnavailableCloudflareLayer))),
  );

  it.effect("supersedes a request whose publish failed once a newer one is pending", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { appId, previewId, requestId } = yield* seedRequest({ requestedBy: FABIA_MEMBER_ID });
      const newer = yield* db.appPublishRequest.create({
        data: {
          appId,
          versionId: previewId,
          organizationId: REINTERSECT_ORG_ID,
          requestedByMemberId: FABIA_MEMBER_ID,
          createdAt: new Date(Date.now() + 60_000),
        },
        select: { id: true },
      });
      const failed = yield* approve.pipe(
        Effect.flatMap((handle) => handle({ requestId }, Headers.empty)),
        Effect.provide(actingAs(ADMIN)),
        Effect.exit,
      );
      const statuses = yield* db.appPublishRequest.findMany({
        where: { appId },
        select: { id: true, status: true },
      });

      expect(failed).toStrictEqual(Exit.fail(new AppPublishFailedError({ requestId })));
      expect(statuses).toEqual(
        expect.arrayContaining([
          { id: requestId, status: "Superseded" },
          { id: newer.id, status: "Pending" },
        ]),
      );
      expect(yield* notificationCleanups).toEqual([clearedRequest(requestId)]);
    }).pipe(Effect.provide(runtimeLayer(UnavailableCloudflareLayer))),
  );

  it.effect("diffs a pending request against the version live now", () =>
    Effect.gen(function* () {
      const { appId, requestId } = yield* seedRequest({ requestedBy: FABIA_MEMBER_ID });
      const { liveId } = yield* seedLiveVersion({ appId, scopes: ["replies:write"] });
      const view = yield* getRequest.pipe(
        Effect.flatMap((handle) => handle({ requestId }, Headers.empty)),
        Effect.provide(actingAs(ADMIN)),
      );

      expect(view).toMatchObject({
        published: { id: liveId, number: 2 },
        added: { scopes: ["blocks:write"], egressHosts: [] },
        removed: { scopes: [], egressHosts: [] },
        workspaceInstall: "active",
      });
    }).pipe(Effect.provide(runtimeLayer(recordingCloudflare([])))),
  );

  it.effect("blocks publishing a version whose name poses as Reintersect", () =>
    Effect.gen(function* () {
      const { requestId } = yield* seedRequest({
        requestedBy: FABIA_MEMBER_ID,
        name: "Reintersect Support",
      });
      const blocked = yield* approve.pipe(
        Effect.flatMap((handle) => handle({ requestId }, Headers.empty)),
        Effect.provide(actingAs(ADMIN)),
        Effect.exit,
      );

      expect(blocked).toStrictEqual(
        Exit.fail(
          new AppPublishRequestBlockedError({
            requestId,
            reason: "manifest-invalid",
            message: 'The app name "Reintersect Support" is reserved',
          }),
        ),
      );
    }).pipe(Effect.provide(runtimeLayer(recordingCloudflare([])))),
  );

  it.effect(
    "a requesting admin still decides explicitly, and others in the workspace see nothing",
    () =>
      Effect.gen(function* () {
        const { requestId } = yield* seedRequest({ requestedBy: AUSTIN_MEMBER_ID });

        const hidden = yield* getRequest.pipe(
          Effect.flatMap((handle) => handle({ requestId }, Headers.empty)),
          Effect.provide(actingAs(MEMBER)),
          Effect.exit,
        );
        const declined = yield* decline.pipe(
          Effect.flatMap((handle) => handle({ requestId }, Headers.empty)),
          Effect.provide(actingAs(ADMIN)),
        );
        const twice = yield* decline.pipe(
          Effect.flatMap((handle) => handle({ requestId }, Headers.empty)),
          Effect.provide(actingAs(ADMIN)),
          Effect.exit,
        );

        expect(hidden).toStrictEqual(Exit.fail(new AppPublishRequestNotFoundError({ requestId })));
        expect(declined).toMatchObject({ status: "declined", canDecide: false });
        expect(twice).toStrictEqual(
          Exit.fail(new AppPublishRequestDecidedError({ requestId, status: "declined" })),
        );
        expect(
          (yield* capturedEvent("app_publish_decided")).map(({ properties }) => properties),
        ).toEqual([expect.objectContaining({ decision: "declined", decided_by_requester: true })]);
        expect(yield* notificationCleanups).toEqual([clearedRequest(requestId)]);
      }).pipe(Effect.provide(runtimeLayer(recordingCloudflare([])))),
  );
});
