import type { CallMoment } from "./types";
import {
  CALL_LIVE_MOMENTS_MAX,
  CALL_LIVE_MOMENTS_TTL,
  callLiveMomentsKey,
} from "@reintersect/effect/calls";
import { CallMomentWire } from "@reintersect/effect/schema/callLive";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Effect, HashSet, Option, Schema } from "effect";

const StoredMomentsSchema = Schema.parseJson(Schema.Array(CallMomentWire));

export const listMoments = Effect.fn("calls.live.moments.list")(function* (callId: string) {
  const redis = yield* RedisClientService;

  const stored = yield* redis.get(callLiveMomentsKey(callId));

  return yield* Option.match(Option.fromNullable(stored), {
    onNone: () => Effect.succeed(Array.empty<CallMoment>()),
    onSome: (json) =>
      Schema.decodeUnknown(StoredMomentsSchema)(json).pipe(
        Effect.catchTag("ParseError", (error) =>
          Effect.logWarning("Dropped an unreadable live moment list", { callId, error }).pipe(
            Effect.as(Array.empty<CallMoment>()),
          ),
        ),
      ),
  });
});

export interface ListMomentsSinceOptions {
  readonly callId: string;
  readonly sinceMs: number;
}

export const listMomentsSince = Effect.fn("calls.live.moments.listSince")(function* ({
  callId,
  sinceMs,
}: ListMomentsSinceOptions) {
  const moments = yield* listMoments(callId);

  return Array.filter(moments, ({ atMs }) => atMs >= sinceMs);
});

export interface AppendMomentsOptions {
  readonly callId: string;
  readonly moments: ReadonlyArray<CallMoment>;
}

export const appendMoments = Effect.fn("calls.live.moments.append")(function* ({
  callId,
  moments,
}: AppendMomentsOptions) {
  const redis = yield* RedisClientService;

  if (Array.isEmptyReadonlyArray(moments)) return;

  const stored = yield* listMoments(callId);
  const known = HashSet.fromIterable(Array.map(stored, ({ id }) => id));
  const next = Array.takeRight(
    Array.appendAll(
      stored,
      Array.filter(moments, ({ id }) => !HashSet.has(known, id)),
    ),
    CALL_LIVE_MOMENTS_MAX,
  );
  const encoded = yield* Schema.encode(StoredMomentsSchema)(next);

  yield* redis.set(callLiveMomentsKey(callId), encoded, { expire: CALL_LIVE_MOMENTS_TTL });
});
