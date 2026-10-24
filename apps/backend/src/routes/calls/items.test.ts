import type { SendLiveKitDataOptions } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { AgentMemory } from "@reintersect/agent-memory";
import { MemorySchedulerLive, SearchSyncSchedulerLive } from "@reintersect/background-jobs";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { CALL_ITEM_TOPIC } from "@reintersect/effect/schema";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Effect, Exit, Layer } from "effect";
import {
  CallsConfigProvider,
  callRoutesTestLayer,
  FABIA_AUTH,
  seedCall,
  seedGuest,
} from "./callTestFixtures";
import { dismissCallItem, reassignCallItem } from "./items";

const relayed: SendLiveKitDataOptions[] = [];

const unreachableRooms = new Set<string>();

const testLayer = Layer.mergeAll(
  AgentMemory.DefaultWithoutDependencies,
  SearchSyncSchedulerLive,
  MemorySchedulerLive,
).pipe(
  Layer.provideMerge(
    callRoutesTestLayer({
      liveKit: {
        sendData: (options: SendLiveKitDataOptions) =>
          unreachableRooms.has(options.room)
            ? Effect.die(new Error("The room is unreachable"))
            : Effect.sync(() => relayed.push(options)),
      },
    }),
  ),
);

interface SeedItemCallOptions {
  readonly status?: "live" | "ended";
  readonly present?: boolean;
  readonly teamId?: string;
}

const seedItemCall = Effect.fn("test.seedItemCall")(function* ({
  status = "live",
  present = true,
  teamId,
}: SeedItemCallOptions = {}) {
  const db = yield* PrismaService;

  const callId = createId();
  const call = yield* seedCall({ callId, status, teamId, startedAt: new Date(0) });
  const member = (memberId: string) =>
    db.callParticipant.create({
      data: { callId, kind: "member", identity: `member:${memberId}`, memberId, present },
    });
  const bruno = yield* member(BRUNO_MEMBER_ID);
  const fabia = yield* member(FABIA_MEMBER_ID);
  const agent = yield* db.callParticipant.create({
    data: { callId, kind: "agent", identity: `agent:${callId}`, present: true },
  });

  return { call, bruno, fabia, agent };
});

interface SeedItemOptions {
  readonly callId: string;
  readonly speakerId: string;
  readonly kind: "note" | "action" | "ask" | "agreement";
  readonly seq: number;
  readonly ownerId?: string;
  readonly addresseeMemberId?: string;
  readonly memoryId?: string;
  readonly dismissed?: boolean;
}

const seedItem = Effect.fn("test.seedItem")(function* ({
  callId,
  speakerId,
  kind,
  seq,
  ownerId,
  addresseeMemberId,
  memoryId,
  dismissed = false,
}: SeedItemOptions) {
  const db = yield* PrismaService;

  return yield* db.callLiveItem.create({
    data: {
      id: `${callId}_${kind}_${seq}`,
      callId,
      kind,
      status: dismissed ? "dismissed" : "open",
      text: "Send the pricing deck",
      quote: "I'll send the pricing deck tomorrow.",
      speakerParticipantId: speakerId,
      ownerParticipantId: ownerId ?? null,
      addresseeMemberId: addresseeMemberId ?? null,
      memoryId: memoryId ?? null,
      transcriptVersion: 0,
      segmentSeq: seq,
      atMs: seq * 1000,
    },
  });
});

const itemRelays = (roomName: string) =>
  relayed.filter(({ room, topic }) => room === roomName && topic === CALL_ITEM_TOPIC);

const profileRefreshes = BackgroundJobsTest.pipe(
  Effect.flatMap(({ getScheduledJobs }) => getScheduledJobs),
  Effect.map((jobs) =>
    jobs.filter(({ jobId }) => jobId === "refresh-memory-profile").map(({ payload }) => payload),
  ),
);

const capturedEvents = (event: string, callId: string) =>
  PosthogTest.pipe(
    Effect.flatMap(({ getCapturedEvents }) => getCapturedEvents),
    Effect.map((events) =>
      events.filter(
        (captured) => captured.event === event && captured.properties?.call_id === callId,
      ),
    ),
  );

describe("dismissCallItem", () => {
  it.effect(
    "dismisses an item, tells the members in the room and counts it once",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { call, fabia } = yield* seedItemCall();
        const item = yield* seedItem({
          callId: call.id,
          speakerId: fabia.id,
          kind: "action",
          seq: 4,
          ownerId: fabia.id,
        });

        yield* dismissCallItem({ auth: FABIA_AUTH, callId: call.id, itemId: item.id });
        yield* dismissCallItem({ auth: FABIA_AUTH, callId: call.id, itemId: item.id });

        const stored = yield* db.callLiveItem.findUniqueOrThrow({ where: { id: item.id } });
        const relays = itemRelays(call.roomName);

        expect(stored).toMatchObject({ status: "dismissed", dismissedById: FABIA_MEMBER_ID });
        expect(stored.dismissedAt).not.toBeNull();
        expect(relays).toHaveLength(1);
        expect(relays[0]?.payload).toMatchObject({ id: item.id, status: "dismissed" });
        expect([...(relays[0]?.destinationIdentities ?? [])].sort()).toStrictEqual(
          [`member:${BRUNO_MEMBER_ID}`, `member:${FABIA_MEMBER_ID}`].sort(),
        );
        expect(
          (yield* capturedEvents("call_live_item_dismissed", call.id)).map(
            ({ properties }) => properties,
          ),
        ).toMatchObject([{ call_id: call.id, kind: "action" }]);
        expect(yield* profileRefreshes).toStrictEqual([]);
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(testLayer),
    ),
    { timeout: 60_000 },
  );

  it.effect(
    "stops remembering a dismissed note and takes it out of the morning message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;

        const { call, bruno } = yield* seedItemCall();
        const memoryId = createId();
        const otherMemoryId = createId();

        yield* db.agentMemory.create({
          data: {
            id: memoryId,
            organizationId: REINTERSECT_ORG_ID,
            scopeKind: "member",
            scopeKey: `member:${AUSTIN_MEMBER_ID}`,
            memberId: AUSTIN_MEMBER_ID,
            kind: "work_state",
            text: "Note for Austin from Bruno: check out the calls feature",
            contentHash: `call-note-${memoryId}`,
            tag: "call_note",
            aboutMemberId: AUSTIN_MEMBER_ID,
          },
        });

        const onlyNote = yield* db.memberAgentInitiation.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            memberId: AUSTIN_MEMBER_ID,
            dayLocal: `day-${createId()}`,
            trigger: "call_note",
            status: "pending",
            memoryIds: [memoryId],
          },
        });
        const sharedNotes = yield* db.memberAgentInitiation.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            memberId: AUSTIN_MEMBER_ID,
            dayLocal: `day-${createId()}`,
            trigger: "call_note",
            status: "pending",
            memoryIds: [otherMemoryId, memoryId],
          },
        });
        const item = yield* seedItem({
          callId: call.id,
          speakerId: bruno.id,
          kind: "note",
          seq: 7,
          addresseeMemberId: AUSTIN_MEMBER_ID,
          memoryId,
        });

        yield* dismissCallItem({ auth: FABIA_AUTH, callId: call.id, itemId: item.id });

        const memory = yield* db.agentMemory.findUniqueOrThrow({ where: { id: memoryId } });
        const syncs = (yield* jobs.getScheduledJobs).filter(
          ({ jobId, payload }) =>
            jobId === "sync-memories-to-meilisearch" &&
            (payload as { memoryIds: ReadonlyArray<string> }).memoryIds.includes(memoryId),
        );

        expect(memory.supersededAt).not.toBeNull();
        expect(memory.retractedReason).toBe("source_removed");
        expect(
          yield* db.memberAgentInitiation.findUnique({ where: { id: onlyNote.id } }),
        ).toBeNull();
        expect(
          yield* db.memberAgentInitiation.findUniqueOrThrow({ where: { id: sharedNotes.id } }),
        ).toMatchObject({ memoryIds: [otherMemoryId] });
        expect(syncs).toHaveLength(1);
        expect(yield* profileRefreshes).toStrictEqual([
          {
            bypassThrottle: true,
            organizationId: REINTERSECT_ORG_ID,
            scopeKey: `member:${AUSTIN_MEMBER_ID}`,
          },
        ]);
        expect(itemRelays(call.roomName).map(({ payload }) => payload)).toMatchObject([
          { id: item.id, kind: "note", status: "dismissed" },
        ]);
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(testLayer),
    ),
    { timeout: 60_000 },
  );

  it.effect(
    "refuses a member who isn't in the room, a call that has ended and another call's item",
    Effect.fn(
      function* () {
        const away = yield* seedItemCall({ present: false });
        const ended = yield* seedItemCall({ status: "ended" });
        const live = yield* seedItemCall();
        const awayItem = yield* seedItem({
          callId: away.call.id,
          speakerId: away.fabia.id,
          kind: "ask",
          seq: 1,
        });
        const endedItem = yield* seedItem({
          callId: ended.call.id,
          speakerId: ended.fabia.id,
          kind: "ask",
          seq: 1,
        });
        const dismiss = (callId: string, itemId: string) =>
          dismissCallItem({ auth: FABIA_AUTH, callId, itemId }).pipe(Effect.flip);

        expect(yield* dismiss(away.call.id, awayItem.id)).toMatchObject({
          _tag: "CallLiveItemRefusedError",
          reason: "notPresent",
        });
        expect(yield* dismiss(ended.call.id, endedItem.id)).toMatchObject({
          _tag: "CallLiveItemRefusedError",
          reason: "notLive",
        });
        expect(yield* dismiss(live.call.id, awayItem.id)).toMatchObject({
          _tag: "CallLiveItemNotFoundError",
          callId: live.call.id,
          itemId: awayItem.id,
        });
        expect(yield* capturedEvents("call_live_item_dismissed", away.call.id)).toStrictEqual([]);
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(testLayer),
    ),
    { timeout: 60_000 },
  );

  it.effect(
    "refuses someone outside the call's circle",
    Effect.fn(
      function* () {
        const { call, bruno } = yield* seedItemCall({ teamId: BRUNO_TEAM_ID });
        const item = yield* seedItem({
          callId: call.id,
          speakerId: bruno.id,
          kind: "ask",
          seq: 2,
        });

        const error = yield* dismissCallItem({
          auth: FABIA_AUTH,
          callId: call.id,
          itemId: item.id,
        }).pipe(Effect.flip);

        expect(error).toMatchObject({
          _tag: "CallAccessDeniedError",
          callId: call.id,
          reason: "notMember",
        });
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(testLayer),
    ),
    { timeout: 60_000 },
  );
});

describe("reassignCallItem", () => {
  it.effect(
    "hands an action to another member or a guest and tells the room",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { call, bruno, fabia } = yield* seedItemCall();
        const guest = yield* seedGuest({ callId: call.id, present: true });
        const item = yield* seedItem({
          callId: call.id,
          speakerId: fabia.id,
          kind: "action",
          seq: 4,
          ownerId: fabia.id,
        });
        const reassign = (identity: string) =>
          reassignCallItem({ auth: FABIA_AUTH, callId: call.id, itemId: item.id, identity });

        yield* reassign(bruno.identity);
        yield* reassign(bruno.identity);

        const toBruno = yield* db.callLiveItem.findUniqueOrThrow({ where: { id: item.id } });

        yield* reassign(guest.identity);

        const toGuest = yield* db.callLiveItem.findUniqueOrThrow({ where: { id: item.id } });

        expect(toBruno).toMatchObject({
          ownerParticipantId: bruno.id,
          reassignedById: FABIA_MEMBER_ID,
          status: "open",
        });
        expect(toGuest.ownerParticipantId).toBe(guest.id);
        expect(itemRelays(call.roomName).map(({ payload }) => payload)).toMatchObject([
          { id: item.id, ownerIdentity: `member:${BRUNO_MEMBER_ID}` },
          { id: item.id, ownerIdentity: guest.identity, ownerMemberId: null },
        ]);
        expect(
          (yield* capturedEvents("call_live_item_reassigned", call.id)).map(
            ({ properties }) => properties,
          ),
        ).toMatchObject([
          { call_id: call.id, kind: "action" },
          { call_id: call.id, kind: "action" },
        ]);
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(testLayer),
    ),
    { timeout: 60_000 },
  );

  it.effect(
    "refuses a note, a dismissed action, the agent and someone who isn't in the call",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { call, bruno, fabia, agent } = yield* seedItemCall();
        const note = yield* seedItem({
          callId: call.id,
          speakerId: fabia.id,
          kind: "note",
          seq: 1,
          addresseeMemberId: AUSTIN_MEMBER_ID,
        });
        const dismissed = yield* seedItem({
          callId: call.id,
          speakerId: fabia.id,
          kind: "action",
          seq: 2,
          dismissed: true,
        });
        const open = yield* seedItem({
          callId: call.id,
          speakerId: fabia.id,
          kind: "action",
          seq: 3,
          ownerId: fabia.id,
        });
        const reassign = (itemId: string, identity: string) =>
          reassignCallItem({ auth: FABIA_AUTH, callId: call.id, itemId, identity }).pipe(
            Effect.flip,
            Effect.map((error) =>
              error._tag === "CallLiveItemRefusedError" ? error.reason : error._tag,
            ),
          );

        expect(
          yield* Effect.all([
            reassign(note.id, bruno.identity),
            reassign(dismissed.id, bruno.identity),
            reassign(open.id, agent.identity),
            reassign(open.id, `member:${AUSTIN_MEMBER_ID}`),
          ]),
        ).toStrictEqual([
          "notReassignable",
          "dismissed",
          "unknownParticipant",
          "unknownParticipant",
        ]);
        expect(yield* db.callLiveItem.findUniqueOrThrow({ where: { id: open.id } })).toMatchObject({
          ownerParticipantId: fabia.id,
          reassignedById: null,
        });
        expect(yield* capturedEvents("call_live_item_reassigned", call.id)).toStrictEqual([]);
        expect(itemRelays(call.roomName)).toStrictEqual([]);
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(testLayer),
    ),
    { timeout: 60_000 },
  );
});

describe("after the commit", () => {
  it.effect(
    "keeps and counts a dismissal and a reassignment when the room can't be told",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { call, bruno, fabia } = yield* seedItemCall();
        const ask = yield* seedItem({ callId: call.id, speakerId: fabia.id, kind: "ask", seq: 1 });
        const action = yield* seedItem({
          callId: call.id,
          speakerId: fabia.id,
          kind: "action",
          seq: 2,
          ownerId: fabia.id,
        });

        unreachableRooms.add(call.roomName);

        const dismissed = yield* dismissCallItem({
          auth: FABIA_AUTH,
          callId: call.id,
          itemId: ask.id,
        }).pipe(Effect.exit);
        const reassigned = yield* reassignCallItem({
          auth: FABIA_AUTH,
          callId: call.id,
          itemId: action.id,
          identity: bruno.identity,
        }).pipe(Effect.exit);

        expect(dismissed).toStrictEqual(Exit.succeed(undefined));
        expect(reassigned).toStrictEqual(Exit.succeed(undefined));
        expect(yield* db.callLiveItem.findUniqueOrThrow({ where: { id: ask.id } })).toMatchObject({
          status: "dismissed",
          dismissedById: FABIA_MEMBER_ID,
        });
        expect(
          yield* db.callLiveItem.findUniqueOrThrow({ where: { id: action.id } }),
        ).toMatchObject({ ownerParticipantId: bruno.id, reassignedById: FABIA_MEMBER_ID });
        expect(itemRelays(call.roomName)).toStrictEqual([]);
        expect(
          (yield* capturedEvents("call_live_item_dismissed", call.id)).map(
            ({ properties }) => properties,
          ),
        ).toMatchObject([{ call_id: call.id, kind: "ask" }]);
        expect(
          (yield* capturedEvents("call_live_item_reassigned", call.id)).map(
            ({ properties }) => properties,
          ),
        ).toMatchObject([{ call_id: call.id, kind: "action" }]);
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(testLayer),
    ),
    { timeout: 60_000 },
  );
});
