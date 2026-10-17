import type { HostedRollback, RollbackHostedAppOptions } from "./types";
import { ReintersectAppManifestSchema } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  type AppCreatedVia,
  AppRuntime,
  AppVersionNotDeployableError,
  appAccessGrants,
} from "@reintersect/effect/services";
import { Clock, Effect, Option, Schema } from "effect";
import { rollAppInstalls } from "#apps/registry/rollout";
import { applyManifestToApp } from "#apps/registry/versionRecord";
import { scheduleImageTransform } from "#imageTransforms";
import { captureAppHostedDeployed } from "./analytics";

export const deployHostedVersion = Effect.fn("apps.runtime.deployHostedVersion")(function* (
  versionId: string,
  createdVia: AppCreatedVia,
) {
  const runtime = yield* AppRuntime;

  const deployment = yield* runtime.deployVersion(versionId);

  yield* captureAppHostedDeployed({
    versionId,
    target: "production",
    source: "deploy",
    createdVia,
  });

  return deployment;
});

export const rollbackHostedApp = Effect.fn("apps.runtime.rollbackHostedApp")(function* ({
  appId,
  versionId,
  actor,
}: RollbackHostedAppOptions) {
  const db = yield* PrismaService;
  const runtime = yield* AppRuntime;

  const stored = yield* db.appVersion
    .findFirst({
      where: { id: versionId, appId, status: { not: "Preview" } },
      select: { manifest: true },
    })
    .pipe(
      Effect.flatMap(Effect.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(new AppVersionNotDeployableError({ versionId, reason: "NotFound" })),
      ),
    );
  const manifest = yield* Schema.decodeUnknown(ReintersectAppManifestSchema)(stored.manifest).pipe(
    Effect.orDie,
  );
  const deployment = yield* runtime.deployVersion(versionId);
  const publishedAt = new Date(yield* Clock.currentTimeMillis);

  const committed = yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.$queryRaw(Prisma.sql`SELECT "id" FROM "App" WHERE "id" = ${appId} FOR UPDATE`);
      yield* db.appVersion.updateMany({
        where: { appId, status: "Published", id: { not: versionId } },
        data: { status: "Superseded" },
      });
      yield* db.appVersion.update({
        where: { id: versionId },
        data: { status: "Published", publishedAt },
        select: { id: true },
      });
      const iconChange = yield* applyManifestToApp({ appId, manifest });
      const rollout = yield* rollAppInstalls({
        appId,
        versionId,
        audience: { kind: "allInstalls" },
        grants: appAccessGrants(manifest),
        scopes: manifest.scopes,
      });

      return { rollout, iconChange };
    }),
  );

  yield* Option.match(committed.iconChange, {
    onNone: () => Effect.void,
    onSome: ({ iconAssetId, previousImageKey }) =>
      scheduleImageTransform({ _tag: "app", id: appId, previousImageKey }, iconAssetId),
  });

  yield* captureAppHostedDeployed({
    versionId,
    target: "production",
    source: "rollback",
    actor,
    createdVia: "dashboard",
  });

  return { deployment, rollout: committed.rollout } satisfies HostedRollback;
});
