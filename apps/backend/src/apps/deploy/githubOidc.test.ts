import { describe, expect, it } from "@effect/vitest";
import { Cause, Effect, Exit, Option, TestClock } from "effect";
import { GITHUB_OIDC_AUDIENCE } from "./constants";
import { GithubOidcVerifier } from "./githubOidc";
import {
  githubClaims,
  githubJwk,
  githubOidcTestLayer,
  jwksResponse,
  signGithubOidcToken,
  strangerKeys,
} from "./testFixtures";

const sign = (overrides: Readonly<Record<string, unknown>> = {}, nowSeconds = 0) =>
  Effect.promise(() => signGithubOidcToken({ claims: githubClaims(overrides, nowSeconds) }));

const rejectionOf = <A, E>(exit: Exit.Exit<A, E>) =>
  Exit.isFailure(exit) ? Option.getOrUndefined(Cause.failureOption(exit.cause)) : undefined;

const verify = (token: string) =>
  Effect.flatMap(GithubOidcVerifier, (verifier) => Effect.exit(verifier.verify(token)));

describe("GithubOidcVerifier", () => {
  it.effect("accepts a GitHub Actions token for our audience and returns its claims", () =>
    Effect.gen(function* () {
      const token = yield* sign({ environment: "production" });

      const claims = yield* Effect.flatMap(GithubOidcVerifier, (verifier) =>
        verifier.verify(token),
      );

      expect(claims).toMatchObject({
        aud: GITHUB_OIDC_AUDIENCE,
        repository: "acme/deploys",
        repository_id: "424242",
        ref: "refs/heads/main",
        environment: "production",
      });
    }).pipe(Effect.provide(githubOidcTestLayer())),
  );

  it.effect("rejects other audiences, other issuers and broken signatures", () =>
    Effect.gen(function* () {
      const wrongAudience = yield* verify(yield* sign({ aud: "https://github.com/acme" }));
      const wrongIssuer = yield* verify(yield* sign({ iss: "https://issuer.example.com" }));
      const forged = yield* verify(
        yield* Effect.promise(() =>
          signGithubOidcToken({ claims: githubClaims({}, 0), key: strangerKeys.privateKey }),
        ),
      );
      const unknownKey = yield* verify(
        yield* Effect.promise(() =>
          signGithubOidcToken({ claims: githubClaims({}, 0), kid: "rotated-away" }),
        ),
      );
      const symmetric = yield* verify(
        yield* Effect.promise(() =>
          signGithubOidcToken({ claims: githubClaims({}, 0), alg: "HS256" }),
        ),
      );
      const malformed = yield* verify("not-a-token");

      expect(rejectionOf(wrongAudience)).toMatchObject({ reason: "AudienceMismatch" });
      expect(rejectionOf(wrongIssuer)).toMatchObject({ reason: "IssuerMismatch" });
      expect(rejectionOf(forged)).toMatchObject({ reason: "SignatureMismatch" });
      expect(rejectionOf(unknownKey)).toMatchObject({ reason: "UnknownKey" });
      expect(rejectionOf(symmetric)).toMatchObject({ reason: "UnsupportedAlgorithm" });
      expect(rejectionOf(malformed)).toMatchObject({ reason: "Malformed" });
    }).pipe(Effect.provide(githubOidcTestLayer())),
  );

  it.effect("enforces exp, nbf and iat with a one minute skew", () =>
    Effect.gen(function* () {
      const token = yield* sign();
      const early = yield* sign({ iat: 120, nbf: 120, exp: 420 });

      const notYet = yield* verify(early);

      yield* TestClock.adjust("350 seconds");

      const withinSkew = yield* verify(token);

      yield* TestClock.adjust("15 seconds");

      const expired = yield* verify(token);

      expect(rejectionOf(notYet)).toMatchObject({ reason: "NotYetValid" });
      expect(Exit.isSuccess(withinSkew)).toBe(true);
      expect(rejectionOf(expired)).toMatchObject({ reason: "Expired" });
    }).pipe(Effect.provide(githubOidcTestLayer())),
  );

  it.effect("caches the JWKS and refetches it at most once a minute for an unknown key", () => {
    const requests: Array<string> = [];
    const rotated = { ...githubJwk, kid: "next-key" };

    return Effect.gen(function* () {
      const current = yield* sign();
      const next = yield* Effect.promise(() =>
        signGithubOidcToken({ claims: githubClaims({ exp: 3600 }, 0), kid: "next-key" }),
      );

      yield* verify(current);
      yield* verify(current);

      const throttled = yield* verify(next);

      yield* TestClock.adjust("2 minutes");

      const refreshed = yield* verify(next);

      expect(requests).toEqual([
        "https://token.actions.githubusercontent.com/.well-known/jwks",
        "https://token.actions.githubusercontent.com/.well-known/jwks",
      ]);
      expect(rejectionOf(throttled)).toMatchObject({ reason: "UnknownKey" });
      expect(Exit.isSuccess(refreshed)).toBe(true);
    }).pipe(
      Effect.provide(
        githubOidcTestLayer(requests, (attempt) =>
          jwksResponse(attempt === 1 ? [githubJwk] : [githubJwk, rotated]),
        ),
      ),
    );
  });

  it.live("retries a transient JWKS failure and does not cache it", () => {
    const requests: Array<string> = [];

    return Effect.gen(function* () {
      const token = yield* sign({}, Math.floor(Date.now() / 1000));

      const verified = yield* verify(token);

      expect(Exit.isSuccess(verified)).toBe(true);
      expect(requests).toHaveLength(2);
    }).pipe(
      Effect.provide(
        githubOidcTestLayer(requests, (attempt) =>
          attempt === 1 ? jwksResponse([], 503) : jwksResponse([githubJwk]),
        ),
      ),
    );
  });

  it.live("reports an unavailable JWKS after bounded retries", () => {
    const requests: Array<string> = [];

    return Effect.gen(function* () {
      const token = yield* sign({}, Math.floor(Date.now() / 1000));

      const unavailable = yield* verify(token);

      expect(rejectionOf(unavailable)).toMatchObject({ _tag: "GithubOidcJwksUnavailableError" });
      expect(requests).toHaveLength(3);
    }).pipe(Effect.provide(githubOidcTestLayer(requests, () => jwksResponse([], 502))));
  });
});
