import type { Prisma } from "@reintersect/database";
import type { PresenceCounts } from "./types";
import { PrismaService } from "@reintersect/database";
import { updateMemberPresenceMany } from "@reintersect/database/turnState";
import { Array, Effect, Match, Option } from "effect";
import { LiveKit } from "#services/livekit/index";
import { isCircleSideKind, loadLiveExternal } from "./connected";
import { parseCallIdentity } from "./identity";

interface ActiveCallMemberOptions {
  readonly callId: string;
  readonly memberId: string;
}

const isActiveCallMember = Effect.fn("calls.isActiveCallMember")(function* ({
  callId,
  memberId,
}: ActiveCallMemberOptions) {
  const db = yield* PrismaService;

  const calls = yield* db.call.count({
    where: {
      id: callId,
      OR: [
        {
          team: {
            teamMembers: { some: { memberId, disabled: false, member: { deactivated: false } } },
          },
        },
        { teamId: null, dmMemberAId: memberId, dmMemberA: { deactivated: false } },
        { teamId: null, dmMemberBId: memberId, dmMemberB: { deactivated: false } },
      ],
    },
  });

  return calls > 0;
});

export interface EnsureParticipantOptions {
  readonly callId: string;
  readonly identity: string;
  readonly displayName: string;
}

export const ensureParticipant = Effect.fn("calls.ensureParticipant")(function* ({
  callId,
  identity,
  displayName,
}: EnsureParticipantOptions) {
  const db = yield* PrismaService;

  const where = { callId_identity: { callId, identity } };

  return yield* Option.match(parseCallIdentity(identity), {
    onNone: () => Effect.succeedNone,
    onSome: (parsed) =>
      Match.value(parsed.kind).pipe(
        Match.when("guest", () =>
          db.callParticipant.findUnique({ where }).pipe(Effect.map(Option.fromNullable)),
        ),
        Match.when("voice", () => Effect.succeedNone),
        Match.when("member", () =>
          Effect.if(isActiveCallMember({ callId, memberId: parsed.id }), {
            onTrue: () =>
              db.callParticipant
                .upsert({
                  where,
                  create: { callId, identity, kind: "member", memberId: parsed.id },
                  update: {},
                })
                .pipe(Effect.map(Option.some)),
            onFalse: () => Effect.succeedNone,
          }),
        ),
        Match.when("agent", () =>
          db.callParticipant
            .upsert({
              where,
              create: { callId, identity, kind: "agent", guestName: displayName },
              update: {},
            })
            .pipe(Effect.map(Option.some)),
        ),
        Match.when("external", () =>
          loadLiveExternal({ callId, actorId: parsed.id }).pipe(
            Effect.flatMap(
              Option.match({
                onNone: () => Effect.succeedNone,
                onSome: (actor) => {
                  const guestName = actor.displayName ?? displayName;

                  return db.callParticipant
                    .upsert({
                      where,
                      create: { callId, identity, kind: "external", actorId: actor.id, guestName },
                      update: { guestName },
                    })
                    .pipe(Effect.map(Option.some));
                },
              }),
            ),
          ),
        ),
        Match.exhaustive,
      ),
  });
});

export interface OpenSessionOptions {
  readonly callId: string;
  readonly participantId: string;
  readonly participantSid: string;
  readonly nowMs: number;
}

export const openSession = Effect.fn("calls.openSession")(function* ({
  callId,
  participantId,
  participantSid,
  nowMs,
}: OpenSessionOptions) {
  const db = yield* PrismaService;

  const now = new Date(nowMs);
  const inserted = yield* db.callParticipantSession.createMany({
    data: [{ callId, participantId, participantSid, joinedAt: now }],
    skipDuplicates: true,
  });

  if (inserted.count === 0) return false;

  yield* db.callParticipant.update({
    where: { id: participantId },
    data: { joinCount: { increment: 1 }, lastJoinedAt: now },
  });
  yield* db.callParticipant.updateMany({
    where: { id: participantId, firstJoinedAt: null },
    data: { firstJoinedAt: now },
  });

  return true;
});

export interface SyncMembersInCallOptions {
  readonly callId: string;
  readonly nowMs: number;
}

const PRESENT_IN_AN_OPEN_CALL: Prisma.CallParticipantWhereInput = {
  kind: "member",
  present: true,
  call: { status: { in: ["scheduled", "live"] } },
};

export const syncMembersInCall = Effect.fn("calls.syncMembersInCall")(function* ({
  callId,
  nowMs,
}: SyncMembersInCallOptions) {
  const db = yield* PrismaService;

  const participants = yield* db.callParticipant.findMany({
    where: { callId, kind: "member", memberId: { not: null } },
    select: { memberId: true },
  });
  const memberIds = Array.dedupe(
    Array.filterMap(participants, ({ memberId }) => Option.fromNullable(memberId)),
  );

  if (!Array.isNonEmptyReadonlyArray(memberIds)) return;

  yield* updateMemberPresenceMany({
    memberIds,
    where: { inCallSince: null, member: { callParticipants: { some: PRESENT_IN_AN_OPEN_CALL } } },
    data: { inCallSince: new Date(nowMs) },
  });
  yield* updateMemberPresenceMany({
    memberIds,
    where: {
      inCallSince: { not: null },
      member: { callParticipants: { none: PRESENT_IN_AN_OPEN_CALL } },
    },
    data: { inCallSince: null },
  });
});

export interface RecountPresenceOptions {
  readonly callId: string;
  readonly nowMs: number;
}

export const recountPresence = Effect.fn("calls.recountPresence")(function* ({
  callId,
  nowMs,
}: RecountPresenceOptions) {
  const db = yield* PrismaService;

  const open = yield* db.callParticipantSession.findMany({
    where: { callId, leftAt: null },
    select: { participantId: true, participant: { select: { kind: true } } },
    distinct: ["participantId"],
  });
  const presentIds = Array.map(open, (session) => session.participantId);
  const counts: PresenceCounts = {
    presentCount: open.length,
    presentMemberCount: Array.filter(open, (session) => isCircleSideKind(session.participant.kind))
      .length,
  };

  yield* db.callParticipant.updateMany({
    where: { callId, id: { in: presentIds }, present: false },
    data: { present: true },
  });
  yield* db.callParticipant.updateMany({
    where: { callId, id: { notIn: presentIds }, present: true },
    data: { present: false },
  });
  yield* db.call.updateMany({
    where: {
      id: callId,
      OR: [
        { presentCount: { not: counts.presentCount } },
        { presentMemberCount: { not: counts.presentMemberCount } },
      ],
    },
    data: counts,
  });
  yield* syncMembersInCall({ callId, nowMs });

  return counts;
});

export interface RemoveFromRoomOptions {
  readonly room: string;
  readonly identities: ReadonlyArray<string>;
}

export const removeFromRoom = Effect.fn("calls.removeFromRoom")(function* ({
  room,
  identities,
}: RemoveFromRoomOptions) {
  const liveKit = yield* LiveKit;

  yield* Effect.forEach(
    identities,
    (identity) =>
      liveKit.removeParticipant({ room, identity }).pipe(
        Effect.catchTag("LiveKitError", (error) =>
          Effect.logWarning("Removing a call participant failed", {
            room,
            identity,
            code: error.code,
          }),
        ),
      ),
    { concurrency: 4, discard: true },
  );
});

export const deleteRoomBestEffort = Effect.fn("calls.deleteRoomBestEffort")(function* (
  room: string,
) {
  const liveKit = yield* LiveKit;

  yield* liveKit
    .deleteRoom(room)
    .pipe(
      Effect.catchTag("LiveKitError", (error) =>
        Effect.logWarning("Deleting a call room failed", { room, code: error.code }),
      ),
    );
});
