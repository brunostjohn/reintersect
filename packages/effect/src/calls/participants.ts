import type { PresenceCounts } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Match, Option } from "effect";
import { LiveKit } from "#services/livekit/index";
import { isCircleSideKind, loadLiveExternal } from "./connected";
import { parseCallIdentity } from "./identity";

interface ActiveCallTeamMemberOptions {
  readonly callId: string;
  readonly memberId: string;
}

const isActiveCallTeamMember = Effect.fn("calls.isActiveCallTeamMember")(function* ({
  callId,
  memberId,
}: ActiveCallTeamMemberOptions) {
  const db = yield* PrismaService;

  const memberships = yield* db.teamMember.count({
    where: {
      memberId,
      disabled: false,
      member: { deactivated: false },
      team: { calls: { some: { id: callId } } },
    },
  });

  return memberships > 0;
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
        Match.when("member", () =>
          Effect.if(isActiveCallTeamMember({ callId, memberId: parsed.id }), {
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

export const recountPresence = Effect.fn("calls.recountPresence")(function* (callId: string) {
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
  yield* db.call.update({ where: { id: callId }, data: counts });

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
