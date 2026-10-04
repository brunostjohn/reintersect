import type { Prisma } from "@reintersect/database";
import type { CircleMember, ListenerCall } from "./types";
import { PrismaService } from "@reintersect/database";
import { displayNameForParticipant } from "@reintersect/effect/calls";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, Effect, Option, pipe, String } from "effect";
import { loadCircleMembers } from "./circleMembers";

const MAX_KEYTERMS = 50;

const TRACK_PARTICIPANT_SELECT = {
  id: true,
  identity: true,
  kind: true,
  guestName: true,
  actor: { select: { externalWorkspaceName: true } },
  member: { select: { user: { select: { name: true, firstName: true, lastName: true } } } },
} satisfies Prisma.CallParticipantSelect;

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

interface KeytermsOptions {
  readonly teamId: string;
  readonly participantNames: ReadonlyArray<string>;
}

const keytermsFor = Effect.fn("calls.listener.keyterms")(function* ({
  teamId,
  participantNames,
}: KeytermsOptions) {
  const roster = yield* loadCircleMembers(teamId).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Could not load the workspace's names for the transcriber", cause).pipe(
        Effect.as(Array.empty<CircleMember>()),
      ),
    ),
  );
  const [elsewhere, circle] = Array.partition(roster, ({ inCircle }) => inCircle);

  return pipe(
    [...participantNames, ...Array.map([...circle, ...elsewhere], ({ name }) => name)],
    Array.map(String.trim),
    Array.filter(String.isNonEmpty),
    Array.dedupe,
    Array.take(MAX_KEYTERMS),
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

  const call = yield* db.call
    .findUnique({
      where: { id: callId },
      select: { teamId: true, participants: { select: TRACK_PARTICIPANT_SELECT } },
    })
    .pipe(Effect.map(Option.fromNullable));
  const heard = Option.flatMap(call, ({ teamId, participants }) =>
    Option.map(
      Array.findFirst(participants, (participant) => participant.identity === identity),
      (participant) => ({ teamId, participants, participant }),
    ),
  );

  return yield* Effect.transposeMapOption(heard, ({ teamId, participants, participant }) =>
    keytermsFor({
      teamId,
      participantNames: Array.map(participants, (named) =>
        named.member === null ? (named.guestName ?? "") : userDisplayName(named.member.user),
      ),
    }).pipe(
      Effect.map((keyterms) => ({
        participantId: participant.id,
        name: displayNameForParticipant(participant),
        keyterms,
      })),
    ),
  );
});
