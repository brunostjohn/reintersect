import { ConfigProvider, Effect, Layer } from "effect";
import { AppSecretsEncryption } from "#services/agentEnvironmentEncryption/appSecrets";

export const APP_SECRETS_TEST_KEY = Buffer.alloc(32, 11).toString("base64");

export const AppSecretsEncryptionTestLayer = Layer.effect(
  AppSecretsEncryption,
  Effect.provide(AppSecretsEncryption, AppSecretsEncryption.Default).pipe(
    Effect.withConfigProvider(
      ConfigProvider.fromMap(new Map([["APP_SECRETS_ENCRYPTION_KEY", APP_SECRETS_TEST_KEY]])),
    ),
    Effect.orDie,
  ),
);
