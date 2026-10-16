import type { RollbackAppVersionPayload } from "./activitySchemas";
import { PrismaService } from "@reintersect/database";
import { Effect, Match, Option } from "effect";
import { rollbackHostedApp } from "#apps/runtime/deploy";
import { syncAppMcpConnectors } from "#mcpConnectors/appConnectors";
import { dbFailure, loadManagedApp } from "./access";
import { requireManifestMcpHost } from "./distribution";
import { AppNotHostedError, AppRollbackFailedError } from "./errors";

export const rollbackAppVersion = Effect.fn("apps.rollbackVersion")(function* ({
  appId,
  versionId,
}: typeof RollbackAppVersionPayload.Type) {
  const db = yield* PrismaService;

  const { current, app } = yield* loadManagedApp({ appId });

  if (app.hosting !== "Hosted") return yield* new AppNotHostedError({ appId });

  const target = yield* db.appVersion
    .findFirst({
      where: { id: versionId, appId, status: { not: "Preview" } },
      select: { manifest: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the rollback version")));

  yield* Effect.transposeMapOption(Option.fromNullable(target), ({ manifest }) =>
    requireManifestMcpHost({ app, manifest }),
  );

  const { deployment, rollout } = yield* rollbackHostedApp({
    appId,
    versionId,
    actor: { memberId: current.member.id },
  }).pipe(
    Effect.catchAll((error) =>
      Match.value(error).pipe(
        Match.tag("AppVersionNotDeployableError", (notDeployable) => Effect.fail(notDeployable)),
        Match.orElse((cause) =>
          Effect.logError("Hosted app rollback failed", { appId, versionId, cause }).pipe(
            Effect.andThen(Effect.fail(new AppRollbackFailedError({ versionId }))),
          ),
        ),
      ),
    ),
  );

  yield* syncAppMcpConnectors(appId);

  return {
    versionId: deployment.versionId,
    versionNumber: deployment.versionNumber,
    installsUpdated: rollout.updated,
    installsAwaitingReconsent: rollout.awaitingReconsent,
  };
});
