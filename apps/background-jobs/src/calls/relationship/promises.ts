import type { Prisma } from "@reintersect/database";
import type { CallRelationshipPromise } from "@reintersect/effect/schema";
import {
  CALL_NOTE_TAG,
  COUNTERPART_PROMISE_TAG,
  COUNTERPART_TAGS,
  scopeKey,
  withoutMemoryTags,
} from "@reintersect/agent-memory";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { Array, DateTime, Effect, Order, pipe } from "effect";

const RELATIONSHIP_PROMISE_LIMIT = 5;

const PROMISER_LABEL_MAX_CHARS = 80;

const OUR_PROMISES_WHERE = withoutMemoryTags([CALL_NOTE_TAG, ...COUNTERPART_TAGS]);

const DUE_FIRST = [
  { dueAt: { sort: "asc", nulls: "last" } },
  { createdAt: "desc" },
  { id: "desc" },
] satisfies Prisma.AgentMemoryOrderByWithRelationInput[];

const PROMISE_SELECT = { id: true, text: true, dueAt: true } satisfies Prisma.AgentMemorySelect;

type PromiseRow = Prisma.AgentMemoryGetPayload<{ select: typeof PROMISE_SELECT }>;

const circleSourceWhere = (teamId: string) =>
  ({
    conversationId: null,
    OR: [{ postId: null, callId: null }, { post: { teamId } }, { call: { teamId } }],
  }) satisfies Prisma.AgentMemoryProvenanceWhereInput;

export interface LoadOpenPromisesOptions {
  readonly organizationId: string;
  readonly teamId: string;
  readonly names: ReadonlyArray<string>;
  readonly callIds: ReadonlyArray<string>;
  readonly now: Date;
}

export const loadOpenPromises = Effect.fn("calls.relationship.openPromises")(function* ({
  organizationId,
  teamId,
  names,
  callIds,
  now,
}: LoadOpenPromisesOptions) {
  const db = yield* PrismaService;

  if (names.length === 0 && callIds.length === 0) {
    return { theirs: Array.empty<PromiseRow>(), ours: Array.empty<PromiseRow>() };
  }

  const open = {
    organizationId,
    scopeKey: scopeKey({ kind: "circle", organizationId, teamId }),
    kind: "commitment",
    keptAt: null,
    ...AGENT_MEMORY_CURRENT_WHERE,
    provenance: { some: circleSourceWhere(teamId) },
  } satisfies Prisma.AgentMemoryWhereInput;
  const stillValid = { OR: [{ validUntil: null }, { validUntil: { gt: now } }] };
  const aboutThem = {
    OR: [
      ...(names.length === 0
        ? []
        : [{ entities: { some: { normalizedName: { in: [...names] } } } }]),
      ...(callIds.length === 0 ? [] : [{ provenance: { some: { callId: { in: [...callIds] } } } }]),
    ],
  } satisfies Prisma.AgentMemoryWhereInput;

  const theirs = yield* db.agentMemory.findMany({
    where: { ...open, tag: COUNTERPART_PROMISE_TAG, AND: [stillValid, aboutThem] },
    orderBy: DUE_FIRST,
    take: RELATIONSHIP_PROMISE_LIMIT,
    select: PROMISE_SELECT,
  });
  const ours = yield* db.agentMemory.findMany({
    where: { ...open, AND: [stillValid, aboutThem, OUR_PROMISES_WHERE] },
    orderBy: DUE_FIRST,
    take: RELATIONSHIP_PROMISE_LIMIT,
    select: PROMISE_SELECT,
  });

  return { theirs, ours };
});

const dueDay = (dueAt: Date) => DateTime.formatIsoDateUtc(DateTime.unsafeMake(dueAt));

const withoutCompanyLabel = (text: string, company: string) => {
  const label = ` (${company})`;
  const at = text.indexOf(label);

  return at > 0 && at <= PROMISER_LABEL_MAX_CHARS
    ? `${text.slice(0, at)}${text.slice(at + label.length)}`
    : text;
};

const OVERDUE_FIRST = Order.mapInput(
  Order.reverse(Order.boolean),
  ({ overdue }: CallRelationshipPromise) => overdue,
);

export interface RelationshipPromisesOptions {
  readonly rows: ReadonlyArray<PromiseRow>;
  readonly today: string;
  readonly company: string | null;
}

export const relationshipPromises = ({ rows, today, company }: RelationshipPromisesOptions) =>
  pipe(
    rows,
    Array.map(
      (row): CallRelationshipPromise => ({
        memoryId: row.id,
        text: company === null ? row.text : withoutCompanyLabel(row.text, company),
        due: row.dueAt === null ? null : dueDay(row.dueAt),
        overdue: row.dueAt !== null && dueDay(row.dueAt) < today,
      }),
    ),
    Array.sort(OVERDUE_FIRST),
  );
