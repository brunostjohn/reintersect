import type { CallParticipantKind } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Match, Option, Schema } from "effect";
import { CALL_ITEM_TOPIC, CallLiveItemWire } from "#schema/callLive";
import { LiveKit } from "#services/livekit/index";
import { userDisplayName } from "#utils/userDisplayName";
import { displayNameForParticipant } from "./chat";
import { presentMemberIdentities } from "./doIt";
import { externalIdentity, guestIdentity, memberIdentity } from "./identity";

const LIVE_ITEM_PARTICIPANT_SELECT = {
  id: true,
  kind: true,
  identity: true,
  guestName: true,
  memberId: true,
  actorId: true,
  voiceIndex: true,
  actor: { select: { externalWorkspaceName: true } },
  person: { select: { name: true } },
  member: { select: { user: { select: { name: true, firstName: true, lastName: true } } } },
} as const;

export const CALL_LIVE_ITEM_SELECT = {
  id: true,
  kind: true,
  status: true,
  text: true,
  quote: true,
  segmentSeq: true,
  atMs: true,
  addresseeMemberId: true,
  memoryId: true,
  createdAt: true,
  speaker: { select: LIVE_ITEM_PARTICIPANT_SELECT },
  owner: { select: LIVE_ITEM_PARTICIPANT_SELECT },
} as const;

interface LiveItemParticipant {
  readonly id: string;
  readonly kind: CallParticipantKind;
  readonly identity: string;
  readonly guestName: string | null;
  readonly memberId: string | null;
  readonly actorId: string | null;
  readonly voiceIndex: number | null;
  readonly actor: { readonly externalWorkspaceName: string | null } | null;
  readonly person: { readonly name: string } | null;
  readonly member: {
    readonly user: {
      readonly name: string;
      readonly firstName: string | null;
      readonly lastName: string | null;
    };
  } | null;
}

export interface CallLiveItemRow {
  readonly id: string;
  readonly kind: CallLiveItemWire["kind"];
  readonly status: CallLiveItemWire["status"];
  readonly text: string;
  readonly quote: string;
  readonly segmentSeq: number;
  readonly atMs: number;
  readonly addresseeMemberId: string | null;
  readonly memoryId: string | null;
  readonly createdAt: Date;
  readonly speaker: LiveItemParticipant;
  readonly owner: LiveItemParticipant | null;
}

const participantIdentity = (participant: LiveItemParticipant) =>
  Match.value(participant.kind).pipe(
    Match.when("member", () => memberIdentity(participant.memberId ?? participant.id)),
    Match.when("external", () => externalIdentity(participant.actorId ?? participant.id)),
    Match.when("voice", () => participant.identity),
    Match.orElse(() => guestIdentity(participant.id)),
  );

const liveItemWires = Effect.fn("calls.liveItems.wires")(function* (
  rows: ReadonlyArray<CallLiveItemRow>,
) {
  const db = yield* PrismaService;

  const addresseeIds = Array.dedupe(
    Array.filterMap(rows, (row) => Option.fromNullable(row.addresseeMemberId)),
  );
  const memoryIds = Array.dedupe(Array.filterMap(rows, (row) => Option.fromNullable(row.memoryId)));
  const [addressees, memories] = yield* Effect.all(
    [
      db.member.findMany({
        where: { id: { in: addresseeIds } },
        select: { id: true, user: { select: { name: true, firstName: true, lastName: true } } },
      }),
      db.agentMemory.findMany({
        where: { id: { in: memoryIds } },
        select: { id: true, dueAt: true },
      }),
    ],
    { concurrency: 2 },
  );
  const addresseeNames = new Map(addressees.map(({ id, user }) => [id, userDisplayName(user)]));
  const dueAts = new Map(memories.map(({ id, dueAt }) => [id, dueAt]));

  return rows.map(
    (row): CallLiveItemWire => ({
      id: row.id,
      kind: row.kind,
      status: row.status,
      text: row.text,
      quote: row.quote,
      seq: row.segmentSeq,
      atMs: row.atMs,
      speakerIdentity: participantIdentity(row.speaker),
      speakerName: displayNameForParticipant(row.speaker),
      ownerParticipantId: row.owner?.id ?? null,
      ownerIdentity: row.owner === null ? null : participantIdentity(row.owner),
      ownerName: row.owner === null ? null : displayNameForParticipant(row.owner),
      ownerMemberId: row.owner?.memberId ?? null,
      addresseeMemberId: row.addresseeMemberId,
      addresseeName:
        row.addresseeMemberId === null ? null : (addresseeNames.get(row.addresseeMemberId) ?? null),
      reachesAt: row.memoryId === null ? null : (dueAts.get(row.memoryId) ?? null),
      createdAt: row.createdAt,
    }),
  );
});

export const readCallLiveItems = Effect.fn("calls.liveItems.read")(function* (callId: string) {
  const db = yield* PrismaService;

  const rows = yield* db.callLiveItem.findMany({
    where: { callId },
    orderBy: [{ atMs: "asc" }, { id: "asc" }],
    select: CALL_LIVE_ITEM_SELECT,
  });

  return yield* liveItemWires(rows);
});

export const readCallLiveItemsById = Effect.fn("calls.liveItems.readById")(function* (
  ids: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const rows = yield* db.callLiveItem.findMany({
    where: { id: { in: [...ids] } },
    orderBy: [{ atMs: "asc" }, { id: "asc" }],
    select: CALL_LIVE_ITEM_SELECT,
  });

  return yield* liveItemWires(rows);
});

export interface ShareCallLiveItemsOptions {
  readonly call: { readonly id: string; readonly roomName: string };
  readonly items: ReadonlyArray<CallLiveItemWire>;
}

export const shareCallLiveItems = Effect.fn("calls.liveItems.share")(function* ({
  call,
  items,
}: ShareCallLiveItemsOptions) {
  const liveKit = yield* LiveKit;
  const destinationIdentities = yield* presentMemberIdentities(call.id);

  if (!Array.isNonEmptyReadonlyArray(destinationIdentities)) return;

  yield* Effect.forEach(
    items,
    (item) =>
      Schema.encode(CallLiveItemWire)(item).pipe(
        Effect.orDie,
        Effect.flatMap((payload) =>
          liveKit.sendData({
            room: call.roomName,
            topic: CALL_ITEM_TOPIC,
            payload,
            destinationIdentities,
          }),
        ),
      ),
    { discard: true },
  );
});
