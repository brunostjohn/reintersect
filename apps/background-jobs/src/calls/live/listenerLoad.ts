import type { Prisma } from "@reintersect/database";
import type { CircleMember, ListenerCall, ListeningCall } from "./types";
import type { VoiceOwner } from "./voiceTypes";
import { PrismaService } from "@reintersect/database";
import { displayNameForParticipant } from "@reintersect/effect/calls";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, Effect, Match, Option, pipe, String } from "effect";
import { loadCircleMembers } from "./circleMembers";

const MAX_KEYTERMS = 50;

const TRACK_PARTICIPANT_SELECT = {
  id: true,
  identity: true,
  kind: true,
  memberId: true,
  personId: true,
  enrollsVoice: true,
  roomDevice: true,
  guestName: true,
  actor: { select: { externalWorkspaceName: true } },
  member: { select: { user: { select: { name: true, firstName: true, lastName: true } } } },
} satisfies Prisma.CallParticipantSelect;

type TrackParticipantRow = Prisma.CallParticipantGetPayload<{
  select: typeof TRACK_PARTICIPANT_SELECT;
}>;

const voiceOwnerOf = (participant: TrackParticipantRow) =>
  Match.value(participant.kind).pipe(
    Match.when("member", () =>
      Option.map(
        Option.fromNullable(participant.memberId),
        (memberId): VoiceOwner => ({ kind: "member", memberId }),
      ),
    ),
    Match.when("guest", () =>
      pipe(
        Option.fromNullable(participant.personId),
        Option.filter(() => participant.enrollsVoice),
        Option.map((personId): VoiceOwner => ({ kind: "guest", personId })),
      ),
    ),
    Match.orElse(() => Option.none<VoiceOwner>()),
  );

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
    Option.map((call): ListeningCall => {
      const base = {
        callId: call.id,
        roomName: call.roomName,
        organizationId: call.organizationId,
        createdByMemberId: call.createdById,
        createdByUserId: call.createdBy.userId,
      };

      return {
        ...base,
        circle: Option.map(
          Option.all({
            teamId: Option.fromNullable(call.teamId),
            postId: Option.fromNullable(call.postId),
            team: Option.fromNullable(call.team),
          }),
          ({ teamId, postId, team }): ListenerCall => ({
            ...base,
            teamId,
            postId,
            teamSlug: team.slug,
          }),
        ),
      };
    }),
  );
});

interface KeytermsOptions {
  readonly teamId: string | null;
  readonly participantNames: ReadonlyArray<string>;
}

const keytermsFor = Effect.fn("calls.listener.keyterms")(function* ({
  teamId,
  participantNames,
}: KeytermsOptions) {
  const roster = yield* Effect.transposeMapOption(Option.fromNullable(teamId), (circleId) =>
    loadCircleMembers(circleId),
  ).pipe(
    Effect.map(Option.getOrElse(() => Array.empty<CircleMember>())),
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
        owner: voiceOwnerOf(participant),
        roomDevice: participant.roomDevice,
        keyterms,
      })),
    ),
  );
});
