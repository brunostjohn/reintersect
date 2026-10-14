import type { MemoryScope } from "@reintersect/agent-memory";
import type { Paid } from "#middleware/index";
import { AgentMemory } from "@reintersect/agent-memory";
import {
  refreshProfilesPromptly,
  SearchSyncScheduler,
} from "@reintersect/background-jobs/services";
import { PrismaService } from "@reintersect/database";
import {
  dropNoteFromInitiations,
  isPresentInCall,
  loadCallForMember,
  readCallLiveItemsById,
  requireRow,
  shareCallLiveItems,
} from "@reintersect/effect/calls";
import { CallLiveItemNotFoundError, CallLiveItemRefusedError } from "@reintersect/effect/errors";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Effect, Option } from "effect";

type CallItemAuth = Pick<Paid, "member" | "org" | "user">;

interface CallItemTarget {
  readonly auth: CallItemAuth;
  readonly callId: string;
  readonly itemId: string;
}

const loadLiveItem = Effect.fn("calls.items.load")(function* ({
  auth,
  callId,
  itemId,
}: CallItemTarget) {
  const db = yield* PrismaService;

  const { call } = yield* loadCallForMember({
    callId,
    memberId: auth.member.id,
    organizationId: auth.org.id,
  });

  yield* Effect.annotateCurrentSpan({ "call.id": callId, "call.item_id": itemId });

  if (call.status !== "live") {
    return yield* new CallLiveItemRefusedError({ callId, itemId, reason: "notLive" });
  }
  if (!(yield* isPresentInCall({ callId, memberId: auth.member.id }))) {
    return yield* new CallLiveItemRefusedError({ callId, itemId, reason: "notPresent" });
  }

  const item = yield* db.callLiveItem
    .findFirst({
      where: { id: itemId, callId },
      select: { id: true, kind: true, status: true, ownerParticipantId: true },
    })
    .pipe(requireRow(() => new CallLiveItemNotFoundError({ callId, itemId })));

  return { call, item };
});

const nothingRetracted = (changed: boolean) => ({
  changed,
  retracted: Array.empty<string>(),
  touchedScopes: Array.empty<MemoryScope>(),
});

interface DismissItemRowOptions {
  readonly itemId: string;
  readonly memberId: string;
  readonly organizationId: string;
  readonly now: Date;
}

const dismissItemRow = Effect.fn("calls.items.dismissRow")(function* ({
  itemId,
  memberId,
  organizationId,
  now,
}: DismissItemRowOptions) {
  const db = yield* PrismaService;
  const agentMemory = yield* AgentMemory;

  const dismissed = yield* db.callLiveItem.updateMany({
    where: { id: itemId, status: "open" },
    data: { status: "dismissed", dismissedById: memberId, dismissedAt: now },
  });

  if (dismissed.count === 0) return nothingRetracted(false);

  const row = yield* db.callLiveItem.findUniqueOrThrow({
    where: { id: itemId },
    select: { kind: true, memoryId: true },
  });
  const noteMemory = Option.filter(Option.fromNullable(row.memoryId), () => row.kind === "note");

  if (Option.isNone(noteMemory)) return nothingRetracted(true);

  const { retracted, touchedScopes } = yield* agentMemory.retractMemories({
    organizationId,
    memoryIds: [noteMemory.value],
  });

  yield* dropNoteFromInitiations({ memoryId: noteMemory.value });

  return { changed: true, retracted, touchedScopes };
});

interface PublishLiveItemOptions {
  readonly call: { readonly id: string; readonly roomName: string };
  readonly itemId: string;
}

const publishLiveItem = ({ call, itemId }: PublishLiveItemOptions) =>
  readCallLiveItemsById([itemId]).pipe(
    Effect.flatMap((items) => shareCallLiveItems({ call, items })),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Telling the room a call item changed failed", { callId: call.id, cause }),
    ),
    Effect.withSpan("calls.items.publish"),
  );

export const dismissCallItem = Effect.fn("calls.items.dismiss")(function* ({
  auth,
  callId,
  itemId,
}: CallItemTarget) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;
  const searchSync = yield* SearchSyncScheduler;

  const { call, item } = yield* loadLiveItem({ auth, callId, itemId });

  if (item.status === "dismissed") return;

  const now = new Date(yield* Clock.currentTimeMillis);
  const { changed, retracted, touchedScopes } = yield* db.$transaction(
    dismissItemRow({ itemId, memberId: auth.member.id, organizationId: auth.org.id, now }),
  );

  if (!changed) return;

  yield* analytics
    .sessionFromAuth(auth, { circleId: call.teamId ?? undefined })
    .capture("call_live_item_dismissed", { call_id: callId, kind: item.kind });
  yield* Effect.forEach(
    retracted,
    (memoryId) =>
      searchSync.scheduleMemorySync(memoryId).pipe(
        Effect.catchAll((error) =>
          Effect.logWarning("Could not schedule the dismissed note's search sync", {
            memoryId,
            error,
          }),
        ),
      ),
    { discard: true },
  );
  yield* refreshProfilesPromptly(touchedScopes);
  yield* publishLiveItem({ call, itemId });
});

export interface ReassignCallItemOptions extends CallItemTarget {
  readonly identity: string;
}

export const reassignCallItem = Effect.fn("calls.items.reassign")(function* ({
  auth,
  callId,
  itemId,
  identity,
}: ReassignCallItemOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const { call, item } = yield* loadLiveItem({ auth, callId, itemId });

  if (item.status === "dismissed") {
    return yield* new CallLiveItemRefusedError({ callId, itemId, reason: "dismissed" });
  }
  if (item.kind !== "action") {
    return yield* new CallLiveItemRefusedError({ callId, itemId, reason: "notReassignable" });
  }

  const owner = yield* db.callParticipant
    .findUnique({
      where: { callId_identity: { callId, identity } },
      select: { id: true, kind: true },
    })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.map(Option.filter(({ kind }) => kind !== "agent")),
    );

  if (Option.isNone(owner)) {
    return yield* new CallLiveItemRefusedError({ callId, itemId, reason: "unknownParticipant" });
  }
  if (owner.value.id === item.ownerParticipantId) return;

  const reassigned = yield* db.callLiveItem.updateMany({
    where: { id: itemId, callId, status: "open", kind: "action" },
    data: { ownerParticipantId: owner.value.id, reassignedById: auth.member.id },
  });

  if (reassigned.count === 0) {
    return yield* new CallLiveItemRefusedError({ callId, itemId, reason: "dismissed" });
  }

  yield* analytics
    .sessionFromAuth(auth, { circleId: call.teamId ?? undefined })
    .capture("call_live_item_reassigned", { call_id: callId, kind: item.kind });
  yield* publishLiveItem({ call, itemId });
});
