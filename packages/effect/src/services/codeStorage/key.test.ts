import { generateKeyPairSync, verify } from "node:crypto";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Redacted } from "effect";
import { ES256_SIGNATURE_ALGORITHM } from "#services/apps/signing/es256";
import { CodeStorageConfigurationError } from "./errors";
import { codeStorageConfigurationError, importCodeStorageSigningKey } from "./key";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });

const PKCS8_PEM = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const SEC1_PEM = privateKey.export({ type: "sec1", format: "pem" }).toString();
const PRIVATE_JWK = JSON.stringify(privateKey.export({ format: "jwk" }));

const base64 = (value: string) => Redacted.make(Buffer.from(value, "utf8").toString("base64"));

const signsVerifiably = (key: CryptoKey) =>
  Effect.promise(async () => {
    const message = new TextEncoder().encode("code.storage");
    const signature = await crypto.subtle.sign(ES256_SIGNATURE_ALGORITHM, key, message);

    return verify(
      "sha256",
      message,
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(signature),
    );
  });

const failureOf = (encoded: Redacted.Redacted<string>) =>
  importCodeStorageSigningKey(encoded).pipe(Effect.exit);

describe("importCodeStorageSigningKey", () => {
  it.effect.each([
    ["a PKCS8 PEM", PKCS8_PEM],
    ["a SEC1 PEM", SEC1_PEM],
    ["a private JWK", PRIVATE_JWK],
  ])("imports %s as a non-extractable ES256 signing key", ([, key]) =>
    Effect.gen(function* () {
      const imported = yield* importCodeStorageSigningKey(base64(key));

      expect(imported.algorithm).toMatchObject({ name: "ECDSA", namedCurve: "P-256" });
      expect(imported.extractable).toBe(false);
      expect(imported.usages).toStrictEqual(["sign"]);
      expect(yield* signsVerifiably(imported)).toBe(true);
    }),
  );

  it.effect("accepts base64 wrapped across lines with a trailing newline", () =>
    Effect.gen(function* () {
      const wrapped = Buffer.from(PKCS8_PEM, "utf8")
        .toString("base64")
        .replace(/(.{76})/g, "$1\n");

      const imported = yield* importCodeStorageSigningKey(Redacted.make(`${wrapped}\n`));

      expect(yield* signsVerifiably(imported)).toBe(true);
    }),
  );

  it.effect("fails with not-base64 when the value is not base64", () =>
    Effect.gen(function* () {
      const exit = yield* failureOf(Redacted.make("not base64 at all!"));

      expect(exit).toStrictEqual(Exit.fail(codeStorageConfigurationError("not-base64")));
    }),
  );

  it.effect("fails with not-base64 when a raw PEM is stored instead of its base64", () =>
    Effect.gen(function* () {
      const exit = yield* failureOf(Redacted.make(PKCS8_PEM));

      expect(exit).toStrictEqual(Exit.fail(codeStorageConfigurationError("not-base64")));
    }),
  );

  it.effect.each([
    ["plain text", "hello"],
    ["a public key PEM", publicKey.export({ type: "spki", format: "pem" }).toString()],
    ["a public JWK", JSON.stringify(publicKey.export({ format: "jwk" }))],
    ["a truncated PEM", PKCS8_PEM.slice(0, 80)],
  ])("fails with not-private-key for %s", ([, value]) =>
    Effect.gen(function* () {
      const exit = yield* failureOf(base64(value));

      expect(exit).toStrictEqual(Exit.fail(codeStorageConfigurationError("not-private-key")));
    }),
  );

  it.effect.each([
    [
      "an RSA PKCS8 key",
      generateKeyPairSync("rsa", { modulusLength: 2048 })
        .privateKey.export({ type: "pkcs8", format: "pem" })
        .toString(),
    ],
    [
      "an RSA PKCS1 key",
      generateKeyPairSync("rsa", { modulusLength: 2048 })
        .privateKey.export({ type: "pkcs1", format: "pem" })
        .toString(),
    ],
    [
      "a P-384 key",
      generateKeyPairSync("ec", { namedCurve: "P-384" })
        .privateKey.export({ type: "pkcs8", format: "pem" })
        .toString(),
    ],
    [
      "an Ed25519 JWK",
      JSON.stringify(generateKeyPairSync("ed25519").privateKey.export({ format: "jwk" })),
    ],
  ])("fails with unsupported-key for %s", ([, value]) =>
    Effect.gen(function* () {
      const exit = yield* failureOf(base64(value));

      expect(exit).toStrictEqual(Exit.fail(codeStorageConfigurationError("unsupported-key")));
    }),
  );

  it.effect("never carries the configured value in the failure", () =>
    Effect.gen(function* () {
      const secretText = "-----BEGIN PRIVATE KEY-----\nsecret-material\n-----END PRIVATE KEY-----";

      const error = yield* importCodeStorageSigningKey(base64(secretText)).pipe(Effect.flip);

      expect(error).toBeInstanceOf(CodeStorageConfigurationError);
      expect(JSON.stringify(error)).not.toContain("secret-material");
      expect(error.message).not.toContain("secret-material");
    }),
  );
});
