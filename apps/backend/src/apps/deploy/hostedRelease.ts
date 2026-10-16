import type { HostedReleaseOptions } from "./types";
import { ReintersectApiServiceUnavailableError } from "@reintersect/api/errors";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Option } from "effect";
import { ENVIRONMENT_FROM_WIRE } from "#apps/registry/dto";
import { checkAppManifest, manifestInvalid } from "#apps/registry/manifestSync";
import { reintersectApiErrorFields } from "#public/errors";

export const checkHostedRelease = Effect.fn("apps.deploy.checkRelease")(function* ({
  app,
  manifest,
  target,
}: HostedReleaseOptions) {
  const db = yield* PrismaService;

  yield* checkAppManifest({ app, manifest, target, bundled: true });

  const environment = ENVIRONMENT_FROM_WIRE[target];
  const stored = yield* db.appEnvVar
    .findMany({ where: { appId: app.id, environment }, select: { key: true } })
    .pipe(
      Effect.mapError(
        () =>
          new ReintersectApiServiceUnavailableError(
            reintersectApiErrorFields("App storage is temporarily unavailable."),
          ),
      ),
    );
  const configured = HashSet.fromIterable(Array.map(stored, ({ key }) => key));
  const missing = Array.findFirst(manifest.env, (variable, index) =>
    Option.liftPredicate(
      manifestInvalid("env-missing", `Set "${variable.key}" for ${environment} before deploying`, [
        "env",
        index,
      ]),
      () => variable.required && !HashSet.has(configured, variable.key),
    ),
  );

  yield* Option.match(missing, { onNone: () => Effect.void, onSome: Effect.fail });
});
