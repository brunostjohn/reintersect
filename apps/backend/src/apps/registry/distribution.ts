import type { PublishableApp } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Option } from "effect";
import { enqueueSubscribedLifecycleDelivery } from "#apps/events/subscriptions";
import { removeAppMcpConnectors, storedManifestMcp } from "#mcpConnectors/appConnectors";
import { dbFailure } from "./access";
import { AppMcpHostUnverifiedError } from "./errors";
import { requireOwnedMcpHost } from "./manifestSync";

interface RequireManifestMcpHostOptions {
  readonly app: PublishableApp;
  readonly manifest: unknown;
}

export const requireManifestMcpHost = Effect.fn("apps.requireManifestMcpHost")(function* ({
  app,
  manifest,
}: RequireManifestMcpHostOptions) {
  yield* Option.match(storedManifestMcp(manifest), {
    onNone: () => Effect.void,
    onSome: ({ url }) =>
      requireOwnedMcpHost({ app, url }).pipe(
        Effect.catchTags({
          ReintersectAppManifestInvalidError: () =>
            Effect.fail(new AppMcpHostUnverifiedError({ appId: app.id })),
          ReintersectApiServiceUnavailableError: () =>
            Effect.fail(dbFailure("Failed to check the MCP server host")()),
        }),
      ),
  });
});

export const requirePublishedMcpHost = Effect.fn("apps.requirePublishedMcpHost")(function* (
  app: PublishableApp,
) {
  const db = yield* PrismaService;

  const published = yield* db.appVersion
    .findFirst({ where: { appId: app.id, status: "Published" }, select: { manifest: true } })
    .pipe(Effect.mapError(dbFailure("Failed to load the published version")));

  yield* Effect.transposeMapOption(Option.fromNullable(published), ({ manifest }) =>
    requireManifestMcpHost({ app, manifest }),
  );
});

export const revokeForeignInstalls = Effect.fn("apps.revokeForeignInstalls")(function* (
  app: PublishableApp,
) {
  const db = yield* PrismaService;

  const foreign = yield* db.appInstall
    .findMany({
      where: {
        appId: app.id,
        organizationId: { not: app.organizationId },
        status: { not: "Revoked" },
      },
      select: { id: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the app installs")));
  const installIds = Array.map(foreign, ({ id }) => id);
  const revokedAt = new Date(yield* Clock.currentTimeMillis);

  yield* db.appInstall
    .updateMany({ where: { id: { in: installIds } }, data: { status: "Revoked", revokedAt } })
    .pipe(Effect.mapError(dbFailure("Failed to revoke the app installs")));
  const connectorIds = yield* removeAppMcpConnectors({
    appId: app.id,
    organizationId: { not: app.organizationId },
  }).pipe(Effect.mapError(dbFailure("Failed to remove the revoked MCP servers")));
  yield* Effect.forEach(
    installIds,
    (installId) =>
      enqueueSubscribedLifecycleDelivery({
        installId,
        event: { type: "app.uninstalled", data: { reason: "revoked" } },
      }),
    { discard: true },
  ).pipe(Effect.mapError(dbFailure("Failed to announce the revoked installs")));

  return { installIds, connectorIds };
});
