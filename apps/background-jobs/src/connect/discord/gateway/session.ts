import type {
  DiscordGatewaySession,
  DiscordGatewaySessionStore,
} from "@reintersect/effect/services";
import { RedisError, RedisGenericCause } from "@reintersect/effect/errors";
import {
  DiscordConnect,
  DiscordGatewaySessionSchema,
  RedisClientService,
} from "@reintersect/effect/services";
import { DateTime, Duration, Effect, Option, Schema } from "effect";

export const CONNECT_DISCORD_SESSION_KEY = "reintersect::connect-discord::session";

export const DISCORD_IDENTIFY_WARNING_THRESHOLD = 800;

const IDENTIFIES_KEY_PREFIX = "reintersect::connect-discord::identifies::";

const IDENTIFIES_KEY_TTL = Duration.days(2);

const StoredSession = Schema.parseJson(DiscordGatewaySessionSchema);

export const discordIdentifiesKey = (day: string) => `${IDENTIFIES_KEY_PREFIX}${day}`;

export const discordGatewaySessionStore = Effect.gen(function* () {
  const redis = yield* RedisClientService;

  return {
    load: redis.get(CONNECT_DISCORD_SESSION_KEY).pipe(
      Effect.flatMap((stored) =>
        Effect.transposeMapOption(Option.fromNullable(stored), Schema.decodeUnknown(StoredSession)),
      ),
      Effect.catchAll((error) =>
        Effect.logWarning("Could not load the Discord gateway session", { error }).pipe(
          Effect.as(Option.none<DiscordGatewaySession>()),
        ),
      ),
      Effect.withSpan("connect.discord.gateway.session.load"),
    ),
    save: Effect.fn("connect.discord.gateway.session.save")(
      function* (session: Option.Option<DiscordGatewaySession>) {
        const encoded = yield* Effect.transposeMapOption(session, Schema.encode(StoredSession));

        yield* Option.match(encoded, {
          onNone: () => Effect.asVoid(redis.delete(CONNECT_DISCORD_SESSION_KEY)),
          onSome: (stored) => Effect.asVoid(redis.set(CONNECT_DISCORD_SESSION_KEY, stored)),
        });
      },
      (effect) =>
        Effect.catchAll(effect, (error) =>
          Effect.logWarning("Could not save the Discord gateway session", { error }),
        ),
    ),
  } satisfies DiscordGatewaySessionStore;
});

const countToday = Effect.gen(function* () {
  const redis = yield* RedisClientService;

  const day = DateTime.formatIsoDateUtc(yield* DateTime.now);
  const key = discordIdentifiesKey(day);
  const seconds = Duration.toSeconds(IDENTIFIES_KEY_TTL);
  const connection = redis.getConnection;

  return yield* Effect.tryPromise({
    try: async () => {
      const identifies = await connection.incr(key);

      await connection.expire(key, seconds);

      return identifies;
    },
    catch: (error) =>
      new RedisError({
        cause: new RedisGenericCause({ message: "Redis operation failed", originalError: error }),
      }),
  });
});

export const recordDiscordIdentify = Effect.gen(function* () {
  const discord = yield* DiscordConnect;

  const identifies = yield* countToday;
  const { sessionStartLimit } = yield* discord.gatewayBot;
  const spent = Math.max(identifies, sessionStartLimit.total - sessionStartLimit.remaining);

  yield* Effect.annotateCurrentSpan({
    "discord.identifies": identifies,
    "discord.session_starts_remaining": sessionStartLimit.remaining,
  });
  yield* Effect.logWarning("Discord gateway identifies are close to the daily limit", {
    identifies,
    remaining: sessionStartLimit.remaining,
    total: sessionStartLimit.total,
  }).pipe(Effect.when(() => spent >= DISCORD_IDENTIFY_WARNING_THRESHOLD));

  return identifies;
}).pipe(
  Effect.catchAll((error) =>
    Effect.logWarning("Could not record a Discord gateway identify", { error }).pipe(Effect.as(0)),
  ),
  Effect.withSpan("connect.discord.gateway.identify"),
);
