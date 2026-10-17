import type { LiveSegmentDraft, RoomPublishOptions, RoomSession } from "#calls/live/types";
import { describe, expect, it } from "@effect/vitest";
import { callLiveHeadlineKey } from "@reintersect/effect/calls";
import {
  CALL_HEADLINE_TOPIC,
  CALL_LISTENER_TOPIC,
  CALL_MOMENT_TOPIC,
  CALL_RECORD_TOPIC,
  CALL_TRANSCRIPT_SEGMENT_TOPIC,
} from "@reintersect/effect/schema/callLive";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { Array, Duration, Effect, Option, Stream, TestClock } from "effect";
import { makeInterimPublisher, welcomeParticipant } from "#calls/live/fanout";
import { appendMoments } from "#calls/live/momentStore";

const settle = Effect.forEach(Array.range(1, 25), () => Effect.yieldNow(), { discard: true });

const interim = (id: string, text: string): LiveSegmentDraft => ({
  id,
  trackSid: "TR_bruno_mic",
  participantId: "participant-bruno",
  participantIdentity: "member:bruno",
  name: "Bruno",
  startMs: 1000,
  endMs: 2000,
  text,
  confidence: 0.9,
  wordCount: 2,
  final: false,
});

const makeSession = () => {
  const published: RoomPublishOptions[] = [];

  const session: RoomSession = {
    events: Stream.empty,
    publish: (options) => Effect.sync(() => void published.push(options)),
    remoteIdentities: Effect.succeed([]),
  };

  return { session, published };
};

describe("makeInterimPublisher", () => {
  it.scoped("publishes interims to the room and skips an utterance that has gone final", () =>
    Effect.gen(function* () {
      const { session, published } = makeSession();
      const interims = yield* makeInterimPublisher({
        session,
        callId: "call-interims",
        trackSid: "TR_bruno_mic",
      });

      yield* interims.offer(interim("utterance-1", "Ship it"));
      yield* settle;
      yield* interims.offer({ ...interim("utterance-1", "Ship it Friday."), final: true });
      yield* interims.offer(interim("utterance-1", "Ship it Friday"));
      yield* TestClock.adjust(Duration.millis(500));
      yield* settle;
      yield* interims.offer(interim("utterance-2", "Then the recap"));
      yield* TestClock.adjust(Duration.millis(500));
      yield* settle;

      expect(published).toEqual([
        {
          topic: CALL_TRANSCRIPT_SEGMENT_TOPIC,
          payload: {
            id: "utterance-1",
            seq: -1,
            participantIdentity: "member:bruno",
            name: "Bruno",
            startMs: 1000,
            endMs: 2000,
            text: "Ship it",
            final: false,
          },
        },
        {
          topic: CALL_TRANSCRIPT_SEGMENT_TOPIC,
          payload: expect.objectContaining({ id: "utterance-2", text: "Then the recap" }),
        },
      ]);
    }),
  );
});

describe("welcomeParticipant", () => {
  it.effect("replays moments and the headline to a member newcomer, never to a guest", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;

      const callId = "call-welcome";

      yield* redis.set(callLiveHeadlineKey(callId), { text: "the pricing page", atMs: 60_000 });
      yield* appendMoments({
        callId,
        moments: [
          {
            id: "segment-1_agreement",
            kind: "agreement",
            atMs: 60_000,
            seq: 1,
            participantIdentity: "member:bruno",
            name: "Bruno",
            text: "So we agree, annual billing first.",
            mentionedMemberId: null,
          },
        ],
      });

      const welcomed = (identity: string, kind: "member" | "guest") =>
        Effect.gen(function* () {
          const { session, published } = makeSession();

          yield* welcomeParticipant({
            session,
            callId,
            identity,
            kind,
            state: "listening",
            offRecord: Option.none(),
            timelineOriginMs: 0,
          });

          return published.map(({ topic }) => topic);
        });

      expect(yield* welcomed("guest:participant-9", "guest")).toStrictEqual([CALL_LISTENER_TOPIC]);
      expect(yield* welcomed("member:nadia", "member")).toStrictEqual([
        CALL_LISTENER_TOPIC,
        CALL_HEADLINE_TOPIC,
        CALL_MOMENT_TOPIC,
      ]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("tells a newcomer the call is off the record, guests included", () =>
    Effect.gen(function* () {
      const { session, published } = makeSession();

      yield* welcomeParticipant({
        session,
        callId: "call-welcome-off-record",
        identity: "guest:participant-9",
        kind: "guest",
        state: "listening",
        offRecord: Option.some({ since: 120_000, byName: "Ada Lovelace" }),
        timelineOriginMs: 0,
      });

      expect(published.filter(({ topic }) => topic === CALL_RECORD_TOPIC)).toStrictEqual([
        {
          topic: CALL_RECORD_TOPIC,
          payload: { offRecord: true, since: 120_000, byName: "Ada Lovelace" },
          destinationIdentities: ["guest:participant-9"],
        },
      ]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );
});
