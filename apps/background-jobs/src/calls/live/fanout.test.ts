import type { LiveSegmentDraft, RoomPublishOptions, RoomSession } from "#calls/live/types";
import { describe, expect, it } from "@effect/vitest";
import { callLiveHeadlineKey, callLiveSpeakersKey } from "@reintersect/effect/calls";
import {
  CALL_HEADLINE_TOPIC,
  CALL_LISTENER_TOPIC,
  CALL_MOMENT_TOPIC,
  CALL_RECORD_TOPIC,
  CALL_SPEAKER_TOPIC,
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
            voices: [],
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

  it.effect("tells a newcomer how each track is heard and who is speaking in the room", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;
      const { session, published } = makeSession();
      const speaker = {
        deviceIdentity: "member:room",
        voiceIdentity: "voice:participant-room:0",
        index: 0,
        personId: "person-nadia",
        memberId: "member-nadia",
        name: "Nadia",
        resolution: "auto" as const,
        confidence: 0.72,
        suggestion: null,
      };

      yield* redis.set(callLiveSpeakersKey("call-welcome-voices"), [speaker]);
      yield* welcomeParticipant({
        session,
        callId: "call-welcome-voices",
        identity: "guest:participant-9",
        kind: "guest",
        state: "listening",
        voices: [{ deviceIdentity: "member:room", mode: "multi" }],
        offRecord: Option.none(),
        timelineOriginMs: 0,
      });

      expect(published.slice(0, 2)).toStrictEqual([
        {
          topic: CALL_LISTENER_TOPIC,
          payload: {
            state: "listening",
            voices: [{ deviceIdentity: "member:room", mode: "multi" }],
          },
          destinationIdentities: ["guest:participant-9"],
        },
        {
          topic: CALL_SPEAKER_TOPIC,
          payload: speaker,
          destinationIdentities: ["guest:participant-9"],
        },
      ]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("replays a voice's name suggestion to members only", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;

      const callId = "call-welcome-suggestions";
      const speaker = {
        deviceIdentity: "member:room",
        voiceIdentity: "voice:participant-room:0",
        index: 0,
        personId: null,
        memberId: null,
        name: null,
        resolution: "pending" as const,
        confidence: 0.55,
        suggestion: { personId: "person-nadia", name: "Nadia" },
      };

      yield* redis.set(callLiveSpeakersKey(callId), [speaker]);

      const replayed = (identity: string, kind: "member" | "guest") =>
        Effect.gen(function* () {
          const { session, published } = makeSession();

          yield* welcomeParticipant({
            session,
            callId,
            identity,
            kind,
            state: "listening",
            voices: [],
            offRecord: Option.none(),
            timelineOriginMs: 0,
          });

          return published
            .filter(({ topic }) => topic === CALL_SPEAKER_TOPIC)
            .map(({ payload }) => payload);
        });

      expect(yield* replayed("member:nadia", "member")).toStrictEqual([speaker]);
      expect(yield* replayed("guest:participant-9", "guest")).toStrictEqual([
        { ...speaker, suggestion: null },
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
        voices: [],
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
