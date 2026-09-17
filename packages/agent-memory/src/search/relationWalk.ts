import type { MemoryScope, MemorySubject } from "#schema/index";
import type { MemoryRelation } from "./types";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Array as EffectArray, pipe } from "effect";
import { normalizeEntityName } from "#schema/index";
import { MEMORY_RELATION_WALK_FRONTIER, MEMORY_RELATION_WALK_LIMIT } from "./constants";
import {
  currentRelationWhere,
  exploreEntityRelations,
  MEMORY_RELATION_SELECT,
  toMemoryRelation,
} from "./relations";

export type MemoryRelationHop = 1 | 2;

export interface WalkedMemoryRelation extends MemoryRelation {
  readonly hop: MemoryRelationHop;
}

export interface WalkEntityRelationsOptions {
  readonly depth: MemoryRelationHop;
  readonly entity: string;
  readonly limit?: number;
  readonly scopes: ReadonlyArray<MemoryScope>;
  readonly subject: MemorySubject;
}

const withHop =
  (hop: MemoryRelationHop) =>
  (relation: MemoryRelation): WalkedMemoryRelation => ({ ...relation, hop });

const frontierOf = (entity: string, relations: ReadonlyArray<MemoryRelation>) =>
  pipe(
    relations,
    EffectArray.flatMap(({ subject, object }) => [
      normalizeEntityName(subject),
      normalizeEntityName(object),
    ]),
    EffectArray.filter((name) => name.length > 0 && name !== entity),
    EffectArray.dedupe,
    EffectArray.take(MEMORY_RELATION_WALK_FRONTIER),
  );

export const walkEntityRelations = Effect.fn("agentMemory.relations.walk")(function* ({
  depth,
  entity,
  limit = MEMORY_RELATION_WALK_LIMIT,
  scopes,
  subject,
}: WalkEntityRelationsOptions) {
  const db = yield* PrismaService;

  const first = pipe(
    yield* exploreEntityRelations({ entity, limit, scopes, subject }),
    EffectArray.map(withHop(1)),
  );
  const normalized = normalizeEntityName(entity);
  const frontier = frontierOf(normalized, first);
  const room = limit - first.length;

  if (depth === 1 || frontier.length === 0 || room <= 0) return first;

  const nowMillis = yield* Clock.currentTimeMillis;
  const rows = yield* db.agentMemoryRelation.findMany({
    where: {
      ...currentRelationWhere({ nowMillis, scopes, subject }),
      OR: [{ subjectNormalized: { in: frontier } }, { objectNormalized: { in: frontier } }],
      NOT: { OR: [{ subjectNormalized: normalized }, { objectNormalized: normalized }] },
    },
    select: MEMORY_RELATION_SELECT,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: room,
  });

  yield* Effect.annotateCurrentSpan({
    "memory.relation_walk_frontier": frontier.length,
    "memory.relation_walk_hits": rows.length,
  });

  return [
    ...first,
    ...pipe(rows, EffectArray.filterMap(toMemoryRelation), EffectArray.map(withHop(2))),
  ];
});
