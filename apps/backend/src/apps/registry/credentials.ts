import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  APP_SIGNING_KEY_ROTATION_GRACE,
  AppWebhookSigner,
  generateAppClientId,
  generateAppClientSecret,
  hashAppClientSecret,
  sealAppSigningKey,
} from "@reintersect/effect/services";
import { Clock, Duration, Effect, Option } from "effect";
import { dbFailure, loadManagedApp } from "./access";
import { AppSecretStorageError } from "./errors";
import { redeployHostedApp } from "./hostedRuntime";

export const newAppCredentials = Effect.gen(function* () {
  const signer = yield* AppWebhookSigner;

  const appId = createId();
  const clientId = yield* generateAppClientId;
  const clientSecret = yield* generateAppClientSecret;
  const signingSecret = yield* signer.generateSecret;
  const signingKeyEnvelope = yield* sealAppSigningKey({ appId, secret: signingSecret }).pipe(
    Effect.mapError(() => new AppSecretStorageError({ operation: "seal" })),
  );

  return {
    appId,
    clientId,
    clientSecret,
    signingSecret,
    secret: { create: { clientSecretHash: hashAppClientSecret(clientSecret), signingKeyEnvelope } },
  };
});

export const rotateClientSecret = Effect.fn("apps.rotateClientSecret")(function* (appId: string) {
  const db = yield* PrismaService;

  const { app } = yield* loadManagedApp({ appId });
  const clientSecret = yield* generateAppClientSecret;

  yield* db.appSecret
    .update({
      where: { appId },
      data: { clientSecretHash: hashAppClientSecret(clientSecret) },
      select: { appId: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to rotate the client secret")));

  return { clientId: app.clientId, clientSecret };
});

export const rotateSigningSecret = Effect.fn("apps.rotateSigningSecret")(function* (appId: string) {
  const db = yield* PrismaService;
  const signer = yield* AppWebhookSigner;

  const { app } = yield* loadManagedApp({ appId });
  const signingSecret = yield* signer.generateSecret;
  const signingKeyEnvelope = yield* sealAppSigningKey({ appId, secret: signingSecret }).pipe(
    Effect.mapError(() => new AppSecretStorageError({ operation: "seal" })),
  );
  const now = yield* Clock.currentTimeMillis;
  const rotatedAt = new Date(now);
  const previousExpiresAt = new Date(now + Duration.toMillis(APP_SIGNING_KEY_ROTATION_GRACE));

  yield* db
    .$transaction(
      Effect.gen(function* () {
        yield* db.$queryRaw(
          Prisma.sql`SELECT "appId" FROM "AppSecret" WHERE "appId" = ${appId} FOR UPDATE`,
        );

        const current = yield* db.appSecret.findUniqueOrThrow({
          where: { appId },
          select: { signingKeyEnvelope: true },
        });

        yield* db.appSecret.update({
          where: { appId },
          data: {
            signingKeyEnvelope,
            previousSigningKeyEnvelope: current.signingKeyEnvelope,
            previousSigningKeyExpiresAt: previousExpiresAt,
            rotatedAt,
          },
          select: { appId: true },
        });
      }),
    )
    .pipe(Effect.mapError(dbFailure("Failed to rotate the signing secret")));

  const runtimeWarning = yield* redeployHostedApp(app);

  return {
    signingSecret,
    previousExpiresAt,
    runtimeWarning: Option.getOrUndefined(runtimeWarning),
  };
});
