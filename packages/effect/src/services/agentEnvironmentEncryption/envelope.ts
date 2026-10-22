import type { SecretEnvelopeKeyRing } from "#services/agentEnvironmentEncryption/types";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { Array, Config, Effect, Either, Option, pipe, Redacted, Schema, String } from "effect";
import {
  SecretEnvelopeAuthenticationError,
  SecretEnvelopeConfigurationError,
  SecretEnvelopeDecryptionError,
  SecretEnvelopeEncryptionError,
} from "#services/agentEnvironmentEncryption/errors";
import { canonicalBase64 } from "#utils/canonicalBase64";

const ENVELOPE_VERSION = 1;

const KEY_BYTES = 32;

const EnvelopeSchema = Schema.Struct({
  v: Schema.Literal(ENVELOPE_VERSION),
  iv: Schema.String,
  tag: Schema.String,
  ciphertext: Schema.String,
});

const EnvelopeJson = Schema.parseJson(EnvelopeSchema);

interface EncryptValueOptions {
  readonly key: Buffer;
  readonly aad: Buffer;
  readonly value: string;
}

interface DecryptValueOptions {
  readonly ring: SecretEnvelopeKeyRing;
  readonly aad: Buffer;
  readonly envelope: string;
}

export const aad = (parts: ReadonlyArray<string>) => Buffer.from(JSON.stringify(parts));

export const isSealedSecret = (value: string) =>
  Either.isRight(Schema.decodeUnknownEither(EnvelopeJson)(value));

const parseKey = (name: string, encoded: string) =>
  canonicalBase64(encoded).pipe(
    Option.filter((key) => key.length === KEY_BYTES),
    Either.fromOption(
      () =>
        new SecretEnvelopeConfigurationError({
          message: `${name} must be canonical base64 for 32 bytes.`,
        }),
    ),
  );

const configuredKey = Effect.fn("agentEnvironmentEncryption.configuredKey")(function* (
  name: string,
) {
  const configured = yield* Config.redacted(name).pipe(
    Effect.mapError(
      () => new SecretEnvelopeConfigurationError({ message: `${name} is required.` }),
    ),
  );

  return yield* parseKey(name, Redacted.value(configured));
});

const previousKeys = Effect.fn("agentEnvironmentEncryption.previousKeys")(function* (name: string) {
  const configured = yield* Config.redacted(name).pipe(
    Config.option,
    Effect.mapError(
      () => new SecretEnvelopeConfigurationError({ message: `${name} could not be read.` }),
    ),
  );
  const entries = pipe(
    Option.match(configured, { onNone: () => "", onSome: Redacted.value }),
    String.split(","),
    Array.map(String.trim),
    Array.filter(String.isNonEmpty),
  );

  return yield* Effect.forEach(entries, (entry) => parseKey(name, entry)).pipe(
    Effect.mapError(
      () =>
        new SecretEnvelopeConfigurationError({
          message: `${name} must be a comma-separated list of canonical base64 keys of 32 bytes.`,
        }),
    ),
  );
});

export const configuredKeyRing = Effect.fn("agentEnvironmentEncryption.configuredKeyRing")(
  function* (name: string) {
    const current = yield* configuredKey(name);
    const previous = yield* previousKeys(`${name}_PREVIOUS`);

    return { current, previous } satisfies SecretEnvelopeKeyRing;
  },
);

export const encryptValue = Effect.fn("agentEnvironmentEncryption.encryptValue")(function* (
  options: EncryptValueOptions,
) {
  return yield* Effect.try({
    try: () => {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", options.key, iv);
      cipher.setAAD(options.aad);
      const ciphertext = Buffer.concat([cipher.update(options.value, "utf8"), cipher.final()]);

      return JSON.stringify({
        v: ENVELOPE_VERSION,
        iv: iv.toString("base64url"),
        tag: cipher.getAuthTag().toString("base64url"),
        ciphertext: ciphertext.toString("base64url"),
      });
    },
    catch: () =>
      new SecretEnvelopeEncryptionError({ message: "The value could not be encrypted." }),
  });
});

export const decryptValue = Effect.fn("agentEnvironmentEncryption.decryptValue")(function* (
  options: DecryptValueOptions,
) {
  const envelope = yield* Schema.decodeUnknown(EnvelopeJson)(options.envelope).pipe(
    Effect.mapError(
      () => new SecretEnvelopeDecryptionError({ message: "The encrypted value is invalid." }),
    ),
  );
  const openWith = (key: Buffer) =>
    Either.try(() => {
      const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(envelope.iv, "base64url"));
      decipher.setAAD(options.aad);
      decipher.setAuthTag(Buffer.from(envelope.tag, "base64url"));

      return Buffer.concat([
        decipher.update(Buffer.from(envelope.ciphertext, "base64url")),
        decipher.final(),
      ]).toString("utf8");
    }).pipe(Either.getRight);
  const opened = pipe(
    [options.ring.current, ...options.ring.previous],
    Array.findFirst((key, index) =>
      Option.map(openWith(key), (value) => ({ value, sealedWithCurrent: index === 0 })),
    ),
  );

  return yield* Option.match(opened, {
    onNone: () =>
      Effect.fail(
        new SecretEnvelopeAuthenticationError({
          message: "The encrypted value could not be authenticated.",
        }),
      ),
    onSome: Effect.succeed,
  });
});
