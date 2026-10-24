import type { ModelProvider } from "@reintersect/database";
import type { RedisError } from "#errors/index";
import { Clock, Duration, Effect, Option, Schema } from "effect";
import {
  UserModelCredentialsProviderError,
  UserModelCredentialsProviderStateNotFoundCause,
  UserModelCredentialsRedisCause,
} from "#errors/index";
import { RedisClientService } from "#services/redis";
import { CredentialOwner } from "#types/modelAuth";

const OauthSessionSchema = Schema.Struct({
  state: Schema.String,
  verifier: Schema.String,
});

const DeviceSessionSchema = Schema.Struct({
  deviceAuthId: Schema.String,
  userCode: Schema.String,
  verificationUrl: Schema.String,
  intervalSeconds: Schema.Number,
  expiresAt: Schema.Number,
});

export type OauthSession = Schema.Schema.Type<typeof OauthSessionSchema>;
export type DeviceSession = Schema.Schema.Type<typeof DeviceSessionSchema>;

export interface SessionKeyOptions {
  readonly provider: ModelProvider;
  readonly userId: string;
  readonly owner: CredentialOwner;
}

const ownerSuffix = CredentialOwner.$match({
  User: () => "",
  Workspace: ({ organizationId }) => `::ws::${organizationId}`,
});

const oauthKey = ({ provider, userId, owner }: SessionKeyOptions) =>
  `reintersect::model::${provider}::setup::{${userId}}${ownerSuffix(owner)}`;

const deviceKey = ({ provider, userId, owner }: SessionKeyOptions) =>
  `reintersect::model::${provider}::device::{${userId}}${ownerSuffix(owner)}`;

const redisFailure = (error: RedisError) =>
  new UserModelCredentialsProviderError({
    cause: new UserModelCredentialsRedisCause({
      originalError: Option.some(error),
    }),
  });

const sessionMissing = () =>
  new UserModelCredentialsProviderError({
    cause: new UserModelCredentialsProviderStateNotFoundCause({
      originalError: Option.none(),
    }),
  });

const readSession = <A, I>(schema: Schema.Schema<A, I>, key: string) =>
  Effect.gen(function* () {
    const redis = yield* RedisClientService;

    const raw = yield* redis.get(key).pipe(Effect.mapError(redisFailure));

    return yield* Option.fromNullable(raw).pipe(
      Effect.flatMap(Schema.decodeUnknown(Schema.parseJson(schema))),
      Effect.mapError(sessionMissing),
    );
  });

export interface PutOauthSessionOptions extends SessionKeyOptions, OauthSession {
  readonly ttl: Duration.Duration;
}

export const putOauthSession = Effect.fn("UserModelCredentials.setupSession.putOauthSession")(
  function* ({ provider, userId, owner, state, verifier, ttl }: PutOauthSessionOptions) {
    const redis = yield* RedisClientService;

    yield* redis
      .set(oauthKey({ provider, userId, owner }), { state, verifier }, { expire: ttl })
      .pipe(Effect.mapError(redisFailure));
  },
);

export const readOauthSession = Effect.fn("UserModelCredentials.setupSession.readOauthSession")(
  function* (options: SessionKeyOptions) {
    return yield* readSession(OauthSessionSchema, oauthKey(options));
  },
);

export interface PutDeviceSessionOptions extends SessionKeyOptions {
  readonly deviceAuthId: string;
  readonly userCode: string;
  readonly verificationUrl: string;
  readonly intervalSeconds: number;
  readonly ttl: Duration.Duration;
}

export const putDeviceSession = Effect.fn("UserModelCredentials.setupSession.putDeviceSession")(
  function* ({ provider, userId, owner, ttl, ...device }: PutDeviceSessionOptions) {
    const redis = yield* RedisClientService;
    const now = yield* Clock.currentTimeMillis;

    const session = { ...device, expiresAt: now + Duration.toMillis(ttl) } satisfies DeviceSession;

    yield* redis
      .set(deviceKey({ provider, userId, owner }), session, { expire: ttl })
      .pipe(Effect.mapError(redisFailure));

    return session;
  },
);

export const readDeviceSession = Effect.fn("UserModelCredentials.setupSession.readDeviceSession")(
  function* (options: SessionKeyOptions) {
    return yield* readSession(DeviceSessionSchema, deviceKey(options));
  },
);

export const clearSessions = Effect.fn("UserModelCredentials.setupSession.clearSessions")(
  function* (options: SessionKeyOptions) {
    const redis = yield* RedisClientService;

    yield* Effect.all([redis.delete(oauthKey(options)), redis.delete(deviceKey(options))], {
      concurrency: 2,
      discard: true,
    }).pipe(Effect.mapError(redisFailure));
  },
);
