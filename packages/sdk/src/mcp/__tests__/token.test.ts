import type { ReintersectTokenInvalidError } from "#mcp/errors";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Encoding, Exit, TestClock } from "effect";
import { JWKS_FAILURE_TTL, JWKS_REFRESH_MIN_AGE } from "#mcp/constants";
import { makeKeyring } from "#mcp/jwks";
import { verifyCallToken } from "#mcp/token";
import { callClaims, ISSUER, jwksFetch, makeSigner } from "./tokens";

const AUDIENCE = "https://launchpad.example.com/mcp";
const NOW_SECONDS = 1_790_000_000;

const atNow = TestClock.setTime(NOW_SECONDS * 1000);

const claimsAt = (overrides: Record<string, unknown> = {}) =>
  callClaims(AUDIENCE, { iat: NOW_SECONDS, exp: NOW_SECONDS + 300, ...overrides });

const reasonOf = <A>(exit: Exit.Exit<A, ReintersectTokenInvalidError>) =>
  Exit.match(exit, {
    onFailure: (cause) => (cause._tag === "Fail" ? cause.error.reason : "defect"),
    onSuccess: () => "accepted",
  });

const setup = Effect.gen(function* () {
  const signer = yield* Effect.promise(() => makeSigner("key_1"));
  const keyring = yield* makeKeyring(jwksFetch(() => signer.jwks, []));
  const verify = (token: string) =>
    Effect.exit(verifyCallToken({ token, audience: AUDIENCE, issuer: ISSUER, keyring }));
  const sign = (claims: Record<string, unknown>, header?: Record<string, unknown>) =>
    Effect.promise(() => signer.sign(claims, header));

  yield* atNow;
  return { verify, sign };
});

describe("verifyCallToken", () => {
  it.effect("names the exact reason a token is refused", () =>
    Effect.gen(function* () {
      const { verify, sign } = yield* setup;
      const valid = yield* sign(claimsAt());
      const [header, payload, signature] = valid.split(".");
      const forged = Encoding.encodeBase64Url(
        JSON.stringify({ ...claimsAt(), sub: "member_admin" }),
      );

      expect(reasonOf(yield* verify(valid))).toBe("accepted");
      expect(reasonOf(yield* verify(`${header}.${forged}.${signature}`))).toBe("SignatureMismatch");
      expect(reasonOf(yield* verify(`${header}.${payload}.${signature?.slice(0, 20)}`))).toBe(
        "SignatureMismatch",
      );
      expect(reasonOf(yield* verify(yield* sign(claimsAt(), { kid: "key_9" })))).toBe("UnknownKey");
      expect(reasonOf(yield* verify(yield* sign(claimsAt(), { alg: "HS256" })))).toBe(
        "UnsupportedAlgorithm",
      );
      expect(reasonOf(yield* verify(yield* sign(claimsAt(), { typ: "rei-install+jwt" })))).toBe(
        "WrongType",
      );
      expect(reasonOf(yield* verify(yield* sign(claimsAt({ aud: "https://x.example/mcp" }))))).toBe(
        "AudienceMismatch",
      );
      expect(reasonOf(yield* verify(yield* sign(claimsAt({ iss: "https://evil.example" }))))).toBe(
        "IssuerMismatch",
      );
      expect(reasonOf(yield* verify(yield* sign(claimsAt({ exp: NOW_SECONDS + 3600 }))))).toBe(
        "InvalidClaims",
      );
      expect(reasonOf(yield* verify("a.b"))).toBe("Malformed");
    }),
  );

  it.effect("binds a token to the app when the verifier knows the app's id", () =>
    Effect.gen(function* () {
      const signer = yield* Effect.promise(() => makeSigner("key_1"));
      const keyring = yield* makeKeyring(jwksFetch(() => signer.jwks, []));
      const verifyFor = (appId: string, signed: string) =>
        Effect.exit(
          verifyCallToken({ token: signed, audience: AUDIENCE, issuer: ISSUER, keyring, appId }),
        );

      yield* atNow;
      const token = yield* Effect.promise(() => signer.sign(claimsAt()));

      expect(reasonOf(yield* verifyFor("app_1", token))).toBe("accepted");
      expect(reasonOf(yield* verifyFor("app_other", token))).toBe("AppMismatch");
    }),
  );

  it.effect("allows thirty seconds of clock skew at both ends of the lifetime", () =>
    Effect.gen(function* () {
      const { verify, sign } = yield* setup;
      const early = yield* sign(claimsAt({ iat: NOW_SECONDS + 20, exp: NOW_SECONDS + 300 }));
      const tooEarly = yield* sign(claimsAt({ iat: NOW_SECONDS + 60, exp: NOW_SECONDS + 300 }));
      const late = yield* sign(claimsAt({ iat: NOW_SECONDS - 300, exp: NOW_SECONDS - 20 }));
      const expired = yield* sign(claimsAt({ iat: NOW_SECONDS - 300, exp: NOW_SECONDS - 40 }));

      expect(reasonOf(yield* verify(early))).toBe("accepted");
      expect(reasonOf(yield* verify(tooEarly))).toBe("NotYetValid");
      expect(reasonOf(yield* verify(late))).toBe("accepted");
      expect(reasonOf(yield* verify(expired))).toBe("Expired");
    }),
  );
});

describe("Reintersect keyring", () => {
  it.effect("keeps working keys when a refresh fails and throttles failed fetches", () =>
    Effect.gen(function* () {
      const signer = yield* Effect.promise(() => makeSigner("key_1"));
      const calls: Array<string> = [];
      const outage = { value: false };
      const keyring = yield* makeKeyring((input) => {
        calls.push(String(input));
        return outage.value
          ? Promise.resolve(new Response("down", { status: 503 }))
          : Promise.resolve(Response.json(signer.jwks));
      });

      yield* keyring.find(ISSUER, "key_1");
      outage.value = true;
      yield* TestClock.adjust(JWKS_REFRESH_MIN_AGE);

      expect(reasonOf(yield* Effect.exit(keyring.find(ISSUER, "key_2")))).toBe("UnknownKey");
      expect(reasonOf(yield* Effect.exit(keyring.find(ISSUER, "key_1")))).toBe("accepted");
      expect(reasonOf(yield* Effect.exit(keyring.find(ISSUER, "key_3")))).toBe("UnknownKey");
      expect(calls).toHaveLength(2);
    }),
  );

  it.effect("reports unavailable keys until the failure window passes", () =>
    Effect.gen(function* () {
      const signer = yield* Effect.promise(() => makeSigner("key_1"));
      const calls: Array<string> = [];
      const outage = { value: true };
      const keyring = yield* makeKeyring((input) => {
        calls.push(String(input));
        return outage.value
          ? Promise.resolve(new Response("down", { status: 503 }))
          : Promise.resolve(Response.json({ keys: [{ kid: "broken" }, ...signer.jwks.keys] }));
      });

      expect(reasonOf(yield* Effect.exit(keyring.find(ISSUER, "key_1")))).toBe("KeysUnavailable");
      expect(reasonOf(yield* Effect.exit(keyring.find(ISSUER, "key_1")))).toBe("KeysUnavailable");
      outage.value = false;
      yield* TestClock.adjust(JWKS_FAILURE_TTL);

      expect(reasonOf(yield* Effect.exit(keyring.find(ISSUER, "key_1")))).toBe("accepted");
      expect(calls).toHaveLength(2);
    }),
  );
});
