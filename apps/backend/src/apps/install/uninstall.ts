import { PrismaService } from "@reintersect/database";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Effect } from "effect";
import { revokeInstallAppStreams } from "#appStreams/installStream";
import { enqueueSubscribedLifecycleDelivery } from "#apps/events/subscriptions";
import { dbFailure } from "#apps/registry/access";
import { removeAppMcpConnectors } from "#mcpConnectors/appConnectors";
import { scheduleMcpConnectorToolsSync } from "#meilisearchSync";
import { requireConsentContext } from "./access";
import { captureAppUninstalled } from "./analytics";
import { AppInstallNotFoundError, AppInstallNotPermittedError } from "./errors";
import { INSTALL_KIND_TO_WIRE } from "./lookup";
import { scheduleInstallSearchCleanup } from "./searchCleanup";

export const uninstallApp = Effect.fn("apps.install.uninstall")(function* (installId: string) {
  const db = yield* PrismaService;

  const consent = yield* requireConsentContext;
  const install = yield* db.appInstall
    .findFirst({
      where: {
        id: installId,
        organizationId: consent.current.org.id,
        status: { not: "Revoked" },
        app: { system: false },
      },
      select: { id: true, appId: true, kind: true, memberId: true, createdAt: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the install")));

  if (install === null) return yield* new AppInstallNotFoundError({ installId });

  const kind = INSTALL_KIND_TO_WIRE[install.kind];
  const ownDevInstall = install.memberId === consent.current.member.id;

  if (!(consent.manager || (kind === "dev" && ownDevInstall))) {
    return yield* new AppInstallNotPermittedError({ kind });
  }

  const revokedAt = new Date(yield* Clock.currentTimeMillis);
  const { revoked, removedConnectors } = yield* db
    .$transaction(
      Effect.gen(function* () {
        const { count } = yield* db.appInstall.updateMany({
          where: { id: installId, status: { not: "Revoked" } },
          data: { status: "Revoked", revokedAt },
        });

        if (count === 0) return { revoked: false, removedConnectors: [] };

        const removed = yield* Effect.if(install.kind === "Workspace", {
          onTrue: () =>
            removeAppMcpConnectors({
              appId: install.appId,
              organizationId: consent.current.org.id,
            }),
          onFalse: () => Effect.succeed([]),
        });

        yield* enqueueSubscribedLifecycleDelivery({
          installId,
          event: { type: "app.uninstalled", data: { reason: "uninstalled" } },
        });

        return { revoked: true, removedConnectors: removed };
      }),
    )
    .pipe(Effect.mapError(dbFailure("Failed to uninstall the app")));

  yield* scheduleInstallSearchCleanup([installId]).pipe(Effect.when(() => revoked));
  yield* scheduleMcpConnectorToolsSync(removedConnectors);
  yield* revokeInstallAppStreams({ installId }).pipe(
    Effect.when(() => revoked),
    logAndIgnoreFailure({
      label: "Could not revoke the uninstalled app's streams",
      context: { installId },
    }),
  );
  yield* captureAppUninstalled({
    appId: install.appId,
    installId,
    kind,
    installedAt: install.createdAt,
  }).pipe(
    Effect.when(() => revoked),
    logAndIgnoreFailure({
      label: "Could not capture the app uninstall",
      context: { appId: install.appId, installId },
    }),
  );
});
