import {
  CALL_LIVE_GESTURE_TTL,
  callLiveAgendaChecksKey,
  callLiveAgendaIndexKey,
  callLiveAgendaKey,
} from "@reintersect/effect/calls";
import { RedisError, RedisGenericCause } from "@reintersect/effect/errors";
import { CallAgendaWire } from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services";
import { Duration, Effect, Option, Schema } from "effect";

export const AGENDA_CHECK_BUDGET = 45;

const StoredAgendaSchema = Schema.parseJson(CallAgendaWire);

const AgendaIndexSchema = Schema.Record({ key: Schema.String, value: Schema.Array(Schema.String) });

const StoredAgendaIndexSchema = Schema.parseJson(AgendaIndexSchema);

export type AgendaIndex = typeof AgendaIndexSchema.Type;

export const readAgenda = Effect.fn("calls.live.agenda.read")(function* (callId: string) {
  const redis = yield* RedisClientService;

  const stored = yield* redis.get(callLiveAgendaKey(callId));

  return yield* Option.match(Option.fromNullable(stored), {
    onNone: () => Effect.succeed(Option.none<CallAgendaWire>()),
    onSome: (json) =>
      Schema.decodeUnknown(StoredAgendaSchema)(json).pipe(
        Effect.map(Option.some),
        Effect.catchTag("ParseError", (error) =>
          Effect.logWarning("Dropped an unreadable live agenda", { callId, error }).pipe(
            Effect.as(Option.none<CallAgendaWire>()),
          ),
        ),
      ),
  });
});

export interface StoreAgendaOptions {
  readonly callId: string;
  readonly agenda: CallAgendaWire;
}

export const claimAgenda = Effect.fn("calls.live.agenda.claim")(function* ({
  callId,
  agenda,
}: StoreAgendaOptions) {
  const redis = yield* RedisClientService;

  const encoded = yield* Schema.encode(StoredAgendaSchema)(agenda);

  return yield* redis.setIfAbsent(callLiveAgendaKey(callId), encoded, CALL_LIVE_GESTURE_TTL);
});

export const writeAgenda = Effect.fn("calls.live.agenda.write")(function* ({
  callId,
  agenda,
}: StoreAgendaOptions) {
  const redis = yield* RedisClientService;

  const encoded = yield* Schema.encode(StoredAgendaSchema)(agenda);

  yield* redis.set(callLiveAgendaKey(callId), encoded, { expire: CALL_LIVE_GESTURE_TTL });
});

export const readAgendaIndex = Effect.fn("calls.live.agenda.readIndex")(function* (callId: string) {
  const redis = yield* RedisClientService;

  const stored = yield* redis.get(callLiveAgendaIndexKey(callId));

  return yield* Option.match(Option.fromNullable(stored), {
    onNone: () => Effect.succeed<AgendaIndex>({}),
    onSome: (json) =>
      Schema.decodeUnknown(StoredAgendaIndexSchema)(json).pipe(
        Effect.catchTag("ParseError", (error) =>
          Effect.logWarning("Dropped an unreadable live agenda index", { callId, error }).pipe(
            Effect.as<AgendaIndex>({}),
          ),
        ),
      ),
  });
});

export interface WriteAgendaIndexOptions {
  readonly callId: string;
  readonly index: AgendaIndex;
}

export const writeAgendaIndex = Effect.fn("calls.live.agenda.writeIndex")(function* ({
  callId,
  index,
}: WriteAgendaIndexOptions) {
  const redis = yield* RedisClientService;

  const encoded = yield* Schema.encode(StoredAgendaIndexSchema)(index);

  yield* redis.set(callLiveAgendaIndexKey(callId), encoded, { expire: CALL_LIVE_GESTURE_TTL });
});

export const spendAgendaCheck = Effect.fn("calls.live.agenda.spendCheck")(function* (
  callId: string,
) {
  const redis = yield* RedisClientService;

  const key = callLiveAgendaChecksKey(callId);
  const seconds = Math.ceil(Duration.toSeconds(CALL_LIVE_GESTURE_TTL));
  const connection = redis.getConnection;

  const spent = yield* Effect.tryPromise({
    try: async () => {
      const count = await connection.incr(key);

      await connection.expire(key, seconds);

      return count;
    },
    catch: (error) =>
      new RedisError({
        cause: new RedisGenericCause({ message: "Redis operation failed", originalError: error }),
      }),
  });

  return spent <= AGENDA_CHECK_BUDGET;
});
