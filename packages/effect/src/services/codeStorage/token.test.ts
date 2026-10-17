import { generateKeyPairSync, verify } from "node:crypto";
import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, Redacted, TestClock } from "effect";
import { CODE_STORAGE_GIT_CREDENTIAL_LIFETIME, CODE_STORAGE_TOKEN_LIFETIME } from "./constants";
import { importCodeStorageSigningKey } from "./key";
import { gitBasicAuthorization, signCodeStorageToken } from "./token";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });

const ENCODED_KEY = Redacted.make(
  Buffer.from(privateKey.export({ type: "pkcs8", format: "pem" }).toString()).toString("base64"),
);

const NOW = Date.parse("2026-10-17T09:30:00.000Z");
const NOW_SECONDS = NOW / 1000;

const decodeSegment = (segment: string) =>
  JSON.parse(Buffer.from(segment, "base64url").toString("utf8")) as Record<string, unknown>;

const partsOf = (token: Redacted.Redacted<string>) => {
  const [header = "", payload = "", signature = ""] = Redacted.value(token).split(".");

  return { header, payload, signature };
};

describe("signCodeStorageToken", () => {
  it.effect("signs an ES256 JWT with the documented repository claims", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);
      const key = yield* importCodeStorageSigningKey(ENCODED_KEY);

      const { token, expiresAt } = yield* signCodeStorageToken({
        key,
        operation: "createRepository",
        scopes: ["repo:write"],
        repository: "production/org_1/repo_1",
        lifetime: CODE_STORAGE_TOKEN_LIFETIME,
      });
      const { header, payload, signature } = partsOf(token);

      expect(decodeSegment(header)).toStrictEqual({ alg: "ES256", typ: "JWT" });
      expect(decodeSegment(payload)).toStrictEqual({
        iss: "reintersect",
        sub: "reintersect.createRepository",
        repo: "production/org_1/repo_1",
        scopes: ["repo:write"],
        iat: NOW_SECONDS,
        exp: NOW_SECONDS + 300,
      });
      expect(expiresAt).toStrictEqual(
        new Date(NOW + Duration.toMillis(CODE_STORAGE_TOKEN_LIFETIME)),
      );
      expect(
        verify(
          "sha256",
          Buffer.from(`${header}.${payload}`),
          { key: publicKey, dsaEncoding: "ieee-p1363" },
          Buffer.from(signature, "base64url"),
        ),
      ).toBe(true);
    }),
  );

  it.effect("leaves the repository claim off an organization token", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);
      const key = yield* importCodeStorageSigningKey(ENCODED_KEY);

      const { token } = yield* signCodeStorageToken({
        key,
        operation: "listRepositories",
        scopes: ["org:read"],
        lifetime: CODE_STORAGE_TOKEN_LIFETIME,
      });

      expect(decodeSegment(partsOf(token).payload)).toStrictEqual({
        iss: "reintersect",
        sub: "reintersect.listRepositories",
        scopes: ["org:read"],
        iat: NOW_SECONDS,
        exp: NOW_SECONDS + 300,
      });
    }),
  );

  it.effect("encodes ref policies as ordered pattern and operation pairs", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);
      const key = yield* importCodeStorageSigningKey(ENCODED_KEY);

      const { token } = yield* signCodeStorageToken({
        key,
        operation: "mintGitCredential",
        scopes: ["git:read", "git:write"],
        repository: "production/org_1/repo_1",
        refPolicies: [
          { pattern: "refs/heads/main", ops: ["no-force-push"] },
          { pattern: "agents/*" },
          { pattern: "*", ops: ["no-push"] },
        ],
        lifetime: CODE_STORAGE_GIT_CREDENTIAL_LIFETIME,
      });

      expect(decodeSegment(partsOf(token).payload)).toMatchObject({
        refs: [
          ["refs/heads/main", ["no-force-push"]],
          ["agents/*", []],
          ["*", ["no-push"]],
        ],
        exp: NOW_SECONDS + 600,
      });
    }),
  );

  it.effect("leaves the refs claim off when no policy is given", () =>
    Effect.gen(function* () {
      const key = yield* importCodeStorageSigningKey(ENCODED_KEY);

      const { token } = yield* signCodeStorageToken({
        key,
        operation: "mintGitCredential",
        scopes: ["git:read"],
        repository: "production/org_1/repo_1",
        refPolicies: [],
        lifetime: CODE_STORAGE_GIT_CREDENTIAL_LIFETIME,
      });

      expect(decodeSegment(partsOf(token).payload)).not.toHaveProperty("refs");
    }),
  );
});

describe("gitBasicAuthorization", () => {
  it("builds the HTTP Basic header git sends for the token user", () => {
    const authorization = gitBasicAuthorization(Redacted.make("header.payload.signature"));

    expect(Redacted.value(authorization)).toBe(
      `Basic ${Buffer.from("t:header.payload.signature").toString("base64")}`,
    );
    expect(String(authorization)).not.toContain("signature");
  });
});
