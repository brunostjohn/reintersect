import type { Prisma } from "@reintersect/database";
import type { MemoryKind, MemorySalience, MemoryScope, MemorySubject } from "#schema/index";
import type { MemoryRelation } from "./types";
import {
  AGENT_MEMORY_CURRENT_WHERE,
  agentMemoryAccessibleBy,
  PrismaService,
  teamAccessibleBy,
} from "@reintersect/database";
import { Clock, Effect, Array as EffectArray, HashSet, Option, Order, pipe } from "effect";
import { MEMORY_SALIENCE_RANK, normalizeEntityName, scopeKey } from "#schema/index";
import { sameMemoryText } from "#store/contentHash";
import { memoryRowScope } from "#store/rows";
import { findEntityAliases } from "./aliases";
import { samePersonNames } from "./entityPersons";
import { resolveExplicitEntity } from "./entityQuery";
import { exploreEntityRelations } from "./relations";

const ENTITY_PAGE_LIMIT = 8;

const ENTITY_PAGE_OVER_FETCH = 3;

const ENTITY_PAGE_SELECT = {
  id: true,
  organizationId: true,
  scopeKey: true,
  repositoryFullName: true,
  kind: true,
  text: true,
  salience: true,
  aboutMemberId: true,
  dueAt: true,
  keptAt: true,
  createdAt: true,
} satisfies Prisma.AgentMemorySelect;

export interface EntityPageFact {
  readonly id: string;
  readonly text: string;
  readonly kind: MemoryKind;
  readonly salience: MemorySalience;
  readonly scope: MemoryScope;
  readonly aboutMemberId: string | null;
  readonly createdAt: Date;
  readonly dueAt: Date | null;
  readonly decisionId: string | null;
}

export interface EntityPage {
  readonly entity: string;
  readonly aliases: ReadonlyArray<string>;
  readonly facts: ReadonlyArray<EntityPageFact>;
  readonly relations: ReadonlyArray<MemoryRelation>;
  readonly decisions: ReadonlyArray<EntityPageFact>;
  readonly commitments: ReadonlyArray<EntityPageFact>;
  readonly lastSeenAt: Date | null;
}

const bySalienceRank = Order.mapInput(
  Order.number,
  ({ salience }: EntityPageFact) => MEMORY_SALIENCE_RANK[salience],
);

const emptyPage = (entity: string): EntityPage => ({
  entity,
  aliases: [],
  facts: [],
  relations: [],
  decisions: [],
  commitments: [],
  lastSeenAt: null,
});

export interface EntityPageOptions {
  readonly entity: string;
  readonly limit?: number;
  readonly scopes: ReadonlyArray<MemoryScope>;
  readonly subject: MemorySubject;
}

export const entityPage = Effect.fn("agentMemory.entityPage")(function* ({
  entity,
  limit = ENTITY_PAGE_LIMIT,
  scopes,
  subject,
}: EntityPageOptions) {
  const db = yield* PrismaService;

  const normalized = normalizeEntityName(entity);

  if (normalized.length === 0 || scopes.length === 0) return emptyPage(entity);

  const resolved = yield* resolveExplicitEntity({
    entityIndex: false,
    name: normalized,
    organizationId: subject.orgId,
    scopes,
  });
  const named = EffectArray.isNonEmptyReadonlyArray(resolved) ? resolved : ([normalized] as const);
  const names = yield* samePersonNames({ organizationId: subject.orgId, names: named });
  const nowMillis = yield* Clock.currentTimeMillis;

  const [rows, aliases, relations] = yield* Effect.all(
    [
      db.agentMemory.findMany({
        where: {
          ...AGENT_MEMORY_CURRENT_WHERE,
          scopeKey: { in: scopes.map(scopeKey) },
          entities: { some: { normalizedName: { in: [...names] } } },
          AND: [
            agentMemoryAccessibleBy(subject),
            { OR: [{ validUntil: null }, { validUntil: { gt: new Date(nowMillis) } }] },
          ],
        },
        select: {
          ...ENTITY_PAGE_SELECT,
          provenance: {
            take: 1,
            where: { decisionId: { not: null }, post: { team: teamAccessibleBy(subject) } },
            select: { decisionId: true },
          },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: limit * ENTITY_PAGE_OVER_FETCH,
      }),
      findEntityAliases({ names, organizationId: subject.orgId, scopes }),
      exploreEntityRelations({
        entity: EffectArray.headNonEmpty(named),
        limit,
        scopes,
        subject,
      }),
    ],
    { concurrency: "unbounded" },
  );
  const keptIds = pipe(
    rows,
    EffectArray.filter(({ keptAt }) => keptAt !== null),
    EffectArray.map(({ id }) => id),
    HashSet.fromIterable,
  );
  const facts = pipe(
    rows,
    EffectArray.filterMap((row) =>
      Option.map(
        memoryRowScope(row),
        (scope): EntityPageFact => ({
          id: row.id,
          text: row.text,
          kind: row.kind,
          salience: row.salience,
          scope,
          aboutMemberId: row.aboutMemberId,
          createdAt: row.createdAt,
          dueAt: row.dueAt,
          decisionId: pipe(
            EffectArray.head(row.provenance),
            Option.flatMapNullable(({ decisionId }) => decisionId),
            Option.getOrNull,
          ),
        }),
      ),
    ),
    EffectArray.dedupeWith(sameMemoryText),
    EffectArray.sort(bySalienceRank),
  );

  yield* Effect.annotateCurrentSpan({
    "memory.entity_page_facts": facts.length,
    "memory.entity_page_relations": relations.length,
  });

  return {
    entity,
    aliases: EffectArray.map(aliases, ({ alias }) => alias),
    facts: EffectArray.take(facts, limit),
    relations,
    decisions: pipe(
      facts,
      EffectArray.filter(({ decisionId }) => decisionId !== null),
      EffectArray.take(limit),
    ),
    commitments: pipe(
      facts,
      EffectArray.filter(({ dueAt, id }) => dueAt !== null && !HashSet.has(keptIds, id)),
      EffectArray.take(limit),
    ),
    lastSeenAt: pipe(
      EffectArray.head(rows),
      Option.map(({ createdAt }) => createdAt),
      Option.getOrNull,
    ),
  } satisfies EntityPage;
});
