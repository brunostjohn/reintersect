import { AppSecretsEncryption } from "@reintersect/effect/services";
import { Effect, type Redacted } from "effect";

interface SealCliApiKeyOptions {
  readonly deviceHash: string;
  readonly apiKey: Redacted.Redacted<string>;
}

interface OpenCliApiKeyOptions {
  readonly deviceHash: string;
  readonly envelope: string;
}

export const sealCliApiKey = Effect.fn("cli.device.sealKey")(function* ({
  deviceHash,
  apiKey,
}: SealCliApiKeyOptions) {
  const encryption = yield* AppSecretsEncryption;

  return yield* encryption
    .seal({ purpose: "cli-device-key", subject: [deviceHash], value: apiKey })
    .pipe(Effect.orDie);
});

export const openCliApiKey = Effect.fn("cli.device.openKey")(function* ({
  deviceHash,
  envelope,
}: OpenCliApiKeyOptions) {
  const encryption = yield* AppSecretsEncryption;

  return yield* encryption
    .open({ purpose: "cli-device-key", subject: [deviceHash], envelope })
    .pipe(Effect.orDie);
});
