import { PrismaService } from "@reintersect/database";
import { CALL_LIVE_HEADLINE_TTL, callLiveHeadlineKey } from "@reintersect/effect/calls";
import { CallHeadlineWire } from "@reintersect/effect/schema/callLive";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Clock, Effect, Option, Schema } from "effect";

const StoredHeadlineSchema = Schema.parseJson(CallHeadlineWire);

export const readHeadline = Effect.fn("calls.live.headline.read")(function* (callId: string) {
  const redis = yield* RedisClientService;

  const stored = yield* redis.get(callLiveHeadlineKey(callId));

  return yield* Option.match(Option.fromNullable(stored), {
    onNone: () => Effect.succeedNone,
    onSome: (json) =>
      Schema.decodeUnknown(StoredHeadlineSchema)(json).pipe(
        Effect.map(Option.some),
        Effect.catchTag("ParseError", (error) =>
          Effect.logWarning("Dropped an unreadable live headline", { callId, error }).pipe(
            Effect.as(Option.none<CallHeadlineWire>()),
          ),
        ),
      ),
  });
});

export interface StoreHeadlineOptions {
  readonly callId: string;
  readonly headline: CallHeadlineWire;
}

export const storeHeadline = Effect.fn("calls.live.headline.store")(function* ({
  callId,
  headline,
}: StoreHeadlineOptions) {
  const db = yield* PrismaService;
  const redis = yield* RedisClientService;

  const nowMs = yield* Clock.currentTimeMillis;
  const encoded = yield* Schema.encode(StoredHeadlineSchema)(headline);

  yield* redis.set(callLiveHeadlineKey(callId), encoded, { expire: CALL_LIVE_HEADLINE_TTL });
  yield* db.call.updateMany({
    where: { id: callId, status: "live" },
    data: { liveHeadline: headline.text, liveHeadlineAt: new Date(nowMs) },
  });
});

export const clearHeadline = Effect.fn("calls.live.headline.clear")(function* (callId: string) {
  const db = yield* PrismaService;
  const redis = yield* RedisClientService;

  yield* redis.unlink([callLiveHeadlineKey(callId)]);
  yield* db.call.updateMany({
    where: { id: callId },
    data: { liveHeadline: null, liveHeadlineAt: null },
  });
});
