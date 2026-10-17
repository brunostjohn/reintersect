import { createPrivateKey, type KeyObject } from "node:crypto";
import { Effect, Either, Redacted, Schema } from "effect";
import { ES256_KEY_ALGORITHM } from "#services/apps/signing/es256";
import { canonicalBase64 } from "#utils/canonicalBase64";
import { CodeStorageConfigurationError, type CodeStorageConfigurationReason } from "./errors";

const PEM_PRIVATE_KEY_PATTERN = /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/;

const WHITESPACE_PATTERN = /\s+/g;

const JwkJsonSchema = Schema.parseJson(
  Schema.Struct({
    kty: Schema.String,
    crv: Schema.optional(Schema.String),
    x: Schema.optional(Schema.String),
    y: Schema.optional(Schema.String),
    d: Schema.optional(Schema.String),
    n: Schema.optional(Schema.String),
    e: Schema.optional(Schema.String),
    p: Schema.optional(Schema.String),
    q: Schema.optional(Schema.String),
    dp: Schema.optional(Schema.String),
    dq: Schema.optional(Schema.String),
    qi: Schema.optional(Schema.String),
  }),
);

const Es256PrivateJwkSchema = Schema.Struct({
  kty: Schema.Literal("EC"),
  crv: Schema.Literal("P-256"),
  x: Schema.String,
  y: Schema.String,
  d: Schema.String,
});

const CONFIGURATION_MESSAGES = {
  missing: "CODE_STORAGE_API_KEY_BASE64 is not set",
  "not-base64": "CODE_STORAGE_API_KEY_BASE64 is not valid base64",
  "not-private-key": "CODE_STORAGE_API_KEY_BASE64 does not hold a private key",
  "unsupported-key": "CODE_STORAGE_API_KEY_BASE64 does not hold an ES256 (P-256) signing key",
} satisfies Record<CodeStorageConfigurationReason, string>;

export const codeStorageConfigurationError = (reason: CodeStorageConfigurationReason) =>
  new CodeStorageConfigurationError({ reason, message: CONFIGURATION_MESSAGES[reason] });

const parsePrivateKey = (text: string) =>
  Effect.try({
    try: () =>
      PEM_PRIVATE_KEY_PATTERN.test(text)
        ? createPrivateKey({ key: text, format: "pem" })
        : createPrivateKey({ key: Schema.decodeUnknownSync(JwkJsonSchema)(text), format: "jwk" }),
    catch: () => codeStorageConfigurationError("not-private-key"),
  });

const es256JwkOf = (keyObject: KeyObject) =>
  Effect.try({
    try: () => keyObject.export({ format: "jwk" }),
    catch: () => codeStorageConfigurationError("unsupported-key"),
  }).pipe(
    Effect.flatMap((jwk) =>
      Schema.decodeUnknownEither(Es256PrivateJwkSchema)(jwk).pipe(
        Either.mapLeft(() => codeStorageConfigurationError("unsupported-key")),
      ),
    ),
  );

export const importCodeStorageSigningKey = Effect.fn("codeStorage.importSigningKey")(function* (
  encoded: Redacted.Redacted<string>,
) {
  const bytes = yield* canonicalBase64(
    Redacted.value(encoded).replace(WHITESPACE_PATTERN, ""),
  ).pipe(Either.fromOption(() => codeStorageConfigurationError("not-base64")));

  const keyObject = yield* parsePrivateKey(bytes.toString("utf8").trim());
  const jwk = yield* es256JwkOf(keyObject);

  return yield* Effect.tryPromise({
    try: () =>
      crypto.subtle.importKey(
        "jwk",
        { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d },
        ES256_KEY_ALGORITHM,
        false,
        ["sign"],
      ),
    catch: () => codeStorageConfigurationError("unsupported-key"),
  });
});
