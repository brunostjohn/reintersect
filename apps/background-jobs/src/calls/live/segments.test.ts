import type {
  CallEcho,
  CircleMember,
  ListenerCall,
  ListeningCall,
  LiveSegmentDraft,
  OnLiveSegmentOptions,
  RoomPublishOptions,
  RoomSession,
} from "#calls/live/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaConnectionError, PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { openListenSession } from "@reintersect/effect/calls";
import {
  CALL_AWAY_UNTIL_ATTRIBUTE,
  CALL_ECHO_TOPIC,
  CALL_MOMENT_TOPIC,
  CALL_TRANSCRIPT_SEGMENT_TOPIC,
} from "@reintersect/effect/schema/callLive";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID } from "@reintersect/zero/test";
import { Array, Duration, Effect, Fiber, Layer, Option, Stream, TestClock } from "effect";
import { CallTestLayer, seedCall, seedListenSession, seedSegments } from "#calls/callTestFixtures";
import { makeAwayTracker } from "#calls/live/away";
import { CallLiveHooks, QUIET_MINUTE } from "#calls/live/hooks";
import { listMoments } from "#calls/live/momentStore";
import { makeSegmentWriter } from "#calls/live/segments";
import { readLiveWindow } from "#calls/live/window";

const NOW_MS = Date.parse("2026-09-22T10:05:00.000Z");

const circleCallFor = (callId: string): ListenerCall => ({
  callId,
  roomName: `call_${callId}`,
  organizationId: "organization",
  teamId: "team",
  postId: `${callId}-post`,
  teamSlug: "all-hands",
  createdByMemberId: BRUNO_MEMBER_ID,
  createdByUserId: "user",
});

const callFor = (callId: string): ListeningCall => ({
  ...circleCallFor(callId),
  circle: Option.some(circleCallFor(callId)),
});

const ECHO: CallEcho = {
  id: "memory-1",
  kind: "decision",
  text: "Ship the search rewrite on Friday",
  quote: "Let's ship it Friday",
  permalink: null,
  observedAt: new Date("2026-09-03T10:00:00.000Z"),
  sourceLabel: null,
  memberId: null,
  action: null,
  atMs: null,
};

const circleMember = (memberId: string, firstName: string): CircleMember => ({
  memberId,
  firstName,
  name: firstName,
  inCircle: true,
});

const CIRCLE = [circleMember(BRUNO_MEMBER_ID, "Bruno"), circleMember(FABIA_MEMBER_ID, "Fabia")];

const makeSession = (callId: string) => {
  const published: RoomPublishOptions[] = [];

  const session: RoomSession = {
    events: Stream.empty,
    publish: (options) => Effect.sync(() => void published.push(options)),
    remoteIdentities: Effect.succeed([
      { identity: `member:${BRUNO_MEMBER_ID}`, kind: "member", microphone: true },
      { identity: `member:${FABIA_MEMBER_ID}`, kind: "member", microphone: true },
      { identity: `guest:${callId}-guest`, kind: "guest", microphone: true },
    ]),
  };

  return { session, published };
};

const hooksLayer = (
  onSegment: (options: OnLiveSegmentOptions) => Effect.Effect<Option.Option<CallEcho>>,
) =>
  Layer.succeed(CallLiveHooks, {
    onSegment,
    onMinute: () => Effect.succeed(QUIET_MINUTE),
    onGuestJoined: () => Effect.succeedNone,
  });

const draft = (callId: string, index: number): LiveSegmentDraft => ({
  id: `draft-${index}`,
  trackSid: "TR_bruno_mic",
  participantId: `${callId}-member`,
  participantIdentity: `member:${BRUNO_MEMBER_ID}`,
  name: "Bruno",
  startMs: 60_000 + index * 2000,
  endMs: 61_000 + index * 2000,
  text: `Line number ${index}`,
  confidence: 0.9,
  wordCount: 3,
  final: true,
});

const openSession = Effect.fn("test.openSession")(function* (callId: string, runId = "run-2") {
  const opened = yield* openListenSession({ callId, runId, nowMs: NOW_MS });

  return { ...opened, runId, startedAtMs: NOW_MS };
});

const realPause = Effect.promise(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

const segmentPublishes = (published: ReadonlyArray<RoomPublishOptions>) =>
  Array.filter(published, ({ topic }) => topic === CALL_TRANSCRIPT_SEGMENT_TOPIC);

const connectionFailure = new PrismaConnectionError({
  cause: new Prisma.PrismaClientKnownRequestError("Timed out fetching a connection", {
    code: "P2024",
    clientVersion: "7",
  }),
  operation: "createMany",
  model: "CallTranscriptSegment",
});

interface InsertArgs {
  readonly data: ReadonlyArray<{ readonly id: string }>;
}

type InsertFault = (ids: ReadonlyArray<string>, attempt: number) => boolean;

const withFlakyInserts = Effect.fn("test.withFlakyInserts")(function* (shouldFail: InsertFault) {
  const db = yield* PrismaService;

  const attempts: string[][] = [];

  const createMany = (args: InsertArgs) => {
    const ids = Array.map(args.data, ({ id }) => id);

    return Effect.sync(() => attempts.push(ids)).pipe(
      Effect.flatMap((attempt) =>
        Effect.if(shouldFail(ids, attempt), {
          onTrue: () => Effect.fail(connectionFailure),
          onFalse: () => db.callTranscriptSegment.createMany(args as never),
        }),
      ),
    );
  };

  const flaky = {
    ...db,
    callTranscriptSegment: { ...db.callTranscriptSegment, createMany },
  } as never;

  return { attempts, provide: Effect.provideService(PrismaService, flaky) };
});

const driveClockUntil = (done: Effect.Effect<boolean>) =>
  TestClock.adjust(Duration.seconds(1)).pipe(
    Effect.zipRight(realPause),
    Effect.zipRight(done),
    Effect.repeat({ until: (finished) => finished, times: 40 }),
  );

const hasEnded = <A, E>(fiber: Fiber.Fiber<A, E>) =>
  Fiber.poll(fiber).pipe(Effect.map(Option.isSome));

const recordingHooks = (calls: OnLiveSegmentOptions[]) =>
  hooksLayer((options) =>
    Effect.sync(() => {
      calls.push(options);

      return Option.none<CallEcho>();
    }),
  ).pipe(Layer.provideMerge(CallTestLayer));

describe("makeSegmentWriter", () => {
  it.effect(
    "continues the sequence after an earlier run and persists each batch once",
    () => {
      const callId = "live-writer-seq";
      const calls: OnLiveSegmentOptions[] = [];
      const { session, published } = makeSession(callId);

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedCall({ callId, status: "live", transcriptVersion: 1 });

        const earlier = yield* seedListenSession({
          callId,
          runId: "run-1",
          startedAt: new Date(NOW_MS - 60_000),
          endedAt: new Date(NOW_MS - 1000),
        });

        yield* seedSegments({
          callId,
          listenSessionId: earlier.id,
          transcriptVersion: 1,
          participantId: `${callId}-member`,
          trackSid: "TR_old",
          lines: [
            { startMs: 0, endMs: 1000, text: "First" },
            { startMs: 1000, endMs: 2000, text: "Second" },
            { startMs: 2000, endMs: 3000, text: "Third" },
          ],
        });

        const listen = yield* openSession(callId);
        const writer = yield* makeSegmentWriter({
          call: callFor(callId),
          session,
          listen,
          circleMembers: CIRCLE,
          away: yield* makeAwayTracker,
        });

        yield* writer.offer(draft(callId, 0));
        yield* writer.offer(draft(callId, 1));
        yield* writer.flush;

        const rows = yield* db.callTranscriptSegment.findMany({
          where: { callId, listenSessionId: listen.sessionId },
          orderBy: { seq: "asc" },
          select: { id: true, seq: true, trackSid: true, confidence: true, wordCount: true },
        });
        const opened = yield* db.callListenSession.findUniqueOrThrow({
          where: { id: listen.sessionId },
          select: { segmentCount: true },
        });

        expect(listen.nextSeq).toBe(3);
        expect(rows).toEqual([
          { id: "draft-0", seq: 3, trackSid: "TR_bruno_mic", confidence: 0.9, wordCount: 3 },
          { id: "draft-1", seq: 4, trackSid: "TR_bruno_mic", confidence: 0.9, wordCount: 3 },
        ]);
        expect(opened.segmentCount).toBe(2);
        expect(yield* writer.segmentCount).toBe(2);
        expect(Array.map(segmentPublishes(published), ({ payload }) => payload)).toEqual([
          expect.objectContaining({ id: "draft-0", seq: 3, final: true }),
          expect.objectContaining({ id: "draft-1", seq: 4, final: true }),
        ]);
        expect(Array.map(calls, ({ segment }) => segment.seq)).toEqual([3, 4]);
        expect(calls[1]?.window.map(({ id }) => id)).toEqual(["draft-0", "draft-1"]);
        expect(calls[0]).toMatchObject({ callId, transcriptVersion: 1 });
      }).pipe(Effect.scoped, Effect.provide(recordingHooks(calls)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "publishes the segment before a slow hook and moves on once the hook times out",
    () => {
      const callId = "live-writer-slow";
      const { session, published } = makeSession(callId);

      return Effect.gen(function* () {
        yield* seedCall({ callId, status: "live" });

        const listen = yield* openSession(callId);
        const writer = yield* makeSegmentWriter({
          call: callFor(callId),
          session,
          listen,
          circleMembers: CIRCLE,
          away: yield* makeAwayTracker,
        });

        yield* writer.offer(draft(callId, 0));

        const flushing = yield* Effect.fork(writer.flush);

        yield* realPause.pipe(
          Effect.repeat({ until: () => segmentPublishes(published).length > 0, times: 250 }),
        );

        expect(segmentPublishes(published)).toHaveLength(1);
        expect(Option.isNone(yield* Fiber.poll(flushing))).toBe(true);

        yield* TestClock.adjust(Duration.seconds(1)).pipe(
          Effect.zipRight(realPause),
          Effect.zipRight(Fiber.poll(flushing)),
          Effect.repeat({ until: Option.isSome, times: 30 }),
        );
        yield* Fiber.join(flushing);

        expect(Array.filter(published, ({ topic }) => topic === CALL_ECHO_TOPIC)).toEqual([]);
      }).pipe(
        Effect.scoped,
        Effect.provide(hooksLayer(() => Effect.never).pipe(Layer.provideMerge(CallTestLayer))),
      );
    },
    { timeout: 60_000 },
  );

  it.effect(
    "sends an echo to the members in the room and never to guests",
    () => {
      const callId = "live-writer-echo";
      const { session, published } = makeSession(callId);

      return Effect.gen(function* () {
        yield* seedCall({ callId, status: "live" });

        const listen = yield* openSession(callId);
        const writer = yield* makeSegmentWriter({
          call: callFor(callId),
          session,
          listen,
          circleMembers: CIRCLE,
          away: yield* makeAwayTracker,
        });

        yield* writer.offer(draft(callId, 0));
        yield* writer.flush;

        const echoes = Array.filter(published, ({ topic }) => topic === CALL_ECHO_TOPIC);

        expect(echoes).toEqual([
          {
            topic: CALL_ECHO_TOPIC,
            payload: { ...ECHO, observedAt: "2026-09-03T10:00:00.000Z" },
            destinationIdentities: [`member:${BRUNO_MEMBER_ID}`, `member:${FABIA_MEMBER_ID}`],
          },
        ]);
      }).pipe(
        Effect.scoped,
        Effect.provide(
          hooksLayer(() => Effect.succeed(Option.some(ECHO))).pipe(
            Layer.provideMerge(CallTestLayer),
          ),
        ),
      );
    },
    { timeout: 60_000 },
  );

  it.effect(
    "retries a failed insert and fans each segment out once it lands",
    () => {
      const callId = "live-writer-retry";
      const calls: OnLiveSegmentOptions[] = [];
      const { session, published } = makeSession(callId);

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedCall({ callId, status: "live" });

        const listen = yield* openSession(callId);
        const inserts = yield* withFlakyInserts((_, attempt) => attempt <= 2);
        const writer = yield* makeSegmentWriter({
          call: callFor(callId),
          session,
          listen,
          circleMembers: CIRCLE,
          away: yield* makeAwayTracker,
        }).pipe(inserts.provide);

        yield* writer.offer(draft(callId, 0));
        yield* writer.offer(draft(callId, 1));

        const flushing = yield* Effect.fork(writer.flush);

        yield* driveClockUntil(hasEnded(flushing));
        yield* Fiber.join(flushing);

        const rows = yield* db.callTranscriptSegment.findMany({
          where: { callId },
          orderBy: { seq: "asc" },
          select: { id: true, seq: true },
        });
        const opened = yield* db.callListenSession.findUniqueOrThrow({
          where: { id: listen.sessionId },
          select: { segmentCount: true },
        });

        expect(inserts.attempts).toEqual([
          ["draft-0", "draft-1"],
          ["draft-0", "draft-1"],
          ["draft-0", "draft-1"],
        ]);
        expect(rows).toEqual([
          { id: "draft-0", seq: listen.nextSeq },
          { id: "draft-1", seq: listen.nextSeq + 1 },
        ]);
        expect(opened.segmentCount).toBe(2);
        expect(yield* writer.segmentCount).toBe(2);
        expect(Array.map(segmentPublishes(published), ({ payload }) => payload)).toEqual([
          expect.objectContaining({ id: "draft-0", seq: listen.nextSeq }),
          expect.objectContaining({ id: "draft-1", seq: listen.nextSeq + 1 }),
        ]);
        expect(Array.map(calls, ({ segment }) => segment.id)).toEqual(["draft-0", "draft-1"]);
      }).pipe(Effect.scoped, Effect.provide(recordingHooks(calls)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "fans out nothing from a batch that never lands and keeps writing the next one",
    () => {
      const callId = "live-writer-lost";
      const calls: OnLiveSegmentOptions[] = [];
      const { session, published } = makeSession(callId);

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedCall({ callId, status: "live" });

        const listen = yield* openSession(callId);
        const inserts = yield* withFlakyInserts((ids) => Array.contains(ids, "draft-0"));
        const writer = yield* makeSegmentWriter({
          call: callFor(callId),
          session,
          listen,
          circleMembers: CIRCLE,
          away: yield* makeAwayTracker,
        }).pipe(inserts.provide);

        yield* writer.offer(draft(callId, 0));
        yield* driveClockUntil(Effect.sync(() => inserts.attempts.length >= 4));
        yield* writer.offer(draft(callId, 1));

        const flushing = yield* Effect.fork(writer.flush);

        yield* driveClockUntil(hasEnded(flushing));
        yield* Fiber.join(flushing);

        const rows = yield* db.callTranscriptSegment.findMany({
          where: { callId },
          orderBy: { seq: "asc" },
          select: { id: true, seq: true },
        });
        const opened = yield* db.callListenSession.findUniqueOrThrow({
          where: { id: listen.sessionId },
          select: { segmentCount: true },
        });
        const window = yield* readLiveWindow(callId, { sinceMs: 0 });

        expect(inserts.attempts).toEqual([
          ["draft-0"],
          ["draft-0"],
          ["draft-0"],
          ["draft-0"],
          ["draft-1"],
        ]);
        expect(rows).toEqual([{ id: "draft-1", seq: listen.nextSeq + 1 }]);
        expect(opened.segmentCount).toBe(1);
        expect(yield* writer.segmentCount).toBe(1);
        expect(Array.map(segmentPublishes(published), ({ payload }) => payload)).toEqual([
          expect.objectContaining({ id: "draft-1" }),
        ]);
        expect(Array.map(calls, ({ segment }) => segment.id)).toEqual(["draft-1"]);
        expect(calls[0]?.window.map(({ id }) => id)).toEqual(["draft-1"]);
        expect(Array.map(window, ({ id }) => id)).toEqual(["draft-1"]);
      }).pipe(Effect.scoped, Effect.provide(recordingHooks(calls)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "stores and sends the moments a final carries to the members in the room",
    () => {
      const callId = "live-writer-moments";
      const { session, published } = makeSession(callId);

      return Effect.gen(function* () {
        yield* seedCall({ callId, status: "live" });

        const listen = yield* openSession(callId);
        const writer = yield* makeSegmentWriter({
          call: callFor(callId),
          session,
          listen,
          circleMembers: CIRCLE,
          away: yield* makeAwayTracker,
        });

        yield* writer.offer({ ...draft(callId, 0), text: "We decided, Fabia takes the invoices." });
        yield* writer.offer(draft(callId, 1));
        yield* writer.flush;

        const moments = Array.filter(published, ({ topic }) => topic === CALL_MOMENT_TOPIC);
        const members = [`member:${BRUNO_MEMBER_ID}`, `member:${FABIA_MEMBER_ID}`];

        expect(
          Array.map(moments, ({ payload, destinationIdentities }) => [
            payload,
            destinationIdentities,
          ]),
        ).toEqual([
          [expect.objectContaining({ id: "draft-0_agreement", kind: "agreement" }), members],
          [
            expect.objectContaining({
              id: "draft-0_mention",
              kind: "mention",
              mentionedMemberId: FABIA_MEMBER_ID,
              seq: listen.nextSeq,
              atMs: 60_000,
            }),
            members,
          ],
        ]);
        expect(Array.map(yield* listMoments(callId), ({ id }) => id)).toEqual([
          "draft-0_agreement",
          "draft-0_mention",
        ]);
      }).pipe(Effect.scoped, Effect.provide(recordingHooks([])));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a note only while the person it is for is out of the room",
    () => {
      const notesHeard = Effect.fn("test.notesHeard")(function* (callId: string, away: boolean) {
        const { session, published } = makeSession(callId);

        yield* seedCall({ callId, status: "live" });

        const listen = yield* openSession(callId, `${callId}-run`);
        const tracker = yield* makeAwayTracker;

        yield* Effect.when(
          tracker.update(`member:${FABIA_MEMBER_ID}`, {
            [CALL_AWAY_UNTIL_ATTRIBUTE]: String(Date.parse("2100-01-01T00:00:00.000Z")),
          }),
          () => away,
        );

        const writer = yield* makeSegmentWriter({
          call: callFor(callId),
          session,
          listen,
          circleMembers: CIRCLE,
          away: tracker,
        });

        yield* writer.offer({
          ...draft(callId, 0),
          id: `${callId}-draft`,
          text: "Note for Fabia: the pricing page needs the new tiers.",
        });
        yield* writer.flush;

        return Array.filterMap(published, ({ topic, payload }) =>
          topic === CALL_MOMENT_TOPIC && (payload as { kind?: string }).kind === "note"
            ? Option.some(payload)
            : Option.none(),
        );
      });

      return Effect.gen(function* () {
        expect(yield* notesHeard("live-writer-note-present", false)).toEqual([]);
        expect(yield* notesHeard("live-writer-note-away", true)).toEqual([
          expect.objectContaining({
            id: "live-writer-note-away-draft_note",
            mentionedMemberId: FABIA_MEMBER_ID,
          }),
        ]);
      }).pipe(Effect.scoped, Effect.provide(recordingHooks([])));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "hears a note whose name was said alone in the line before",
    () =>
      Effect.gen(function* () {
        const callId = "live-writer-held-note";
        const { session } = makeSession(callId);

        yield* seedCall({ callId, status: "live" });

        const listen = yield* openSession(callId, `${callId}-run`);
        const tracker = yield* makeAwayTracker;

        yield* tracker.update(`member:${FABIA_MEMBER_ID}`, {
          [CALL_AWAY_UNTIL_ATTRIBUTE]: String(Date.parse("2100-01-01T00:00:00.000Z")),
        });

        const writer = yield* makeSegmentWriter({
          call: callFor(callId),
          session,
          listen,
          circleMembers: CIRCLE,
          away: tracker,
        });

        yield* writer.offer({ ...draft(callId, 0), id: `${callId}-name`, text: "Note for Fabia." });
        yield* writer.offer({
          ...draft(callId, 1),
          id: `${callId}-body`,
          text: "The digest needs a quiet hours setting before we ship it.",
        });
        yield* writer.flush;

        const notes = Array.filter(yield* listMoments(callId), ({ kind }) => kind === "note");

        expect(notes).toEqual([
          expect.objectContaining({
            id: `${callId}-name_note`,
            seq: listen.nextSeq,
            atMs: 60_000,
            mentionedMemberId: FABIA_MEMBER_ID,
            text: "Note for Fabia. The digest needs a quiet hours setting before we ship it.",
          }),
        ]);
      }).pipe(Effect.scoped, Effect.provide(recordingHooks([]))),
    { timeout: 60_000 },
  );
});
