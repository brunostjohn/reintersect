import type { CallProcessingStatus, CallStatus } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CALL_MAX_DURATION_MS } from "@reintersect/effect/calls";
import {
  LIVEKIT_TRACK_SOURCE_MICROPHONE,
  LIVEKIT_TRACK_TYPE_AUDIO,
  LiveKit,
  LiveKitError,
  type LiveKitParticipant,
} from "@reintersect/effect/services";
import { AnalyticsTestLayer } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID } from "@reintersect/zero/test";
import { ConfigProvider, Effect, Layer, Option, TestClock } from "effect";
import { CallTestLayer, seedCall } from "#calls/callTestFixtures";
import { callListenerLease } from "#calls/live/lease";
import { CallSideEffectsLive } from "#calls/sideEffects";
import { ReconcileCalls } from "#jobs/reconcileCalls";
import { CallSchedulingTest } from "#testFixtures/callScheduling";

const NOW_MS = Date.parse("2026-09-22T12:00:00.000Z");
const MINUTE_MS = 60_000;
const LIVEKIT_AGENT_KIND = 4;

const participant = (
  sid: string,
  identity: string,
  trackSids: ReadonlyArray<string> = [],
): LiveKitParticipant => ({
  sid,
  identity,
  name: identity,
  kind: 0,
  metadata: "",
  attributes: {},
  joinedAtMs: null,
  tracks: trackSids.map((trackSid) => ({
    sid: trackSid,
    type: LIVEKIT_TRACK_TYPE_AUDIO,
    source: LIVEKIT_TRACK_SOURCE_MICROPHONE,
    muted: false,
  })),
});

const listenerParticipant = (callId: string): LiveKitParticipant => ({
  ...participant(`PA_listener_${callId}`, `agent:${callId}`),
  kind: LIVEKIT_AGENT_KIND,
});

const makeLiveKit = (rooms: Readonly<Record<string, ReadonlyArray<LiveKitParticipant>>>) => {
  const removed: unknown[] = [];
  const deleted: string[] = [];

  const layer = Layer.succeed(LiveKit, {
    listRooms: (names?: ReadonlyArray<string>) =>
      Effect.succeed(
        Object.keys(rooms)
          .filter((name) => names === undefined || names.includes(name))
          .map((name) => ({ sid: `RM_${name}`, name, numParticipants: 0, metadata: "" })),
      ),
    listParticipants: (room: string) =>
      room in rooms
        ? Effect.succeed(rooms[room])
        : Effect.fail(
            new LiveKitError({ operation: "listParticipants", message: "gone", code: "not_found" }),
          ),
    removeParticipant: (target: unknown) => Effect.sync(() => void removed.push(target)),
    deleteRoom: (room: string) => Effect.sync(() => void deleted.push(room)),
  } as unknown as LiveKit);

  return { removed, deleted, layer };
};

const testLayer = (liveKit: ReturnType<typeof makeLiveKit>) =>
  Layer.mergeAll(CallSideEffectsLive, liveKit.layer, AnalyticsTestLayer).pipe(
    Layer.provideMerge(CallTestLayer),
  );

interface SeedStateOptions {
  readonly callId: string;
  readonly status: CallStatus;
  readonly processingStatus?: CallProcessingStatus;
  readonly startedAtMs?: number | null;
  readonly lastMemberLeftAtMs?: number | null;
  readonly createdAtMs?: number;
  readonly scheduledForMs?: number;
  readonly durationMinutes?: number;
  readonly updatedAtMs?: number;
  readonly recapShareToken?: string;
}

const seedState = Effect.fn("test.seedState")(function* (options: SeedStateOptions) {
  const db = yield* PrismaService;

  const closed = options.status === "ended" || options.status === "cancelled";
  const startedAtMs =
    options.startedAtMs === undefined ? NOW_MS - 30 * MINUTE_MS : options.startedAtMs;

  yield* seedCall({
    callId: options.callId,
    status: options.status,
    processingStatus: options.processingStatus ?? "pending",
  });
  yield* db.call.update({
    where: { id: options.callId },
    data: {
      startedAt: startedAtMs === null ? null : new Date(startedAtMs),
      endedAt: closed ? new Date(NOW_MS - 5 * MINUTE_MS) : null,
      durationSeconds: closed ? 600 : null,
      lastMemberLeftAt:
        options.lastMemberLeftAtMs == null ? null : new Date(options.lastMemberLeftAtMs),
      ...(options.createdAtMs === undefined ? {} : { createdAt: new Date(options.createdAtMs) }),
      ...(options.scheduledForMs === undefined
        ? {}
        : {
            scheduledFor: new Date(options.scheduledForMs),
            durationMinutes: options.durationMinutes ?? null,
          }),
      ...(options.updatedAtMs === undefined ? {} : { updatedAt: new Date(options.updatedAtMs) }),
      ...(options.recapShareToken === undefined
        ? {}
        : { recapShareToken: options.recapShareToken }),
    },
  });
});

const openSession = (callId: string, participantId: string, participantSid: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.callParticipantSession.create({
      data: { callId, participantId, participantSid, joinedAt: new Date(NOW_MS - 20 * MINUTE_MS) },
    }),
  );

const callRow = (callId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.call.findUniqueOrThrow({
      where: { id: callId },
      select: {
        status: true,
        endReason: true,
        processingStatus: true,
        processingAttempt: true,
        presentMemberCount: true,
      },
    }),
  );

const runReconcile = ReconcileCalls.run({}, Option.none());

describe("ReconcileCalls", () => {
  it.effect(
    "closes phantom sessions and opens live ones",
    () => {
      const liveKit = makeLiveKit({
        "call_rec-phantom": [
          participant("PA_fabia", `member:${FABIA_MEMBER_ID}`, ["TR_fabia_mic"]),
        ],
      });

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW_MS);
        yield* seedState({ callId: "rec-phantom", status: "live" });
        yield* openSession("rec-phantom", "rec-phantom-member", "PA_bruno_gone");

        yield* runReconcile;

        const sessions = yield* db.callParticipantSession.findMany({
          where: { callId: "rec-phantom" },
          orderBy: { participantSid: "asc" },
          select: { participantSid: true, leftReason: true },
        });

        expect(sessions).toEqual([
          { participantSid: "PA_bruno_gone", leftReason: "reconciled" },
          { participantSid: "PA_fabia", leftReason: null },
        ]);
        expect(yield* callRow("rec-phantom")).toMatchObject({
          status: "live",
          presentMemberCount: 1,
        });
        expect(liveKit.deleted).toEqual([]);
      }).pipe(Effect.provide(testLayer(liveKit)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "removes guests left in a room without a member",
    () => {
      const liveKit = makeLiveKit({
        "call_rec-guest": [participant("PA_guest", "guest:rec-guest-guest")],
      });

      return Effect.gen(function* () {
        yield* TestClock.setTime(NOW_MS);
        yield* seedState({
          callId: "rec-guest",
          status: "live",
          lastMemberLeftAtMs: NOW_MS - MINUTE_MS,
        });

        yield* runReconcile;

        expect(liveKit.removed).toEqual([
          { room: "call_rec-guest", identity: "guest:rec-guest-guest" },
        ]);
        expect(yield* callRow("rec-guest")).toMatchObject({
          status: "live",
          presentMemberCount: 0,
        });
      }).pipe(Effect.provide(testLayer(liveKit)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "ends a wound-down call whose room is gone and one past the duration cap",
    () => {
      const liveKit = makeLiveKit({
        "call_rec-cap": [participant("PA_bruno", `member:${BRUNO_MEMBER_ID}`)],
      });

      return Effect.gen(function* () {
        const scheduling = yield* CallSchedulingTest;

        yield* TestClock.setTime(NOW_MS);
        yield* seedState({
          callId: "rec-wind",
          status: "live",
          lastMemberLeftAtMs: NOW_MS - 6 * MINUTE_MS,
        });
        yield* seedState({
          callId: "rec-cap",
          status: "live",
          startedAtMs: NOW_MS - CALL_MAX_DURATION_MS - MINUTE_MS,
        });

        yield* runReconcile;

        expect(yield* callRow("rec-wind")).toMatchObject({
          status: "ended",
          endReason: "roomFinished",
          processingStatus: "transcribing",
        });
        expect(yield* callRow("rec-cap")).toMatchObject({
          status: "ended",
          endReason: "maxDuration",
        });
        expect(yield* scheduling.getScheduled).toEqual(
          expect.arrayContaining([
            {
              kind: "finalize",
              options: { callId: "rec-wind", attempt: 0, processingAttempt: 0, delayMs: 120_000 },
            },
            {
              kind: "finalize",
              options: { callId: "rec-cap", attempt: 0, processingAttempt: 0, delayMs: 120_000 },
            },
          ]),
        );
      }).pipe(Effect.provide(testLayer(liveKit)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "ends a wound-down call whose room holds only its listener and deletes the room",
    () => {
      const liveKit = makeLiveKit({
        "call_rec-agent-only": [listenerParticipant("rec-agent-only")],
      });

      return Effect.gen(function* () {
        yield* TestClock.setTime(NOW_MS);
        yield* seedState({
          callId: "rec-agent-only",
          status: "live",
          lastMemberLeftAtMs: NOW_MS - 6 * MINUTE_MS,
        });

        yield* runReconcile;

        expect(yield* callRow("rec-agent-only")).toMatchObject({
          status: "ended",
          endReason: "roomFinished",
        });
        expect(liveKit.deleted).toContain("call_rec-agent-only");
      }).pipe(Effect.provide(testLayer(liveKit)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a member-less call open while its room still exists",
    () => {
      const liveKit = makeLiveKit({ "call_rec-lingering": [] });

      return Effect.gen(function* () {
        yield* TestClock.setTime(NOW_MS);
        yield* seedState({
          callId: "rec-lingering",
          status: "live",
          lastMemberLeftAtMs: NOW_MS - 6 * MINUTE_MS,
        });

        yield* runReconcile;

        expect(yield* callRow("rec-lingering")).toMatchObject({ status: "live" });
      }).pipe(Effect.provide(testLayer(liveKit)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "cancels an instant call nobody joined",
    () => {
      const liveKit = makeLiveKit({});

      return Effect.gen(function* () {
        yield* TestClock.setTime(NOW_MS);
        yield* seedState({
          callId: "rec-never",
          status: "scheduled",
          startedAtMs: null,
          createdAtMs: NOW_MS - 11 * MINUTE_MS,
        });
        yield* seedState({
          callId: "rec-fresh",
          status: "scheduled",
          startedAtMs: null,
          createdAtMs: NOW_MS - 2 * MINUTE_MS,
        });

        yield* runReconcile;

        expect(yield* callRow("rec-never")).toMatchObject({
          status: "cancelled",
          endReason: "neverJoined",
          processingStatus: "skipped",
        });
        expect(yield* callRow("rec-fresh")).toMatchObject({ status: "scheduled" });
      }).pipe(Effect.provide(testLayer(liveKit)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "cancels a scheduled call nobody joined once its window and grace have passed",
    () => {
      const liveKit = makeLiveKit({});

      return Effect.gen(function* () {
        yield* TestClock.setTime(NOW_MS);
        yield* seedState({
          callId: "rec-no-show",
          status: "scheduled",
          startedAtMs: null,
          createdAtMs: NOW_MS - 24 * 60 * MINUTE_MS,
          scheduledForMs: NOW_MS - 120 * MINUTE_MS,
          durationMinutes: 30,
        });
        yield* seedState({
          callId: "rec-long",
          status: "scheduled",
          startedAtMs: null,
          createdAtMs: NOW_MS - 24 * 60 * MINUTE_MS,
          scheduledForMs: NOW_MS - 120 * MINUTE_MS,
          durationMinutes: 90,
        });
        yield* seedState({
          callId: "rec-late",
          status: "scheduled",
          startedAtMs: null,
          createdAtMs: NOW_MS - 24 * 60 * MINUTE_MS,
          scheduledForMs: NOW_MS - 10 * MINUTE_MS,
        });

        yield* runReconcile;

        expect(yield* callRow("rec-no-show")).toMatchObject({
          status: "cancelled",
          endReason: "neverJoined",
        });
        expect(yield* callRow("rec-long")).toMatchObject({ status: "scheduled" });
        expect(yield* callRow("rec-late")).toMatchObject({ status: "scheduled" });
      }).pipe(Effect.provide(testLayer(liveKit)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "refreshes a shared public recap when a stuck call is requeued",
    () => {
      const liveKit = makeLiveKit({});

      return Effect.gen(function* () {
        const scheduling = yield* CallSchedulingTest;

        yield* TestClock.setTime(NOW_MS);
        yield* seedState({
          callId: "rec-stuck-shared",
          status: "ended",
          processingStatus: "summarizing",
          updatedAtMs: NOW_MS - 21 * MINUTE_MS,
          recapShareToken: "S".repeat(43),
        });

        yield* runReconcile;

        expect(yield* scheduling.getScheduled).toContainEqual({
          kind: "publicRecapRevalidation",
          options: { callIds: ["rec-stuck-shared"], delayMs: 0 },
        });
      }).pipe(Effect.provide(testLayer(liveKit)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "re-finalizes stuck transcribing calls and re-schedules stuck summaries under a new attempt",
    () => {
      const liveKit = makeLiveKit({});

      return Effect.gen(function* () {
        const scheduling = yield* CallSchedulingTest;

        yield* TestClock.setTime(NOW_MS);
        yield* seedState({
          callId: "rec-stuck",
          status: "ended",
          processingStatus: "transcribing",
          updatedAtMs: NOW_MS - 21 * MINUTE_MS,
        });
        yield* seedState({
          callId: "rec-summary",
          status: "ended",
          processingStatus: "summarizing",
          updatedAtMs: NOW_MS - 21 * MINUTE_MS,
        });
        yield* seedState({
          callId: "rec-recent",
          status: "ended",
          processingStatus: "transcribing",
          updatedAtMs: NOW_MS - 11 * MINUTE_MS,
        });

        yield* runReconcile;

        expect(yield* callRow("rec-stuck")).toMatchObject({
          processingStatus: "transcribing",
          processingAttempt: 1,
        });
        expect(yield* callRow("rec-summary")).toMatchObject({ processingAttempt: 1 });
        expect(yield* callRow("rec-recent")).toMatchObject({
          processingStatus: "transcribing",
          processingAttempt: 0,
        });

        const scheduled = yield* scheduling.getScheduled;

        expect(scheduled).toHaveLength(2);
        expect(scheduled).toEqual(
          expect.arrayContaining([
            {
              kind: "finalize",
              options: { callId: "rec-stuck", attempt: 0, processingAttempt: 1, delayMs: 0 },
            },
            {
              kind: "summarize",
              options: { callId: "rec-summary", transcriptVersion: 0, processingAttempt: 1 },
            },
          ]),
        );
      }).pipe(Effect.provide(testLayer(liveKit)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "deletes rooms left behind by closed calls",
    () => {
      const liveKit = makeLiveKit({ "call_rec-orphan": [], call_unknown: [], "other-room": [] });

      return Effect.gen(function* () {
        yield* TestClock.setTime(NOW_MS);
        yield* seedState({ callId: "rec-orphan", status: "ended", processingStatus: "ready" });

        yield* runReconcile;

        expect(liveKit.deleted).toEqual(["call_rec-orphan"]);
      }).pipe(Effect.provide(testLayer(liveKit)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "dispatches a listener for a live call nobody is listening to",
    () => {
      const liveKit = makeLiveKit({
        "call_rec-unheard": [participant("PA_bruno", `member:${BRUNO_MEMBER_ID}`)],
      });

      return Effect.gen(function* () {
        const scheduling = yield* CallSchedulingTest;

        yield* TestClock.setTime(NOW_MS);
        yield* seedState({ callId: "rec-unheard", status: "live" });

        yield* runReconcile;

        expect(yield* scheduling.getScheduled).toContainEqual({
          kind: "listen",
          options: { callId: "rec-unheard", dispatchedAtMs: NOW_MS },
        });
      }).pipe(Effect.provide(testLayer(liveKit)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "dispatches no listener into a room with no people in it",
    () => {
      const liveKit = makeLiveKit({
        "call_rec-listener-only": [listenerParticipant("rec-listener-only")],
        "call_rec-empty": [],
      });

      return Effect.gen(function* () {
        const scheduling = yield* CallSchedulingTest;

        yield* TestClock.setTime(NOW_MS);
        yield* seedState({
          callId: "rec-listener-only",
          status: "live",
          lastMemberLeftAtMs: NOW_MS - MINUTE_MS,
        });
        yield* seedState({
          callId: "rec-empty",
          status: "live",
          lastMemberLeftAtMs: NOW_MS - MINUTE_MS,
        });

        yield* runReconcile;

        expect(yield* callRow("rec-listener-only")).toMatchObject({ status: "live" });
        expect(yield* callRow("rec-empty")).toMatchObject({ status: "live" });
        expect((yield* scheduling.getScheduled).filter(({ kind }) => kind === "listen")).toEqual(
          [],
        );
      }).pipe(Effect.provide(testLayer(liveKit)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a live call alone while its listener holds the lease",
    () => {
      const liveKit = makeLiveKit({
        "call_rec-heard": [participant("PA_bruno", `member:${BRUNO_MEMBER_ID}`)],
      });

      return Effect.gen(function* () {
        const scheduling = yield* CallSchedulingTest;

        yield* TestClock.setTime(NOW_MS);
        yield* seedState({ callId: "rec-heard", status: "live" });

        const lease = yield* callListenerLease("rec-heard");

        yield* lease.lock;
        yield* runReconcile;

        expect((yield* scheduling.getScheduled).filter(({ kind }) => kind === "listen")).toEqual(
          [],
        );
      }).pipe(Effect.scoped, Effect.provide(testLayer(liveKit)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "dispatches no listener while live calls are off",
    () => {
      const liveKit = makeLiveKit({
        "call_rec-unlistened": [participant("PA_bruno", `member:${BRUNO_MEMBER_ID}`)],
      });

      return Effect.gen(function* () {
        const scheduling = yield* CallSchedulingTest;

        yield* TestClock.setTime(NOW_MS);
        yield* seedState({ callId: "rec-unlistened", status: "live" });

        yield* runReconcile.pipe(
          Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["IN_PLAYWRIGHT", "true"]]))),
        );

        expect((yield* scheduling.getScheduled).filter(({ kind }) => kind === "listen")).toEqual(
          [],
        );
      }).pipe(Effect.provide(testLayer(liveKit)));
    },
    { timeout: 60_000 },
  );
});
