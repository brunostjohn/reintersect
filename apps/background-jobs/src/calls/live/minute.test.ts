import type { CallAgendaWire } from "@reintersect/effect/schema";
import type {
  ListenerCall,
  LiveMinuteOutcome,
  LiveTranscriptSegment,
  OnLiveMinuteOptions,
  RoomPublishOptions,
  RoomSession,
} from "#calls/live/types";
import { describe, expect, it } from "@effect/vitest";
import { CALL_AGENDA_TOPIC, CALL_AWAY_UNTIL_ATTRIBUTE } from "@reintersect/effect/schema";
import { BRUNO_MEMBER_ID } from "@reintersect/zero/test";
import { Deferred, Duration, Effect, Fiber, Layer, Option, Ref, Stream, TestClock } from "effect";
import { CallTestLayer } from "#calls/callTestFixtures";
import { makeAwayTracker } from "#calls/live/away";
import { CallHeadlineModel } from "#calls/live/headlineModel";
import { CallLiveHooks, QUIET_MINUTE } from "#calls/live/hooks";
import { runLiveMinutes } from "#calls/live/minute";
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

const minuteLayer = (
  minutes: Deferred.Deferred<OnLiveMinuteOptions>,
  generated: Ref.Ref<number>,
  outcome: LiveMinuteOutcome = QUIET_MINUTE,
) =>
  Layer.mergeAll(
    Layer.succeed(CallLiveHooks, {
      onSegment: () => Effect.succeedNone,
      onMinute: (options) => Deferred.succeed(minutes, options).pipe(Effect.as(outcome)),
      onGuestJoined: () => Effect.succeedNone,
    }),
    Layer.succeed(CallHeadlineModel, {
      generate: () => Ref.update(generated, (count) => count + 1).pipe(Effect.as("pricing tiers")),
    }),
  ).pipe(Layer.provideMerge(CallTestLayer));

interface FirstMinuteOptions {
  readonly callId: string;
  readonly segments: ReadonlyArray<LiveTranscriptSegment>;
  readonly awayUntil: ReadonlyArray<readonly [string, number]>;
}

const firstMinute = ({ callId, segments, awayUntil }: FirstMinuteOptions) =>
  Effect.gen(function* () {
    const minutes = yield* Deferred.make<OnLiveMinuteOptions>();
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
            nextSeq: 0,
            startedAtMs: WALL_START_MS,
          },
          circleMembers: [],
          away,
          offRecord: Effect.succeed(false),
        }),
      );

      yield* TestClock.adjust(Duration.minutes(1));

      const minute = yield* Deferred.await(minutes);

      yield* Fiber.interrupt(fiber);

      return { minute, modelCalls: yield* Ref.get(generated) };
    }).pipe(Effect.provide(minuteLayer(minutes, generated)));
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
    "asks no model for a headline when no final ended in the last minute",
    () =>
      Effect.gen(function* () {
        const older = finalEndingAt(WALL_START_MS - 70_000);
        const { minute, modelCalls } = yield* firstMinute({
          callId: "minute-quiet",
          segments: [older],
          awayUntil: [],
        });

        expect(modelCalls).toBe(0);
        expect(minute.segments.map(({ id }) => id)).toStrictEqual([older.id]);
      }),
    { timeout: 60_000 },
  );

  it.effect(
    "runs the first minute as soon as it starts listening",
    () =>
      Effect.gen(function* () {
        const minutes = yield* Deferred.make<OnLiveMinuteOptions>();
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
              circleMembers: [],
              away,
              offRecord: Effect.succeed(false),
            }),
          );
          const minute = yield* Deferred.await(minutes);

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
        const minutes = yield* Deferred.make<OnLiveMinuteOptions>();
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
              circleMembers: [],
              away,
              offRecord: Effect.succeed(true),
            }),
          );

          yield* TestClock.adjust(Duration.minutes(2));
          yield* Fiber.interrupt(fiber);
        }).pipe(Effect.provide(minuteLayer(minutes, generated)));

        expect(yield* Deferred.isDone(minutes)).toBe(false);
        expect(yield* Ref.get(generated)).toBe(0);
        expect(published).toStrictEqual([]);
      }),
    { timeout: 60_000 },
  );

  it.effect(
    "shares the agenda the hook hands back with the members in the room",
    () =>
      Effect.gen(function* () {
        const minutes = yield* Deferred.make<OnLiveMinuteOptions>();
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
              circleMembers: [],
              away,
              offRecord: Effect.succeed(false),
            }),
          );

          const first = yield* Deferred.await(shared);

          yield* Fiber.interrupt(fiber);

          return first;
        }).pipe(
          Effect.provide(
            minuteLayer(minutes, generated, { echoes: [], agenda: Option.some(AGENDA) }),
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
});
