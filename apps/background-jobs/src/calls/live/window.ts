import type { CallListenerState } from "@reintersect/effect/schema";
import type { LiveTranscriptSegment } from "./types";
import {
  CALL_LIVE_STATE_TTL,
  CALL_LIVE_WINDOW_MAX_ENTRIES,
  CALL_LIVE_WINDOW_TTL,
  callLiveAgendaChecksKey,
  callLiveAgendaIndexKey,
  callLiveAgendaKey,
  callLiveDoItsKey,
  callLiveEchoesKey,
  callLiveEchoThrottleKey,
  callLiveHeadlineKey,
  callLiveMomentsKey,
  callLiveRequestChecksKey,
  callLiveRequestThrottleKey,
  callLiveSegmentsKey,
  callLiveStateKey,
} from "@reintersect/effect/calls";
import { CallTranscriptSegmentWire } from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services";
import { Array, Effect, Option, pipe, Record, Schema } from "effect";

const SEGMENT_FIELD = "segment";

const LiveTranscriptSegmentJson = Schema.parseJson(
  Schema.Struct({
    ...CallTranscriptSegmentWire.fields,
    participantId: Schema.String,
    listenSessionId: Schema.String,
    trackSid: Schema.String,
    transcriptVersion: Schema.Int,
  }),
);

export interface AppendLiveSegmentOptions {
  readonly callId: string;
  readonly segment: LiveTranscriptSegment;
}

export const appendLiveSegment = Effect.fn("calls.live.appendSegment")(function* ({
  callId,
  segment,
}: AppendLiveSegmentOptions) {
  const redis = yield* RedisClientService;

  const key = callLiveSegmentsKey(callId);
  const encoded = yield* Schema.encode(LiveTranscriptSegmentJson)(segment).pipe(Effect.orDie);

  yield* redis.stream.xadd({ key, fields: { [SEGMENT_FIELD]: encoded } });
  yield* redis.stream.xtrim({ key, maxLength: CALL_LIVE_WINDOW_MAX_ENTRIES, approximate: true });
  yield* redis.expire(key, CALL_LIVE_WINDOW_TTL);
});

export interface ReadLiveWindowOptions {
  readonly sinceMs: number;
}

export const readLiveWindow = Effect.fn("calls.live.readWindow")(function* (
  callId: string,
  { sinceMs }: ReadLiveWindowOptions,
) {
  const redis = yield* RedisClientService;

  const entries = yield* redis.stream.xrevrange({
    key: callLiveSegmentsKey(callId),
    count: CALL_LIVE_WINDOW_MAX_ENTRIES,
  });

  return pipe(
    entries,
    Array.filterMap(({ fields }) =>
      pipe(
        Record.get(fields, SEGMENT_FIELD),
        Option.flatMap(Schema.decodeUnknownOption(LiveTranscriptSegmentJson)),
      ),
    ),
    Array.filter((segment) => segment.endMs >= sinceMs),
    Array.reverse,
  );
});

export interface SetListenerStateOptions {
  readonly callId: string;
  readonly state: CallListenerState;
}

export const setListenerState = Effect.fn("calls.live.setListenerState")(function* ({
  callId,
  state,
}: SetListenerStateOptions) {
  const redis = yield* RedisClientService;

  yield* redis.set(callLiveStateKey(callId), { state }, { expire: CALL_LIVE_STATE_TTL });
});

export const clearLiveWindow = Effect.fn("calls.live.clearWindow")(function* (callId: string) {
  const redis = yield* RedisClientService;

  yield* redis.unlink([
    callLiveSegmentsKey(callId),
    callLiveStateKey(callId),
    callLiveEchoesKey(callId),
    callLiveEchoThrottleKey(callId),
    callLiveMomentsKey(callId),
    callLiveHeadlineKey(callId),
    callLiveAgendaKey(callId),
    callLiveAgendaIndexKey(callId),
    callLiveAgendaChecksKey(callId),
    callLiveRequestChecksKey(callId),
    callLiveRequestThrottleKey(callId),
    callLiveDoItsKey(callId),
  ]);
});
