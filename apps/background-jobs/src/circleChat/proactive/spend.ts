import { Clock, Config, Duration, Effect, Option } from "effect";
import { utcDay } from "#circleChat/periodicJobs";
import { tryRedis } from "#lib/notifications/redis";

export const UNPRICED_PROACTIVE_CALL_USD = 0.01;

export const PROACTIVE_COUNTER_TTL = Duration.days(2);

export const proactiveDailyUsdCap = Config.number("STRUCTURING_PROACTIVE_DAILY_USD_CAP").pipe(
  Config.withDefault(5),
  Effect.orDie,
);

export const ambientJevDailyCallsCap = Config.integer("AMBIENT_JEV_DAILY_CALLS_CAP").pipe(
  Config.withDefault(2000),
  Effect.orDie,
);

export const circleAgentProactiveEnabled = Config.boolean("CIRCLE_AGENT_PROACTIVE").pipe(
  Config.withDefault(true),
  Effect.orDie,
);

export const proactiveSpendKey = (organizationId: string, day: string) =>
  `circle-chat:proactive-spend:${organizationId}:${day}`;

export const ambientJevKey = (organizationId: string, day: string) =>
  `circle-chat:ambient-jev:${organizationId}:${day}`;

const today = Effect.map(Clock.currentTimeMillis, utcDay);

const counterSeconds = Math.ceil(Duration.toSeconds(PROACTIVE_COUNTER_TTL));

interface CounterCap {
  readonly key: string;
  readonly cap: number;
}

const belowCap = ({ key, cap }: CounterCap) =>
  tryRedis((redis) => redis.get(key)).pipe(
    Effect.map((stored) =>
      Option.getOrElse(Option.map(Option.fromNullable(stored), Number), () => 0),
    ),
    Effect.map((count) => count < cap),
    Effect.catchTag("RedisError", (error) =>
      Effect.logWarning("Proactive counter unreadable, failing closed", { key, cause: error }).pipe(
        Effect.as(false),
      ),
    ),
  );

export const spendAllowed = Effect.fn("circleChat.proactive.spendAllowed")(function* (
  organizationId: string,
) {
  const cap = yield* proactiveDailyUsdCap;
  const day = yield* today;

  return yield* belowCap({ key: proactiveSpendKey(organizationId, day), cap });
});

export const jevCallAllowed = Effect.fn("circleChat.proactive.jevCallAllowed")(function* (
  organizationId: string,
) {
  const cap = yield* ambientJevDailyCallsCap;
  const day = yield* today;

  return yield* belowCap({ key: ambientJevKey(organizationId, day), cap });
});

export const recordSpend = Effect.fn("circleChat.proactive.recordSpend")(function* (
  organizationId: string,
  usd: Option.Option<number>,
) {
  const day = yield* today;

  const key = proactiveSpendKey(organizationId, day);
  const amount = Option.getOrElse(usd, () => UNPRICED_PROACTIVE_CALL_USD);

  yield* tryRedis((redis) =>
    redis.multi().incrbyfloat(key, amount).expire(key, counterSeconds).exec(),
  ).pipe(
    Effect.catchTag("RedisError", (error) =>
      Effect.logWarning("Proactive spend not recorded", { key, cause: error }),
    ),
  );
});

export const recordJevCall = Effect.fn("circleChat.proactive.recordJevCall")(function* (
  organizationId: string,
) {
  const day = yield* today;

  const key = ambientJevKey(organizationId, day);

  yield* tryRedis((redis) => redis.multi().incr(key).expire(key, counterSeconds).exec()).pipe(
    Effect.catchTag("RedisError", (error) =>
      Effect.logWarning("Ambient Jev call not recorded", { key, cause: error }),
    ),
  );
});
