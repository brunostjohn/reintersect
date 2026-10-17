import type { Call } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { isStandardParticipant, type LiveKitParticipant } from "#services/livekit/index";
import { displayNameForParticipant } from "./chat";
import { isCircleSideKind, isLiveExternalForCall } from "./connected";
import { CALL_PRESENT_PEOPLE_LIMIT } from "./constants";
import { parseCallIdentity } from "./identity";
import {
  deleteRoomBestEffort,
  ensureParticipant,
  openSession,
  recountPresence,
  removeFromRoom,
} from "./participants";
import { lockCallForUpdate } from "./rows";

const isClosed = (call: Pick<Call, "status">) =>
  call.status === "ended" || call.status === "cancelled";

export interface ApplySessionJoinedOptions {
  readonly callId: string;
  readonly participantSid: string;
  readonly identity: string;
  readonly displayName: string;
  readonly nowMs: number;
}

export const applySessionJoined = Effect.fn("calls.applySessionJoined")(function* (
  options: ApplySessionJoinedOptions,
) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({
    "call.id": options.callId,
    "call.identity": options.identity,
  });

  const joined = yield* db.$transaction(
    Effect.gen(function* () {
      const call = yield* lockCallForUpdate(options.callId);

      if (isClosed(call)) return { call, participant: Option.none(), counts: call };

      const participant = yield* ensureParticipant(options);

      yield* Option.match(participant, {
        onNone: () => Effect.void,
        onSome: ({ id }) => openSession({ ...options, participantId: id }),
      });

      const counts = yield* recountPresence({ callId: options.callId, nowMs: options.nowMs });

      yield* Effect.when(
        db.call.update({ where: { id: options.callId }, data: { lastMemberLeftAt: null } }),
        () =>
          call.lastMemberLeftAt !== null &&
          Option.exists(participant, ({ kind }) => isCircleSideKind(kind)),
      );

      return { call, participant, counts };
    }),
  );
  const removedGuest =
    isClosed(joined.call) ||
    Option.isNone(joined.participant) ||
    (Option.exists(joined.participant, ({ kind }) => kind === "guest") &&
      (joined.counts.presentMemberCount === 0 || joined.call.status !== "live"));

  yield* Effect.when(
    removeFromRoom({ room: joined.call.roomName, identities: [options.identity] }),
    () => removedGuest,
  );
  yield* Effect.when(deleteRoomBestEffort(joined.call.roomName), () => isClosed(joined.call));

  return {
    participant: joined.participant,
    presentCount: joined.counts.presentCount,
    presentMemberCount: joined.counts.presentMemberCount,
    removedGuest,
  };
});

export interface ApplySessionLeftOptions {
  readonly callId: string;
  readonly participantSid: string;
  readonly reason: string;
  readonly nowMs: number;
}

export const applySessionLeft = Effect.fn("calls.applySessionLeft")(function* ({
  callId,
  participantSid,
  reason,
  nowMs,
}: ApplySessionLeftOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ "call.id": callId, "call.participant_sid": participantSid });

  const now = new Date(nowMs);
  const departed = yield* db.$transaction(
    Effect.gen(function* () {
      const call = yield* lockCallForUpdate(callId);
      const session = yield* db.callParticipantSession
        .findUnique({
          where: { participantSid },
          select: { participantId: true, participant: { select: { kind: true } } },
        })
        .pipe(Effect.map(Option.fromNullable));
      const closed = yield* db.callParticipantSession.updateMany({
        where: { participantSid, leftAt: null },
        data: { leftAt: now, leftReason: reason },
      });
      const left = Option.filter(session, () => closed.count > 0);

      yield* Option.match(left, {
        onNone: () => Effect.void,
        onSome: ({ participantId }) =>
          db.callParticipant.update({ where: { id: participantId }, data: { lastLeftAt: now } }),
      });

      const counts = yield* recountPresence({ callId, nowMs });
      const lastMemberLeft =
        call.status === "live" &&
        counts.presentMemberCount === 0 &&
        Option.exists(left, ({ participant }) => isCircleSideKind(participant.kind));

      if (!lastMemberLeft) return { call, counts, guestIdentities: [] };

      yield* db.call.update({ where: { id: callId }, data: { lastMemberLeftAt: now } });

      const guests = yield* db.callParticipantSession.findMany({
        where: { callId, leftAt: null, participant: { kind: "guest" } },
        select: { participant: { select: { identity: true } } },
        distinct: ["participantId"],
      });

      return {
        call,
        counts,
        guestIdentities: Array.map(guests, (guest) => guest.participant.identity),
      };
    }),
  );

  yield* removeFromRoom({ room: departed.call.roomName, identities: departed.guestIdentities });

  return { ...departed.counts, removedGuestIdentities: departed.guestIdentities };
});

export interface ReconcileSessionsOptions {
  readonly callId: string;
  readonly liveParticipants: ReadonlyArray<LiveKitParticipant>;
  readonly nowMs: number;
}

export const reconcileSessions = Effect.fn("calls.reconcileSessions")(function* ({
  callId,
  liveParticipants,
  nowMs,
}: ReconcileSessionsOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan("call.id", callId);

  const standard = Array.filter(liveParticipants, isStandardParticipant);
  const externals = Array.filterMap(standard, ({ identity }) =>
    parseCallIdentity(identity).pipe(
      Option.filter(({ kind }) => kind === "external"),
      Option.map(({ id }) => ({ identity, actorId: id })),
    ),
  );
  const stale = yield* Effect.filter(externals, ({ actorId }) =>
    Effect.map(isLiveExternalForCall({ callId, actorId }), (live) => !live),
  );
  const staleIdentities = Array.map(stale, ({ identity }) => identity);
  const seated = Array.filter(
    standard,
    (participant) => !Array.contains(staleIdentities, participant.identity),
  );
  const liveSids = Array.map(seated, (participant) => participant.sid);

  yield* Effect.annotateCurrentSpan("call.stale_external_count", stale.length);

  const result = yield* db.$transaction(
    Effect.gen(function* () {
      const call = yield* lockCallForUpdate(callId);
      const closed = yield* db.callParticipantSession.updateMany({
        where: { callId, leftAt: null, participantSid: { notIn: liveSids } },
        data: { leftAt: new Date(nowMs), leftReason: "reconciled" },
      });
      const known = yield* db.callParticipantSession.findMany({
        where: { callId, participantSid: { in: liveSids } },
        select: { participantSid: true },
      });
      const knownSids = Array.map(known, (session) => session.participantSid);
      const unknown = isClosed(call)
        ? []
        : Array.filter(seated, (participant) => !Array.contains(knownSids, participant.sid));

      const opened = yield* Effect.forEach(unknown, (participant) =>
        ensureParticipant({
          callId,
          identity: participant.identity,
          displayName: participant.name,
        }).pipe(
          Effect.flatMap((ensured) =>
            Option.match(ensured, {
              onNone: () => Effect.succeed(false),
              onSome: (row) =>
                openSession({
                  callId,
                  participantId: row.id,
                  participantSid: participant.sid,
                  nowMs,
                }),
            }),
          ),
        ),
      );
      const counts = yield* recountPresence({ callId, nowMs });

      return {
        call,
        counts,
        closedCount: closed.count,
        openedCount: Array.filter(opened, Boolean).length,
      };
    }),
  );
  const strayGuests = Array.filterMap(seated, (participant) =>
    parseCallIdentity(participant.identity).pipe(
      Option.filter(({ kind }) => kind === "guest" && result.counts.presentMemberCount === 0),
      Option.as(participant.identity),
    ),
  );

  yield* removeFromRoom({
    room: result.call.roomName,
    identities: [...strayGuests, ...staleIdentities],
  });
  yield* Effect.when(deleteRoomBestEffort(result.call.roomName), () => isClosed(result.call));

  return {
    closedCount: result.closedCount,
    openedCount: result.openedCount,
    presentCount: result.counts.presentCount,
    presentMemberCount: result.counts.presentMemberCount,
    removedExternalIdentities: staleIdentities,
  };
});

export const loadPresentPeople = Effect.fn("calls.loadPresentPeople")(function* (callId: string) {
  const db = yield* PrismaService;

  const rows = yield* db.callParticipant.findMany({
    where: { callId, present: true },
    orderBy: { lastJoinedAt: "asc" },
    take: CALL_PRESENT_PEOPLE_LIMIT,
    select: {
      identity: true,
      kind: true,
      guestName: true,
      actor: { select: { externalWorkspaceName: true } },
      member: {
        select: {
          user: {
            select: {
              name: true,
              firstName: true,
              lastName: true,
              image: true,
              imageTransformedAt: true,
            },
          },
        },
      },
    },
  });

  return rows.map((row) => ({
    identity: row.identity,
    kind: row.kind,
    name: displayNameForParticipant(row),
    image: row.member?.user.image ?? null,
    imageTransformedAt: row.member?.user.imageTransformedAt?.getTime() ?? null,
  }));
});
