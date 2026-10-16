import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Either, Option, Redacted } from "effect";
import { previewWebhookSecrets } from "#services/apps/signing/webhookSigner";
import { AppSecretsEncryptionTestLayer } from "#testFixtures/appSecretsEncryption";
import { appRuntimeEnvDigest, openAppRuntimeEnv } from "./env";
import { APP_ID, CLIENT_ID, SIGNING_KEY_ENVELOPE, SIGNING_SECRET } from "./testFixtures";

const source = {
  appId: APP_ID,
  environment: "Production" as const,
  baseUrl: "https://api.reintersect.com",
  clientId: CLIENT_ID,
  signingKeyEnvelope: SIGNING_KEY_ENVELOPE,
  envVars: [],
};

const signingSecretOf = (environment: "Preview" | "Production") =>
  openAppRuntimeEnv({ ...source, environment }).pipe(
    Effect.map((bindings) =>
      Array.findFirst(bindings, ({ name }) => name === "REINTERSECT_APP_SIGNING_SECRET").pipe(
        Option.map(({ value }) => Redacted.value(value)),
      ),
    ),
    Effect.provide(AppSecretsEncryptionTestLayer),
  );

describe("app runtime env", () => {
  it("changes the env digest when the Reintersect API origin changes", () => {
    expect(appRuntimeEnvDigest(source)).toBe(appRuntimeEnvDigest({ ...source }));
    expect(appRuntimeEnvDigest(source)).not.toBe(
      appRuntimeEnvDigest({ ...source, baseUrl: "https://dev.api-internal.corp.reintersect.com" }),
    );
  });

  it.effect("gives previews a signing secret derived from, never equal to, the app's", () =>
    Effect.gen(function* () {
      const production = yield* signingSecretOf("Production");
      const preview = yield* signingSecretOf("Preview");
      const derived = Either.map(
        previewWebhookSecrets([Redacted.make(SIGNING_SECRET)]),
        ([secret]) => Redacted.value(secret),
      );

      expect(production).toEqual(Option.some(SIGNING_SECRET));
      expect(preview).toEqual(Option.some(Either.getOrThrow(derived)));
      expect(preview).not.toEqual(production);
    }),
  );
});
