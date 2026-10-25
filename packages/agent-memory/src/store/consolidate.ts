import type { Prisma } from "@reintersect/database";
import type { MemorySalience, MemoryScope, MemoryWrite } from "#schema/index";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  Clock,
  Duration,
  Effect,
  Array as EffectArray,
  HashMap,
  Match,
  Option,
  pipe,
  Record,
} from "effect";
import { MEMORY_SALIENCE_RANK, scopeKey } from "#schema/index";
import { memoryContentHash } from "./contentHash";
import { bumpScopeRevisions } from "./profile";
import { memoryGraphRows, memoryPairColumns, memoryScopeColumns } from "./rows";
import { SUPERSEDE_CHAIN_MAX_HOPS } from "./supersede";
import { retryOnTransactionConflict } from "./transaction";

export const CONSOLIDATION_RECENT_WINDOW = Duration.days(30);

export const CONSOLIDATION_PROMOTION_MEMBERS = 3;

export interface ConsolidationMember {
  readonly createdAt: Date;
  readonly salience: MemorySalience;
}

export interface ConsolidatedSalienceOptions {
  readonly members: ReadonlyArray<ConsolidationMember>;
  readonly nowMillis: number;
}

export interface ConsolidateGroupOptions {
  readonly canonical: MemoryWrite;
  readonly organizationId: string;
  readonly scope: MemoryScope;
  readonly supersedesIds: ReadonlyArray<string>;
}

export interface MemoryConsolidationResult {
  readonly canonicalId: string;
  readonly supersededIds: ReadonlyArray<string>;
}

export interface RetireSupersededChainsOptions {
  readonly keepHops: number;
  readonly organizationId: string;
  readonly scope: MemoryScope;
}

interface ChainLink {
  readonly id: string;
  readonly tipId: string;
}

const CONSOLIDATION_GROUP_SELECT = {
  id: true,
  salience: true,
  createdAt: true,
  supersededAt: true,
  forgottenAt: true,
} satisfies Prisma.AgentMemorySelect;

const PROVENANCE_COPY_SELECT = {
  sourceKind: true,
  sourceKey: true,
  authorMemberId: true,
  conversationId: true,
  userMessageId: true,
  assistantMessageId: true,
  eventId: true,
  codingCommandId: true,
  postId: true,
  replyId: true,
  decisionId: true,
  callId: true,
  callTranscriptVersion: true,
  callSegmentSeq: true,
  callSegmentStartMs: true,
  quote: true,
  observedAt: true,
} satisfies Prisma.AgentMemoryProvenanceSelect;

const ENTITY_COPY_SELECT = {
  name: true,
  normalizedName: true,
  type: true,
  memberId: true,
  personId: true,
} satisfies Prisma.AgentMemoryEntitySelect;

const RELATION_COPY_SELECT = {
  subjectName: true,
  subjectNormalized: true,
  relation: true,
  objectName: true,
  objectNormalized: true,
} satisfies Prisma.AgentMemoryRelationSelect;

const promotedSalience = Match.type<MemorySalience>().pipe(
  Match.when("detail", (): MemorySalience => "useful"),
  Match.when("useful", (): MemorySalience => "core"),
  Match.when("core", (): MemorySalience => "core"),
  Match.exhaustive,
);

export const highestSalience = (members: ReadonlyArray<ConsolidationMember>) =>
  pipe(
    members,
    EffectArray.reduce(
      "detail" as MemorySalience,
      (strongest, { salience }): MemorySalience =>
        MEMORY_SALIENCE_RANK[salience] < MEMORY_SALIENCE_RANK[strongest] ? salience : strongest,
    ),
  );

export const consolidatedSalience = ({ members, nowMillis }: ConsolidatedSalienceOptions) => {
  const highest = highestSalience(members);
  const recent = pipe(
    members,
    EffectArray.filter(
      ({ createdAt }) =>
        nowMillis - createdAt.getTime() <= Duration.toMillis(CONSOLIDATION_RECENT_WINDOW),
    ),
  );

  return recent.length >= CONSOLIDATION_PROMOTION_MEMBERS ? promotedSalience(highest) : highest;
};

export const consolidateGroup = Effect.fn("agentMemory.consolidateGroup")(function* ({
  canonical,
  organizationId,
  scope,
  supersedesIds,
}: ConsolidateGroupOptions) {
  const db = yield* PrismaService;

  const { recordedAt } = canonical;
  const key = scopeKey(scope);
  const canonicalId = createId();
  const groupIds = EffectArray.dedupe(supersedesIds);
  const graph = memoryGraphRows({
    memory: canonical,
    memoryId: canonicalId,
    organizationId,
    scopeKey: key,
  });

  return yield* retryOnTransactionConflict(
    db.$transaction(
      Effect.gen(function* () {
        const group = yield* db.agentMemory.findMany({
          where: { id: { in: groupIds }, organizationId, scopeKey: key },
          select: CONSOLIDATION_GROUP_SELECT,
        });
        const supersededIds = pipe(
          group,
          EffectArray.filter(
            ({ forgottenAt, supersededAt }) => forgottenAt === null && supersededAt === null,
          ),
          EffectArray.map(({ id }) => id),
        );
        const copyIds = pipe(
          group,
          EffectArray.filter(({ forgottenAt }) => forgottenAt === null),
          EffectArray.map(({ id }) => id),
        );
        const provenance = yield* db.agentMemoryProvenance.findMany({
          where: { memoryId: { in: copyIds } },
          select: PROVENANCE_COPY_SELECT,
          orderBy: { observedAt: "asc" },
        });
        const entities = yield* db.agentMemoryEntity.findMany({
          where: { memoryId: { in: copyIds } },
          select: ENTITY_COPY_SELECT,
        });
        const relations = yield* db.agentMemoryRelation.findMany({
          where: { memoryId: { in: copyIds } },
          select: RELATION_COPY_SELECT,
        });

        yield* Effect.when(
          db.agentMemory.updateMany({
            where: {
              id: { in: supersededIds },
              organizationId,
              scopeKey: key,
              supersededAt: null,
              forgottenAt: null,
            },
            data: { supersededAt: recordedAt },
          }),
          () => supersededIds.length > 0,
        );
        yield* db.agentMemory.create({
          data: {
            id: canonicalId,
            ...memoryScopeColumns(scope),
            ...memoryPairColumns(scope),
            organizationId,
            kind: canonical.kind,
            text: canonical.text,
            salience: canonical.salience,
            contentHash: memoryContentHash(canonical.text),
            aboutMemberId: canonical.aboutMemberId,
            validUntil: canonical.validUntil,
            extractionVersion: canonical.extractionVersion,
            createdAt: recordedAt,
            updatedAt: recordedAt,
          },
          select: { id: true },
        });

        const provenanceRows = pipe(
          provenance,
          EffectArray.dedupeWith((left, right) => left.sourceKey === right.sourceKey),
          EffectArray.map(
            (row): Prisma.AgentMemoryProvenanceCreateManyInput => ({
              id: createId(),
              memoryId: canonicalId,
              ...row,
            }),
          ),
        );
        const entityRows = pipe(
          entities,
          EffectArray.map(
            (entity): Prisma.AgentMemoryEntityCreateManyInput => ({
              id: createId(),
              organizationId,
              scopeKey: key,
              memoryId: canonicalId,
              createdAt: recordedAt,
              ...entity,
            }),
          ),
          EffectArray.appendAll(graph.entities),
          EffectArray.dedupeWith((left, right) => left.normalizedName === right.normalizedName),
        );
        const relationRows = pipe(
          relations,
          EffectArray.map(
            (relation): Prisma.AgentMemoryRelationCreateManyInput => ({
              id: createId(),
              organizationId,
              scopeKey: key,
              memoryId: canonicalId,
              createdAt: recordedAt,
              ...relation,
            }),
          ),
          EffectArray.appendAll(graph.relations),
          EffectArray.dedupeWith(
            (left, right) =>
              left.subjectNormalized === right.subjectNormalized &&
              left.relation === right.relation &&
              left.objectNormalized === right.objectNormalized,
          ),
        );

        yield* Effect.when(
          db.agentMemoryProvenance.createMany({ data: provenanceRows, skipDuplicates: true }),
          () => provenanceRows.length > 0,
        );
        yield* Effect.when(
          db.agentMemoryEntity.createMany({ data: entityRows, skipDuplicates: true }),
          () => entityRows.length > 0,
        );
        yield* Effect.when(
          db.agentMemoryRelation.createMany({ data: relationRows, skipDuplicates: true }),
          () => relationRows.length > 0,
        );
        yield* Effect.when(
          db.agentMemory.updateMany({
            where: { id: { in: supersededIds }, supersededAt: recordedAt, supersededById: null },
            data: { supersededById: canonicalId },
          }),
          () => supersededIds.length > 0,
        );
        yield* Effect.when(
          db.agentMemoryRelation.updateMany({
            where: { memoryId: { in: supersededIds }, supersededAt: null, forgottenAt: null },
            data: { supersededAt: recordedAt },
          }),
          () => supersededIds.length > 0,
        );
        yield* Effect.when(
          db.agentMemoryEntityAlias.updateMany({
            where: { memoryId: { in: supersededIds } },
            data: { memoryId: canonicalId },
          }),
          () => supersededIds.length > 0,
        );
        yield* bumpScopeRevisions([scope]);

        return { canonicalId, supersededIds } satisfies MemoryConsolidationResult;
      }),
    ),
  );
});

export const retireSupersededChains = Effect.fn("agentMemory.retireSupersededChains")(function* ({
  keepHops,
  organizationId,
  scope,
}: RetireSupersededChainsOptions) {
  const db = yield* PrismaService;

  const key = scopeKey(scope);
  const retiredAt = new Date(yield* Clock.currentTimeMillis);
  const tips = yield* db.agentMemory.findMany({
    where: {
      organizationId,
      scopeKey: key,
      supersededAt: null,
      forgottenAt: null,
      retiredAt: null,
    },
    select: { id: true },
  });

  if (tips.length === 0) return EffectArray.empty<string>();

  const walk = yield* Effect.iterate(
    {
      deep: EffectArray.empty<ChainLink>(),
      frontier: tips.map(({ id }): ChainLink => ({ id, tipId: id })),
      hop: 0,
    },
    {
      while: ({ frontier, hop }) => frontier.length > 0 && hop < SUPERSEDE_CHAIN_MAX_HOPS,
      body: (state) =>
        db.agentMemory
          .findMany({
            where: {
              supersededById: { in: state.frontier.map(({ id }) => id) },
              organizationId,
              scopeKey: key,
              retiredAt: null,
            },
            select: { id: true, supersededById: true },
          })
          .pipe(
            Effect.map((rows) => {
              const tipOf = HashMap.fromIterable(
                state.frontier.map(({ id, tipId }) => [id, tipId] as const),
              );
              const frontier = pipe(
                rows,
                EffectArray.filterMap((row) =>
                  pipe(
                    Option.fromNullable(row.supersededById),
                    Option.flatMap((parentId) => HashMap.get(tipOf, parentId)),
                    Option.map((tipId): ChainLink => ({ id: row.id, tipId })),
                  ),
                ),
              );
              const hop = state.hop + 1;

              return {
                deep: hop > keepHops ? EffectArray.appendAll(state.deep, frontier) : state.deep,
                frontier,
                hop,
              };
            }),
          ),
    },
  );

  yield* Effect.forEach(
    Record.toEntries(EffectArray.groupBy(walk.deep, ({ tipId }) => tipId)),
    ([tipId, links]) =>
      db.agentMemory.updateMany({
        where: {
          id: { in: links.map(({ id }) => id) },
          organizationId,
          scopeKey: key,
          retiredAt: null,
        },
        data: { retiredAt, supersededById: tipId },
      }),
    { concurrency: 1, discard: true },
  );

  return walk.deep.map(({ id }) => id);
});
