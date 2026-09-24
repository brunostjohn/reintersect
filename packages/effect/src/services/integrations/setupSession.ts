import type { SetupSession } from "#schema/integrations";
import type { MemberIntegrationProvider } from "#types/integrations";
import { Duration, Effect, Option, Schema } from "effect";
import { SetupSessionSchema } from "#schema/integrations";
import { redisFailure, sessionMissing } from "#services/integrations/failures";
import { RedisClientService } from "#services/redis";

const SETUP_SESSION_TTL = Duration.minutes(10);

export type { SetupSession } from "#schema/integrations";

export interface SessionKeyOptions {
  readonly provider: MemberIntegrationProvider;
  readonly memberId: string;
}

const setupKey = ({ provider, memberId }: SessionKeyOptions) =>
  `reintersect::integration::${provider}::setup::{${memberId}}`;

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
