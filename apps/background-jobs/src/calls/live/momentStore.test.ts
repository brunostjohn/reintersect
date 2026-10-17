import type { CallMoment } from "#calls/live/types";
import { describe, expect, it } from "@effect/vitest";
import { callLiveMomentsKey } from "@reintersect/effect/calls";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { Array, Effect } from "effect";
import { appendMoments, listMoments, listMomentsSince } from "#calls/live/momentStore";

const CALL_ID = "call_moments_1";

const moment = (index: number): CallMoment => ({
  id: `segment-${index}_agreement`,
  kind: "agreement",
  atMs: index * 1000,
  seq: index,
  participantIdentity: "member:member-bruno",
  name: "Bruno",
  text: `We decided item ${index}.`,
  mentionedMemberId: null,
});

const idsOf = (moments: ReadonlyArray<CallMoment>) => Array.map(moments, ({ id }) => id);

describe("momentStore", () => {
  it.effect("keeps the call's moments in order without repeating one", () =>
    Effect.gen(function* () {
      expect(yield* listMoments(CALL_ID)).toStrictEqual([]);

      yield* appendMoments({ callId: CALL_ID, moments: [moment(1), moment(2)] });
      yield* appendMoments({ callId: CALL_ID, moments: [moment(2), moment(3)] });
      yield* appendMoments({ callId: CALL_ID, moments: [] });

      expect(yield* listMoments(CALL_ID)).toStrictEqual([moment(1), moment(2), moment(3)]);
      expect(yield* listMoments("call_moments_other")).toStrictEqual([]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("caps the list at the newest sixty", () =>
    Effect.gen(function* () {
      const callId = "call_moments_capped";

      yield* appendMoments({ callId, moments: Array.map(Array.range(1, 50), moment) });
      yield* appendMoments({ callId, moments: Array.map(Array.range(51, 70), moment) });

      const stored = yield* listMoments(callId);

      expect(stored).toHaveLength(60);
      expect(idsOf(stored).at(0)).toBe("segment-11_agreement");
      expect(idsOf(stored).at(-1)).toBe("segment-70_agreement");
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("lists the moments since a point on the call timeline", () =>
    Effect.gen(function* () {
      const callId = "call_moments_since";

      yield* appendMoments({ callId, moments: [moment(10), moment(60), moment(75)] });

      expect(idsOf(yield* listMomentsSince({ callId, sinceMs: 60_000 }))).toStrictEqual([
        "segment-60_agreement",
        "segment-75_agreement",
      ]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("reads an unreadable list as empty", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;

      yield* redis.set(callLiveMomentsKey("call_moments_broken"), "not json");

      expect(yield* listMoments("call_moments_broken")).toStrictEqual([]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );
});
