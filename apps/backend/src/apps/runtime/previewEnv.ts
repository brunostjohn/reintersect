import type { ReintersectAppPreviewEnvRequest } from "@reintersect/api/apps/runtime";
import { PrismaService } from "@reintersect/database";
import {
  appRuntimeEnvRecord,
  loadAppRuntimeEnvSource,
  openAppRuntimeEnv,
} from "@reintersect/effect/services";
import { Effect, Option } from "effect";

export const loadPreviewEnv = Effect.fn("appRuntime.previewEnv")(function* ({
  previewId,
  appId,
  installId,
}: ReintersectAppPreviewEnvRequest) {
  const db = yield* PrismaService;

  const preview = yield* db.appVersion.findFirst({
    where: {
      id: previewId,
      appId,
      status: "Preview",
      app: { hosting: "Hosted", archivedAt: null },
    },
    select: { id: true },
  });
  const install = yield* db.appInstall.findFirst({
    where: { id: installId, appId, versionId: previewId, status: "Active" },
    select: { id: true },
  });

  if (preview === null || install === null) return Option.none();

  const source = yield* loadAppRuntimeEnvSource({ appId, environment: "Preview" });
  const bindings = yield* openAppRuntimeEnv(source);

  return Option.some({ env: appRuntimeEnvRecord(bindings) });
});
