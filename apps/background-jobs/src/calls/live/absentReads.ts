import type { FoundPerson, MemoryScope } from "@reintersect/agent-memory";
import type { CircleSeat } from "./absent";
import type { ListenerCall } from "./types";
import {
  AgentMemory,
  normalizeEntityName,
  scopeKey,
  WITHOUT_CALL_NOTES_WHERE,
} from "@reintersect/agent-memory";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { Array, Clock, Duration, Effect, Option, pipe, Schema } from "effect";
import { filterCircleNotificationAlertRecipients } from "#notifications/notificationRecipientEligibility";
import { ABSENT_MEMBER_LIMIT } from "./absent";
import { circleFirstName } from "./circleMembers";

const MEMBER_MEMORY_ROWS_PER_MEMBER = 10;

const MEMBER_MEMORY_READ_CONCURRENCY = 4;

const MEMBER_WORK_STATE_WINDOW = Duration.days(30);

const OwningRelation = Schema.Literal("owns", "maintains");

export type OwningRelation = typeof OwningRelation.Type;

const isOwning = Schema.is(OwningRelation);

export interface MemberOwnership {
  readonly relation: OwningRelation;
  readonly entity: string;
  readonly object: string;
  readonly memoryId: string;
}

export interface MemberTopics {
  readonly memberId: string;
  readonly entities: ReadonlyArray<string>;
  readonly ownerships: ReadonlyArray<MemberOwnership>;
}

export interface CircleMembersOptions {
  readonly organizationId: string;
  readonly teamId: string;
  readonly seated: ReadonlyArray<string>;
}

export interface TopicsForOptions {
  readonly call: ListenerCall;
  readonly memberIds: ReadonlyArray<string>;
  readonly text: string;
}

export interface NudgeableOptions {
  readonly teamId: string;
  readonly memberIds: ReadonlyArray<string>;
}

export interface AbsentReads {
  readonly circleMembers: (
    options: CircleMembersOptions,
  ) => Effect.Effect<ReadonlyArray<CircleSeat>>;
  readonly topicsFor: (options: TopicsForOptions) => Effect.Effect<ReadonlyArray<MemberTopics>>;
  readonly nudgeable: (options: NudgeableOptions) => Effect.Effect<ReadonlyArray<string>>;
}

const circleScopes = ({ organizationId, teamId }: ListenerCall): ReadonlyArray<MemoryScope> => [
  { kind: "circle", organizationId, teamId },
  { kind: "workspace", organizationId },
];

const circleMembersQuery = Effect.fn("calls.live.absentReads.circleMembers")(function* ({
  organizationId,
  seated,
  teamId,
}: CircleMembersOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.teamMember.findMany({
    where: {
      teamId,
      disabled: false,
      memberId: { notIn: [...seated] },
      member: { deactivated: false, organizationId },
    },
    select: {
      memberId: true,
      member: { select: { user: { select: { firstName: true, name: true } } } },
    },
    orderBy: { memberId: "asc" },
    take: ABSENT_MEMBER_LIMIT,
  });

  return Array.filterMap(rows, ({ memberId, member }) =>
    Option.map(circleFirstName(member.user), (firstName): CircleSeat => ({ memberId, firstName })),
  );
});

const memberMemoriesQuery = Effect.fn("calls.live.absentReads.memberMemories")(function* ({
  call,
  memberIds,
}: Omit<TopicsForOptions, "text">) {
  const db = yield* PrismaService;

  const nowMillis = yield* Clock.currentTimeMillis;
  const scopeKeys = circleScopes(call).map(scopeKey);

  const perMember = yield* Effect.forEach(
    memberIds,
    (memberId) =>
      db.agentMemory.findMany({
        where: {
          ...AGENT_MEMORY_CURRENT_WHERE,
          organizationId: call.organizationId,
          scopeKey: { in: scopeKeys },
          aboutMemberId: memberId,
          AND: [
            {
              OR: [
                { kind: "commitment", keptAt: null },
                {
                  kind: "work_state",
                  createdAt: {
                    gte: new Date(nowMillis - Duration.toMillis(MEMBER_WORK_STATE_WINDOW)),
                  },
                  ...WITHOUT_CALL_NOTES_WHERE,
                },
              ],
            },
            { OR: [{ validUntil: null }, { validUntil: { gt: new Date(nowMillis) } }] },
          ],
        },
        select: { aboutMemberId: true, kind: true, entities: { select: { normalizedName: true } } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: MEMBER_MEMORY_ROWS_PER_MEMBER,
      }),
    { concurrency: MEMBER_MEMORY_READ_CONCURRENCY },
  );

  return Array.flatten(perMember);
});

type MemberMemoryRow = Effect.Effect.Success<ReturnType<typeof memberMemoriesQuery>>[number];

const memoryEntitiesFor = (memberId: string, rows: ReadonlyArray<MemberMemoryRow>) => {
  const own = Array.filter(rows, ({ aboutMemberId }) => aboutMemberId === memberId);
  const commitments = pipe(
    own,
    Array.filter(({ kind }) => kind === "commitment"),
    Array.flatMap(({ entities }) => entities),
  );
  const workState = pipe(
    Array.findFirst(own, ({ kind }) => kind === "work_state"),
    Option.match({ onNone: () => [], onSome: ({ entities }) => entities }),
  );

  return Array.map([...commitments, ...workState], ({ normalizedName }) => normalizedName);
};

const ownershipsOf = (person: FoundPerson) =>
  Array.filterMap(person.relations, ({ memoryId, object, relation }) =>
    isOwning(relation)
      ? Option.some<MemberOwnership>({
          relation,
          entity: normalizeEntityName(object),
          object,
          memoryId,
        })
      : Option.none(),
  );

const relationEntitiesFor = (memberId: string, people: ReadonlyArray<FoundPerson>) =>
  pipe(
    people,
    Array.filter((person) => person.memberId === memberId),
    Array.flatMap(({ relations }) =>
      Array.map(relations, ({ object }) => normalizeEntityName(object)),
    ),
  );

const ownershipsFor = (memberId: string, people: ReadonlyArray<FoundPerson>) =>
  pipe(
    people,
    Array.filter((person) => person.memberId === memberId),
    Array.flatMap(ownershipsOf),
  );

export const absentReadsLive = Effect.gen(function* () {
  const context = yield* Effect.context<AgentMemory | PrismaService>();
  const agentMemory = yield* AgentMemory;

  const bestEffort =
    <F>(label: string, fallback: () => F) =>
    <A, E, R extends AgentMemory | PrismaService>(effect: Effect.Effect<A, E, R>) =>
      effect.pipe(
        Effect.provide(context),
        Effect.catchAllCause((cause) =>
          Effect.logWarning(`Could not read ${label} for the absent seat`, cause).pipe(
            Effect.as(fallback()),
          ),
        ),
      );

  const topics = Effect.fn("calls.live.absentReads.topics")(function* ({
    call,
    memberIds,
    text,
  }: TopicsForOptions) {
    if (memberIds.length === 0) return Array.empty<MemberTopics>();

    const [rows, people] = yield* Effect.all(
      [
        memberMemoriesQuery({ call, memberIds }),
        agentMemory.entities.findPeople({
          scopes: circleScopes(call),
          subject: {
            memberId: call.createdByMemberId,
            orgId: call.organizationId,
            userId: call.createdByUserId,
          },
          topic: text,
        }),
      ],
      { concurrency: "unbounded" },
    );

    return Array.map(
      memberIds,
      (memberId): MemberTopics => ({
        memberId,
        entities: Array.dedupe([
          ...memoryEntitiesFor(memberId, rows),
          ...relationEntitiesFor(memberId, people),
        ]),
        ownerships: ownershipsFor(memberId, people),
      }),
    );
  });

  return {
    circleMembers: (options) =>
      circleMembersQuery(options).pipe(
        bestEffort("circle members", () => Array.empty<CircleSeat>()),
      ),
    topicsFor: (options) =>
      topics(options).pipe(bestEffort("member topics", () => Array.empty<MemberTopics>())),
    nudgeable: (options) =>
      filterCircleNotificationAlertRecipients(options).pipe(
        bestEffort("nudgeable members", () => Array.empty<string>()),
      ),
  } satisfies AbsentReads;
});
