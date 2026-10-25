import type { Prisma } from "@reintersect/database";
import type { MemoryScope, MemorySubject } from "#schema/index";
import type { MemoryRelation } from "./types";
import {
  AGENT_MEMORY_CURRENT_WHERE,
  agentMemoryAccessibleInPairs,
  PrismaService,
} from "@reintersect/database";
import { Clock, Effect, Array as EffectArray, HashMap, Option, Order, pipe } from "effect";
import { normalizeEntityName, pairScopesOf, scopeKey } from "#schema/index";
import { memoryRowScope } from "#store/rows";
import { MEMORY_ENTITY_RELATION_LIMIT, MEMORY_RELATION_LIMIT } from "./constants";
import { samePersonNames } from "./entityPersons";

export const MEMORY_RELATION_SELECT = {
  memoryId: true,
  organizationId: true,
  scopeKey: true,
  subjectName: true,
  relation: true,
  objectName: true,
  memory: { select: { repositoryFullName: true } },
} satisfies Prisma.AgentMemoryRelationSelect;

const CURRENT_RELATION_WHERE = {
  supersededAt: null,
  forgottenAt: null,
} satisfies Prisma.AgentMemoryRelationWhereInput;

export interface ReadableMemoryWhereOptions {
  readonly nowMillis: number;
  readonly subject: MemorySubject;
  readonly scopes?: ReadonlyArray<MemoryScope>;
}

export const readableMemoryWhere = ({
  nowMillis,
  subject,
  scopes = [],
}: ReadableMemoryWhereOptions): Prisma.AgentMemoryWhereInput => ({
  ...AGENT_MEMORY_CURRENT_WHERE,
  AND: [
    agentMemoryAccessibleInPairs(subject, pairScopesOf(scopes)),
    { OR: [{ validUntil: null }, { validUntil: { gt: new Date(nowMillis) } }] },
  ],
});

export interface CurrentRelationWhereOptions {
  readonly nowMillis: number;
  readonly scopes: ReadonlyArray<MemoryScope>;
  readonly subject: MemorySubject;
}

export const currentRelationWhere = ({
  nowMillis,
  scopes,
  subject,
}: CurrentRelationWhereOptions): Prisma.AgentMemoryRelationWhereInput => ({
  ...CURRENT_RELATION_WHERE,
  organizationId: subject.orgId,
  scopeKey: { in: scopes.map(scopeKey) },
  memory: readableMemoryWhere({ nowMillis, subject, scopes }),
});

export interface MemoryRelationRowRecord {
  readonly memoryId: string;
  readonly organizationId: string;
  readonly scopeKey: string;
  readonly subjectName: string;
  readonly relation: string;
  readonly objectName: string;
  readonly memory: { readonly repositoryFullName: string | null };
}

export const toMemoryRelation = (row: MemoryRelationRowRecord) =>
  pipe(
    memoryRowScope({
      organizationId: row.organizationId,
      scopeKey: row.scopeKey,
      repositoryFullName: row.memory.repositoryFullName,
    }),
    Option.map(
      (scope: MemoryScope): MemoryRelation => ({
        subject: row.subjectName,
        relation: row.relation,
        object: row.objectName,
        memoryId: row.memoryId,
        scope,
      }),
    ),
  );

export interface FindMemoryRelationsOptions {
  readonly limit?: number;
  readonly memoryIds: ReadonlyArray<string>;
  readonly subject: MemorySubject;
  readonly scopes?: ReadonlyArray<MemoryScope>;
}

export const findMemoryRelations = Effect.fn("agentMemory.relations.forMemories")(function* ({
  limit = MEMORY_RELATION_LIMIT,
  memoryIds,
  subject,
  scopes = [],
}: FindMemoryRelationsOptions) {
  const db = yield* PrismaService;

  const ids = EffectArray.dedupe(memoryIds);

  if (ids.length === 0) return EffectArray.empty<MemoryRelation>();

  const rows = yield* db.agentMemoryRelation.findMany({
    where: {
      ...CURRENT_RELATION_WHERE,
      memoryId: { in: [...ids] },
      memory: {
        ...AGENT_MEMORY_CURRENT_WHERE,
        AND: [agentMemoryAccessibleInPairs(subject, pairScopesOf(scopes))],
      },
    },
    select: MEMORY_RELATION_SELECT,
  });
  const ranks = HashMap.fromIterable(ids.map((id, index) => [id, index] as const));
  const byRank = Order.mapInput(Order.number, ({ memoryId }: MemoryRelation) =>
    Option.getOrElse(HashMap.get(ranks, memoryId), () => ids.length),
  );

  return pipe(
    rows,
    EffectArray.filterMap(toMemoryRelation),
    EffectArray.sort(byRank),
    EffectArray.take(limit),
  );
});

export interface ExploreEntityRelationsOptions {
  readonly entity: string;
  readonly limit?: number;
  readonly scopes: ReadonlyArray<MemoryScope>;
  readonly subject: MemorySubject;
}

export const exploreEntityRelations = Effect.fn("agentMemory.relations.forEntity")(function* ({
  entity,
  limit = MEMORY_ENTITY_RELATION_LIMIT,
  scopes,
  subject,
}: ExploreEntityRelationsOptions) {
  const db = yield* PrismaService;

  const normalized = normalizeEntityName(entity);

  if (normalized.length === 0 || scopes.length === 0) {
    return EffectArray.empty<MemoryRelation>();
  }

  const nowMillis = yield* Clock.currentTimeMillis;
  const names = yield* samePersonNames({ organizationId: subject.orgId, names: [normalized] });
  const rows = yield* db.agentMemoryRelation.findMany({
    where: {
      ...currentRelationWhere({ nowMillis, scopes, subject }),
      OR: [{ subjectNormalized: { in: [...names] } }, { objectNormalized: { in: [...names] } }],
    },
    select: MEMORY_RELATION_SELECT,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit,
  });

  yield* Effect.annotateCurrentSpan({ "memory.entity_relations": rows.length });

  return pipe(rows, EffectArray.filterMap(toMemoryRelation));
});
