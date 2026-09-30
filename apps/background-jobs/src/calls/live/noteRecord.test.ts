import type { RecordMemoriesOptions } from "@reintersect/agent-memory";
import type { CallMoment, ListenerCall, LiveTranscriptSegment } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { callLiveNoteKey } from "@reintersect/effect/calls";
import { RedisClientService } from "@reintersect/effect/services";
import { AnalyticsTestLayer, PosthogTest, RedisTestLayer } from "@reintersect/effect/test";
import { ConfigProvider, Deferred, Effect, Fiber, Layer, Option, TestClock } from "effect";
import { SearchSyncScheduler } from "#services/searchSync";
import { appendMoments } from "./momentStore";
import { callNoteText, nextLocalMorning, notesMinute, recordCallNote } from "./noteRecord";
import { appendLiveSegment } from "./window";

const ORIGIN_MS = Date.parse("2026-09-27T14:00:00.000Z");
const NOW_MS = Date.parse("2026-09-27T14:02:00.000Z");

const CALL: ListenerCall = {
  callId: "call_note_1",
  roomName: "call_call_note_1",
  organizationId: "org_1",
  teamId: "team_1",
  postId: "post_1",
  teamSlug: "all-hands",
  createdByMemberId: "mem_bruno",
  createdByUserId: "user_bruno",
};

const MOMENT: CallMoment = {
  id: "segment_4_note",
  kind: "note",
  atMs: 60_000,
  seq: 4,
  participantIdentity: "member:mem_bruno",
  name: "Bruno St John",
  text: "Note for Fabia: the pricing page needs the new tiers.",
  mentionedMemberId: "mem_fabia",
};

const SEGMENT: LiveTranscriptSegment = {
  id: "segment_4",
  seq: 4,
  participantIdentity: "member:mem_bruno",
  name: "Bruno St John",
  startMs: 60_000,
  endMs: 63_000,
  text: MOMENT.text,
  final: true,
  participantId: "participant_bruno",
  listenSessionId: "session_1",
  trackSid: "TR_bruno",
  transcriptVersion: 1,
};

interface Addressee {
  readonly agentInitiationsEnabled: boolean;
  readonly deactivated: boolean;
}

interface InitiationWrite {
  readonly kind: "create" | "append";
  readonly args: unknown;
}

interface RecorderOptions {
  readonly existingInitiation?: boolean;
  readonly keptMemoryId?: string;
  readonly record?: (options: RecordMemoriesOptions) => Effect.Effect<unknown>;
}

const recorder = (
  addressee: Addressee,
  { existingInitiation = false, keptMemoryId, record }: RecorderOptions = {},
) => {
  const records: Array<RecordMemoriesOptions> = [];
  const synced: Array<string> = [];
  const initiations: Array<InitiationWrite> = [];

  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      member: {
        findUnique: () =>
          Effect.succeed({
            ...addressee,
            organizationId: "org_1",
            timeZone: "Europe/Dublin",
            userId: "user_bruno",
            user: { firstName: "Fabia", name: "Fabia Moreno" },
          }),
      },
      agentMemory: {
        findFirst: () => Effect.succeed(keptMemoryId === undefined ? null : { id: keptMemoryId }),
      },
      call: {
        findUniqueOrThrow: () =>
          Effect.succeed({
            createdAt: new Date(ORIGIN_MS - 60_000),
            startedAt: new Date(ORIGIN_MS),
            timelineOriginMs: BigInt(ORIGIN_MS),
            transcriptVersion: 1,
          }),
      },
      memberAgentInitiation: {
        createMany: (args: unknown) =>
          Effect.sync(() => {
            initiations.push({ kind: "create", args });

            return { count: existingInitiation ? 0 : 1 };
          }),
        updateMany: (args: unknown) =>
          Effect.sync(() => {
            initiations.push({ kind: "append", args });

            return { count: 1 };
          }),
      },
    } as never),
    Layer.succeed(AgentMemory, {
      record: (options: RecordMemoriesOptions) =>
        Effect.sync(() => {
          records.push(options);

          return { added: [{ id: "mem_note_1" }] };
        }).pipe(Effect.zipLeft(record?.(options) ?? Effect.void)),
    } as never),
    Layer.succeed(SearchSyncScheduler, {
      scheduleMemorySync: (memoryId: string) =>
        Effect.sync(() => {
          synced.push(memoryId);
        }),
    } as never),
  );

  return { records, synced, initiations, layer };
};

const memoryOf = (options: RecordMemoriesOptions | undefined) => options?.operations[0]?.memory;

describe("callNoteText", () => {
  it("writes the note in the third person for the whole circle", () => {
    expect(
      callNoteText({ addresseeName: "Fabia", speakerName: "Bruno", body: "the tiers are live" }),
    ).toBe("Note for Fabia from Bruno: the tiers are live");
  });
});

describe("nextLocalMorning", () => {
  it("lands on the addressee's next local morning", () => {
    expect(
      nextLocalMorning({
        now: new Date("2026-09-27T20:00:00.000Z"),
        timeZone: "Europe/Dublin",
        weekendsEnabled: true,
      }),
    ).toStrictEqual(new Date("2026-09-28T07:00:00.000Z"));
    expect(
      nextLocalMorning({
        now: new Date("2026-09-27T05:00:00.000Z"),
        timeZone: "Europe/Dublin",
        weekendsEnabled: true,
      }),
    ).toStrictEqual(new Date("2026-09-27T07:00:00.000Z"));
  });

  it("uses the initiation fallback zone for a member without a time zone", () => {
    const now = new Date("2026-09-27T20:00:00.000Z");
    const weekendsEnabled = true;

    expect(nextLocalMorning({ now, timeZone: null, weekendsEnabled })).toStrictEqual(
      nextLocalMorning({ now, timeZone: "America/Los_Angeles", weekendsEnabled }),
    );
    expect(nextLocalMorning({ now, timeZone: "Not/AZone", weekendsEnabled })).toStrictEqual(
      nextLocalMorning({ now, timeZone: "America/Los_Angeles", weekendsEnabled }),
    );
  });

  it("reads the morning in a zone west of UTC", () => {
    expect(
      nextLocalMorning({
        now: new Date("2026-09-27T20:00:00.000Z"),
        timeZone: "America/Los_Angeles",
        weekendsEnabled: true,
      }),
    ).toStrictEqual(new Date("2026-09-28T15:00:00.000Z"));
  });

  it("keeps eight o'clock local across a daylight saving change", () => {
    expect(
      nextLocalMorning({
        now: new Date("2026-10-24T20:00:00.000Z"),
        timeZone: "Europe/Dublin",
        weekendsEnabled: true,
      }),
    ).toStrictEqual(new Date("2026-10-25T08:00:00.000Z"));
  });

  it.each([
    ["a Friday afternoon", "2026-09-25T14:00:00.000Z", "2026-09-28T07:00:00.000Z"],
    ["a Saturday", "2026-09-26T10:00:00.000Z", "2026-09-28T07:00:00.000Z"],
    ["a Saturday before eight", "2026-09-26T05:00:00.000Z", "2026-09-28T07:00:00.000Z"],
    ["a Sunday evening", "2026-09-27T19:00:00.000Z", "2026-09-28T07:00:00.000Z"],
    ["a Thursday", "2026-09-24T14:00:00.000Z", "2026-09-25T07:00:00.000Z"],
  ])("moves a note left on %s to the next working morning", (_, now, morning) => {
    expect(
      nextLocalMorning({ now: new Date(now), timeZone: "Europe/Dublin", weekendsEnabled: false }),
    ).toStrictEqual(new Date(morning));
  });

  it("keeps a Saturday morning when weekend initiations are on", () => {
    expect(
      nextLocalMorning({
        now: new Date("2026-09-25T14:00:00.000Z"),
        timeZone: "Europe/Dublin",
        weekendsEnabled: true,
      }),
    ).toStrictEqual(new Date("2026-09-26T07:00:00.000Z"));
  });
});

describe("recordCallNote", () => {
  it.effect("keeps the note in the circle's memory, due the addressee's next morning", () =>
    Effect.gen(function* () {
      const recorded = recorder({ agentInitiationsEnabled: true, deactivated: false });

      yield* TestClock.setTime(NOW_MS);

      const outcome = yield* recordCallNote({ call: CALL, moment: MOMENT, window: [SEGMENT] }).pipe(
        Effect.provide(recorded.layer),
      );
      const memory = memoryOf(recorded.records[0]);

      expect(outcome).toStrictEqual(
        Option.some({
          memoryId: "mem_note_1",
          queuedInitiation: true,
          speakerMemberId: "mem_bruno",
        }),
      );
      expect(recorded.records[0]).toMatchObject({
        organizationId: "org_1",
        extractionVersion: "call-note-1",
      });
      expect(memory).toMatchObject({
        scope: { kind: "circle", organizationId: "org_1", teamId: "team_1" },
        kind: "work_state",
        text: "Note for Fabia from Bruno: the pricing page needs the new tiers.",
        aboutMemberId: "mem_fabia",
        tag: "call_note",
        dueAt: new Date("2026-09-28T07:00:00.000Z"),
        validUntil: new Date(NOW_MS + 7 * 86_400_000),
        provenance: [
          {
            source: {
              sourceKind: "call",
              callId: "call_note_1",
              postId: "post_1",
              transcriptVersion: 1,
              segment: { id: "segment_4", seq: 4, startMs: 60_000 },
            },
            authorMemberId: "mem_bruno",
            observedAt: new Date(ORIGIN_MS + 60_000),
            quote: "the pricing page needs the new tiers.",
          },
        ],
      });
      expect(recorded.synced).toStrictEqual(["mem_note_1"]);
      expect(recorded.initiations).toMatchObject([
        {
          kind: "create",
          args: {
            data: [
              {
                memberId: "mem_fabia",
                dayLocal: "2026-09-28",
                trigger: "call_note",
                status: "pending",
                memoryIds: ["mem_note_1"],
              },
            ],
            skipDuplicates: true,
          },
        },
      ]);
    }),
  );

  it.effect("files a Friday afternoon note for Monday morning with weekend initiations off", () =>
    Effect.gen(function* () {
      const recorded = recorder({ agentInitiationsEnabled: true, deactivated: false });

      yield* TestClock.setTime(Date.parse("2026-09-25T14:00:00.000Z"));
      yield* recordCallNote({ call: CALL, moment: MOMENT, window: [SEGMENT] }).pipe(
        Effect.provide(recorded.layer),
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
      );

      expect(memoryOf(recorded.records[0])?.dueAt).toStrictEqual(
        new Date("2026-09-28T07:00:00.000Z"),
      );
      expect(recorded.initiations).toMatchObject([
        { kind: "create", args: { data: [{ dayLocal: "2026-09-28" }] } },
      ]);
    }),
  );

  it.effect("files a Friday afternoon note for Saturday with weekend initiations on", () =>
    Effect.gen(function* () {
      const recorded = recorder({ agentInitiationsEnabled: true, deactivated: false });

      yield* TestClock.setTime(Date.parse("2026-09-25T14:00:00.000Z"));
      yield* recordCallNote({ call: CALL, moment: MOMENT, window: [SEGMENT] }).pipe(
        Effect.provide(recorded.layer),
        Effect.withConfigProvider(
          ConfigProvider.fromMap(new Map([["AGENT_INITIATIONS_WEEKENDS_ENABLED", "true"]])),
        ),
      );

      expect(memoryOf(recorded.records[0])?.dueAt).toStrictEqual(
        new Date("2026-09-26T07:00:00.000Z"),
      );
      expect(recorded.initiations).toMatchObject([
        { kind: "create", args: { data: [{ dayLocal: "2026-09-26" }] } },
      ]);
    }),
  );

  it.effect("adds the note to a morning already holding notes", () =>
    Effect.gen(function* () {
      const recorded = recorder(
        { agentInitiationsEnabled: true, deactivated: false },
        { existingInitiation: true },
      );

      yield* TestClock.setTime(NOW_MS);
      yield* recordCallNote({ call: CALL, moment: MOMENT, window: [SEGMENT] }).pipe(
        Effect.provide(recorded.layer),
      );

      expect(recorded.initiations.map(({ kind }) => kind)).toStrictEqual(["create", "append"]);
      expect(recorded.initiations[1]?.args).toStrictEqual({
        where: {
          memberId: "mem_fabia",
          dayLocal: "2026-09-28",
          trigger: "call_note",
          status: "pending",
          NOT: { memoryIds: { has: "mem_note_1" } },
        },
        data: { memoryIds: { push: "mem_note_1" } },
      });
    }),
  );

  it.effect("queues the morning for a note written before an interrupted run", () =>
    Effect.gen(function* () {
      const recorded = recorder(
        { agentInitiationsEnabled: true, deactivated: false },
        { keptMemoryId: "mem_note_kept" },
      );

      yield* TestClock.setTime(NOW_MS);

      const outcome = yield* recordCallNote({ call: CALL, moment: MOMENT, window: [SEGMENT] }).pipe(
        Effect.provide(recorded.layer),
      );

      expect(outcome).toStrictEqual(
        Option.some({
          memoryId: "mem_note_kept",
          queuedInitiation: true,
          speakerMemberId: "mem_bruno",
        }),
      );
      expect(recorded.records).toStrictEqual([]);
      expect(recorded.initiations).toMatchObject([
        { kind: "create", args: { data: [{ memoryIds: ["mem_note_kept"] }] } },
      ]);
    }),
  );

  it.effect("keeps the note but opens nothing for someone who turned initiations off", () =>
    Effect.gen(function* () {
      const recorded = recorder({ agentInitiationsEnabled: false, deactivated: false });

      yield* TestClock.setTime(NOW_MS);

      const outcome = yield* recordCallNote({ call: CALL, moment: MOMENT, window: [SEGMENT] }).pipe(
        Effect.provide(recorded.layer),
      );

      expect(Option.map(outcome, ({ queuedInitiation }) => queuedInitiation)).toStrictEqual(
        Option.some(false),
      );
      expect(recorded.records).toHaveLength(1);
      expect(recorded.initiations).toStrictEqual([]);
    }),
  );

  it.effect("writes nothing for a deactivated member", () =>
    Effect.gen(function* () {
      const recorded = recorder({ agentInitiationsEnabled: true, deactivated: true });

      const outcome = yield* recordCallNote({ call: CALL, moment: MOMENT, window: [SEGMENT] }).pipe(
        Effect.provide(recorded.layer),
      );

      expect(outcome).toStrictEqual(Option.none());
      expect(recorded.records).toStrictEqual([]);
    }),
  );
});

describe("notesMinute", () => {
  const claimKey = callLiveNoteKey({ callId: CALL.callId, momentId: MOMENT.id });

  const claimHeld = RedisClientService.pipe(
    Effect.flatMap((redis) => redis.get(claimKey)),
    Effect.map((value) => value !== null),
  );

  const seed = Effect.gen(function* () {
    yield* TestClock.setTime(NOW_MS);
    yield* appendMoments({ callId: CALL.callId, moments: [MOMENT] });
    yield* appendLiveSegment({ callId: CALL.callId, segment: SEGMENT });
  });

  it.effect("keeps the claim after a note is written", () =>
    Effect.gen(function* () {
      const recorded = recorder({ agentInitiationsEnabled: true, deactivated: false });

      yield* seed;
      yield* notesMinute({ call: CALL, nowMs: 90_000 }).pipe(Effect.provide(recorded.layer));

      expect(yield* claimHeld).toBe(true);
    }).pipe(Effect.provide(Layer.mergeAll(RedisTestLayer, AnalyticsTestLayer))),
  );

  it.effect("releases the claim when the write fails, so a later minute retries", () =>
    Effect.gen(function* () {
      const failing = recorder(
        { agentInitiationsEnabled: true, deactivated: false },
        { record: () => Effect.die("the memory store is down") },
      );
      const working = recorder({ agentInitiationsEnabled: true, deactivated: false });

      yield* seed;
      yield* notesMinute({ call: CALL, nowMs: 90_000 }).pipe(Effect.provide(failing.layer));

      expect(failing.records).toHaveLength(1);
      expect(yield* claimHeld).toBe(false);

      yield* notesMinute({ call: CALL, nowMs: 150_000 }).pipe(Effect.provide(working.layer));

      expect(working.records).toHaveLength(1);
      expect(yield* claimHeld).toBe(true);
    }).pipe(Effect.provide(Layer.mergeAll(RedisTestLayer, AnalyticsTestLayer))),
  );

  it.effect("releases the claim when the minute is interrupted mid write", () =>
    Effect.gen(function* () {
      const started = yield* Deferred.make<void>();
      const hanging = recorder(
        { agentInitiationsEnabled: true, deactivated: false },
        { record: () => Deferred.succeed(started, undefined).pipe(Effect.zipRight(Effect.never)) },
      );

      yield* seed;

      const fiber = yield* notesMinute({ call: CALL, nowMs: 90_000 }).pipe(
        Effect.provide(hanging.layer),
        Effect.fork,
      );

      yield* Deferred.await(started);

      expect(yield* claimHeld).toBe(true);

      yield* Fiber.interrupt(fiber);

      expect(yield* claimHeld).toBe(false);
    }).pipe(Effect.provide(Layer.mergeAll(RedisTestLayer, AnalyticsTestLayer))),
  );

  it.effect("passes a settled note on once and captures it for the speaker", () =>
    Effect.gen(function* () {
      const recorded = recorder({ agentInitiationsEnabled: true, deactivated: false });

      yield* TestClock.setTime(NOW_MS);
      yield* appendMoments({ callId: CALL.callId, moments: [MOMENT] });
      yield* appendLiveSegment({ callId: CALL.callId, segment: SEGMENT });

      const minute = notesMinute({ call: CALL, nowMs: 70_000 }).pipe(
        Effect.provide(recorded.layer),
      );

      yield* minute;

      expect(recorded.records).toStrictEqual([]);

      const settled = notesMinute({ call: CALL, nowMs: 90_000 }).pipe(
        Effect.provide(recorded.layer),
      );

      yield* settled;
      yield* settled;

      const events = yield* PosthogTest.pipe(
        Effect.flatMap((posthog) => posthog.getCapturedEvents),
      );
      const notes = events.filter(({ event }) => event === "call_note_recorded");

      expect(recorded.records).toHaveLength(1);
      expect(notes).toHaveLength(1);
      expect(notes[0]?.properties).toMatchObject({
        $insert_id: "note-segment_4_note",
        call_id: "call_note_1",
        queued_initiation: true,
      });
    }).pipe(Effect.provide(Layer.mergeAll(RedisTestLayer, AnalyticsTestLayer))),
  );
});
