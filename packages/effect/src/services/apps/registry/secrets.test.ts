import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, Exit, Redacted, TestClock } from "effect";
import {
  appClientSecretMatches,
  generateAppClientId,
  generateAppClientSecret,
  hashAppClientSecret,
} from "#services/apps/registry/credentials";
import {
  openAppEnvVar,
  openAppSigningSecrets,
  sealAppEnvVar,
  sealAppSigningKey,
} from "#services/apps/registry/secrets";
import { AppSecretsEncryptionTestLayer } from "#testFixtures/appSecretsEncryption";

const CURRENT = Redacted.make("whsec_current");
const PREVIOUS = Redacted.make("whsec_previous");

describe("app client credentials", () => {
  it.effect("generates prefixed credentials and matches only the issued secret", () =>
    Effect.gen(function* () {
      const clientId = yield* generateAppClientId;
      const secret = yield* generateAppClientSecret;
      const other = yield* generateAppClientSecret;

      const hash = hashAppClientSecret(secret);

      expect(clientId).toMatch(/^rac_[A-Za-z0-9_-]{22}$/);
      expect(Redacted.value(secret)).toMatch(/^racs_[A-Za-z0-9_-]{43}$/);
      expect(hash).not.toContain(Redacted.value(secret));
      expect(appClientSecretMatches({ secret, hash })).toBe(true);
      expect(appClientSecretMatches({ secret: other, hash })).toBe(false);
      expect(appClientSecretMatches({ secret, hash: "not-hex" })).toBe(false);
    }),
  );
});

describe("app signing secrets", () => {
  it.effect("opens the current key and the previous key only until it expires", () =>
    Effect.gen(function* () {
      const signingKeyEnvelope = yield* sealAppSigningKey({ appId: "app_1", secret: CURRENT });
      const previousSigningKeyEnvelope = yield* sealAppSigningKey({
        appId: "app_1",
        secret: PREVIOUS,
      });
      const envelopes = {
        appId: "app_1",
        signingKeyEnvelope,
        previousSigningKeyEnvelope,
        previousSigningKeyExpiresAt: new Date(Duration.toMillis(Duration.hours(1))),
      };

      const beforeExpiry = yield* openAppSigningSecrets(envelopes);
      yield* TestClock.adjust(Duration.hours(2));
      const afterExpiry = yield* openAppSigningSecrets(envelopes);

      expect(beforeExpiry.map(Redacted.value)).toStrictEqual(["whsec_current", "whsec_previous"]);
      expect(afterExpiry.map(Redacted.value)).toStrictEqual(["whsec_current"]);
    }).pipe(Effect.provide(AppSecretsEncryptionTestLayer)),
  );

  it.effect("binds the envelope to the app it was sealed for", () =>
    Effect.gen(function* () {
      const signingKeyEnvelope = yield* sealAppSigningKey({ appId: "app_1", secret: CURRENT });

      const opened = yield* Effect.exit(
        openAppSigningSecrets({
          appId: "app_2",
          signingKeyEnvelope,
          previousSigningKeyEnvelope: null,
          previousSigningKeyExpiresAt: null,
        }),
      );

      expect(Exit.isFailure(opened)).toBe(true);
    }).pipe(Effect.provide(AppSecretsEncryptionTestLayer)),
  );
});

describe("app environment variables", () => {
  it.effect("round-trips a value only under the same app, environment and key", () =>
    Effect.gen(function* () {
      const binding = { appId: "app_1", environment: "Production" as const, key: "API_TOKEN" };

      const envelope = yield* sealAppEnvVar({ ...binding, value: Redacted.make("secret-value") });
      const opened = yield* openAppEnvVar({ ...binding, envelope });
      const crossed = yield* Effect.exit(
        openAppEnvVar({ ...binding, environment: "Preview", envelope }),
      );

      expect(Redacted.value(opened)).toBe("secret-value");
      expect(Exit.isFailure(crossed)).toBe(true);
    }).pipe(Effect.provide(AppSecretsEncryptionTestLayer)),
  );
});
