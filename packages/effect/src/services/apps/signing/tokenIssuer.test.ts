import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Option, TestClock } from "effect";
import { AppTokenIssuer } from "#services/apps/signing/tokenIssuer";
import { backendUrl } from "#utils/appUrl";

interface TestKey {
  readonly json: string;
  readonly d: string;
}

const ES256 = { name: "ECDSA", namedCurve: "P-256" } as const;
const NOW_MS = Date.parse("2026-10-04T12:00:00.000Z");
const AUDIENCE = "https://deploys.example.com/mcp";

const SUBJECT = {
  installId: "install_1",
  appId: "app_1",
  workspaceId: "workspace_1",
  scopes: ["blocks:write", "notifications:write"],
};

const generateKey = async (kid: string): Promise<TestKey> => {
  const pair = await crypto.subtle.generateKey(ES256, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const d = jwk.d ?? "";

  return {
    d,
    json: JSON.stringify({
      kty: "EC",
      crv: "P-256",
      alg: "ES256",
      use: "sig",
      kid,
      x: jwk.x,
      y: jwk.y,
      d,
    }),
  };
};

const PRIMARY = await generateKey("key-2026-10");
const ROTATED = await generateKey("key-2026-11");
const SAME_KID = await generateKey("key-2026-10");

const withKey = <A, E, R>(effect: Effect.Effect<A, E, R>, key: string = PRIMARY.json) =>
  effect.pipe(
    Effect.provide(AppTokenIssuer.Default),
    Effect.withConfigProvider(
      ConfigProvider.fromMap(new Map([["REINTERSECT_APP_JWT_PRIVATE_KEY", key]])),
    ),
  );

const issueInstall = withKey(
  Effect.flatMap(AppTokenIssuer, (issuer) => issuer.issueInstallToken(SUBJECT)),
);

const segmentsOf = (token: string) => token.replace(/^rei[a-z]+_/, "").split(".");

const decoded = (segment: string) => JSON.parse(Buffer.from(segment, "base64url").toString("utf8"));

const encoded = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

describe("AppTokenIssuer", () => {
  it.effect("publishes only the public half of the signing key", () =>
    withKey(
      Effect.gen(function* () {
        const issuer = yield* AppTokenIssuer;

        const [jwk] = issuer.publicJwks.keys;

        expect(issuer.publicJwks.keys).toHaveLength(1);
        expect(jwk).toMatchObject({ kty: "EC", crv: "P-256", alg: "ES256", use: "sig" });
        expect(jwk.kid).toBe("key-2026-10");
        expect(jwk).not.toHaveProperty("d");
        expect(JSON.stringify(issuer.publicJwks)).not.toContain(PRIMARY.d);
      }),
    ),
  );

  it.effect("issues one hour install tokens that verify into the install subject", () =>
    withKey(
      Effect.gen(function* () {
        const issuer = yield* AppTokenIssuer;

        yield* TestClock.setTime(NOW_MS);

        const issued = yield* issuer.issueInstallToken(SUBJECT);
        const verified = yield* issuer.verifyInstallToken(issued.token);
        const [header, payload] = segmentsOf(issued.token);

        yield* TestClock.adjust("59 minutes");

        const stillValid = yield* issuer.verifyInstallToken(issued.token);

        yield* TestClock.adjust("1 minute");

        const expired = yield* issuer.verifyInstallToken(issued.token).pipe(Effect.flip);

        expect(issued.token.startsWith("reiapp_")).toBe(true);
        expect(issued.expiresAt.getTime()).toBe(NOW_MS + 60 * 60 * 1000);
        expect(decoded(header)).toEqual({
          alg: "ES256",
          typ: "rei-install+jwt",
          kid: "key-2026-10",
        });
        expect(decoded(payload)).toMatchObject({
          iss: backendUrl,
          aud: backendUrl,
          rei_install: "install_1",
          rei_app: "app_1",
          rei_workspace: "workspace_1",
          scope: "blocks:write notifications:write",
        });
        expect(verified).toMatchObject({ ...SUBJECT, expiresAt: issued.expiresAt });
        expect(verified.tokenId).toBe(decoded(payload).jti);
        expect(stillValid.installId).toBe("install_1");
        expect(expired).toMatchObject({ kind: "install", reason: "Expired" });
      }),
    ),
  );

  it.effect("scopes fifteen minute interaction tokens to one block invocation", () =>
    withKey(
      Effect.gen(function* () {
        const issuer = yield* AppTokenIssuer;

        yield* TestClock.setTime(NOW_MS);

        const issued = yield* issuer.issueInteractionToken({
          ...SUBJECT,
          blockId: "block_1",
          invocationId: "invocation_1",
        });
        const verified = yield* issuer.verifyInteractionToken(issued.token);

        yield* TestClock.adjust("15 minutes");

        const expired = yield* issuer.verifyInteractionToken(issued.token).pipe(Effect.flip);

        expect(issued.token.startsWith("reiint_")).toBe(true);
        expect(issued.expiresAt.getTime()).toBe(NOW_MS + 15 * 60 * 1000);
        expect(verified).toMatchObject({
          ...SUBJECT,
          blockId: "block_1",
          invocationId: "invocation_1",
        });
        expect(expired.reason).toBe("Expired");
      }),
    ),
  );

  it.effect("binds five minute call tokens to the exact audience and agent actor", () =>
    withKey(
      Effect.gen(function* () {
        const issuer = yield* AppTokenIssuer;

        yield* TestClock.setTime(NOW_MS);

        const issued = yield* issuer.issueCallToken({
          ...SUBJECT,
          audience: AUDIENCE,
          memberId: "member_1",
          agentConversationId: "conversation_1",
        });
        const verified = yield* issuer.verifyCallToken({ token: issued.token, audience: AUDIENCE });
        const otherAudience = yield* issuer
          .verifyCallToken({ token: issued.token, audience: `${AUDIENCE}/other` })
          .pipe(Effect.flip);
        const [header, payload] = segmentsOf(issued.token);

        expect(issued.expiresAt.getTime()).toBe(NOW_MS + 5 * 60 * 1000);
        expect(decoded(header).typ).toBe("rei-call+jwt");
        expect(decoded(payload)).toMatchObject({
          iss: backendUrl,
          aud: AUDIENCE,
          sub: "member_1",
          act: { sub: "agent:conversation_1" },
        });
        expect(verified).toMatchObject({ ...SUBJECT, memberId: "member_1" });
        expect(verified.agentConversationId).toEqual(Option.some("conversation_1"));
        expect(otherAudience).toMatchObject({ kind: "call", reason: "AudienceMismatch" });
      }),
    ),
  );

  it.effect("refuses to accept one token kind as another", () =>
    withKey(
      Effect.gen(function* () {
        const issuer = yield* AppTokenIssuer;

        yield* TestClock.setTime(NOW_MS);

        const call = yield* issuer.issueCallToken({
          ...SUBJECT,
          audience: backendUrl,
          memberId: "member_1",
        });
        const install = yield* issuer.issueInstallToken(SUBJECT);
        const callAsInstall = yield* issuer
          .verifyInstallToken(`reiapp_${call.token}`)
          .pipe(Effect.flip);
        const installAsInteraction = yield* issuer
          .verifyInteractionToken(install.token.replace("reiapp_", "reiint_"))
          .pipe(Effect.flip);
        const unprefixed = yield* issuer
          .verifyInstallToken(install.token.replace("reiapp_", ""))
          .pipe(Effect.flip);

        expect(callAsInstall).toMatchObject({ kind: "install", reason: "WrongType" });
        expect(installAsInteraction).toMatchObject({ kind: "interaction", reason: "WrongType" });
        expect(unprefixed.reason).toBe("Malformed");
      }),
    ),
  );

  it.effect("rejects tampered payloads, signatures, algorithms and future tokens", () =>
    withKey(
      Effect.gen(function* () {
        const issuer = yield* AppTokenIssuer;

        yield* TestClock.setTime(NOW_MS);

        const { token } = yield* issuer.issueInstallToken(SUBJECT);
        const [header, payload, signature] = segmentsOf(token);
        const reasonFor = (segments: ReadonlyArray<string>) =>
          issuer.verifyInstallToken(`reiapp_${segments.join(".")}`).pipe(
            Effect.flip,
            Effect.map((error) => error.reason),
          );
        const forgedPayload = encoded({ ...decoded(payload), rei_install: "install_2" });
        const flippedSignature = `${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`;
        const noneHeader = encoded({ ...decoded(header), alg: "none" });

        expect(yield* reasonFor([header, forgedPayload, signature])).toBe("SignatureMismatch");
        expect(yield* reasonFor([header, payload, flippedSignature])).toBe("SignatureMismatch");
        expect(yield* reasonFor([header, payload, signature.slice(0, 20)])).toBe(
          "SignatureMismatch",
        );
        expect(yield* reasonFor([noneHeader, payload, signature])).toBe("UnsupportedAlgorithm");
        expect(yield* reasonFor([header, payload])).toBe("Malformed");
        expect(yield* reasonFor([header, payload, `${signature}=`])).toBe("Malformed");

        yield* TestClock.setTime(NOW_MS - 60_000);

        expect(yield* reasonFor([header, payload, signature])).toBe("NotYetValid");
      }),
    ),
  );

  it.effect("rejects tokens signed by a rotated-away or substituted key", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW_MS);

      const { token } = yield* issueInstall;
      const verifyWith = (key: TestKey) =>
        withKey(
          Effect.flatMap(AppTokenIssuer, (issuer) => issuer.verifyInstallToken(token)),
          key.json,
        ).pipe(Effect.flip);

      const afterRotation = yield* verifyWith(ROTATED);
      const substituted = yield* verifyWith(SAME_KID);

      expect(afterRotation.reason).toBe("UnknownKey");
      expect(substituted.reason).toBe("SignatureMismatch");
    }),
  );

  it.effect("reports missing and malformed signing keys without echoing key material", () =>
    Effect.gen(function* () {
      const parsed = JSON.parse(PRIMARY.json);
      const failureFor = (key: string) =>
        Effect.asVoid(AppTokenIssuer).pipe(
          Effect.provide(AppTokenIssuer.Default),
          Effect.withConfigProvider(
            ConfigProvider.fromMap(new Map([["REINTERSECT_APP_JWT_PRIVATE_KEY", key]])),
          ),
          Effect.flip,
        );

      const missing = yield* Effect.asVoid(AppTokenIssuer).pipe(
        Effect.provide(AppTokenIssuer.Default),
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
        Effect.flip,
      );
      const malformed = yield* Effect.all([
        failureFor("not json"),
        failureFor(JSON.stringify({ ...parsed, crv: "P-384" })),
        failureFor(JSON.stringify({ ...parsed, kid: undefined })),
        failureFor(JSON.stringify({ ...parsed, d: SAME_KID.d })),
        failureFor(JSON.stringify({ ...parsed, x: "AAAA" })),
      ]);

      expect(missing).toMatchObject({
        variable: "REINTERSECT_APP_JWT_PRIVATE_KEY",
        reason: "Missing",
      });

      for (const failure of malformed) {
        expect(failure).toMatchObject({
          _tag: "AppSigningConfigurationError",
          variable: "REINTERSECT_APP_JWT_PRIVATE_KEY",
          reason: "Malformed",
        });
        expect(JSON.stringify(failure)).not.toContain(PRIMARY.d);
        expect(String(failure)).not.toContain(PRIMARY.d);
      }
    }),
  );
});
