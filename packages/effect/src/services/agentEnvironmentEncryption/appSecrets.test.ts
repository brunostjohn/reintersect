import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Option, Redacted } from "effect";
import { AppSecretsEncryption } from "#services/agentEnvironmentEncryption/appSecrets";
import { isSealedSecret } from "#services/agentEnvironmentEncryption/envelope";

const KEY = Buffer.alloc(32, 9).toString("base64");

const withKey = <A, E, R>(effect: Effect.Effect<A, E, R>, key: string) =>
  effect.pipe(
    Effect.provide(AppSecretsEncryption.Default),
    Effect.withConfigProvider(
      ConfigProvider.fromMap(new Map([["APP_SECRETS_ENCRYPTION_KEY", key]])),
    ),
  );

const PREVIOUS_KEY = Buffer.alloc(32, 12).toString("base64");

const STRAY_KEY = Buffer.alloc(32, 13).toString("base64");

const withKeyRing = <A, E, R>(effect: Effect.Effect<A, E, R>, previous: string) =>
  effect.pipe(
    Effect.provide(AppSecretsEncryption.Default),
    Effect.withConfigProvider(
      ConfigProvider.fromMap(
        new Map([
          ["APP_SECRETS_ENCRYPTION_KEY", KEY],
          ["APP_SECRETS_ENCRYPTION_KEY_PREVIOUS", previous],
        ]),
      ),
    ),
  );

const BINDING = {
  purpose: "integration-credential",
  subject: ["workspace", "org-1", "Github", "accessToken"],
} as const;

const sealWith = (key: string) =>
  withKey(
    Effect.flatMap(AppSecretsEncryption, (encryption) =>
      encryption.seal({ ...BINDING, value: Redacted.make("ghs_secret") }),
    ),
    key,
  );

describe("AppSecretsEncryption", () => {
  it.effect("round trips a secret bound to its purpose and subject", () =>
    withKey(
      Effect.gen(function* () {
        const encryption = yield* AppSecretsEncryption;

        const envelope = yield* encryption.seal({ ...BINDING, value: Redacted.make("ghs_secret") });
        const again = yield* encryption.seal({ ...BINDING, value: Redacted.make("ghs_secret") });
        const opened = yield* encryption.open({ ...BINDING, envelope });

        expect(Redacted.value(opened)).toBe("ghs_secret");
        expect(envelope).not.toContain("ghs_secret");
        expect(again).not.toBe(envelope);
        expect(isSealedSecret(envelope)).toBe(true);
      }),
      KEY,
    ),
  );

  it.effect("rejects an envelope opened under another subject or purpose", () =>
    withKey(
      Effect.gen(function* () {
        const encryption = yield* AppSecretsEncryption;

        const envelope = yield* encryption.seal({ ...BINDING, value: Redacted.make("ghs_secret") });
        const otherOrg = yield* encryption
          .open({ ...BINDING, subject: ["workspace", "org-2", "Github", "accessToken"], envelope })
          .pipe(Effect.flip);
        const otherPurpose = yield* encryption
          .open({ purpose: "mcp-connection-credential", subject: BINDING.subject, envelope })
          .pipe(Effect.flip);

        expect(otherOrg._tag).toBe("SecretEnvelopeAuthenticationError");
        expect(otherPurpose._tag).toBe("SecretEnvelopeAuthenticationError");
      }),
      KEY,
    ),
  );

  it.effect("rejects an envelope sealed with another key", () =>
    Effect.gen(function* () {
      const envelope = yield* withKey(
        Effect.flatMap(AppSecretsEncryption, (encryption) =>
          encryption.seal({ ...BINDING, value: Redacted.make("ghs_secret") }),
        ),
        Buffer.alloc(32, 1).toString("base64"),
      );
      const error = yield* withKey(
        Effect.flatMap(AppSecretsEncryption, (encryption) =>
          encryption.open({ ...BINDING, envelope }),
        ),
        KEY,
      ).pipe(Effect.flip);

      expect(error._tag).toBe("SecretEnvelopeAuthenticationError");
    }),
  );

  it.effect("requires a canonical 32 byte key and reports malformed envelopes", () =>
    Effect.gen(function* () {
      const configuration = yield* withKey(Effect.asVoid(AppSecretsEncryption), "short").pipe(
        Effect.flip,
      );
      const malformed = yield* withKey(
        Effect.flatMap(AppSecretsEncryption, (encryption) =>
          encryption.open({ ...BINDING, envelope: "ghs_plaintext" }),
        ),
        KEY,
      ).pipe(Effect.flip);

      expect(configuration._tag).toBe("SecretEnvelopeConfigurationError");
      expect(configuration.message).toContain("APP_SECRETS_ENCRYPTION_KEY");
      expect(malformed._tag).toBe("SecretEnvelopeDecryptionError");
      expect(isSealedSecret("ghs_plaintext")).toBe(false);
      expect(isSealedSecret('{"v":1}')).toBe(false);
    }),
  );
});

describe("AppSecretsEncryption key ring", () => {
  it.effect("opens a secret sealed with a previous key and reseals it under the current key", () =>
    Effect.gen(function* () {
      const envelope = yield* sealWith(PREVIOUS_KEY);

      const ring = yield* withKeyRing(
        Effect.gen(function* () {
          const encryption = yield* AppSecretsEncryption;

          const opened = yield* encryption.open({ ...BINDING, envelope });
          const resealed = yield* encryption.reseal({ ...BINDING, envelope });

          return { opened, resealed };
        }),
        PREVIOUS_KEY,
      );
      const rotated = Option.getOrThrow(ring.resealed);
      const currentOnly = yield* withKey(
        Effect.gen(function* () {
          const encryption = yield* AppSecretsEncryption;

          const reopened = yield* encryption.open({ ...BINDING, envelope: rotated });
          const otherOrg = yield* encryption
            .open({
              ...BINDING,
              subject: ["workspace", "org-2", "Github", "accessToken"],
              envelope: rotated,
            })
            .pipe(Effect.flip);
          const stale = yield* encryption.open({ ...BINDING, envelope }).pipe(Effect.flip);

          return { reopened, otherOrg, stale };
        }),
        KEY,
      );

      expect(Redacted.value(ring.opened)).toBe("ghs_secret");
      expect(Redacted.value(currentOnly.reopened)).toBe("ghs_secret");
      expect(currentOnly.otherOrg._tag).toBe("SecretEnvelopeAuthenticationError");
      expect(currentOnly.stale._tag).toBe("SecretEnvelopeAuthenticationError");
      expect(isSealedSecret(rotated)).toBe(true);
    }),
  );

  it.effect("leaves a secret the current key opens alone", () =>
    Effect.gen(function* () {
      const envelope = yield* sealWith(KEY);

      const resealed = yield* withKeyRing(
        Effect.flatMap(AppSecretsEncryption, (encryption) =>
          encryption.reseal({ ...BINDING, envelope }),
        ),
        PREVIOUS_KEY,
      );

      expect(Option.isNone(resealed)).toBe(true);
    }),
  );

  it.effect("keeps today's errors when no configured key opens the envelope", () =>
    Effect.gen(function* () {
      const envelope = yield* sealWith(STRAY_KEY);

      const errors = yield* withKeyRing(
        Effect.gen(function* () {
          const encryption = yield* AppSecretsEncryption;

          const open = yield* encryption.open({ ...BINDING, envelope }).pipe(Effect.flip);
          const reseal = yield* encryption.reseal({ ...BINDING, envelope }).pipe(Effect.flip);
          const malformed = yield* encryption
            .reseal({ ...BINDING, envelope: "ghs_plaintext" })
            .pipe(Effect.flip);

          return { open, reseal, malformed };
        }),
        PREVIOUS_KEY,
      );

      expect(errors.open._tag).toBe("SecretEnvelopeAuthenticationError");
      expect(errors.reseal._tag).toBe("SecretEnvelopeAuthenticationError");
      expect(errors.malformed._tag).toBe("SecretEnvelopeDecryptionError");
    }),
  );

  it.effect("treats an empty previous list as no previous keys", () =>
    Effect.gen(function* () {
      const envelope = yield* sealWith(PREVIOUS_KEY);

      const error = yield* withKeyRing(
        Effect.flatMap(AppSecretsEncryption, (encryption) =>
          encryption.open({ ...BINDING, envelope }),
        ),
        " , ",
      ).pipe(Effect.flip);

      expect(error._tag).toBe("SecretEnvelopeAuthenticationError");
    }),
  );

  it.effect("rejects a malformed previous key without echoing it", () =>
    Effect.gen(function* () {
      const error = yield* withKeyRing(
        Effect.asVoid(AppSecretsEncryption),
        `${PREVIOUS_KEY}, short`,
      ).pipe(Effect.flip);

      expect(error._tag).toBe("SecretEnvelopeConfigurationError");
      expect(error.message).toContain("APP_SECRETS_ENCRYPTION_KEY_PREVIOUS");
      expect(error.message).not.toContain("short");
      expect(error.message).not.toContain(PREVIOUS_KEY);
    }),
  );
});
