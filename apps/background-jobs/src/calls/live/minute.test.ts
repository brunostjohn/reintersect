import type { CallMinuteOutput } from "@reintersect/agent-memory/prompts";
import type { CallAgendaWire, CallTopicsWire } from "@reintersect/effect/schema/callLive";
import type {
  ListenerCall,
  LiveMinuteOutcome,
  LiveTranscriptSegment,
  OnLiveMinuteOptions,
  RoomPublishOptions,
  RoomSession,
} from "#calls/live/types";
import { describe, expect, it } from "@effect/vitest";
import { callLiveTopicsKey } from "@reintersect/effect/calls";
import {
  CALL_AGENDA_TOPIC,
  CALL_AWAY_UNTIL_ATTRIBUTE,
  CALL_HEADLINE_TOPIC,
  CALL_TOPICS_TOPIC,
} from "@reintersect/effect/schema/callLive";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { BRUNO_MEMBER_ID } from "@reintersect/zero/test";
import {
  Deferred,
  Duration,
  Effect,
  Fiber,
  Layer,
  Option,
  Queue,
  Ref,
  Stream,
  TestClock,
} from "effect";
import { CallTestLayer, seedCall } from "#calls/callTestFixtures";
import { makeAwayTracker } from "#calls/live/away";
import { CallLiveHooks, QUIET_MINUTE } from "#calls/live/hooks";
import { runLiveMinutes } from "#calls/live/minute";
import { CallMinuteModel } from "#calls/live/minuteModel";
import { appendLiveSegment } from "#calls/live/window";

const WALL_START_MS = 1_000_000;
const BRUNO_IDENTITY = `member:${BRUNO_MEMBER_ID}`;
const GUEST_IDENTITY = "guest:participant-9";

const callFor = (callId: string): ListenerCall => ({
  callId,
  roomName: `call_${callId}`,
  organizationId: "organization",
  teamId: "team",
  postId: `${callId}-post`,
  teamSlug: "all-hands",
  createdByMemberId: BRUNO_MEMBER_ID,
  createdByUserId: "user",
});

const sessionPublishingTo = (
  publish: (options: RoomPublishOptions) => Effect.Effect<void>,
): RoomSession => ({
  events: Stream.empty,
  publish,
  remoteIdentities: Effect.succeed([
    { identity: BRUNO_IDENTITY, kind: "member", microphone: true },
    { identity: GUEST_IDENTITY, kind: "guest", microphone: true },
  ]),
});

const session = sessionPublishingTo(() => Effect.void);

const AGENDA: CallAgendaWire = {
  builtAt: new Date(WALL_START_MS),
  items: [
    {
      id: "question_call-last_0",
      kind: "question",
      text: "Do we keep the free tier?",
      sourceLabel: "Last call · Sep 3",
      permalink: null,
      memberId: null,
      coveredAt: null,
      coveredQuote: null,
      coveredSeq: null,
    },
  ],
};

const finalEndingAt = (endMs: number): LiveTranscriptSegment => ({
  id: `segment-${endMs}`,
  seq: 1,
  participantIdentity: BRUNO_IDENTITY,
  name: "Bruno",
  startMs: endMs - 2000,
  endMs,
  text: "Let's look at the pricing page tiers again.",
  final: true,
  participantId: "participant-bruno",
  listenSessionId: "session-1",
  trackSid: "TR_bruno_mic",
  transcriptVersion: 1,
});

const PASS: CallMinuteOutput = {
  headline: "Pricing tiers",
  topics: ["Pricing tiers"],
  items: [],
  covered: [],
};

interface MinuteLayerOptions {
  readonly outcome?: LiveMinuteOutcome;
  readonly heard?: CallMinuteOutput;
}

const minuteLayer = (
  minutes: Queue.Queue<OnLiveMinuteOptions>,
  generated: Ref.Ref<number>,
  { outcome = QUIET_MINUTE, heard = PASS }: MinuteLayerOptions = {},
) =>
  Layer.mergeAll(
    Layer.succeed(CallLiveHooks, {
      onSegment: () => Effect.succeedNone,
      onMinute: (options) => Queue.offer(minutes, options).pipe(Effect.as(outcome)),
      onGuestJoined: () => Effect.succeedNone,
    }),
    Layer.succeed(CallMinuteModel, {
      generate: () => Ref.update(generated, (count) => count + 1).pipe(Effect.as(heard)),
    }),
  ).pipe(Layer.provideMerge(CallTestLayer));

interface FirstMinuteOptions {
  readonly callId: string;
  readonly segments: ReadonlyArray<LiveTranscriptSegment>;
  readonly awayUntil: ReadonlyArray<readonly [string, number]>;
  readonly nextSeq?: number;
}

const firstMinute = ({ callId, segments, awayUntil, nextSeq = 0 }: FirstMinuteOptions) =>
  Effect.gen(function* () {
    const minutes = yield* Queue.unbounded<OnLiveMinuteOptions>();
    const generated = yield* Ref.make(0);

    return yield* Effect.gen(function* () {
      const away = yield* makeAwayTracker;

      yield* TestClock.setTime(WALL_START_MS);
      yield* Effect.forEach(segments, (segment) => appendLiveSegment({ callId, segment }), {
        discard: true,
      });
      yield* Effect.forEach(
        awayUntil,
        ([identity, untilMs]) =>
          away.update(identity, { [CALL_AWAY_UNTIL_ATTRIBUTE]: String(untilMs) }),
        { discard: true },
      );

      const fiber = yield* Effect.fork(
        runLiveMinutes({
          call: callFor(callId),
          session,
          listen: {
            runId: "run-1",
            sessionId: "session-1",
            transcriptVersion: 1,
            timelineOriginMs: 0,
            nextSeq,
            startedAtMs: WALL_START_MS,
          },
          roster: [],
          away,
          offRecord: Effect.succeed(false),
        }),
      );

      yield* TestClock.adjust(Duration.minutes(1));

      const minute = yield* Queue.take(minutes);

      yield* Fiber.interrupt(fiber);

      return { minute, modelCalls: yield* Ref.get(generated) };
    }).pipe(Effect.provide(minuteLayer(minutes, generated)));
  });

const LISTEN = {
  runId: "run-1",
  sessionId: "session-1",
  transcriptVersion: 1,
  timelineOriginMs: 0,
  nextSeq: 0,
  startedAtMs: WALL_START_MS,
};

interface HeardMinuteOptions {
  readonly callId: string;
  readonly layer?: MinuteLayerOptions;
  readonly storedTopics?: CallTopicsWire;
}

const heardMinute = ({ callId, layer, storedTopics }: HeardMinuteOptions) =>
  Effect.gen(function* () {
    const minutes = yield* Queue.unbounded<OnLiveMinuteOptions>();
    const generated = yield* Ref.make(0);

    const published: RoomPublishOptions[] = [];

    return yield* Effect.gen(function* () {
      const redis = yield* RedisClientService;
      const away = yield* makeAwayTracker;

      yield* TestClock.setTime(WALL_START_MS);
      yield* seedCall({ callId, status: "live" });
      yield* appendLiveSegment({
        callId,
        segment: { ...finalEndingAt(WALL_START_MS - 1000), participantId: `${callId}-member` },
      });
      yield* Option.match(Option.fromNullable(storedTopics), {
        onNone: () => Effect.void,
        onSome: (topics) => redis.set(callLiveTopicsKey(callId), JSON.stringify(topics)),
      });

      const fiber = yield* Effect.fork(
        runLiveMinutes({
          call: callFor(callId),
          session: sessionPublishingTo((options) =>
            Effect.sync(() => void published.push(options)),
          ),
          listen: LISTEN,
          roster: [],
          away,
          offRecord: Effect.succeed(false),
        }),
      );
      const minute = yield* Queue.take(minutes);

      yield* Fiber.interrupt(fiber);

      return {
        minute,
        published,
        modelCalls: yield* Ref.get(generated),
        stored: yield* redis.get(callLiveTopicsKey(callId)),
      };
    }).pipe(Effect.provide(minuteLayer(minutes, generated, layer)));
  });

describe("runLiveMinutes", () => {
  it.effect(
    "hands the hook only the people whose away time is still ahead",
    () =>
      Effect.gen(function* () {
        const { minute } = yield* firstMinute({
          callId: "minute-away",
          segments: [],
          awayUntil: [
            [BRUNO_IDENTITY, WALL_START_MS + Duration.toMillis(Duration.minutes(10))],
            [GUEST_IDENTITY, WALL_START_MS - 1],
          ],
        });

        expect(minute.away).toStrictEqual([
          { identity: BRUNO_IDENTITY, untilMs: WALL_START_MS + 600_000 },
        ]);
      }),
    { timeout: 60_000 },
  );

  it.effect(
    "runs no minute pass when every final in the window was heard before it started listening",
    () =>
      Effect.gen(function* () {
        const older = finalEndingAt(WALL_START_MS - 1000);
        const { minute, modelCalls } = yield* firstMinute({
          callId: "minute-quiet",
          segments: [older],
          awayUntil: [],
          nextSeq: older.seq + 1,
        });

        expect(modelCalls).toBe(0);
        expect(minute.segments.map(({ id }) => id)).toStrictEqual([older.id]);
        expect(minute.pass).toStrictEqual(Option.none());
      }),
    { timeout: 60_000 },
  );

  it.effect(
    "runs the first minute as soon as it starts listening",
    () =>
      Effect.gen(function* () {
        const minutes = yield* Queue.unbounded<OnLiveMinuteOptions>();
        const generated = yield* Ref.make(0);

        yield* Effect.gen(function* () {
          const away = yield* makeAwayTracker;

          yield* TestClock.setTime(WALL_START_MS);

          const fiber = yield* Effect.fork(
            runLiveMinutes({
              call: callFor("minute-first"),
              session,
              listen: {
                runId: "run-1",
                sessionId: "session-1",
                transcriptVersion: 1,
                timelineOriginMs: 0,
                nextSeq: 0,
                startedAtMs: WALL_START_MS,
              },
              roster: [],
              away,
              offRecord: Effect.succeed(false),
            }),
          );
          const minute = yield* Queue.take(minutes);

          yield* Fiber.interrupt(fiber);

          expect(minute.nowMs).toBe(WALL_START_MS);
        }).pipe(Effect.provide(minuteLayer(minutes, generated)));
      }),
    { timeout: 60_000 },
  );

  it.effect(
    "asks no hook, headline or agenda while the call is off the record",
    () =>
      Effect.gen(function* () {
        const published: RoomPublishOptions[] = [];
        const minutes = yield* Queue.unbounded<OnLiveMinuteOptions>();
        const generated = yield* Ref.make(0);

        yield* Effect.gen(function* () {
          const away = yield* makeAwayTracker;

          yield* TestClock.setTime(WALL_START_MS);
          yield* appendLiveSegment({
            callId: "minute-off-record",
            segment: finalEndingAt(WALL_START_MS - 1000),
          });

          const fiber = yield* Effect.fork(
            runLiveMinutes({
              call: callFor("minute-off-record"),
              session: sessionPublishingTo((options) =>
                Effect.sync(() => void published.push(options)),
              ),
              listen: {
                runId: "run-1",
                sessionId: "session-1",
                transcriptVersion: 1,
                timelineOriginMs: 0,
                nextSeq: 0,
                startedAtMs: WALL_START_MS,
              },
              roster: [],
              away,
              offRecord: Effect.succeed(true),
            }),
          );

          yield* TestClock.adjust(Duration.minutes(2));
          yield* Fiber.interrupt(fiber);
        }).pipe(Effect.provide(minuteLayer(minutes, generated)));

        expect(yield* Queue.size(minutes)).toBe(0);
        expect(yield* Ref.get(generated)).toBe(0);
        expect(published).toStrictEqual([]);
      }),
    { timeout: 60_000 },
  );

  it.effect(
    "shares the agenda the hook hands back with the members in the room",
    () =>
      Effect.gen(function* () {
        const minutes = yield* Queue.unbounded<OnLiveMinuteOptions>();
        const generated = yield* Ref.make(0);
        const shared = yield* Deferred.make<RoomPublishOptions>();

        const agenda = yield* Effect.gen(function* () {
          const away = yield* makeAwayTracker;

          yield* TestClock.setTime(WALL_START_MS);

          const fiber = yield* Effect.fork(
            runLiveMinutes({
              call: callFor("minute-agenda"),
              session: sessionPublishingTo((options) =>
                Effect.when(
                  Deferred.succeed(shared, options),
                  () => options.topic === CALL_AGENDA_TOPIC,
                ).pipe(Effect.asVoid),
              ),
              listen: {
                runId: "run-1",
                sessionId: "session-1",
                transcriptVersion: 1,
                timelineOriginMs: 0,
                nextSeq: 0,
                startedAtMs: WALL_START_MS,
              },
              roster: [],
              away,
              offRecord: Effect.succeed(false),
            }),
          );

          const first = yield* Deferred.await(shared);

          yield* Fiber.interrupt(fiber);

          return first;
        }).pipe(
          Effect.provide(
            minuteLayer(minutes, generated, {
              outcome: { echoes: [], agenda: Option.some(AGENDA), items: [] },
            }),
          ),
        );

        expect(agenda.destinationIdentities).toStrictEqual([BRUNO_IDENTITY]);
        expect(agenda.payload).toMatchObject({
          builtAt: new Date(WALL_START_MS).toISOString(),
          items: [{ id: "question_call-last_0", coveredAt: null }],
        });
      }),
    { timeout: 60_000 },
  );

  it.effect(
    "runs the minute pass on new speech, keeps its headline and shares its topics with members",
    () =>
      Effect.gen(function* () {
        const { minute, published, modelCalls, stored } = yield* heardMinute({
          callId: "minute-pass",
        });

        expect(modelCalls).toBe(1);
        expect(minute.headline).toStrictEqual(Option.some("pricing tiers"));
        expect(Option.map(minute.pass, ({ topics }) => topics)).toStrictEqual(
          Option.some(["Pricing tiers"]),
        );
        expect(published).toEqual([
          {
            topic: CALL_HEADLINE_TOPIC,
            payload: { text: "pricing tiers", atMs: WALL_START_MS },
            destinationIdentities: [BRUNO_IDENTITY],
          },
          {
            topic: CALL_TOPICS_TOPIC,
            payload: { revision: 1, topics: ["Pricing tiers"], atMs: WALL_START_MS },
            destinationIdentities: [BRUNO_IDENTITY],
          },
        ]);
        expect(JSON.parse(stored ?? "null")).toStrictEqual({
          revision: 1,
          topics: ["Pricing tiers"],
          atMs: WALL_START_MS,
        });
      }),
    { timeout: 60_000 },
  );

  it.effect(
    "moves the topics on only when the set changes and keeps the headline without a new one",
    () =>
      Effect.gen(function* () {
        const same = yield* heardMinute({
          callId: "minute-topics-same",
          layer: { heard: { ...PASS, headline: null } },
          storedTopics: { revision: 3, topics: ["Pricing tiers"], atMs: 5 },
        });
        const changed = yield* heardMinute({
          callId: "minute-topics-changed",
          storedTopics: { revision: 3, topics: ["Churn report"], atMs: 5 },
        });

        expect(same.minute.headline).toStrictEqual(Option.none());
        expect(same.published).toEqual([]);
        expect(
          changed.published.find(({ topic }) => topic === CALL_TOPICS_TOPIC)?.payload,
        ).toStrictEqual({ revision: 4, topics: ["Pricing tiers"], atMs: WALL_START_MS });
      }),
    { timeout: 60_000 },
  );

  it.effect(
    "runs the next pass only for finals that reached the window after the last pass read it",
    () =>
      Effect.gen(function* () {
        const callId = "minute-late-final";
        const participantId = `${callId}-member`;
        const minutes = yield* Queue.unbounded<OnLiveMinuteOptions>();
        const generated = yield* Ref.make(0);

        const passes = yield* Effect.gen(function* () {
          const away = yield* makeAwayTracker;

          yield* TestClock.setTime(WALL_START_MS);
          yield* seedCall({ callId, status: "live" });
          yield* appendLiveSegment({
            callId,
            segment: { ...finalEndingAt(WALL_START_MS - 1000), participantId },
          });

          const fiber = yield* Effect.fork(
            runLiveMinutes({
              call: callFor(callId),
              session,
              listen: LISTEN,
              roster: [],
              away,
              offRecord: Effect.succeed(false),
            }),
          );
          const first = yield* Queue.take(minutes);

          yield* TestClock.adjust(Duration.minutes(1));

          const second = yield* Queue.take(minutes);

          yield* appendLiveSegment({
            callId,
            segment: {
              ...finalEndingAt(WALL_START_MS + 59_500),
              id: "segment-late",
              seq: 2,
              participantId,
            },
          });
          yield* TestClock.adjust(Duration.minutes(1));

          const third = yield* Queue.take(minutes);

          yield* Fiber.interrupt(fiber);

          return [first, second, third].map(({ pass }) => Option.isSome(pass));
        }).pipe(Effect.provide(minuteLayer(minutes, generated)));

        expect(passes).toStrictEqual([true, false, true]);
        expect(yield* Ref.get(generated)).toBe(2);
      }),
    { timeout: 60_000 },
  );
});
