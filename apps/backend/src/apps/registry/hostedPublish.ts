import type { ReintersectAppManifest } from "@reintersect/api/apps";
import type {
  AppVersionAuthor,
  AppVersionBundle,
  AppVersionPublication,
  PublishableApp,
  PublishedAppVersion,
} from "./types";
import { ReintersectAppManifestSchema } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  appAccessGrants,
  appManifestHash,
  storedAppAccessGrants,
  widenedAppAccess,
} from "@reintersect/effect/services";
import { Clock, Effect, Schema } from "effect";
import { UNCHANGED_PUBLICATION } from "./publish";
import { rollAppInstalls } from "./rollout";
import {
  applyManifestToApp,
  ensureManifestDomains,
  insertAppVersion,
  VERSION_SELECT,
  versionOf,
} from "./versionRecord";

interface StageHostedVersionOptions {
  readonly app: PublishableApp;
  readonly manifest: ReintersectAppManifest;
  readonly author: AppVersionAuthor;
  readonly bundle: AppVersionBundle;
}

interface PromoteHostedVersionOptions {
  readonly app: PublishableApp;
  readonly manifest: ReintersectAppManifest;
  readonly staged: PublishedAppVersion;
}

const lockApp = (appId: string) =>
  PrismaService.pipe(
    Effect.flatMap((db) =>
      db.$queryRaw(Prisma.sql`SELECT "id" FROM "App" WHERE "id" = ${appId} FOR UPDATE`),
    ),
  );

export const stageHostedVersion = Effect.fn("apps.stageHostedVersion")(function* ({
  app,
  manifest,
  author,
  bundle,
}: StageHostedVersionOptions) {
  const db = yield* PrismaService;

  const encoded = yield* Schema.encode(ReintersectAppManifestSchema)(manifest).pipe(Effect.orDie);
  const manifestHash = appManifestHash(encoded);

  return yield* db.$transaction(
    Effect.gen(function* () {
      yield* lockApp(app.id);

      const newest = yield* db.appVersion.findFirst({
        where: { appId: app.id, status: { not: "Preview" } },
        orderBy: { number: "desc" },
        select: VERSION_SELECT,
      });

      if (
        newest !== null &&
        newest.manifestHash === manifestHash &&
        newest.bundleSha === bundle.sha
      ) {
        return versionOf(newest);
      }

      return yield* insertAppVersion({
        appId: app.id,
        status: "Superseded",
        encoded,
        manifestHash,
        grants: appAccessGrants(manifest),
        author,
        bundle,
      });
    }),
  );
});

export const promoteHostedVersion = Effect.fn("apps.promoteHostedVersion")(function* ({
  app,
  manifest,
  staged,
}: PromoteHostedVersionOptions) {
  const db = yield* PrismaService;

  const grants = appAccessGrants(manifest);

  return yield* db.$transaction(
    Effect.gen(function* () {
      yield* lockApp(app.id);

      const current = yield* db.appVersion.findFirst({
        where: { appId: app.id, status: "Published" },
        orderBy: { number: "desc" },
        select: { ...VERSION_SELECT, manifest: true },
      });

      if (current?.id === staged.id)
        return { ...UNCHANGED_PUBLICATION, version: versionOf(current) };
      if (current !== null && current.number > staged.number) {
        return { ...UNCHANGED_PUBLICATION, version: staged };
      }

      const publishedAt = new Date(yield* Clock.currentTimeMillis);

      yield* db.appVersion.updateMany({
        where: { appId: app.id, status: "Published" },
        data: { status: "Superseded" },
      });

      const version = yield* db.appVersion.update({
        where: { id: staged.id },
        data: { status: "Published", publishedAt },
        select: VERSION_SELECT,
      });

      const iconChange = yield* applyManifestToApp({ appId: app.id, manifest });

      const rollout = yield* rollAppInstalls({
        appId: app.id,
        versionId: version.id,
        audience: { kind: "allInstalls" },
        grants,
        scopes: manifest.scopes,
      });
      const newDomainIds = yield* ensureManifestDomains({ appId: app.id, manifest });
      const awaiting = yield* db.appInstall.count({
        where: { appId: app.id, kind: "Workspace", status: "AwaitingReconsent" },
      });

      return {
        version: versionOf(version),
        created: true,
        accessWidened:
          current === null ? [] : widenedAppAccess(storedAppAccessGrants(current.manifest), grants),
        rollout,
        reconsentRequired: awaiting > 0,
        newDomainIds,
        iconChange,
      } satisfies AppVersionPublication;
    }),
  );
});
