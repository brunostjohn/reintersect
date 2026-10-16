import type { AppRuntimeWarning } from "./schemas";
import { HttpApiBuilder } from "@effect/platform";
import {
  ReintersectAppApi,
  ReintersectAppEnvVarLimitError,
  ReintersectAppEnvVarNotFoundError,
} from "@reintersect/api/apps";
import { ReintersectApiServiceUnavailableError } from "@reintersect/api/errors";
import { Array, Effect, Option } from "effect";
import { internalError, reintersectApiErrorFields } from "#public/errors";
import { ENVIRONMENT_FROM_WIRE, ENVIRONMENT_TO_WIRE } from "./dto";
import { listAppEnvVarKeys, removeAppEnvVar, writeAppEnvVar } from "./envVars";
import { loadDeveloperApp, requireDeveloperTarget } from "./manifestSync";

const storageUnavailable = () =>
  Effect.fail(
    new ReintersectApiServiceUnavailableError(
      reintersectApiErrorFields("App storage is temporarily unavailable."),
    ),
  );

const runtimeWarningOf = (warning: Option.Option<AppRuntimeWarning>) =>
  Option.as(warning, "redeploy-failed" as const).pipe(Option.getOrNull);

export const ReintersectAppEnvApiLive = HttpApiBuilder.group(ReintersectAppApi, "env", (handlers) =>
  handlers
    .handle(
      "list",
      Effect.fn("reintersectAppApi.env.list")(function* ({ path, urlParams }) {
        const { app } = yield* loadDeveloperApp(path.appId);
        const rows = yield* listAppEnvVarKeys({
          appId: app.id,
          environment: Option.fromNullable(urlParams.target).pipe(
            Option.map((target) => ENVIRONMENT_FROM_WIRE[target]),
            Option.getOrUndefined,
          ),
        }).pipe(Effect.catchTag("DbError", storageUnavailable));

        return {
          items: Array.map(rows, (row) => ({
            key: row.key,
            target: ENVIRONMENT_TO_WIRE[row.environment],
            secret: row.isSecret,
            updatedAt: row.updatedAt,
          })),
        };
      }),
    )
    .handle(
      "set",
      Effect.fn("reintersectAppApi.env.set")(function* ({ path, payload }) {
        const { app } = yield* loadDeveloperApp(path.appId);

        yield* requireDeveloperTarget(path.target);

        const saved = yield* writeAppEnvVar({
          app,
          environment: ENVIRONMENT_FROM_WIRE[path.target],
          key: path.key,
          value: payload.value,
          secret: payload.secret,
        }).pipe(
          Effect.catchTags({
            DbError: storageUnavailable,
            AppSecretStorageError: () =>
              Effect.fail(internalError("The environment variable could not be stored.")),
            AppRegistryLimitError: ({ limit }) =>
              Effect.fail(
                new ReintersectAppEnvVarLimitError({
                  ...reintersectApiErrorFields(
                    `Apps can set at most ${limit} environment variables per target.`,
                    ["key"],
                  ),
                  limit,
                }),
              ),
          }),
        );

        return {
          key: path.key,
          target: path.target,
          secret: saved.isSecret,
          updatedAt: saved.updatedAt,
          runtimeWarning: runtimeWarningOf(saved.runtimeWarning),
        };
      }),
    )
    .handle(
      "remove",
      Effect.fn("reintersectAppApi.env.remove")(function* ({ path }) {
        const { app } = yield* loadDeveloperApp(path.appId);

        yield* requireDeveloperTarget(path.target);

        const runtimeWarning = yield* removeAppEnvVar({
          app,
          environment: ENVIRONMENT_FROM_WIRE[path.target],
          key: path.key,
        }).pipe(
          Effect.catchTags({
            DbError: storageUnavailable,
            AppEnvVarNotFoundError: ({ key }) =>
              Effect.fail(
                new ReintersectAppEnvVarNotFoundError({
                  ...reintersectApiErrorFields(`"${key}" is not set for ${path.target}.`, ["key"]),
                  key,
                }),
              ),
          }),
        );

        return {
          key: path.key,
          target: path.target,
          runtimeWarning: runtimeWarningOf(runtimeWarning),
        };
      }),
    ),
);
