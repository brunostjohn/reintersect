import type { CodeStorageRefPolicy, CodeStorageToken, CodeStorageTokenRequest } from "./types";
import { Buffer } from "node:buffer";
import { Array, Clock, Duration, Effect, Option, Redacted } from "effect";
import { ES256_SIGNATURE_ALGORITHM } from "#services/apps/signing/es256";
import { CODE_STORAGE_GIT_USERNAME, CODE_STORAGE_ORG } from "./constants";
import { CodeStorageError, CodeStorageSigningCause } from "./errors";

const TOKEN_HEADER = { alg: "ES256", typ: "JWT" } as const;

const encodeSegment = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

const refsClaim = (refPolicies: ReadonlyArray<CodeStorageRefPolicy> | undefined) =>
  Option.fromNullable(refPolicies).pipe(
    Option.filter(Array.isNonEmptyReadonlyArray),
    Option.match({
      onNone: () => ({}),
      onSome: (policies) => ({
        refs: Array.map(policies, ({ pattern, ops }) => [pattern, ops ?? []] as const),
      }),
    }),
  );

const repositoryClaim = (repository: string | undefined) =>
  Option.fromNullable(repository).pipe(
    Option.match({ onNone: () => ({}), onSome: (repo) => ({ repo }) }),
  );

export const signCodeStorageToken = Effect.fn("codeStorage.signToken")(function* (
  request: CodeStorageTokenRequest,
) {
  const now = yield* Clock.currentTimeMillis;

  const issuedAt = Math.floor(now / 1000);
  const expiresAt = issuedAt + Duration.toSeconds(request.lifetime);
  const claims = {
    iss: CODE_STORAGE_ORG,
    sub: `reintersect.${request.operation}`,
    ...repositoryClaim(request.repository),
    scopes: request.scopes,
    ...refsClaim(request.refPolicies),
    iat: issuedAt,
    exp: expiresAt,
  };
  const signingInput = `${encodeSegment(TOKEN_HEADER)}.${encodeSegment(claims)}`;

  const signature = yield* Effect.tryPromise({
    try: () =>
      crypto.subtle.sign(
        ES256_SIGNATURE_ALGORITHM,
        request.key,
        new TextEncoder().encode(signingInput),
      ),
    catch: () =>
      new CodeStorageError({
        operation: request.operation,
        repository: request.repository,
        message: "The code.storage token could not be signed",
        cause: new CodeStorageSigningCause(),
      }),
  });

  return {
    token: Redacted.make(`${signingInput}.${Buffer.from(signature).toString("base64url")}`),
    expiresAt: new Date(expiresAt * 1000),
  } satisfies CodeStorageToken;
});

export const gitBasicAuthorization = (token: Redacted.Redacted<string>) =>
  Redacted.make(
    `Basic ${Buffer.from(`${CODE_STORAGE_GIT_USERNAME}:${Redacted.value(token)}`).toString("base64")}`,
  );
