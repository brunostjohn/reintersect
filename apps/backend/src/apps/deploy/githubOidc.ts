import type { GithubOidcRejection } from "./errors";
import type { GithubOidcClaims, GithubRsaJwk } from "./schemas";
import { HttpClient, HttpClientResponse } from "@effect/platform";
import { decodeJwtSegment, jwtSegmentsOf } from "@reintersect/effect/services";
import { Array, Cache, Clock, Duration, Effect, Either, Exit, Option, Schema } from "effect";
import {
  GITHUB_OIDC_ALGORITHM,
  GITHUB_OIDC_AUDIENCE,
  GITHUB_OIDC_CLOCK_SKEW,
  GITHUB_OIDC_ISSUER,
  GITHUB_OIDC_JWKS_REFRESH_INTERVAL,
  GITHUB_OIDC_JWKS_RETRY,
  GITHUB_OIDC_JWKS_RETRY_TIMES,
  GITHUB_OIDC_JWKS_TIMEOUT,
  GITHUB_OIDC_JWKS_TTL,
  GITHUB_OIDC_JWKS_URL,
} from "./constants";
import { GithubOidcJwksUnavailableError, GithubOidcTokenRejectedError } from "./errors";
import {
  GithubJwksSchema,
  GithubOidcClaimsSchema,
  GithubOidcHeaderSchema,
  GithubRsaJwkSchema,
} from "./schemas";

interface GithubJwks {
  readonly keys: ReadonlyArray<GithubRsaJwk>;
  readonly fetchedAt: number;
}

interface VerifySignatureOptions {
  readonly jwk: GithubRsaJwk;
  readonly signingInput: string;
  readonly signature: string;
}

const JWKS_CACHE_KEY = "github";
const RSASSA_PKCS1 = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" } as const;

const rejected = (reason: GithubOidcRejection) => new GithubOidcTokenRejectedError({ reason });

const claimsFailure = (claims: GithubOidcClaims, nowMs: number) => {
  const skew = Duration.toMillis(GITHUB_OIDC_CLOCK_SKEW);
  const notBefore = Math.max(claims.iat, claims.nbf ?? 0) * 1000;

  if (claims.iss !== GITHUB_OIDC_ISSUER) return Option.some("IssuerMismatch" as const);
  if (!Array.contains(Array.ensure(claims.aud), GITHUB_OIDC_AUDIENCE))
    return Option.some("AudienceMismatch" as const);
  if (nowMs >= claims.exp * 1000 + skew) return Option.some("Expired" as const);
  if (notBefore > nowMs + skew) return Option.some("NotYetValid" as const);

  return Option.none();
};

const verifySignature = Effect.fn("githubOidc.verifySignature")(function* ({
  jwk,
  signingInput,
  signature,
}: VerifySignatureOptions) {
  const key = yield* Effect.tryPromise({
    try: () =>
      crypto.subtle.importKey(
        "jwk",
        { kty: "RSA", n: jwk.n, e: jwk.e, alg: GITHUB_OIDC_ALGORITHM, ext: true },
        RSASSA_PKCS1,
        false,
        ["verify"],
      ),
    catch: () => rejected("UnknownKey"),
  });

  return yield* Effect.tryPromise({
    try: () =>
      crypto.subtle.verify(
        RSASSA_PKCS1.name,
        key,
        new Uint8Array(Buffer.from(signature, "base64url")),
        new TextEncoder().encode(signingInput),
      ),
    catch: () => rejected("SignatureMismatch"),
  });
});

const fetchJwks = <E>(client: HttpClient.HttpClient.With<E>) =>
  client.get(GITHUB_OIDC_JWKS_URL).pipe(
    Effect.flatMap(HttpClientResponse.schemaBodyJson(GithubJwksSchema)),
    Effect.zip(Clock.currentTimeMillis),
    Effect.map(
      ([jwks, fetchedAt]): GithubJwks => ({
        keys: Array.filterMap(jwks.keys, (key) =>
          Schema.decodeUnknownOption(GithubRsaJwkSchema)(key),
        ),
        fetchedAt,
      }),
    ),
    Effect.tapError((cause) => Effect.logWarning("GitHub OIDC JWKS fetch failed", { cause })),
    Effect.mapError(() => new GithubOidcJwksUnavailableError()),
    Effect.withSpan("githubOidc.fetchJwks"),
  );

export class GithubOidcVerifier extends Effect.Service<GithubOidcVerifier>()(
  "@reintersect/backend/GithubOidcVerifier",
  {
    effect: Effect.gen(function* () {
      const http = yield* HttpClient.HttpClient;

      const client = http.pipe(
        HttpClient.filterStatusOk,
        HttpClient.transformResponse(Effect.timeout(GITHUB_OIDC_JWKS_TIMEOUT)),
        HttpClient.retryTransient({
          schedule: GITHUB_OIDC_JWKS_RETRY,
          times: GITHUB_OIDC_JWKS_RETRY_TIMES,
        }),
      );
      const jwks = yield* Cache.makeWith({
        capacity: 1,
        lookup: (_: typeof JWKS_CACHE_KEY) => fetchJwks(client),
        timeToLive: (exit) => (Exit.isSuccess(exit) ? GITHUB_OIDC_JWKS_TTL : Duration.zero),
      });

      const keyFor = Effect.fn("githubOidc.keyFor")(function* (kid: string) {
        const cached = yield* jwks.get(JWKS_CACHE_KEY);
        const found = Array.findFirst(cached.keys, (key) => key.kid === kid);

        if (Option.isSome(found)) return found.value;

        const nowMs = yield* Clock.currentTimeMillis;

        if (nowMs - cached.fetchedAt < Duration.toMillis(GITHUB_OIDC_JWKS_REFRESH_INTERVAL)) {
          return yield* rejected("UnknownKey");
        }

        yield* jwks.invalidate(JWKS_CACHE_KEY);

        const refreshed = yield* jwks.get(JWKS_CACHE_KEY);

        return yield* Array.findFirst(refreshed.keys, (key) => key.kid === kid).pipe(
          Either.fromOption(() => rejected("UnknownKey")),
        );
      });

      return {
        verify: Effect.fn("githubOidc.verify")(function* (token: string) {
          const segments = yield* jwtSegmentsOf(token).pipe(
            Either.fromOption(() => rejected("Malformed")),
          );
          const header = yield* Schema.decodeUnknownEither(GithubOidcHeaderSchema)(
            decodeJwtSegment(segments.header),
          ).pipe(Either.mapLeft(() => rejected("Malformed")));

          if (header.alg !== GITHUB_OIDC_ALGORITHM) return yield* rejected("UnsupportedAlgorithm");

          const jwk = yield* keyFor(header.kid);
          const verified = yield* verifySignature({
            jwk,
            signingInput: `${segments.header}.${segments.payload}`,
            signature: segments.signature,
          });

          if (!verified) return yield* rejected("SignatureMismatch");

          const claims = yield* Schema.decodeUnknownEither(GithubOidcClaimsSchema)(
            decodeJwtSegment(segments.payload),
          ).pipe(Either.mapLeft(() => rejected("InvalidClaims")));
          const nowMs = yield* Clock.currentTimeMillis;
          const failure = claimsFailure(claims, nowMs);

          if (Option.isSome(failure)) return yield* rejected(failure.value);

          yield* Effect.annotateCurrentSpan({
            "github.repository": claims.repository,
            "github.event_name": claims.event_name,
          });

          return claims;
        }),
      };
    }),
  },
) {}
