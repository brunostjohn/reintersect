import type { AppEnvironment } from "@reintersect/database/generatedClient";
import type { AppEnvVarKeyPayload, SetAppEnvVarPayload } from "./schemas";
import type { HostedRuntimeApp } from "./types";
import { PrismaService } from "@reintersect/database";
import { openAppEnvVar, sealAppEnvVar } from "@reintersect/effect/services";
import { Effect, Option, Redacted } from "effect";
import { dbFailure, loadManagedApp } from "./access";
import { ENVIRONMENT_FROM_WIRE, ENVIRONMENT_TO_WIRE } from "./dto";
import { AppEnvVarNotFoundError, AppRegistryLimitError, AppSecretStorageError } from "./errors";
import { redeployHostedApp } from "./hostedRuntime";

const APP_ENV_VARS_PER_ENVIRONMENT_MAX = 128;

const ENV_VAR_KEY_SELECT = {
  environment: true,
  key: true,
  isSecret: true,
  updatedAt: true,
} as const;

const ENV_VAR_SELECT = { ...ENV_VAR_KEY_SELECT, valueEnvelope: true } as const;

interface ListAppEnvVarKeysOptions {
  readonly appId: string;
  readonly environment?: AppEnvironment;
}

interface WriteAppEnvVarOptions {
  readonly app: HostedRuntimeApp;
  readonly environment: AppEnvironment;
  readonly key: string;
  readonly value: Redacted.Redacted<string>;
  readonly secret: boolean;
}

interface RemoveAppEnvVarOptions {
  readonly app: HostedRuntimeApp;
  readonly environment: AppEnvironment;
  readonly key: string;
}

const redeployAfterProductionChange = (app: HostedRuntimeApp, environment: AppEnvironment) =>
  Effect.if(environment === "Production", {
    onTrue: () => redeployHostedApp(app),
    onFalse: () => Effect.succeedNone,
  });

export const listAppEnvVars = Effect.fn("apps.listEnvVars")(function* (appId: string) {
  const db = yield* PrismaService;

  yield* loadManagedApp({ appId });

  const rows = yield* db.appEnvVar
    .findMany({
      where: { appId },
      orderBy: [{ environment: "asc" }, { key: "asc" }],
      select: ENV_VAR_SELECT,
    })
    .pipe(Effect.mapError(dbFailure("Failed to list environment variables")));

  return yield* Effect.forEach(rows, (row) =>
    Effect.if(row.isSecret, {
      onTrue: () => Effect.succeed(null),
      onFalse: () =>
        openAppEnvVar({
          appId,
          environment: row.environment,
          key: row.key,
          envelope: row.valueEnvelope,
        }).pipe(Effect.map(Redacted.value)),
    }).pipe(
      Effect.map((value) => ({
        environment: ENVIRONMENT_TO_WIRE[row.environment],
        key: row.key,
        secret: row.isSecret,
        value,
        updatedAt: row.updatedAt,
      })),
    ),
  ).pipe(Effect.mapError(() => new AppSecretStorageError({ operation: "open" })));
});

export const listAppEnvVarKeys = Effect.fn("apps.listEnvVarKeys")(function* ({
  appId,
  environment,
}: ListAppEnvVarKeysOptions) {
  const db = yield* PrismaService;

  return yield* db.appEnvVar
    .findMany({
      where: { appId, environment },
      orderBy: [{ environment: "asc" }, { key: "asc" }],
      select: ENV_VAR_KEY_SELECT,
    })
    .pipe(Effect.mapError(dbFailure("Failed to list environment variables")));
});

export const writeAppEnvVar = Effect.fn("apps.writeEnvVar")(function* ({
  app,
  environment,
  key,
  value,
  secret,
}: WriteAppEnvVarOptions) {
  const db = yield* PrismaService;

  const where = { appId_environment_key: { appId: app.id, environment, key } };
  const existing = yield* db.appEnvVar
    .findUnique({ where, select: { id: true } })
    .pipe(Effect.mapError(dbFailure("Failed to load the environment variable")));
  const count = yield* db.appEnvVar
    .count({ where: { appId: app.id, environment } })
    .pipe(Effect.mapError(dbFailure("Failed to count environment variables")));

  if (existing === null && count >= APP_ENV_VARS_PER_ENVIRONMENT_MAX) {
    return yield* new AppRegistryLimitError({
      resource: "envVars",
      limit: APP_ENV_VARS_PER_ENVIRONMENT_MAX,
    });
  }

  const valueEnvelope = yield* sealAppEnvVar({ appId: app.id, environment, key, value }).pipe(
    Effect.mapError(() => new AppSecretStorageError({ operation: "seal" })),
  );
  const row = yield* db.appEnvVar
    .upsert({
      where,
      create: { appId: app.id, environment, key, valueEnvelope, isSecret: secret },
      update: { valueEnvelope, isSecret: secret },
      select: ENV_VAR_KEY_SELECT,
    })
    .pipe(Effect.mapError(dbFailure("Failed to save the environment variable")));
  const runtimeWarning = yield* redeployAfterProductionChange(app, environment);

  return { ...row, runtimeWarning };
});

export const removeAppEnvVar = Effect.fn("apps.removeEnvVar")(function* ({
  app,
  environment,
  key,
}: RemoveAppEnvVarOptions) {
  const db = yield* PrismaService;

  const { count } = yield* db.appEnvVar
    .deleteMany({ where: { appId: app.id, environment, key } })
    .pipe(Effect.mapError(dbFailure("Failed to delete the environment variable")));

  if (count === 0) return yield* new AppEnvVarNotFoundError({ key });

  return yield* redeployAfterProductionChange(app, environment);
});

export const setAppEnvVar = Effect.fn("apps.setEnvVar")(function* ({
  appId,
  environment,
  key,
  value,
  secret,
}: typeof SetAppEnvVarPayload.Type) {
  const { app } = yield* loadManagedApp({ appId });
  const saved = yield* writeAppEnvVar({
    app,
    environment: ENVIRONMENT_FROM_WIRE[environment],
    key,
    value,
    secret,
  });

  return {
    environment,
    key,
    secret,
    value: secret ? null : Redacted.value(value),
    updatedAt: saved.updatedAt,
    runtimeWarning: Option.getOrUndefined(saved.runtimeWarning),
  };
});

export const deleteAppEnvVar = Effect.fn("apps.deleteEnvVar")(function* ({
  appId,
  environment,
  key,
}: typeof AppEnvVarKeyPayload.Type) {
  const { app } = yield* loadManagedApp({ appId });

  yield* removeAppEnvVar({ app, environment: ENVIRONMENT_FROM_WIRE[environment], key });
});
