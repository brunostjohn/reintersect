import type { ReintersectAppVersionEnvRequest } from "@reintersect/api/apps/runtime";
import { PrismaService } from "@reintersect/database";
import {
  appRuntimeEnvRecord,
  LIVE_APP_INSTALL_STATUSES,
  loadAppRuntimeEnvSource,
  openAppRuntimeEnv,
} from "@reintersect/effect/services";
import { Effect, Option } from "effect";

const RUNNABLE_VERSION_STATUSES = ["Published", "Superseded"] as const;

export const loadVersionEnv = Effect.fn("appRuntime.versionEnv")(function* ({
  appId,
  versionId,
  installId,
}: ReintersectAppVersionEnvRequest) {
  const db = yield* PrismaService;

  const version = yield* db.appVersion.findFirst({
    where: {
      id: versionId,
      appId,
      status: { in: [...RUNNABLE_VERSION_STATUSES] },
      bundleSha: { not: null },
      app: { hosting: "Hosted", archivedAt: null },
    },
    select: { id: true },
  });
  const runs = yield* Option.match(Option.fromNullable(installId), {
    onNone: () =>
      db.appVersion
        .findFirst({
          where: { appId, status: "Published", bundleSha: { not: null } },
          orderBy: { number: "desc" },
          select: { id: true },
        })
        .pipe(Effect.map((latest) => latest?.id === versionId)),
    onSome: (id) =>
      db.appInstall
        .count({
          where: { id, appId, versionId, status: { in: [...LIVE_APP_INSTALL_STATUSES] } },
        })
        .pipe(Effect.map((count) => count > 0)),
  });

  if (version === null || !runs) return Option.none();

  const source = yield* loadAppRuntimeEnvSource({ appId, environment: "Production" });
  const bindings = yield* openAppRuntimeEnv(source);

  return Option.some({ env: appRuntimeEnvRecord(bindings) });
});
