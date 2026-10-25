import type { RecordMemoriesOptions, RetractMemoriesOptions } from "@reintersect/agent-memory";
import type { ScheduleProfileRefreshOptions } from "#memory/scheduling";
import type { GroundedMinuteItem, ListenerCall } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { LiveKit } from "@reintersect/effect/services";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Deferred, Effect, Fiber, Layer, Option, TestClock } from "effect";
import { CallTestLayer, seedCall } from "#calls/callTestFixtures";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { confirmMinuteItems } from "./items";

const CALL_ID = "call_live_items";
const BRUNO_PARTICIPANT = `${CALL_ID}-member`;
const FABIA_PARTICIPANT = `${CALL_ID}-fabia`;
const GUEST_PARTICIPANT = `${CALL_ID}-guest`;
const EXTERNAL_PARTICIPANT = `${CALL_ID}-external`;
const NOW_MS = Date.parse("2026-09-30T14:00:00.000Z");

const CALL: ListenerCall = {
  callId: CALL_ID,
  roomName: `call_${CALL_ID}`,
  organizationId: REINTERSECT_ORG_ID,
  teamId: ALL_HANDS_TEAM_ID,
  postId: `${CALL_ID}-post`,
  teamSlug: "all-hands",
  createdByMemberId: BRUNO_MEMBER_ID,
  createdByUserId: BRUNO_USER_ID,
};

const ACTION: GroundedMinuteItem = {
  id: `${CALL_ID}_action_3_${FABIA_PARTICIPANT}`,
  kind: "action",
  text: "Send the board deck tomorrow.",
  quote: "I'll send the deck tomorrow.",
  seq: 3,
  atMs: 30_000,
  transcriptVersion: 1,
  speakerParticipantId: FABIA_PARTICIPANT,
  ownerParticipantId: Option.some(FABIA_PARTICIPANT),
  addresseeMemberId: Option.none(),
  addresseePersonId: Option.none(),
  addresseeParticipantId: Option.none(),
};

const ASK: GroundedMinuteItem = {
  id: `${CALL_ID}_ask_5_none`,
  kind: "ask",
  text: "Pull last month's churn.",
  quote: "Can someone pull last month's churn?",
  seq: 5,
  atMs: 50_000,
  transcriptVersion: 1,
  speakerParticipantId: GUEST_PARTICIPANT,
  ownerParticipantId: Option.none(),
  addresseeMemberId: Option.none(),
  addresseePersonId: Option.none(),
  addresseeParticipantId: Option.none(),
};

const GUEST_ACTION: GroundedMinuteItem = {
  ...ASK,
  id: `${CALL_ID}_action_6_${GUEST_PARTICIPANT}`,
  kind: "action",
  text: "Share the pricing sheet.",
  quote: "We'll share the pricing sheet.",
  seq: 6,
  atMs: 60_000,
  ownerParticipantId: Option.some(GUEST_PARTICIPANT),
};

const EXTERNAL_ACTION: GroundedMinuteItem = {
  ...GUEST_ACTION,
  id: `${CALL_ID}_action_9_${EXTERNAL_PARTICIPANT}`,
  text: "Send the integration spec.",
  quote: "We'll send the integration spec over.",
  seq: 9,
  atMs: 85_000,
  speakerParticipantId: EXTERNAL_PARTICIPANT,
  ownerParticipantId: Option.some(EXTERNAL_PARTICIPANT),
};

const GRETA_PERSON = "person_items_greta";

const ASKED_GRETA: GroundedMinuteItem = {
  ...ASK,
  id: `${CALL_ID}_ask_10_${GRETA_PERSON}`,
  text: "Send the security questionnaire.",
  quote: "Greta, can you send the security questionnaire?",
  seq: 10,
  atMs: 95_000,
  speakerParticipantId: BRUNO_PARTICIPANT,
  addresseePersonId: Option.some(GRETA_PERSON),
  addresseeParticipantId: Option.some(GUEST_PARTICIPANT),
};

const NOTE: GroundedMinuteItem = {
  id: `${CALL_ID}_note_7_${AUSTIN_MEMBER_ID}`,
  kind: "note",
  text: "Austin should check out the calls feature.",
  quote: "we should leave a note for Austin because he should check out the calls feature",
  seq: 7,
  atMs: 70_000,
  transcriptVersion: 1,
  speakerParticipantId: BRUNO_PARTICIPANT,
  ownerParticipantId: Option.none(),
  addresseeMemberId: Option.some(AUSTIN_MEMBER_ID),
  addresseePersonId: Option.none(),
  addresseeParticipantId: Option.none(),
};

const SECOND_NOTE: GroundedMinuteItem = {
  ...NOTE,
  id: `${CALL_ID}_note_8_${FABIA_MEMBER_ID}`,
  text: "Fabia should send the vendor contract to legal.",
  quote: "note for Fabia, the vendor contract needs to go to legal",
  seq: 8,
  atMs: 80_000,
  addresseeMemberId: Option.some(FABIA_MEMBER_ID),
};

const STALE_NOTE: GroundedMinuteItem = {
  ...SECOND_NOTE,
  id: `${CALL_ID}_note_2_${FABIA_MEMBER_ID}`,
  seq: 2,
};

const DISMISSED_NOTE: GroundedMinuteItem = {
  ...SECOND_NOTE,
  id: `${CALL_ID}_note_4_${FABIA_MEMBER_ID}`,
  seq: 4,
};

interface ItemsLog {
  readonly records: Array<RecordMemoriesOptions>;
  readonly retracted: Array<RetractMemoriesOptions>;
  readonly refreshed: Array<ScheduleProfileRefreshOptions>;
  readonly synced: Array<string>;
  readonly shared: Array<unknown>;
  attempts: number;
}

const itemsLog = (): ItemsLog => ({
  records: [],
  retracted: [],
  refreshed: [],
  synced: [],
  shared: [],
  attempts: 0,
});

type OnRecord = (attempt: number) => Effect.Effect<void, never, PrismaService>;

const testLayer = (log: ItemsLog, onRecord: OnRecord = () => Effect.void) =>
  Layer.mergeAll(
    CallTestLayer,
    AnalyticsTestLayer,
    Layer.succeed(LiveKit, {
      sendData: ({ payload }: { readonly payload: unknown }) =>
        Effect.sync(() => {
          log.shared.push(payload);
        }),
    } as unknown as LiveKit),
    Layer.succeed(SearchSyncScheduler, {
      scheduleMemorySync: (memoryId: string) =>
        Effect.sync(() => {
          log.synced.push(memoryId);
        }),
    } as never),
    Layer.succeed(MemoryScheduling, {
      ...memorySchedulingNoop,
      scheduleProfileRefresh: (options) =>
        Effect.sync(() => {
          log.refreshed.push(options);
        }),
    }),
    Layer.succeed(AgentMemory, {
      record: (options: RecordMemoriesOptions) =>
        Effect.suspend(() => {
          log.attempts += 1;

          return onRecord(log.attempts);
        }).pipe(
          Effect.zipRight(
            Effect.sync(() => {
              log.records.push(options);

              return { added: [{ id: `mem_note_${log.records.length}` }] };
            }),
          ),
        ),
      retractMemories: (options: RetractMemoriesOptions) =>
        Effect.sync(() => {
          log.retracted.push(options);

          return {
            retracted: options.memoryIds,
            touchedScopes: log.records.flatMap(({ operations }) =>
              operations.map(({ memory }) => memory.scope),
            ),
          };
        }),
    } as never),
  );

const dismiss = (id: string) =>
  PrismaService.pipe(
    Effect.flatMap((db) =>
      db.callLiveItem.updateMany({ where: { id }, data: { status: "dismissed" } }),
    ),
    Effect.orDie,
    Effect.asVoid,
  );

const createdAgo = (id: string, agoMs: number) =>
  PrismaService.pipe(
    Effect.flatMap((db) =>
      db.callLiveItem.updateMany({ where: { id }, data: { createdAt: new Date(NOW_MS - agoMs) } }),
    ),
  );

const seed = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* TestClock.setTime(NOW_MS);
  yield* seedCall({ callId: CALL_ID, status: "live", transcriptVersion: 1 });
  yield* db.callParticipant.updateMany({
    where: { callId: CALL_ID, kind: "member" },
    data: { present: true },
  });
});

const storedItems = PrismaService.pipe(
  Effect.flatMap((db) =>
    db.callLiveItem.findMany({
      where: { callId: CALL_ID },
      orderBy: { atMs: "asc" },
      select: { id: true, kind: true, status: true, segmentSeq: true, memoryId: true },
    }),
  ),
);

const memoryOf = (id: string) =>
  storedItems.pipe(Effect.map((rows) => rows.find((row) => row.id === id)?.memoryId));

const capturedEvents = (event: string) =>
  PosthogTest.pipe(
    Effect.flatMap((posthog) => posthog.getCapturedEvents),
    Effect.map((events) => events.filter((captured) => captured.event === event)),
  );

describe("confirmMinuteItems", () => {
  it.effect("stores each new item once and hands it back with who owns it", () => {
    const log = itemsLog();

    return Effect.gen(function* () {
      yield* seed;

      const first = yield* confirmMinuteItems({
        call: CALL,
        nowMs: 90_000,
        items: [ACTION, ASK],
        remembering: false,
      });
      const again = yield* confirmMinuteItems({
        call: CALL,
        nowMs: 150_000,
        items: [ACTION, ASK],
        remembering: false,
      });

      expect(
        first.map(({ id, kind, status, ownerMemberId, ownerIdentity, speakerIdentity }) => ({
          id,
          kind,
          status,
          ownerMemberId,
          ownerIdentity,
          speakerIdentity,
        })),
      ).toStrictEqual([
        {
          id: ACTION.id,
          kind: "action",
          status: "open",
          ownerMemberId: FABIA_MEMBER_ID,
          ownerIdentity: `member:${FABIA_MEMBER_ID}`,
          speakerIdentity: `member:${FABIA_MEMBER_ID}`,
        },
        {
          id: ASK.id,
          kind: "ask",
          status: "open",
          ownerMemberId: null,
          ownerIdentity: null,
          speakerIdentity: `guest:${GUEST_PARTICIPANT}`,
        },
      ]);
      expect(again).toStrictEqual([]);
      expect(log.shared).toMatchObject([{ id: ACTION.id }, { id: ASK.id }]);
      expect(yield* storedItems).toStrictEqual([
        { id: ACTION.id, kind: "action", status: "open", segmentSeq: 3, memoryId: null },
        { id: ASK.id, kind: "ask", status: "open", segmentSeq: 5, memoryId: null },
      ]);
    }).pipe(Effect.provide(testLayer(log)));
  });

  it.effect("hands back only the items it had not stored yet", () => {
    const log = itemsLog();

    return Effect.gen(function* () {
      yield* seed;
      yield* confirmMinuteItems({ call: CALL, nowMs: 90_000, items: [ACTION], remembering: false });

      const next = yield* confirmMinuteItems({
        call: CALL,
        nowMs: 150_000,
        items: [ACTION, ASK],
        remembering: false,
      });

      expect(next.map(({ id }) => id)).toStrictEqual([ASK.id]);
    }).pipe(Effect.provide(testLayer(log)));
  });

  it.effect("stores the voice an outside ask was put to beside its Person", () => {
    const log = itemsLog();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* db.person.create({
        data: {
          id: GRETA_PERSON,
          organizationId: REINTERSECT_ORG_ID,
          kind: "external",
          name: "Greta Guest",
          normalizedName: "greta guest",
        },
      });
      yield* db.callParticipant.update({
        where: { id: GUEST_PARTICIPANT },
        data: { personId: GRETA_PERSON },
      });
      yield* confirmMinuteItems({
        call: CALL,
        nowMs: 120_000,
        items: [ASKED_GRETA],
        remembering: false,
      });

      expect(
        yield* db.callLiveItem.findUniqueOrThrow({
          where: { id: ASKED_GRETA.id },
          select: {
            addresseeMemberId: true,
            addresseePersonId: true,
            addresseeParticipantId: true,
          },
        }),
      ).toStrictEqual({
        addresseeMemberId: null,
        addresseePersonId: GRETA_PERSON,
        addresseeParticipantId: GUEST_PARTICIPANT,
      });
    }).pipe(Effect.provide(testLayer(log)));
  });

  it.effect("keeps a note for a circle member in the circle's memory and links it", () => {
    const log = itemsLog();

    return Effect.gen(function* () {
      yield* seed;
      yield* confirmMinuteItems({ call: CALL, nowMs: 90_000, items: [NOTE], remembering: true });

      const recorded = yield* capturedEvents("call_note_recorded");

      expect(log.records.map(({ operations }) => operations[0]?.memory.scope)).toStrictEqual([
        { kind: "circle", organizationId: REINTERSECT_ORG_ID, teamId: ALL_HANDS_TEAM_ID },
      ]);
      expect(yield* storedItems).toMatchObject([{ id: NOTE.id, memoryId: "mem_note_1" }]);
      expect(log.shared).toMatchObject([{ id: NOTE.id }, { id: NOTE.id }]);
      expect(recorded.map(({ properties }) => properties)).toMatchObject([
        { $insert_id: `note-${NOTE.id}`, call_id: CALL_ID, scope: "circle" },
      ]);
    }).pipe(Effect.provide(testLayer(log)));
  });

  it.effect("keeps a note for someone outside the circle in their own memory", () => {
    const log = itemsLog();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* db.teamMember.updateMany({
        where: { teamId: ALL_HANDS_TEAM_ID, memberId: AUSTIN_MEMBER_ID },
        data: { disabled: true },
      });
      yield* confirmMinuteItems({ call: CALL, nowMs: 90_000, items: [NOTE], remembering: true });

      const recorded = yield* capturedEvents("call_note_recorded");

      expect(log.records.map(({ operations }) => operations[0]?.memory.scope)).toStrictEqual([
        { kind: "member", organizationId: REINTERSECT_ORG_ID, memberId: AUSTIN_MEMBER_ID },
      ]);
      expect(recorded.map(({ properties }) => properties)).toMatchObject([{ scope: "member" }]);
    }).pipe(Effect.provide(testLayer(log)));
  });

  it.effect("keeps no note while agent memory is off, since nothing could pass it on", () => {
    const log = itemsLog();

    return Effect.gen(function* () {
      yield* seed;

      const confirmed = yield* confirmMinuteItems({
        call: CALL,
        nowMs: 90_000,
        items: [NOTE, ASK],
        remembering: false,
      });

      expect(confirmed.map(({ id }) => id)).toStrictEqual([ASK.id]);
      expect(log.records).toStrictEqual([]);
      expect(log.shared).toMatchObject([{ id: ASK.id }]);
      expect((yield* storedItems).map(({ id }) => id)).toStrictEqual([ASK.id]);
    }).pipe(Effect.provide(testLayer(log)));
  });

  it.effect("keeps the note on the list when its memory cannot be written", () => {
    const log = itemsLog();

    return Effect.gen(function* () {
      yield* seed;

      const confirmed = yield* confirmMinuteItems({
        call: CALL,
        nowMs: 90_000,
        items: [NOTE],
        remembering: true,
      });

      expect(confirmed.map(({ id }) => id)).toStrictEqual([NOTE.id]);
      expect(log.attempts).toBe(1);
      expect(log.shared).toMatchObject([{ id: NOTE.id, reachesAt: null }]);
      expect(yield* storedItems).toMatchObject([{ id: NOTE.id, memoryId: null }]);
      expect(yield* capturedEvents("call_note_recorded")).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer(log, () => Effect.die("the memory store is down"))));
  });

  it.effect("shares new items with the room before their notes are passed on", () => {
    const log = itemsLog();

    return Effect.gen(function* () {
      const recording = yield* Deferred.make<void>();

      return yield* Effect.gen(function* () {
        yield* seed;

        const minute = yield* Effect.fork(
          confirmMinuteItems({ call: CALL, nowMs: 90_000, items: [ASK, NOTE], remembering: true }),
        );

        yield* Deferred.await(recording);

        expect(log.shared).toMatchObject([{ id: ASK.id }, { id: NOTE.id, reachesAt: null }]);
        expect(yield* memoryOf(NOTE.id)).toBeNull();

        yield* Fiber.interrupt(minute);
      }).pipe(
        Effect.provide(
          testLayer(log, () =>
            Deferred.succeed(recording, undefined).pipe(Effect.zipRight(Effect.never)),
          ),
        ),
      );
    });
  });

  it.effect("passes on a recent note whose memory was not written, and only that one", () => {
    const log = itemsLog();

    return Effect.gen(function* () {
      yield* seed;
      yield* confirmMinuteItems({
        call: CALL,
        nowMs: 90_000,
        items: [NOTE, STALE_NOTE, DISMISSED_NOTE],
        remembering: true,
      });
      yield* createdAgo(NOTE.id, 60_000);
      yield* createdAgo(STALE_NOTE.id, 10 * 60_000);
      yield* createdAgo(DISMISSED_NOTE.id, 60_000);
      yield* dismiss(DISMISSED_NOTE.id);

      const next = yield* confirmMinuteItems({
        call: CALL,
        nowMs: 150_000,
        items: [ASK],
        remembering: true,
      });

      yield* confirmMinuteItems({ call: CALL, nowMs: 210_000, items: [ASK], remembering: true });

      expect(next.map(({ id }) => id)).toStrictEqual([ASK.id]);
      expect(log.attempts).toBe(4);
      expect(
        log.records.map(({ operations }) => operations[0]?.memory.aboutMemberId),
      ).toStrictEqual([AUSTIN_MEMBER_ID]);
      expect(yield* memoryOf(NOTE.id)).toBe("mem_note_1");
      expect(yield* memoryOf(STALE_NOTE.id)).toBeNull();
      expect(yield* memoryOf(DISMISSED_NOTE.id)).toBeNull();
      expect(log.shared).toMatchObject([
        { id: NOTE.id },
        { id: STALE_NOTE.id },
        { id: DISMISSED_NOTE.id },
        { id: ASK.id },
        { id: NOTE.id },
      ]);
      expect(
        (yield* capturedEvents("call_note_recorded")).map(({ properties }) => properties),
      ).toMatchObject([{ $insert_id: `note-${NOTE.id}` }]);
    }).pipe(
      Effect.provide(
        testLayer(log, (attempt) =>
          attempt <= 3 ? Effect.die("the memory store is down") : Effect.void,
        ),
      ),
    );
  });

  it.effect("skips a note dismissed before its memory is written", () => {
    const log = itemsLog();

    return Effect.gen(function* () {
      yield* seed;
      yield* confirmMinuteItems({
        call: CALL,
        nowMs: 90_000,
        items: [NOTE, SECOND_NOTE],
        remembering: true,
      });

      expect(log.attempts).toBe(1);
      expect(yield* memoryOf(NOTE.id)).toBe("mem_note_1");
      expect(yield* memoryOf(SECOND_NOTE.id)).toBeNull();
      expect(log.retracted).toStrictEqual([]);
      expect(log.refreshed).toStrictEqual([]);
    }).pipe(
      Effect.provide(
        testLayer(log, (attempt) => (attempt === 1 ? dismiss(SECOND_NOTE.id) : Effect.void)),
      ),
    );
  });

  it.effect("takes the memory back when the note is dismissed while it is written", () => {
    const log = itemsLog();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* confirmMinuteItems({ call: CALL, nowMs: 90_000, items: [NOTE], remembering: true });

      expect(log.records).toHaveLength(1);
      expect(log.retracted).toStrictEqual([
        { organizationId: REINTERSECT_ORG_ID, memoryIds: ["mem_note_1"] },
      ]);
      expect(log.synced).toStrictEqual(["mem_note_1", "mem_note_1"]);
      expect(log.refreshed).toStrictEqual([
        {
          bypassThrottle: true,
          organizationId: REINTERSECT_ORG_ID,
          scopeKey: `circle:${ALL_HANDS_TEAM_ID}`,
        },
      ]);
      expect(
        yield* db.memberAgentInitiation.count({ where: { memoryIds: { has: "mem_note_1" } } }),
      ).toBe(0);
      expect(log.shared).toMatchObject([{ id: NOTE.id }]);
      expect(yield* storedItems).toMatchObject([
        { id: NOTE.id, status: "dismissed", memoryId: null },
      ]);
      expect(yield* capturedEvents("call_note_recorded")).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer(log, () => dismiss(NOTE.id))));
  });

  it.effect("captures each confirmed item once with the kind of owner it has", () => {
    const log = itemsLog();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* db.callParticipant.create({
        data: {
          id: EXTERNAL_PARTICIPANT,
          callId: CALL_ID,
          kind: "external",
          identity: `external:${EXTERNAL_PARTICIPANT}`,
          guestName: "Dana Lee",
        },
      });

      const minute = confirmMinuteItems({
        call: CALL,
        nowMs: 90_000,
        items: [ACTION, ASK, GUEST_ACTION, EXTERNAL_ACTION],
        remembering: false,
      });

      yield* minute;
      yield* minute;

      const confirmed = yield* capturedEvents("call_live_item_confirmed");

      expect(confirmed.map(({ properties }) => properties)).toMatchObject([
        {
          $insert_id: `live-item-${ACTION.id}`,
          call_id: CALL_ID,
          kind: "action",
          owner_kind: "member",
        },
        { $insert_id: `live-item-${ASK.id}`, call_id: CALL_ID, kind: "ask", owner_kind: "none" },
        {
          $insert_id: `live-item-${GUEST_ACTION.id}`,
          call_id: CALL_ID,
          kind: "action",
          owner_kind: "guest",
        },
        {
          $insert_id: `live-item-${EXTERNAL_ACTION.id}`,
          call_id: CALL_ID,
          kind: "action",
          owner_kind: "external",
        },
      ]);
    }).pipe(Effect.provide(testLayer(log)));
  });
});
