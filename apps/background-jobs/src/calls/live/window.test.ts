import type { LiveTranscriptSegment } from "#calls/live/types";
import { describe, expect, it } from "@effect/vitest";
import {
  callLiveAgendaChecksKey,
  callLiveAgendaIndexKey,
  callLiveAgendaKey,
  callLiveDoItsKey,
  callLiveEchoesKey,
  callLiveRequestChecksKey,
  callLiveRequestThrottleKey,
  callLiveSegmentsKey,
  callLiveStateKey,
} from "@reintersect/effect/calls";
import { RedisClientService } from "@reintersect/effect/services";
import { RedisTestLayer } from "@reintersect/effect/test";
import { Array, Effect } from "effect";
import {
  appendLiveSegment,
  clearLiveWindow,
  readLiveWindow,
  setListenerState,
} from "#calls/live/window";

const CALL_ID = "call-window";

const segment = (seq: number, endMs: number): LiveTranscriptSegment => ({
  id: `segment-${seq}`,
  seq,
  participantIdentity: "member:bruno",
  name: "Bruno",
  startMs: endMs - 1000,
  endMs,
  text: `Line ${seq}`,
  final: true,
  participantId: "participant-bruno",
  listenSessionId: "session-1",
  trackSid: "TR_bruno_mic",
  transcriptVersion: 1,
});

describe("live window", () => {
  it.effect("reads the window oldest first from a point on the call timeline", () =>
    Effect.gen(function* () {
      yield* Effect.forEach(
        [segment(0, 1000), segment(1, 5000), segment(2, 9000)],
        (line) => appendLiveSegment({ callId: CALL_ID, segment: line }),
        { discard: true },
      );

      const window = yield* readLiveWindow(CALL_ID, { sinceMs: 4000 });

      expect(Array.map(window, ({ seq }) => seq)).toEqual([1, 2]);
      expect(window[0]).toEqual(segment(1, 5000));
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("stores the listener state as the wire payload", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;

      yield* setListenerState({ callId: CALL_ID, state: "paused" });

      expect(JSON.parse((yield* redis.get(callLiveStateKey(CALL_ID))) ?? "null")).toEqual({
        state: "paused",
      });
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("clears the window, state and echoes once the call is over", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;

      yield* appendLiveSegment({ callId: CALL_ID, segment: segment(0, 1000) });
      yield* setListenerState({ callId: CALL_ID, state: "listening" });
      yield* redis.set(callLiveEchoesKey(CALL_ID), "[]");

      yield* clearLiveWindow(CALL_ID);

      expect(yield* redis.has(callLiveSegmentsKey(CALL_ID))).toBeFalsy();
      expect(yield* redis.has(callLiveStateKey(CALL_ID))).toBeFalsy();
      expect(yield* redis.has(callLiveEchoesKey(CALL_ID))).toBeFalsy();
      expect(yield* readLiveWindow(CALL_ID, { sinceMs: 0 })).toEqual([]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("clears the gesture keys too once the call is over", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;
      const keys = [
        callLiveAgendaKey(CALL_ID),
        callLiveAgendaIndexKey(CALL_ID),
        callLiveAgendaChecksKey(CALL_ID),
        callLiveRequestChecksKey(CALL_ID),
        callLiveRequestThrottleKey(CALL_ID),
        callLiveDoItsKey(CALL_ID),
      ];

      yield* Effect.forEach(keys, (key) => redis.set(key, "1"), { discard: true });
      yield* clearLiveWindow(CALL_ID);

      const left = yield* Effect.forEach(keys, (key) => redis.has(key));

      expect(left.every((present) => !present)).toBe(true);
    }).pipe(Effect.provide(RedisTestLayer)),
  );
});
