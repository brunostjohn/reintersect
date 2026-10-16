import type { AppRuntimeBinding, AppRuntimeEnvSource, LoadAppRuntimeEnvOptions } from "./types";
import { createHash } from "node:crypto";
import {
  REINTERSECT_APP_HOSTED_ENV,
  REINTERSECT_APP_HOSTED_ENV_VALUE,
} from "@reintersect/api/apps/runtime";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Either, Option, Record, Redacted } from "effect";
import { openAppEnvVar, openAppSigningSecrets } from "#services/apps/registry/secrets";
import { previewWebhookSecrets } from "#services/apps/signing/webhookSigner";
import { backendUrl } from "#utils/appUrl";
import {
  APP_RUNTIME_BASE_URL_ENV,
  APP_RUNTIME_CLIENT_ID_ENV,
  APP_RUNTIME_SIGNING_SECRET_ENV,
} from "./constants";
import { AppRuntimeEnvUnavailableError } from "./errors";

const RESERVED_KEYS: ReadonlyArray<string> = [
  APP_RUNTIME_BASE_URL_ENV,
  REINTERSECT_APP_HOSTED_ENV,
  APP_RUNTIME_CLIENT_ID_ENV,
  APP_RUNTIME_SIGNING_SECRET_ENV,
];

export const loadAppRuntimeEnvSource = Effect.fn("appRuntime.loadEnvSource")(function* ({
  appId,
  environment,
}: LoadAppRuntimeEnvOptions) {
  const db = yield* PrismaService;

  const app = yield* db.app.findUnique({
    where: { id: appId },
    select: { clientId: true, secret: { select: { signingKeyEnvelope: true } } },
  });
  const envVars = yield* db.appEnvVar.findMany({
    where: { appId, environment },
    orderBy: { key: "asc" },
    select: { key: true, isSecret: true, valueEnvelope: true },
  });

  const keys = yield* Option.fromNullable(app).pipe(
    Option.flatMap(({ clientId, secret }) =>
      Option.map(Option.fromNullable(secret), ({ signingKeyEnvelope }) => ({
        clientId,
        signingKeyEnvelope,
      })),
    ),
    Either.fromOption(
      () => new AppRuntimeEnvUnavailableError({ appId, reason: "MissingSigningKey" }),
    ),
  );

  return {
    appId,
    environment,
    baseUrl: backendUrl,
    ...keys,
    envVars: Array.filter(envVars, ({ key }) => !Array.contains(RESERVED_KEYS, key)),
  } satisfies AppRuntimeEnvSource;
});

export const appRuntimeEnvDigest = (source: AppRuntimeEnvSource) =>
  createHash("sha256")
    .update(
      JSON.stringify([
        source.environment,
        source.baseUrl,
        [REINTERSECT_APP_HOSTED_ENV, REINTERSECT_APP_HOSTED_ENV_VALUE],
        source.clientId,
        source.signingKeyEnvelope,
        Array.map(source.envVars, ({ key, isSecret, valueEnvelope }) => [
          key,
          isSecret,
          valueEnvelope,
        ]),
      ]),
    )
    .digest("base64url");

export const openAppRuntimeEnv = Effect.fn("appRuntime.openEnv")(function* (
  source: AppRuntimeEnvSource,
) {
  const unreadable = () =>
    new AppRuntimeEnvUnavailableError({ appId: source.appId, reason: "Unreadable" });

  const appSecrets = yield* openAppSigningSecrets({
    appId: source.appId,
    signingKeyEnvelope: source.signingKeyEnvelope,
    previousSigningKeyEnvelope: null,
    previousSigningKeyExpiresAt: null,
  }).pipe(Effect.mapError(unreadable));
  const [signingSecret] = yield* Effect.if(source.environment === "Preview", {
    onTrue: () => previewWebhookSecrets(appSecrets),
    onFalse: () => Effect.succeed(appSecrets),
  }).pipe(Effect.mapError(unreadable));
  const envVars = yield* Effect.forEach(source.envVars, ({ key, isSecret, valueEnvelope }) =>
    openAppEnvVar({
      appId: source.appId,
      environment: source.environment,
      key,
      envelope: valueEnvelope,
    }).pipe(Effect.map((value): AppRuntimeBinding => ({ name: key, value, secret: isSecret }))),
  ).pipe(Effect.mapError(unreadable));

  return Array.appendAll(envVars, [
    { name: APP_RUNTIME_BASE_URL_ENV, value: Redacted.make(source.baseUrl), secret: false },
    {
      name: REINTERSECT_APP_HOSTED_ENV,
      value: Redacted.make(REINTERSECT_APP_HOSTED_ENV_VALUE),
      secret: false,
    },
    { name: APP_RUNTIME_CLIENT_ID_ENV, value: Redacted.make(source.clientId), secret: false },
    { name: APP_RUNTIME_SIGNING_SECRET_ENV, value: signingSecret, secret: true },
  ]);
});

export const appRuntimeEnvRecord = (bindings: ReadonlyArray<AppRuntimeBinding>) =>
  Record.fromEntries(
    Array.map(bindings, ({ name, value }) => [name, Redacted.value(value)] as const),
  );
