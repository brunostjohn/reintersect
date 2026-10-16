import { randomBytes } from "node:crypto";
import { Config, Effect, Either, Option, Redacted } from "effect";
import { canonicalBase64 } from "#utils/canonicalBase64";
import { APP_WEBHOOK_SECRET_PREFIX } from "./constants";
import { AppSigningConfigurationError, AppWebhookSecretInvalidError } from "./errors";
import { importEs256Key } from "./es256";

const WEBHOOK_SECRET_BYTES = 32;
const WEBHOOK_SECRET_MIN_BYTES = 24;
const WEBHOOK_SECRET_MAX_BYTES = 64;
const HMAC_KEY_BYTES = 32;
const JWT_KEY_VARIABLE = "REINTERSECT_APP_JWT_PRIVATE_KEY";

export const randomBase64Url = (bytes: number) => randomBytes(bytes).toString("base64url");

export const generateWebhookSecret = Effect.sync(() =>
  Redacted.make(
    `${APP_WEBHOOK_SECRET_PREFIX}${randomBytes(WEBHOOK_SECRET_BYTES).toString("base64")}`,
  ),
);

export const webhookSecretKey = (secret: Redacted.Redacted<string>) => {
  const value = Redacted.value(secret);
  const encoded = value.startsWith(APP_WEBHOOK_SECRET_PREFIX)
    ? value.slice(APP_WEBHOOK_SECRET_PREFIX.length)
    : value;

  return canonicalBase64(encoded).pipe(
    Option.filter(
      (key) => key.length >= WEBHOOK_SECRET_MIN_BYTES && key.length <= WEBHOOK_SECRET_MAX_BYTES,
    ),
    Either.fromOption(() => new AppWebhookSecretInvalidError()),
  );
};

export const configuredHmacKey = Effect.fn("appSigning.configuredHmacKey")(function* (
  variable: "APP_DISPATCH_HMAC_KEY" | "APP_RUNTIME_CALLBACK_KEY",
) {
  const configured = yield* Config.redacted(variable).pipe(
    Effect.mapError(() => new AppSigningConfigurationError({ variable, reason: "Missing" })),
  );

  return yield* canonicalBase64(Redacted.value(configured)).pipe(
    Option.filter((key) => key.length === HMAC_KEY_BYTES),
    Either.fromOption(() => new AppSigningConfigurationError({ variable, reason: "Malformed" })),
  );
});

export const configuredJwtKey = Effect.gen(function* () {
  const configured = yield* Config.redacted(JWT_KEY_VARIABLE).pipe(
    Effect.mapError(
      () => new AppSigningConfigurationError({ variable: JWT_KEY_VARIABLE, reason: "Missing" }),
    ),
  );

  return yield* importEs256Key(Redacted.value(configured)).pipe(
    Effect.catchTag(
      "Es256KeyMalformedError",
      () => new AppSigningConfigurationError({ variable: JWT_KEY_VARIABLE, reason: "Malformed" }),
    ),
  );
});
