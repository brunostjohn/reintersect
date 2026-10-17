import { CALL_LIVE_GESTURE_TTL, callLiveAgendaKey } from "@reintersect/effect/calls";
import { CallAgendaWire } from "@reintersect/effect/schema/callLive";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Effect, Option, Schema } from "effect";

const StoredAgendaSchema = Schema.parseJson(CallAgendaWire);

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
