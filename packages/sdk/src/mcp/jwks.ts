import type { ReintersectTokenInvalidError } from "./errors";
import type { VerificationKey } from "./webCrypto";
import { FetchHttpClient, HttpClient, HttpClientResponse } from "@effect/platform";
import { Array, Clock, Duration, Effect, HashMap, Option, Schema, SynchronizedRef } from "effect";
import {
  JWKS_FAILURE_TTL,
  JWKS_REFRESH_MIN_AGE,
  JWKS_TIMEOUT,
  JWKS_TTL,
  REINTERSECT_JWKS_PATH,
} from "./constants";
import { tokenInvalid } from "./errors";
import { importEs256Key } from "./webCrypto";

export interface Keyring {
  readonly find: (
    issuer: string,
    kid: string,
  ) => Effect.Effect<VerificationKey, ReintersectTokenInvalidError>;
}

interface SigningKey {
  readonly kid: string;
  readonly key: VerificationKey;
}

interface IssuerKeys {
  readonly keys: ReadonlyArray<SigningKey>;
  readonly fetchedAt: number;
  readonly checkedAt: number;
}

const JwksSchema = Schema.Struct({ keys: Schema.Array(Schema.Unknown) });

const JwkSchema = Schema.Struct({
  kty: Schema.Literal("EC"),
  crv: Schema.Literal("P-256"),
  kid: Schema.String,
  x: Schema.String,
  y: Schema.String,
});

const unavailable = () => Effect.fail(tokenInvalid("KeysUnavailable"));

const fetchKeys = (issuer: string) =>
  Effect.flatMap(HttpClient.HttpClient, (client) =>
    client.get(`${issuer}${REINTERSECT_JWKS_PATH}`),
  ).pipe(
    Effect.flatMap(HttpClientResponse.filterStatusOk),
    Effect.flatMap(HttpClientResponse.schemaBodyJson(JwksSchema)),
    Effect.catchTags({
      RequestError: unavailable,
      ResponseError: unavailable,
      ParseError: unavailable,
    }),
    Effect.map(({ keys }) =>
      Array.filterMap(keys, (key) => Schema.decodeUnknownOption(JwkSchema)(key)),
    ),
    Effect.flatMap((jwks) =>
      Effect.forEach(jwks, ({ kid, ...jwk }) =>
        Effect.option(Effect.map(importEs256Key(jwk), (key): SigningKey => ({ kid, key }))),
      ),
    ),
    Effect.map(Array.getSomes),
    Effect.timeoutFail({
      duration: JWKS_TIMEOUT,
      onTimeout: () => tokenInvalid("KeysUnavailable"),
    }),
    Effect.provide(FetchHttpClient.layer),
    Effect.withSpan("ReintersectMcp.fetchKeys"),
  );

const withFetch = <A, E>(
  effect: Effect.Effect<A, E>,
  fetch: typeof globalThis.fetch | undefined,
) => (fetch === undefined ? effect : Effect.provideService(effect, FetchHttpClient.Fetch, fetch));

const hasKid = (entry: IssuerKeys, kid: string) => Array.some(entry.keys, (key) => key.kid === kid);

const due = (entry: Option.Option<IssuerKeys>, kid: string, now: number) =>
  Option.match(entry, {
    onNone: () => true,
    onSome: (found) =>
      Array.isEmptyReadonlyArray(found.keys)
        ? now - found.checkedAt >= Duration.toMillis(JWKS_FAILURE_TTL)
        : now - found.checkedAt >= Duration.toMillis(JWKS_REFRESH_MIN_AGE) &&
          (now - found.fetchedAt >= Duration.toMillis(JWKS_TTL) || !hasKid(found, kid)),
  });

const refreshed = (
  previous: Option.Option<IssuerKeys>,
  fetched: Option.Option<ReadonlyArray<SigningKey>>,
  now: number,
) =>
  Option.match(fetched, {
    onNone: (): IssuerKeys =>
      Option.match(previous, {
        onNone: () => ({ keys: [], fetchedAt: now, checkedAt: now }),
        onSome: (old) => ({ ...old, checkedAt: now }),
      }),
    onSome: (keys): IssuerKeys => ({ keys, fetchedAt: now, checkedAt: now }),
  });

export const makeKeyring = (fetch?: typeof globalThis.fetch) =>
  Effect.map(SynchronizedRef.make(HashMap.empty<string, IssuerKeys>()), (ref): Keyring => {
    const refresh = (issuer: string, kid: string) =>
      SynchronizedRef.modifyEffect(ref, (state) =>
        Effect.gen(function* () {
          const now = yield* Clock.currentTimeMillis;
          const previous = HashMap.get(state, issuer);

          if (!due(previous, kid, now)) return [previous, state] as const;

          const fetched = yield* Effect.option(withFetch(fetchKeys(issuer), fetch));
          const next = refreshed(previous, fetched, now);

          return [Option.some(next), HashMap.set(state, issuer, next)] as const;
        }),
      );

    return {
      find: Effect.fn("ReintersectMcp.findKey")(function* (issuer: string, kid: string) {
        const now = yield* Clock.currentTimeMillis;

        const current = HashMap.get(yield* SynchronizedRef.get(ref), issuer);
        const entry = due(current, kid, now) ? yield* refresh(issuer, kid) : current;
        const key = Option.flatMap(entry, (found) =>
          Array.findFirst(found.keys, (candidate) => candidate.kid === kid),
        );

        if (Option.isSome(key)) return key.value.key;

        return yield* tokenInvalid(
          Option.exists(entry, (found) => Array.isNonEmptyReadonlyArray(found.keys))
            ? "UnknownKey"
            : "KeysUnavailable",
        );
      }),
    };
  });
