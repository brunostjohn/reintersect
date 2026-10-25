import type { Prisma } from "@reintersect/database";
import type { CircleScope } from "#circleChat/types";
import type { PersonLead, SearchEvidence } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, HashSet, Option, Order, pipe } from "effect";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { loadCalibration } from "./calibration.ts";
import { LeadSource, StuckEvidence } from "./types.ts";

export const WHO_KNOWS_LIMIT = 3;

export const RECENT_SPEAKER_WINDOW = Duration.hours(24);

const RECENT_SPEAKER_LIMIT = 30;

export const STUCK_LEAD_SCORE = 0.8;

const strongestFirst = Order.combine(
  Order.reverse(Order.mapInput(Order.number, ({ score }: PersonLead) => score)),
  Order.mapInput(Order.string, ({ memberId }: PersonLead) => memberId),
);

export const searchLeads = ({ decisions, conversations, calls }: SearchEvidence) => [
  ...Array.flatMap(decisions, ({ participantIds, title, permalink, score }) =>
    Array.map(
      participantIds,
      (memberId): PersonLead => ({
        memberId,
        score,
        source: LeadSource.Decision({ title, permalink }),
      }),
    ),
  ),
  ...Array.flatMap(conversations, ({ topParticipantIds, title, permalink, score }) =>
    Array.map(
      topParticipantIds,
      (memberId): PersonLead => ({
        memberId,
        score,
        source: LeadSource.Conversation({ title, permalink }),
      }),
    ),
  ),
  ...Array.filterMap(calls, ({ speakerMemberId, speakerProbable, title, permalink, score }) =>
    Option.map(
      Option.filter(speakerMemberId, () => !speakerProbable),
      (memberId): PersonLead => ({
        memberId,
        score,
        source: LeadSource.Call({ title, permalink }),
      }),
    ),
  ),
];

export const stuckLeads = (stuck: Option.Option<StuckEvidence>) =>
  Option.match(stuck, {
    onNone: () => Array.empty<PersonLead>(),
    onSome: StuckEvidence.$match({
      Agreed: () => Array.empty<PersonLead>(),
      Waiting: ({ memberIds, sinceMs }) =>
        Array.map(
          memberIds,
          (memberId): PersonLead => ({
            memberId,
            score: STUCK_LEAD_SCORE,
            source: LeadSource.Waiting({ sinceMs }),
          }),
        ),
    }),
  });

interface RecentSpeakersOptions {
  readonly postId: string;
  readonly nowMs: number;
}

const recentSpeakers = Effect.fn("circleChat.proactive.whoKnows.recent")(function* ({
  postId,
  nowMs,
}: RecentSpeakersOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.teamMessageBoardPostComment.findMany({
    where: {
      ...PUBLISHED_COMMENT,
      postId,
      createdAt: { gte: new Date(nowMs - Duration.toMillis(RECENT_SPEAKER_WINDOW)) },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: RECENT_SPEAKER_LIMIT,
    select: { author: { select: { memberId: true } } },
  });

  return HashSet.fromIterable(
    Array.filterMap(rows, ({ author }) => Option.fromNullable(author.memberId)),
  );
});

const privateMembership = (scope: CircleScope): Prisma.MemberWhereInput =>
  scope.visibility === "private"
    ? { teamMember: { some: { teamId: scope.teamId, disabled: false } } }
    : {};

export interface EligibleLeadsOptions {
  readonly scope: CircleScope;
  readonly postId: string;
  readonly askerId: Option.Option<string>;
  readonly leads: ReadonlyArray<PersonLead>;
  readonly nowMs: number;
}

export const eligibleLeads = Effect.fn("circleChat.proactive.whoKnows.eligible")(function* ({
  scope,
  postId,
  askerId,
  leads,
  nowMs,
}: EligibleLeadsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(leads)) return Array.empty<PersonLead>();

  const [calibration, recent] = yield* Effect.all(
    [loadCalibration({ teamId: scope.teamId, nowMs }), recentSpeakers({ postId, nowMs })],
    { concurrency: 2 },
  );
  const excluded = HashSet.union(
    HashSet.union(calibration.quietPeople, recent),
    HashSet.fromIterable(Option.toArray(askerId)),
  );
  const candidateIds = Array.dedupe(
    Array.filterMap(leads, ({ memberId }) =>
      Option.liftPredicate(memberId, (id) => !HashSet.has(excluded, id)),
    ),
  );

  if (!Array.isNonEmptyReadonlyArray(candidateIds)) return Array.empty<PersonLead>();

  const active = yield* db.member.findMany({
    where: {
      id: { in: candidateIds },
      organizationId: scope.organizationId,
      deactivated: false,
      ...privateMembership(scope),
    },
    select: { id: true },
  });
  const allowed = HashSet.fromIterable(Array.map(active, ({ id }) => id));
  const eligible = pipe(
    leads,
    Array.filter(({ memberId }) => HashSet.has(allowed, memberId)),
    Array.sort(strongestFirst),
    Array.dedupeWith((left, right) => left.memberId === right.memberId),
    Array.take(WHO_KNOWS_LIMIT),
  );

  yield* Effect.annotateCurrentSpan({
    "circle_chat.proactive.leads_found": Array.dedupe(Array.map(leads, ({ memberId }) => memberId))
      .length,
    "circle_chat.proactive.leads_eligible": eligible.length,
  });

  return eligible;
});
