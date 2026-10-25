import type { Prisma } from "@reintersect/database";
import type { CallLiveItemWire } from "@reintersect/effect/schema/callLive";
import type { ConfirmMinuteItemsOptions, GroundedMinuteItem, ListenerCall } from "./types";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import {
  dropNoteFromInitiations,
  readCallLiveItemsById,
  shareCallLiveItems,
} from "@reintersect/effect/calls";
import { Array, Clock, Duration, Effect, HashSet, Option } from "effect";
import { refreshProfilesPromptly } from "#memory/followups";
import { SearchSyncScheduler } from "#services/searchSync";
import { captureLiveItemConfirmed, captureNoteRecorded } from "./analytics";
import { NOTE_RETRY_WINDOW } from "./constants";
import { recordCallNote } from "./noteRecord";

const RETRY_NOTE_SELECT = {
  id: true,
  text: true,
  quote: true,
  segmentSeq: true,
  atMs: true,
  transcriptVersion: true,
  speakerParticipantId: true,
  ownerParticipantId: true,
  addresseeMemberId: true,
} satisfies Prisma.CallLiveItemSelect;

const itemRow = (callId: string, item: GroundedMinuteItem) =>
  ({
    id: item.id,
    callId,
    kind: item.kind,
    text: item.text,
    quote: item.quote,
    speakerParticipantId: item.speakerParticipantId,
    ownerParticipantId: Option.getOrNull(item.ownerParticipantId),
    addresseeMemberId: Option.getOrNull(item.addresseeMemberId),
    addresseePersonId: Option.getOrNull(item.addresseePersonId),
    addresseeParticipantId: Option.getOrNull(item.addresseeParticipantId),
    transcriptVersion: item.transcriptVersion,
    segmentSeq: item.seq,
    atMs: item.atMs,
  }) satisfies Prisma.CallLiveItemCreateManyInput;

interface ShareStoredItemsOptions {
  readonly call: ListenerCall;
  readonly ids: ReadonlyArray<string>;
}

const shareStoredItems = Effect.fn("calls.live.items.share")(
  function* ({ call, ids }: ShareStoredItemsOptions) {
    if (!Array.isNonEmptyReadonlyArray(ids)) return Array.empty<CallLiveItemWire>();

    const items = yield* readCallLiveItemsById(ids);

    yield* shareCallLiveItems({ call: { id: call.callId, roomName: call.roomName }, items }).pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Could not share the items heard in a call", {
          callId: call.callId,
          cause,
        }),
      ),
    );

    return items;
  },
  (effect, { call }) =>
    effect.pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Could not read the items heard in a call", {
          callId: call.callId,
          cause,
        }).pipe(Effect.as(Array.empty<CallLiveItemWire>())),
      ),
    ),
);

interface RememberNoteOptions {
  readonly call: ListenerCall;
  readonly item: GroundedMinuteItem;
}

const rememberNote = Effect.fn("calls.live.items.rememberNote")(
  function* ({ call, item }: RememberNoteOptions) {
    const db = yield* PrismaService;
    const agentMemory = yield* AgentMemory;
    const searchSync = yield* SearchSyncScheduler;

    const open = yield* db.callLiveItem.count({ where: { id: item.id, status: "open" } });

    if (open === 0) return;

    const recorded = yield* recordCallNote({ call, item });

    if (Option.isNone(recorded)) return;

    const { memoryId, queuedInitiation, scope, speakerMemberId } = recorded.value;
    const linked = yield* db.callLiveItem.updateMany({
      where: { id: item.id, status: "open" },
      data: { memoryId },
    });

    if (linked.count === 0) {
      const { touchedScopes } = yield* agentMemory.retractMemories({
        organizationId: call.organizationId,
        memoryIds: [memoryId],
      });

      yield* searchSync.scheduleMemorySync(memoryId);
      yield* dropNoteFromInitiations({ memoryId });
      yield* refreshProfilesPromptly(touchedScopes);

      return yield* Effect.logInfo("Took back a note dismissed while it was being passed on", {
        callId: call.callId,
        itemId: item.id,
      });
    }

    yield* shareStoredItems({ call, ids: [item.id] });
    yield* captureNoteRecorded({ call, itemId: item.id, queuedInitiation, scope, speakerMemberId });
  },
  (effect, { call, item }) =>
    effect.pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Could not pass on a note left in a call", {
          callId: call.callId,
          itemId: item.id,
          cause,
        }),
      ),
    ),
);

interface RetryNotesOptions {
  readonly call: ListenerCall;
  readonly skip: ReadonlyArray<string>;
}

const retryUnrememberedNotes = Effect.fn("calls.live.items.retryNotes")(
  function* ({ call, skip }: RetryNotesOptions) {
    const db = yield* PrismaService;

    const nowMs = yield* Clock.currentTimeMillis;
    const rows = yield* db.callLiveItem.findMany({
      where: {
        callId: call.callId,
        kind: "note",
        status: "open",
        memoryId: null,
        addresseeMemberId: { not: null },
        createdAt: { gte: new Date(nowMs - Duration.toMillis(NOTE_RETRY_WINDOW)) },
        id: { notIn: [...skip] },
      },
      orderBy: [{ atMs: "asc" }, { id: "asc" }],
      select: RETRY_NOTE_SELECT,
    });

    yield* Effect.forEach(
      rows,
      (row) =>
        rememberNote({
          call,
          item: {
            id: row.id,
            kind: "note",
            text: row.text,
            quote: row.quote,
            seq: row.segmentSeq,
            atMs: row.atMs,
            transcriptVersion: row.transcriptVersion,
            speakerParticipantId: row.speakerParticipantId,
            ownerParticipantId: Option.fromNullable(row.ownerParticipantId),
            addresseeMemberId: Option.fromNullable(row.addresseeMemberId),
            addresseePersonId: Option.none(),
            addresseeParticipantId: Option.none(),
          },
        }),
      { discard: true },
    );
  },
  (effect, { call }) =>
    effect.pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Could not retry the notes left in a call", {
          callId: call.callId,
          cause,
        }),
      ),
    ),
);

interface StoreFreshItemsOptions {
  readonly callId: string;
  readonly items: ReadonlyArray<GroundedMinuteItem>;
}

const storeFreshItems = Effect.fn("calls.live.items.storeFresh")(function* ({
  callId,
  items,
}: StoreFreshItemsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(items)) return Array.empty<GroundedMinuteItem>();

  const stored = yield* db.callLiveItem.findMany({
    where: { id: { in: Array.map(items, ({ id }) => id) } },
    select: { id: true },
  });
  const known = HashSet.fromIterable(Array.map(stored, ({ id }) => id));
  const fresh = Array.filter(items, ({ id }) => !HashSet.has(known, id));

  yield* db.callLiveItem
    .createMany({
      data: Array.map(fresh, (item) => itemRow(callId, item)),
      skipDuplicates: true,
    })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(fresh)));

  return fresh;
});

export const confirmMinuteItems = Effect.fn("calls.live.items.confirm")(
  function* ({ call, items, remembering }: ConfirmMinuteItemsOptions) {
    const fresh = yield* storeFreshItems({
      callId: call.callId,
      items: Array.filter(items, ({ kind }) => remembering || kind !== "note"),
    });
    const freshIds = Array.map(fresh, ({ id }) => id);
    const confirmed = yield* shareStoredItems({ call, ids: freshIds });

    yield* Effect.forEach(confirmed, (item) => captureLiveItemConfirmed({ call, item }), {
      discard: true,
    });
    yield* Effect.forEach(
      Array.filter(fresh, ({ kind }) => kind === "note"),
      (item) => rememberNote({ call, item }),
      { discard: true },
    );
    yield* retryUnrememberedNotes({ call, skip: freshIds }).pipe(Effect.when(() => remembering));

    return confirmed;
  },
  (effect, { call }) =>
    effect.pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Could not keep the items heard in a call minute", {
          callId: call.callId,
          cause,
        }).pipe(Effect.as(Array.empty<CallLiveItemWire>())),
      ),
    ),
);
