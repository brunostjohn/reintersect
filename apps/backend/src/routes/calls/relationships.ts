import type { CallRelationships, CircleRelationships } from "@reintersect/effect/schema";
import type { Paid } from "#middleware/index";
import { loadCircleRelationships, relationshipEmails } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { loadCallForMember, requireRow } from "@reintersect/effect/calls";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import { memoryExtrasEnabled } from "#memoryExtrasFlag";
import { CallRelationshipsDeniedError } from "./errors";

type RelationshipsAuth = Pick<Paid, "member" | "org" | "user">;

const NO_CIRCLE_RELATIONSHIPS: CircleRelationships = { relationships: [] };

const NO_CALL_RELATIONSHIPS: CallRelationships = { relationships: [], guests: [] };

export interface CircleRelationshipsForOptions {
  readonly auth: RelationshipsAuth;
  readonly teamId: string;
  readonly emails: ReadonlyArray<string>;
}

export const circleRelationshipsFor = Effect.fn("calls.relationships.circle")(function* ({
  auth,
  teamId,
  emails,
}: CircleRelationshipsForOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ "team.id": teamId, "member.id": auth.member.id });
  yield* db.teamMember
    .findFirst({
      where: {
        teamId,
        memberId: auth.member.id,
        disabled: false,
        member: { deactivated: false, organizationId: auth.org.id },
      },
      select: { id: true },
    })
    .pipe(requireRow(() => new CallRelationshipsDeniedError({ teamId })));

  const extrasEnabled = yield* memoryExtrasEnabled({ org: auth.org, user: auth.user });

  if (!extrasEnabled) return NO_CIRCLE_RELATIONSHIPS;

  const relationships = yield* loadCircleRelationships({
    organizationId: auth.org.id,
    teamId,
    emails,
  });

  return { relationships } satisfies CircleRelationships;
});

export interface CallRelationshipsForOptions {
  readonly auth: RelationshipsAuth;
  readonly callId: string;
}

export const callRelationshipsFor = Effect.fn("calls.relationships.call")(function* ({
  auth,
  callId,
}: CallRelationshipsForOptions) {
  const db = yield* PrismaService;

  const { call } = yield* loadCallForMember({
    callId,
    memberId: auth.member.id,
    organizationId: auth.org.id,
  });
  const extrasEnabled = yield* memoryExtrasEnabled({ org: auth.org, user: auth.user });
  const teamId = Option.fromNullable(call.teamId);

  if (!extrasEnabled || Option.isNone(teamId)) return NO_CALL_RELATIONSHIPS;

  const participants = yield* db.callParticipant.findMany({
    where: { callId, kind: "guest" },
    select: { identity: true, guestEmail: true, invite: { select: { email: true } } },
  });
  const invites = yield* db.callInvite.findMany({
    where: { callId, cancelledAt: null },
    select: { email: true },
  });
  const guests = Array.filterMap(participants, ({ identity, guestEmail, invite }) =>
    pipe(
      Option.fromNullable(invite?.email ?? guestEmail),
      Option.flatMap((email) => Array.head(relationshipEmails([email]))),
      Option.map((email) => ({ identity, email })),
    ),
  );
  const relationships = yield* loadCircleRelationships({
    organizationId: auth.org.id,
    teamId: teamId.value,
    emails: [
      ...Array.map(guests, ({ email }) => email),
      ...Array.map(invites, ({ email }) => email),
    ],
    counterpartName: call.summary?.counterpart?.name ?? null,
    excludeCallId: call.id,
  });
  const known = HashSet.fromIterable(
    Array.flatMap(relationships, ({ contacts }) => Array.map(contacts, ({ email }) => email)),
  );

  return {
    relationships,
    guests: Array.filter(guests, ({ email }) => HashSet.has(known, email)),
  } satisfies CallRelationships;
});
