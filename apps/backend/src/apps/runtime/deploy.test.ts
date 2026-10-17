import type { PutAppScriptOptions } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { AppRuntime } from "@reintersect/effect/services";
import { AppSecretsEncryptionTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Effect, Layer, Redacted } from "effect";
import { RegistryTestLayer, seedRegistryInstall } from "#apps/registry/testFixtures";
import { deployHostedVersion, rollbackHostedApp } from "./deploy";
import {
  recordingCloudflare,
  SIGNING_SECRET,
  seedHostedApp,
  seedHostedVersion,
} from "./testFixtures";

const runtimeLayer = (scripts: Array<PutAppScriptOptions>) =>
  AppRuntime.DefaultWithoutDependencies.pipe(
    Layer.provide(Layer.merge(recordingCloudflare(scripts), AppSecretsEncryptionTestLayer)),
    Layer.provideMerge(RegistryTestLayer),
  );

const hostedEvents = Effect.flatMap(PosthogTest, ({ getCapturedEvents }) => getCapturedEvents).pipe(
  Effect.map((events) => events.filter(({ event }) => event === "app_hosted_deployed")),
);

describe("hosted app deploys", () => {
  it.effect("uploads the version script and records the deployment once it is live", () => {
    const scripts: Array<PutAppScriptOptions> = [];

    return Effect.gen(function* () {
      const app = yield* seedHostedApp();
      const version = yield* seedHostedVersion({ appId: app.id, number: 1, status: "Published" });

      const deployment = yield* deployHostedVersion(version.id, "github_action");
      const [event] = yield* hostedEvents;

      expect(deployment.script).toBe(`app_${app.id}_v1`);
      expect(scripts.map(({ script, namespace }) => [script, namespace])).toEqual([
        [`app_${app.id}_v1`, "apps-staging"],
      ]);
      expect(
        scripts[0]?.bindings.find(({ name }) => name === "REINTERSECT_APP_SIGNING_SECRET")?.value,
      ).toEqual(Redacted.make(SIGNING_SECRET));
      expect(event?.properties).toMatchObject({
        app_id: app.id,
        version_id: version.id,
        version_number: 1,
        target: "production",
        source: "deploy",
        created_via: "github_action",
        $insert_id: `app-hosted-deployed-${version.id}-production`,
      });
    }).pipe(Effect.provide(runtimeLayer(scripts)));
  });

  it.effect("keeps a deployment when analytics delivery fails", () => {
    const scripts: Array<PutAppScriptOptions> = [];

    return Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const app = yield* seedHostedApp();
      const version = yield* seedHostedVersion({ appId: app.id, number: 1, status: "Published" });

      yield* posthog.failCaptures;
      const deployment = yield* deployHostedVersion(version.id, "cli");

      expect(deployment.versionId).toBe(version.id);
      expect(scripts).toHaveLength(1);
    }).pipe(Effect.provide(runtimeLayer(scripts)));
  });

  it.effect("rolls back by deploying the earlier script before moving installs to it", () => {
    const scripts: Array<PutAppScriptOptions> = [];

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const app = yield* seedHostedApp();
      const earlier = yield* seedHostedVersion({ appId: app.id, number: 1, status: "Superseded" });
      const current = yield* seedHostedVersion({ appId: app.id, number: 2, status: "Published" });
      const install = yield* seedRegistryInstall({
        appId: app.id,
        versionId: current.id,
        kind: "Workspace",
        scopes: ["replies:write"],
      });

      const rollback = yield* rollbackHostedApp({
        appId: app.id,
        versionId: earlier.id,
        actor: { memberId: BRUNO_MEMBER_ID },
      });
      const statuses = yield* db.appVersion.findMany({
        where: { appId: app.id },
        orderBy: { number: "asc" },
        select: { status: true },
      });
      const moved = yield* db.appInstall.findUniqueOrThrow({
        where: { id: install.id },
        select: { versionId: true },
      });
      const [event] = yield* hostedEvents;

      expect(scripts.map(({ script }) => script)).toEqual([`app_${app.id}_v1`]);
      expect(rollback.rollout).toEqual({ updated: 1, awaitingReconsent: 0 });
      expect(statuses.map(({ status }) => status)).toEqual(["Published", "Superseded"]);
      expect(moved.versionId).toBe(earlier.id);
      expect(event?.properties).toMatchObject({
        version_id: earlier.id,
        source: "rollback",
        created_via: "dashboard",
      });
      expect(event?.properties).not.toHaveProperty("$insert_id");
    }).pipe(Effect.provide(runtimeLayer(scripts)));
  });

  it.effect("restores a rolled back version's code icon and schedules its transform", () => {
    const scripts: Array<PutAppScriptOptions> = [];

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const app = yield* seedHostedApp();
      const earlierIcon = `appIcons/${app.id}/code/${"e".repeat(64)}.png`;
      const currentIcon = `appIcons/${app.id}/code/${"f".repeat(64)}.png`;
      const earlier = yield* seedHostedVersion({
        appId: app.id,
        number: 1,
        status: "Superseded",
        icon: earlierIcon,
      });

      yield* seedHostedVersion({ appId: app.id, number: 2, status: "Published" });
      yield* db.app.update({
        where: { id: app.id },
        data: { iconAssetId: currentIcon, iconSetInCode: true, iconTransformedAt: new Date(0) },
      });
      yield* rollbackHostedApp({
        appId: app.id,
        versionId: earlier.id,
        actor: { memberId: BRUNO_MEMBER_ID },
      });

      const stored = yield* db.app.findUniqueOrThrow({
        where: { id: app.id },
        select: { iconAssetId: true, iconSetInCode: true, iconTransformedAt: true },
      });

      expect(stored).toEqual({
        iconAssetId: earlierIcon,
        iconSetInCode: true,
        iconTransformedAt: null,
      });
      expect(yield* jobs.getScheduledJobs).toContainEqual(
        expect.objectContaining({
          jobId: "transform-image",
          payload: {
            target: { _tag: "app", id: app.id, previousImageKey: currentIcon },
          },
        }),
      );
    }).pipe(Effect.provide(runtimeLayer(scripts)));
  });
});
