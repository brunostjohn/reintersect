import type { ConversationPhase } from "@reintersect/effect/schema/circleChat";
import type { ReintersectSearchSubject } from "#services/reintersectSearch/types";
import { agentConversationAccessibleBy, type Prisma } from "@reintersect/database";
import { Array, DateTime, Match, Option, pipe, Schema } from "effect";

export const ConversationListStatus = Schema.Literal(
  "needsMe",
  "waitingOnMe",
  "waitingOnOthers",
  "agreed",
  "agentWorking",
  "doneSince",
);

export type ConversationListStatus = typeof ConversationListStatus.Type;

export interface ConversationListFilters {
  readonly changedSince?: Date;
  readonly phases?: ReadonlyArray<ConversationPhase>;
  readonly status?: ConversationListStatus;
}

export interface ConversationListWhereOptions {
  readonly filters: ConversationListFilters;
  readonly now: DateTime.Utc;
  readonly subject: ReintersectSearchSubject;
}

const waitingOnMember = (memberId: string) =>
  ({
    members: { some: { memberId, waitingOn: true } },
  }) satisfies Prisma.ConversationCardWhereInput;

const runningExecuteRun = (subject: ReintersectSearchSubject) =>
  ({
    AND: [
      agentConversationAccessibleBy(subject),
      {
        purpose: "execute",
        parentId: null,
        archivedAt: null,
        OR: [
          {
            state: {
              is: {
                OR: [{ ongoingStreamId: { not: null } }, { generationRequestedAt: { not: null } }],
              },
            },
          },
          { legacyOngoingStreamId: { not: null } },
          { legacyGenerationRequestedAt: { not: null } },
        ],
      },
    ],
  }) satisfies Prisma.MemberAgentConversationWhereInput;

const startOfWeek = (now: DateTime.Utc) =>
  DateTime.toDate(DateTime.startOf(now, "week", { weekStartsOn: 1 }));

const statusWhere =
  ({ filters, now, subject }: ConversationListWhereOptions) =>
  (status: ConversationListStatus): Prisma.ConversationCardWhereInput =>
    Match.value(status).pipe(
      Match.when("needsMe", () => waitingOnMember(subject.memberId)),
      Match.when(
        "waitingOnMe",
        () =>
          ({
            phase: "waiting",
            ...waitingOnMember(subject.memberId),
          }) satisfies Prisma.ConversationCardWhereInput,
      ),
      Match.when(
        "waitingOnOthers",
        () =>
          ({
            AND: [
              { members: { some: { memberId: subject.memberId, participant: true } } },
              { members: { some: { memberId: { not: subject.memberId }, waitingOn: true } } },
              { members: { none: { memberId: subject.memberId, waitingOn: true } } },
            ],
          }) satisfies Prisma.ConversationCardWhereInput,
      ),
      Match.when("agreed", () => ({ phase: "agreed" }) satisfies Prisma.ConversationCardWhereInput),
      Match.when(
        "agentWorking",
        () =>
          ({
            post: { memberAgentConversations: { some: runningExecuteRun(subject) } },
          }) satisfies Prisma.ConversationCardWhereInput,
      ),
      Match.when(
        "doneSince",
        () =>
          ({
            phase: "done",
            phaseChangedAt: { gte: filters.changedSince ?? startOfWeek(now) },
          }) satisfies Prisma.ConversationCardWhereInput,
      ),
      Match.exhaustive,
    );

export const hasCardFilters = ({ changedSince, phases = [], status }: ConversationListFilters) =>
  status !== undefined || changedSince !== undefined || Array.isNonEmptyReadonlyArray(phases);

export const conversationListWhere = (options: ConversationListWhereOptions) => {
  const { changedSince, phases = [], status } = options.filters;

  return [
    ...Option.toArray(Option.map(Option.fromNullable(status), statusWhere(options))),
    ...(Array.isNonEmptyReadonlyArray(phases) ? [{ phase: { in: [...phases] } }] : []),
    ...pipe(
      Option.fromNullable(changedSince),
      Option.map((since) => ({
        OR: [{ phaseChangedAt: { gt: since } }, { lastMessageAt: { gt: since } }],
      })),
      Option.toArray,
    ),
  ] satisfies ReadonlyArray<Prisma.ConversationCardWhereInput>;
};
