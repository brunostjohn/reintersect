import type { AppReleaseTarget } from "#apps/registry/types";
import {
  ReintersectAppManifestSchema,
  ReintersectAppVersionNotFoundError,
} from "@reintersect/api/apps";
import { ReintersectApiServiceUnavailableError } from "@reintersect/api/errors";
import { PrismaService } from "@reintersect/database";
import { Effect, Option, Schema } from "effect";
import { loadDeveloperApp } from "#apps/registry/manifestSync";
import { reintersectApiErrorFields } from "#public/errors";

interface LoadPublishedManifestOptions {
  readonly appId: string;
  readonly target: AppReleaseTarget;
}

const unavailable = () =>
  new ReintersectApiServiceUnavailableError(
    reintersectApiErrorFields("App storage is temporarily unavailable."),
  );

export const loadPublishedManifest = Effect.fn("apps.loadPublishedManifest")(function* ({
  appId,
  target,
}: LoadPublishedManifestOptions) {
  const db = yield* PrismaService;

  const { app } = yield* loadDeveloperApp(appId);
  const version = yield* db.appVersion
    .findFirst({
      where: { appId: app.id, status: target === "production" ? "Published" : "Preview" },
      orderBy: { number: "desc" },
      select: { id: true, number: true, createdAt: true, manifest: true },
    })
    .pipe(
      Effect.mapError(unavailable),
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(
          new ReintersectAppVersionNotFoundError({
            ...reintersectApiErrorFields(`The app has no ${target} version yet.`, ["target"]),
            appId: app.id,
            target,
          }),
        ),
      ),
    );
  const manifest = yield* Schema.decodeUnknown(ReintersectAppManifestSchema)(version.manifest).pipe(
    Effect.orDie,
  );

  return {
    version: { id: version.id, number: version.number, createdAt: version.createdAt },
    manifest,
  };
});
