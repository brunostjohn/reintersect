import type { ReintersectAppJsonObject } from "@reintersect/api/apps";
import type { ApplyInstallConsentOptions, LiveAppInstall } from "./types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { sealInstallConfigSecrets } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { enqueueSubscribedLifecycleDelivery } from "#apps/events/subscriptions";
import { dbFailure } from "#apps/registry/access";
import { ensureAppInstallActor } from "./actor";
import { secretInstallConfigKeys } from "./config";
import { AppNotInstallableError } from "./errors";
import { findLiveInstall, INSTALL_KIND_FROM_WIRE } from "./lookup";

interface UpdateInstallOptions extends ApplyInstallConsentOptions {
  readonly existing: LiveAppInstall;
}

const EMPTY_CONFIG: ReintersectAppJsonObject = {};

const createInstall = Effect.fn("apps.install.create")(function* ({
  app,
  kind,
  organizationId,
  memberId,
  version,
  config,
}: ApplyInstallConsentOptions) {
  const db = yield* PrismaService;

  const uninstalled = yield* db.appInstall.count({
    where: {
      appId: app.id,
      organizationId,
      kind: INSTALL_KIND_FROM_WIRE[kind],
      status: "Revoked",
      ...(kind === "dev" ? { memberId } : {}),
    },
  });
  const install = yield* db.appInstall.create({
    data: {
      appId: app.id,
      organizationId,
      kind: INSTALL_KIND_FROM_WIRE[kind],
      memberId: kind === "dev" ? memberId : null,
      versionId: version.id,
      installedByMemberId: memberId,
      scopes: [...version.manifest.scopes],
      status: "Active",
    },
    select: { id: true },
  });
  const settings = yield* sealInstallConfigSecrets({
    installId: install.id,
    config: Option.getOrElse(config, () => EMPTY_CONFIG),
    secretKeys: secretInstallConfigKeys(version.manifest.installConfig),
  });

  yield* db.appInstallConfig.create({
    data: { installId: install.id, settings },
    select: { installId: true },
  });
  yield* ensureAppInstallActor({ installId: install.id, displayName: app.name });
  yield* enqueueSubscribedLifecycleDelivery({
    installId: install.id,
    event: {
      type: "app.installed",
      data: { scopes: version.manifest.scopes, config: settings, version: version.number },
    },
  });

  return {
    installId: install.id,
    created: true,
    previouslyUninstalled: uninstalled > 0,
    replaced: Option.none<LiveAppInstall>(),
  };
});

const updateInstall = Effect.fn("apps.install.update")(function* ({
  existing,
  version,
  config,
}: UpdateInstallOptions) {
  const db = yield* PrismaService;

  const installId = existing.id;

  yield* db.appInstall.update({
    where: { id: installId },
    data: { versionId: version.id, scopes: [...version.manifest.scopes], status: "Active" },
    select: { id: true },
  });
  yield* Option.match(config, {
    onNone: () => Effect.void,
    onSome: (plain) =>
      sealInstallConfigSecrets({
        installId,
        config: plain,
        secretKeys: secretInstallConfigKeys(version.manifest.installConfig),
      }).pipe(
        Effect.flatMap((settings) =>
          db.appInstallConfig.upsert({
            where: { installId },
            create: { installId, settings },
            update: { settings },
            select: { installId: true },
          }),
        ),
      ),
  });

  return {
    installId,
    created: false,
    previouslyUninstalled: false,
    replaced: Option.some(existing),
  };
});

export const applyInstallConsent = Effect.fn("apps.install.applyConsent")(function* (
  options: ApplyInstallConsentOptions,
) {
  const db = yield* PrismaService;

  return yield* db.$transaction(
    Effect.gen(function* () {
      yield* db
        .$queryRaw(Prisma.sql`SELECT "id" FROM "App" WHERE "id" = ${options.app.id} FOR UPDATE`)
        .pipe(Effect.mapError(dbFailure("Failed to lock the app")));

      const existing = yield* findLiveInstall({
        appId: options.app.id,
        organizationId: options.organizationId,
        kind: options.kind,
        memberId: options.memberId,
      });

      if (Option.isNone(existing)) {
        return yield* createInstall(options).pipe(
          Effect.mapError(dbFailure("Failed to create the install")),
        );
      }

      if (existing.value.status === "Suspended") {
        return yield* new AppNotInstallableError({ appId: options.app.id, reason: "suspended" });
      }

      return yield* updateInstall({ ...options, existing: existing.value }).pipe(
        Effect.mapError(dbFailure("Failed to update the install")),
      );
    }),
  );
});
