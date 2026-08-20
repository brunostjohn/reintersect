import type { IntegrationProvider } from "@reintersect/database";
import type { RedisError } from "#errors/index";
import { Duration, Effect, Option, Schema } from "effect";
import {
  IntegrationProviderError,
  IntegrationRedisCause,
  IntegrationSetupStateNotFoundCause,
} from "#errors/index";
import { RedisClientService } from "#services/redis";

export const SETUP_SESSION_TTL = Duration.minutes(10);

const SetupSessionSchema = Schema.Struct({
  state: Schema.String,
  verifier: Schema.String,
  returnTo: Schema.NullOr(Schema.String),
});

export type SetupSession = Schema.Schema.Type<typeof SetupSessionSchema>;

export interface SessionKeyOptions {
  readonly provider: IntegrationProvider;
  readonly memberId: string;
}

const setupKey = ({ provider, memberId }: SessionKeyOptions) =>
  `reintersect::integration::${provider}::setup::{${memberId}}`;

const redisFailure = (error: RedisError) =>
  new IntegrationProviderError({
    cause: new IntegrationRedisCause({ originalError: Option.some(error) }),
  });

const sessionMissing = () =>
  new IntegrationProviderError({
    cause: new IntegrationSetupStateNotFoundCause({ originalError: Option.none() }),
  });

export interface PutSetupSessionOptions extends SessionKeyOptions, SetupSession {}

export const putSetupSession = Effect.fn("integrations.setupSession.put")(function* ({
  provider,
  memberId,
  state,
  verifier,
  returnTo,
}: PutSetupSessionOptions) {
  const redis = yield* RedisClientService;

  yield* redis
    .set(
      setupKey({ provider, memberId }),
      { state, verifier, returnTo },
      { expire: SETUP_SESSION_TTL },
    )
    .pipe(Effect.mapError(redisFailure));
});

export const readSetupSession = Effect.fn("integrations.setupSession.read")(function* (
  options: SessionKeyOptions,
) {
  const redis = yield* RedisClientService;

  const raw = yield* redis.get(setupKey(options)).pipe(Effect.mapError(redisFailure));

  return yield* Option.fromNullable(raw).pipe(
    Effect.flatMap(Schema.decodeUnknown(Schema.parseJson(SetupSessionSchema))),
    Effect.mapError(sessionMissing),
  );
});

export const clearSetupSession = Effect.fn("integrations.setupSession.clear")(function* (
  options: SessionKeyOptions,
) {
  const redis = yield* RedisClientService;

  yield* redis.delete(setupKey(options)).pipe(Effect.mapError(redisFailure));
});
