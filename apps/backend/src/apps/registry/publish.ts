import type {
  AnnounceAppVersionOptions,
  AppVersionPublication,
  PublishAppVersionOptions,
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
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect, Option, Schema } from "effect";
import { scheduleImageTransform } from "#imageTransforms";
import { syncAppMcpConnectors } from "#mcpConnectors/appConnectors";
import { captureVersionOutcome, releasedPublication } from "./publishAnalytics";
import { rollAppInstalls, rolloutAudienceOf } from "./rollout";
import { scheduleDomainVerification } from "./verification";
import {
  applyManifestToApp,
  ensureManifestDomains,
  insertAppVersion,
  VERSION_SELECT,
  versionOf,
} from "./versionRecord";

export const UNCHANGED_PUBLICATION = {
  created: false,
  accessWidened: [],
  rollout: { updated: 0, awaitingReconsent: 0 },
  reconsentRequired: false,
  newDomainIds: [],
  iconChange: Option.none(),
} as const;

export const commitAppVersion = Effect.fn("apps.commitVersion")(function* ({
  app,
  manifest,
  target,
  author,
  bundle,
}: PublishAppVersionOptions) {
  const db = yield* PrismaService;

  const encoded = yield* Schema.encode(ReintersectAppManifestSchema)(manifest).pipe(Effect.orDie);
  const grants = appAccessGrants(manifest);
  const manifestHash = appManifestHash(encoded);
  const production = target === "production";
  const audience = rolloutAudienceOf(target, author);

  const publication: AppVersionPublication = yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.$queryRaw(Prisma.sql`SELECT "id" FROM "App" WHERE "id" = ${app.id} FOR UPDATE`);

      const latest = yield* db.appVersion.findFirst({
        where: { appId: app.id, status: production ? "Published" : "Preview" },
        orderBy: { number: "desc" },
        select: { ...VERSION_SELECT, manifest: true },
      });
      const unchanged =
        latest?.manifestHash === manifestHash && latest.bundleSha === (bundle?.sha ?? null);

      if (latest !== null && unchanged) {
        const rollout = yield* Effect.if(production, {
          onTrue: () => Effect.succeed(UNCHANGED_PUBLICATION.rollout),
          onFalse: () =>
            rollAppInstalls({
              appId: app.id,
              versionId: latest.id,
              audience,
              grants,
              scopes: manifest.scopes,
            }),
        });

        return { ...UNCHANGED_PUBLICATION, version: versionOf(latest), rollout };
      }

      const accessWidened =
        production && latest !== null
          ? widenedAppAccess(storedAppAccessGrants(latest.manifest), grants)
          : [];
      const version = yield* insertAppVersion({
        appId: app.id,
        status: production ? "Published" : "Preview",
        encoded,
        manifestHash,
        grants,
        author,
        bundle,
      });

      const iconChange = yield* Effect.if(production, {
        onTrue: () => applyManifestToApp({ appId: app.id, manifest }),
        onFalse: () => Effect.succeedNone,
      });

      const rollout = yield* rollAppInstalls({
        appId: app.id,
        versionId: version.id,
        audience,
        grants,
        scopes: manifest.scopes,
      });
      const newDomainIds = yield* ensureManifestDomains({ appId: app.id, manifest });
      const awaiting = yield* db.appInstall.count({
        where: { appId: app.id, kind: "Workspace", status: "AwaitingReconsent" },
      });

      return {
        version,
        created: true,
        accessWidened,
        rollout,
        reconsentRequired: production && awaiting > 0,
        newDomainIds,
        iconChange,
      };
    }),
  );

  return publication;
});

const outcomeCaptureFailed = (appId: string) =>
  logAndIgnoreFailure({
    label: "Could not capture the app version outcome",
    context: { appId },
  });

export const scheduleVersionJobs = (publication: AppVersionPublication) =>
  Effect.all(
    [
      Effect.forEach(publication.newDomainIds, scheduleDomainVerification, { discard: true }),
      Option.match(publication.iconChange, {
        onNone: () => Effect.void,
        onSome: ({ appId, iconAssetId, previousImageKey }) =>
          scheduleImageTransform({ _tag: "app", id: appId, previousImageKey }, iconAssetId),
      }),
    ],
    { discard: true },
  );

export const announceAppVersion = Effect.fn("apps.announceVersion")(function* (
  options: AnnounceAppVersionOptions,
) {
  const { app, publication } = options;

  yield* scheduleVersionJobs(publication);
  yield* captureVersionOutcome(options).pipe(
    Effect.when(() => publication.created),
    outcomeCaptureFailed(app.id),
  );
  yield* syncAppMcpConnectors(app.id).pipe(
    Effect.when(() => options.target === "production" && publication.created),
  );
});

export const announceReleasedVersion = Effect.fn("apps.announceReleasedVersion")(
  function* (options: AnnounceAppVersionOptions) {
    yield* syncAppMcpConnectors(options.app.id).pipe(
      Effect.when(() => options.target === "production" && options.publication.created),
    );

    const publication = yield* releasedPublication(options.publication);

    yield* captureVersionOutcome({ ...options, publication });
  },
  (effect, options) => effect.pipe(outcomeCaptureFailed(options.app.id)),
);

export const publishAppVersion = Effect.fn("apps.publishVersion")(function* (
  options: PublishAppVersionOptions,
) {
  const publication = yield* commitAppVersion(options);

  yield* announceAppVersion({ ...options, publication });

  return publication;
});
