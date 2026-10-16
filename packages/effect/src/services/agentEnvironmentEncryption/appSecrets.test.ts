import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Redacted } from "effect";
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

const BINDING = {
  purpose: "integration-credential",
  subject: ["workspace", "org-1", "Github", "accessToken"],
} as const;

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
