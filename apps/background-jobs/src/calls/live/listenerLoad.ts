import type { ListenerCall } from "./types";
import { PrismaService } from "@reintersect/database";
import { displayNameForParticipant } from "@reintersect/effect/calls";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, Effect, Option, pipe, String } from "effect";

const MAX_KEYTERMS = 50;

export const loadListenerCall = Effect.fn("calls.listener.loadCall")(function* (callId: string) {
  const db = yield* PrismaService;

  const row = yield* db.call.findUnique({
    where: { id: callId },
    select: {
      id: true,
      roomName: true,
      status: true,
      organizationId: true,
      teamId: true,
      postId: true,
      createdById: true,
      team: { select: { slug: true } },
      createdBy: { select: { userId: true } },
    },
  });

  return pipe(
    Option.fromNullable(row),
    Option.filter((call) => call.status === "live"),
    Option.map(
      (call): ListenerCall => ({
        callId: call.id,
        roomName: call.roomName,
        organizationId: call.organizationId,
        teamId: call.teamId,
        postId: call.postId,
        teamSlug: call.team.slug,
        createdByMemberId: call.createdById,
        createdByUserId: call.createdBy.userId,
      }),
    ),
  );
});

export interface TrackParticipantOptions {
  readonly callId: string;
  readonly identity: string;
}

export const loadTrackParticipant = Effect.fn("calls.listener.trackParticipant")(function* ({
  callId,
  identity,
}: TrackParticipantOptions) {
  const db = yield* PrismaService;

  const participants = yield* db.callParticipant.findMany({
    where: { callId },
    select: {
      id: true,
      identity: true,
      kind: true,
      guestName: true,
      member: { select: { user: { select: { name: true, firstName: true, lastName: true } } } },
    },
  });
  const keyterms = pipe(
    participants,
    Array.map((participant) =>
      participant.member === null
        ? (participant.guestName ?? "").trim()
        : userDisplayName(participant.member.user),
    ),
    Array.filter(String.isNonEmpty),
    Array.dedupe,
    Array.take(MAX_KEYTERMS),
  );

  return pipe(
    Array.findFirst(participants, (participant) => participant.identity === identity),
    Option.map((participant) => ({
      participantId: participant.id,
      name: displayNameForParticipant(participant),
      keyterms,
    })),
  );
});
