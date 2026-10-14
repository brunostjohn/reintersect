import type { Prisma } from "@reintersect/database";
import type { CallRelationshipCall, CallRelationshipMember } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { getCallRecapPermalink } from "@reintersect/effect/schema";
import { appUrl, userDisplayName } from "@reintersect/effect/utils";
import { Array, Effect, Option, Order, pipe } from "effect";
import { normalizedEmail } from "#calls/counterparts/plan";

const CONTACT_CALL_LIMIT = 60;

const RELATIONSHIP_LINK_SOURCE = "citation";

export const RELATIONSHIP_CALL_SELECT = {
  id: true,
  title: true,
  postId: true,
  startedAt: true,
  createdAt: true,
  post: { select: { team: { select: { slug: true } } } },
} satisfies Prisma.CallSelect;

type RelationshipCallRow = Prisma.CallGetPayload<{ select: typeof RELATIONSHIP_CALL_SELECT }>;

export const relationshipCall = (call: RelationshipCallRow) =>
  Option.map(
    Option.all({ postId: Option.fromNullable(call.postId), post: Option.fromNullable(call.post) }),
    ({ postId, post }): CallRelationshipCall => ({
      callId: call.id,
      title: call.title,
      at: (call.startedAt ?? call.createdAt).getTime(),
      permalink: getCallRecapPermalink({
        origin: appUrl,
        callId: call.id,
        postId,
        teamSlug: post.team.slug,
        source: RELATIONSHIP_LINK_SOURCE,
      }),
    }),
  );

const HISTORY_CALL_SELECT = {
  ...RELATIONSHIP_CALL_SELECT,
  participants: {
    where: { kind: "member", firstJoinedAt: { not: null }, memberId: { not: null } },
    select: {
      memberId: true,
      member: { select: { user: { select: { name: true, firstName: true, lastName: true } } } },
    },
  },
} satisfies Prisma.CallSelect;

type HistoryCallRow = Prisma.CallGetPayload<{ select: typeof HISTORY_CALL_SELECT }>;

export interface ContactHistory {
  readonly email: string;
  readonly calls: ReadonlyArray<HistoryCallRow>;
}

export interface LoadContactHistoryOptions {
  readonly teamId: string;
  readonly emails: ReadonlyArray<string>;
  readonly excludeCallId: string | null;
}

export const loadContactHistory = Effect.fn("calls.relationship.contactHistory")(function* ({
  teamId,
  emails,
  excludeCallId,
}: LoadContactHistoryOptions) {
  const db = yield* PrismaService;

  if (emails.length === 0) return Array.empty<ContactHistory>();

  const anyEmail = { in: [...emails], mode: "insensitive" as const };
  const joined = yield* db.callParticipant.findMany({
    where: {
      kind: "guest",
      firstJoinedAt: { not: null },
      call: { teamId, ...(excludeCallId === null ? {} : { id: { not: excludeCallId } }) },
      OR: [{ guestEmail: anyEmail }, { invite: { email: anyEmail } }],
    },
    orderBy: [{ firstJoinedAt: "desc" }, { id: "desc" }],
    take: CONTACT_CALL_LIMIT,
    select: {
      guestEmail: true,
      invite: { select: { email: true } },
      call: { select: HISTORY_CALL_SELECT },
    },
  });

  return Array.map(emails, (email) => ({
    email,
    calls: pipe(
      joined,
      Array.filter(
        ({ guestEmail, invite }) => normalizedEmail(invite?.email ?? guestEmail ?? "") === email,
      ),
      Array.map(({ call }) => call),
      Array.dedupeWith((left, right) => left.id === right.id),
    ),
  }));
});

const BY_CALLS_THEN_NAME = Order.combine(
  Order.reverse(Order.mapInput(Order.number, ({ callCount }: CallRelationshipMember) => callCount)),
  Order.mapInput(Order.string, ({ name }: CallRelationshipMember) => name),
);

export const contactMembers = (calls: ContactHistory["calls"]) =>
  pipe(
    calls,
    Array.flatMap(({ participants }) => participants),
    Array.filterMap(({ memberId, member }) =>
      Option.map(Option.fromNullable(memberId), (id) => ({
        memberId: id,
        name: userDisplayName(member?.user),
      })),
    ),
    Array.dedupeWith((left, right) => left.memberId === right.memberId),
    Array.map(
      ({ memberId, name }): CallRelationshipMember => ({
        memberId,
        name,
        callCount: Array.filter(calls, ({ participants }) =>
          Array.some(participants, (participant) => participant.memberId === memberId),
        ).length,
      }),
    ),
    Array.sort(BY_CALLS_THEN_NAME),
  );

export const contactLastCall = (calls: ContactHistory["calls"]) =>
  Option.getOrNull(Option.flatMap(Array.head(calls), relationshipCall));

export const historyCallIds = (histories: ReadonlyArray<ContactHistory>) =>
  pipe(
    histories,
    Array.flatMap(({ calls }) => Array.map(calls, ({ id }) => id)),
    Array.dedupe,
  );
