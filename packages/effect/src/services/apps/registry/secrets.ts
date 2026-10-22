import type {
  AppEnvVarBindingOptions,
  AppSigningKeyEnvelopes,
  OpenAppEnvVarOptions,
  ResealAppSigningKeyOptions,
  SealAppEnvVarOptions,
  SealAppSigningKeyOptions,
} from "./types";
import { Array, Clock, Effect, Option, pipe } from "effect";
import { AppSecretsEncryption } from "#services/agentEnvironmentEncryption/appSecrets";

const signingKeyBinding = (appId: string) => ({
  purpose: "app-signing-key" as const,
  subject: [appId],
});

const envVarBinding = ({ appId, environment, key }: AppEnvVarBindingOptions) => ({
  purpose: "app-env-var" as const,
  subject: [appId, environment, key],
});

export const sealAppSigningKey = Effect.fn("appRegistry.sealSigningKey")(function* ({
  appId,
  secret,
}: SealAppSigningKeyOptions) {
  const encryption = yield* AppSecretsEncryption;

  return yield* encryption.seal({ ...signingKeyBinding(appId), value: secret });
});

export const resealAppSigningKey = Effect.fn("appRegistry.resealSigningKey")(function* ({
  appId,
  envelope,
}: ResealAppSigningKeyOptions) {
  const encryption = yield* AppSecretsEncryption;

  return yield* encryption.reseal({ ...signingKeyBinding(appId), envelope });
});

export const openAppSigningSecrets = Effect.fn("appRegistry.openSigningSecrets")(function* ({
  appId,
  signingKeyEnvelope,
  previousSigningKeyEnvelope,
  previousSigningKeyExpiresAt,
}: AppSigningKeyEnvelopes) {
  const encryption = yield* AppSecretsEncryption;

  const nowMs = yield* Clock.currentTimeMillis;
  const current = yield* encryption.open({
    ...signingKeyBinding(appId),
    envelope: signingKeyEnvelope,
  });
  const previous = yield* pipe(
    Option.fromNullable(previousSigningKeyEnvelope),
    Option.filter(() => (previousSigningKeyExpiresAt?.getTime() ?? 0) > nowMs),
    Effect.transposeMapOption((envelope) =>
      encryption.open({ ...signingKeyBinding(appId), envelope }),
    ),
  );

  return Array.prepend(Option.toArray(previous), current);
});

export const sealAppEnvVar = Effect.fn("appRegistry.sealEnvVar")(function* ({
  value,
  ...binding
}: SealAppEnvVarOptions) {
  const encryption = yield* AppSecretsEncryption;

  return yield* encryption.seal({ ...envVarBinding(binding), value });
});

export const openAppEnvVar = Effect.fn("appRegistry.openEnvVar")(function* ({
  envelope,
  ...binding
}: OpenAppEnvVarOptions) {
  const encryption = yield* AppSecretsEncryption;

  return yield* encryption.open({ ...envVarBinding(binding), envelope });
});

export const resealAppEnvVar = Effect.fn("appRegistry.resealEnvVar")(function* ({
  envelope,
  ...binding
}: OpenAppEnvVarOptions) {
  const encryption = yield* AppSecretsEncryption;

  return yield* encryption.reseal({ ...envVarBinding(binding), envelope });
});
