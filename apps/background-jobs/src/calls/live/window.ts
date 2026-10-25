import type { LiveTranscriptSegment } from "./types";
import {
  CALL_LIVE_STATE_TTL,
  CALL_LIVE_WINDOW_MAX_ENTRIES,
  CALL_LIVE_WINDOW_TTL,
  callLiveAgendaKey,
  callLiveDoItsKey,
  callLiveEchoesKey,
  callLiveEchoThrottleKey,
  callLiveHeadlineKey,
  callLiveMinuteBudgetKey,
  callLiveMomentsKey,
  callLiveRequestThrottleKey,
  callLiveSegmentsKey,
  callLiveSpeakersKey,
  callLiveStateKey,
  callLiveTopicsKey,
} from "@reintersect/effect/calls";
import {
  type CallListenerState,
  type CallListenerWire,
  CallSpeakerWire,
  CallTranscriptSegmentWire,
  type CallVoiceTrackWire,
} from "@reintersect/effect/schema/callLive";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Effect, Option, pipe, Record, Schema } from "effect";

const SEGMENT_FIELD = "segment";

const LiveTranscriptSegmentJson = Schema.parseJson(
  Schema.Struct({
    ...CallTranscriptSegmentWire.fields,
    participantId: Schema.String,
    listenSessionId: Schema.String,
    trackSid: Schema.String,
    transcriptVersion: Schema.Int,
    memberId: Schema.optional(Schema.NullOr(Schema.String)),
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

export interface ListenerWireOptions {
  readonly state: CallListenerState;
  readonly voices?: ReadonlyArray<CallVoiceTrackWire>;
  readonly evalCapture?: boolean;
}

export const listenerWire = ({ state, voices, evalCapture }: ListenerWireOptions) =>
  ({
    state,
    ...(voices === undefined ? {} : { voices }),
    ...(evalCapture === true ? { evalCapture } : {}),
  }) satisfies CallListenerWire;

export interface SetListenerStateOptions extends ListenerWireOptions {
  readonly callId: string;
}

export const setListenerState = Effect.fn("calls.live.setListenerState")(function* ({
  callId,
  ...wire
}: SetListenerStateOptions) {
  const redis = yield* RedisClientService;

  yield* redis.set(callLiveStateKey(callId), listenerWire(wire), {
    expire: CALL_LIVE_STATE_TTL,
  });
});

const StoredSpeakersJson = Schema.parseJson(Schema.Array(CallSpeakerWire));

export const readSpeakers = Effect.fn("calls.live.readSpeakers")(function* (callId: string) {
  const redis = yield* RedisClientService;

  const stored = yield* redis.get(callLiveSpeakersKey(callId));

  return pipe(
    Option.fromNullable(stored),
    Option.flatMap(Schema.decodeUnknownOption(StoredSpeakersJson)),
    Option.getOrElse(() => Array.empty<CallSpeakerWire>()),
  );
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
    callLiveRequestThrottleKey(callId),
    callLiveDoItsKey(callId),
    callLiveTopicsKey(callId),
    callLiveMinuteBudgetKey(callId),
    callLiveSpeakersKey(callId),
  ]);
});
