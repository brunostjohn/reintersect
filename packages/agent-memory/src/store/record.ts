import type { Prisma } from "@reintersect/database";
import type {
  MemoryRecordOperation,
  MemoryRecordResult,
  MemoryScope,
  MemorySupersession,
} from "#schema/index";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Effect, Array as EffectArray, HashMap, HashSet, Option, pipe } from "effect";
import { MemoryNotFoundError } from "#errors";
import { SUBJECT_ROLE_MEMORY_KINDS } from "#extraction/invariants";
import { containsMemorySecretShape } from "#extraction/secrets";
import { scopeKey } from "#schema/index";
import { memoryContentHash, normalizeMemoryText } from "./contentHash";
import { bumpScopeRevisions } from "./profile";
import {
  MEMORY_PROVENANCE_SELECT,
  MEMORY_ROW_SELECT,
  memoryGraphRows,
  memoryPairColumns,
  memoryProvenanceColumns,
  memoryScopeColumns,
  toMemoryRecordedRow,
} from "./rows";
import { type SupersedeChainRow, walkSupersedeChain } from "./supersede";
import { retryOnTransactionConflict } from "./transaction";

export interface RecordMemoriesOptions {
  readonly extractionVersion: string | null;
  readonly operations: ReadonlyArray<MemoryRecordOperation>;
  readonly organizationId: string;
}

interface PreparedOperation {
  readonly aliases: ReadonlyArray<Prisma.AgentMemoryEntityAliasCreateManyInput>;
  readonly contentHash: string;
  readonly entities: ReadonlyArray<Prisma.AgentMemoryEntityCreateManyInput>;
  readonly id: string;
  readonly operation: MemoryRecordOperation;
  readonly provenance: ReadonlyArray<Prisma.AgentMemoryProvenanceCreateManyInput>;
  readonly relations: ReadonlyArray<Prisma.AgentMemoryRelationCreateManyInput>;
  readonly row: Prisma.AgentMemoryCreateManyInput;
  readonly scopeKey: string;
}

interface PrepareOperationOptions {
  readonly extractionVersion: string | null;
  readonly operation: MemoryRecordOperation;
  readonly organizationId: string;
}

const SUPERSEDE_CHAIN_START_HOP = 0;

const EMPTY_RESULT: MemoryRecordResult = {
  added: [],
  superseded: [],
  skippedDuplicate: 0,
  blockedByForget: 0,
  droppedSecret: 0,
  supersedeRaced: 0,
  touchedScopes: [],
};

const carriesSecret = ({ memory }: MemoryRecordOperation) =>
  containsMemorySecretShape({
    text: normalizeMemoryText(memory.text),
    entities: memory.entities,
    relations: memory.relations,
  });

const prepareOperation = ({
  extractionVersion,
  operation,
  organizationId,
}: PrepareOperationOptions): PreparedOperation => {
  const { memory } = operation;
  const contentHash = memoryContentHash(memory.text);
  const id = createId();
  const key = scopeKey(memory.scope);
  const graph = memoryGraphRows({ memory, memoryId: id, organizationId, scopeKey: key });

  return {
    aliases: graph.aliases,
    contentHash,
    entities: graph.entities,
    id,
    operation,
    provenance: memory.provenance.map((entry) => ({
      id: createId(),
      memoryId: id,
      ...memoryProvenanceColumns(entry),
    })),
    relations: graph.relations,
    row: {
      id,
      ...memoryScopeColumns(memory.scope),
      ...memoryPairColumns(memory.scope),
      organizationId,
      kind: memory.kind,
      text: memory.text,
      salience: memory.salience,
      contentHash,
      aboutMemberId: memory.aboutMemberId,
      validUntil: memory.validUntil,
      dueAt: memory.dueAt,
      tag: memory.tag,
      extractionVersion: memory.extractionVersion ?? extractionVersion,
      createdAt: memory.recordedAt,
    },
    scopeKey: key,
  };
};

const existingRowOutcome = (
  rows: ReadonlyArray<{ readonly forgottenAt: Date | null; readonly supersededAt: Date | null }>,
  recordedAt: Date,
) => {
  if (rows.some(({ forgottenAt }) => forgottenAt !== null)) return "blockedByForget" as const;
  if (rows.some(({ forgottenAt, supersededAt }) => forgottenAt === null && supersededAt === null))
    return "skippedDuplicate" as const;

  return rows.some(({ supersededAt }) => supersededAt !== null && supersededAt > recordedAt)
    ? ("skippedStale" as const)
    : ("recorded" as const);
};

const tipOutcome = (prepared: PreparedOperation, tip: SupersedeChainRow) => {
  if (tip.forgottenAt !== null) return "blockedByForget" as const;
  if (tip.createdAt > prepared.operation.memory.recordedAt) return "skippedStale" as const;

  return tip.scopeKey === prepared.scopeKey && tip.contentHash === prepared.contentHash
    ? ("skippedDuplicate" as const)
    : ("recorded" as const);
};

const supersedeTarget = (prepared: PreparedOperation) =>
  prepared.operation.operation === "supersede"
    ? Option.some(prepared.operation.supersedesId)
    : Option.none<string>();

const subjectMemberScope = ({ operation }: PreparedOperation): Option.Option<MemoryScope> => {
  const { aboutMemberId, scope } = operation.memory;

  return (scope.kind === "circle" || scope.kind === "workspace") && aboutMemberId !== null
    ? Option.some<MemoryScope>({
        kind: "member",
        organizationId: scope.organizationId,
        memberId: aboutMemberId,
      })
    : Option.none();
};

const crossedScope = (entry: PreparedOperation, tip: SupersedeChainRow) =>
  pipe(
    subjectMemberScope(entry),
    Option.filter((scope) => scopeKey(scope) === tip.scopeKey && tip.scopeKey !== entry.scopeKey),
  );

interface AppliedSupersession {
  readonly supersession: MemorySupersession;
  readonly crossed: Option.Option<MemoryScope>;
}

const supersedeScopeWhere = (entry: PreparedOperation, tip: SupersedeChainRow) =>
  Option.match(crossedScope(entry, tip), {
    onNone: () => ({ scopeKey: entry.scopeKey }),
    onSome: (scope) => ({
      scopeKey: scopeKey(scope),
      kind: { in: [...SUBJECT_ROLE_MEMORY_KINDS] },
      aboutMemberId: entry.operation.memory.aboutMemberId,
    }),
  });

export const recordMemories = Effect.fn("agentMemory.record")(function* ({
  extractionVersion,
  operations,
  organizationId,
}: RecordMemoriesOptions) {
  const db = yield* PrismaService;

  const [safe, secret] = pipe(operations, EffectArray.partition(carriesSecret));
  const droppedSecret = secret.length;
  const prepared = safe.map((operation) =>
    prepareOperation({ extractionVersion, operation, organizationId }),
  );

  if (prepared.length === 0) return { ...EMPTY_RESULT, droppedSecret };

  const existing = yield* db.agentMemory.findMany({
    where: {
      organizationId,
      scopeKey: { in: EffectArray.dedupe(prepared.map((entry) => entry.scopeKey)) },
      contentHash: { in: EffectArray.dedupe(prepared.map((entry) => entry.contentHash)) },
    },
    select: { scopeKey: true, contentHash: true, supersededAt: true, forgottenAt: true },
  });
  const candidates = pipe(
    prepared,
    EffectArray.map((entry) => ({
      entry,
      outcome: existingRowOutcome(
        existing.filter(
          (row) => row.scopeKey === entry.scopeKey && row.contentHash === entry.contentHash,
        ),
        entry.operation.memory.recordedAt,
      ),
    })),
  );

  const written = yield* retryOnTransactionConflict(
    db.$transaction(
      Effect.gen(function* () {
        const tips = yield* Effect.forEach(
          pipe(
            candidates,
            EffectArray.filter(({ outcome }) => outcome === "recorded"),
            EffectArray.filterMap(({ entry }) =>
              pipe(
                supersedeTarget(entry),
                Option.map((targetId) => ({ entry, targetId })),
              ),
            ),
          ),
          ({ entry, targetId }) =>
            walkSupersedeChain({
              hops: SUPERSEDE_CHAIN_START_HOP,
              memoryId: targetId,
              organizationId,
            }).pipe(
              Effect.map((tip) => [entry.id, tip] as const),
              Effect.catchTag(
                "PrismaRecordNotFoundError",
                () =>
                  new MemoryNotFoundError({
                    memoryId: targetId,
                    message: "The memory this batch supersedes no longer exists.",
                  }),
              ),
            ),
          { concurrency: 1 },
        );
        const tipsById = HashMap.fromIterable(tips);
        const resolved = candidates.map(({ entry, outcome }) => ({
          entry,
          tip: HashMap.get(tipsById, entry.id),
          outcome: pipe(
            HashMap.get(tipsById, entry.id),
            Option.match({
              onNone: () => outcome,
              onSome: (tip) => (outcome === "recorded" ? tipOutcome(entry, tip) : outcome),
            }),
          ),
        }));
        const recorded = pipe(
          resolved,
          EffectArray.filter(({ outcome }) => outcome === "recorded"),
        );
        const rows = recorded.map(({ entry }) => entry.row);
        const insertedIds = yield* Effect.if(rows.length > 0, {
          onTrue: () =>
            db.agentMemory
              .createManyAndReturn({ data: rows, skipDuplicates: true, select: { id: true } })
              .pipe(Effect.map((created) => HashSet.fromIterable(created.map(({ id }) => id)))),
          onFalse: () => Effect.succeed(HashSet.empty<string>()),
        });
        const inserted = pipe(
          recorded,
          EffectArray.filter(({ entry }) => HashSet.has(insertedIds, entry.id)),
        );
        const provenance = inserted.flatMap(({ entry }) => entry.provenance);
        const entities = inserted.flatMap(({ entry }) => entry.entities);
        const relations = inserted.flatMap(({ entry }) => entry.relations);
        const aliases = inserted.flatMap(({ entry }) => entry.aliases);

        yield* Effect.when(
          db.agentMemoryProvenance.createMany({ data: provenance, skipDuplicates: true }),
          () => provenance.length > 0,
        );
        yield* Effect.when(
          db.agentMemoryEntity.createMany({ data: entities, skipDuplicates: true }),
          () => entities.length > 0,
        );
        yield* Effect.when(
          db.agentMemoryRelation.createMany({ data: relations, skipDuplicates: true }),
          () => relations.length > 0,
        );
        yield* Effect.forEach(
          aliases,
          (alias) =>
            db.agentMemoryEntityAlias.upsert({
              where: {
                organizationId_scopeKey_aliasNormalized: {
                  organizationId: alias.organizationId,
                  scopeKey: alias.scopeKey,
                  aliasNormalized: alias.aliasNormalized,
                },
              },
              create: alias,
              update: {
                alias: alias.alias,
                canonicalName: alias.canonicalName,
                canonicalNormalized: alias.canonicalNormalized,
                memberId: alias.memberId,
                memoryId: alias.memoryId,
                source: alias.source,
              },
            }),
          { concurrency: 1, discard: true },
        );

        const supersessions = yield* Effect.forEach(
          pipe(
            inserted,
            EffectArray.filterMap(({ entry, tip }) =>
              pipe(
                tip,
                Option.map((resolvedTip) => ({ entry, tip: resolvedTip })),
              ),
            ),
          ),
          ({ entry, tip }) =>
            db.agentMemory
              .updateMany({
                where: {
                  id: tip.id,
                  organizationId,
                  ...supersedeScopeWhere(entry, tip),
                  supersededAt: null,
                  forgottenAt: null,
                },
                data: {
                  supersededAt: entry.operation.memory.recordedAt,
                  supersededById: entry.id,
                },
              })
              .pipe(
                Effect.flatMap(({ count }) =>
                  Effect.if(count > 0, {
                    onTrue: () =>
                      db.agentMemoryRelation
                        .updateMany({
                          where: { memoryId: tip.id, supersededAt: null, forgottenAt: null },
                          data: { supersededAt: entry.operation.memory.recordedAt },
                        })
                        .pipe(
                          Effect.zipRight(
                            db.agentMemoryEntityAlias.deleteMany({
                              where: { memoryId: tip.id },
                            }),
                          ),
                          Effect.as(
                            Option.some<AppliedSupersession>({
                              supersession: { previousId: tip.id, newId: entry.id },
                              crossed: crossedScope(entry, tip),
                            }),
                          ),
                        ),
                    onFalse: () => Effect.succeed(Option.none<AppliedSupersession>()),
                  }),
                ),
              ),
          { concurrency: 1 },
        );
        const applied = EffectArray.getSomes(supersessions);

        const touchedScopes = pipe(
          [
            ...EffectArray.map(inserted, ({ entry }) => entry.operation.memory.scope),
            ...EffectArray.filterMap(applied, ({ crossed }) => crossed),
          ],
          EffectArray.dedupeWith((left, right) => scopeKey(left) === scopeKey(right)),
        );

        yield* bumpScopeRevisions(touchedScopes);

        return {
          addedIds: inserted.map(({ entry }) => entry.id),
          outcomes: resolved.map(({ outcome }) => outcome),
          skippedByInsert: recorded.length - inserted.length,
          superseded: EffectArray.map(applied, ({ supersession }) => supersession),
          supersedeRaced: supersessions.filter(Option.isNone).length,
          touchedScopes,
        };
      }),
    ),
  );

  const skippedStale = written.outcomes.filter((outcome) => outcome === "skippedStale").length;

  yield* Effect.annotateCurrentSpan({ "memory.record.skipped_stale": skippedStale });

  const addedRows = yield* db.agentMemory.findMany({
    where: { id: { in: written.addedIds } },
    select: {
      ...MEMORY_ROW_SELECT,
      provenance: { select: MEMORY_PROVENANCE_SELECT, orderBy: { createdAt: "desc" } },
    },
    orderBy: { createdAt: "asc" },
  });

  return {
    added: pipe(addedRows, EffectArray.filterMap(toMemoryRecordedRow)),
    superseded: written.superseded,
    skippedDuplicate:
      written.outcomes.filter((outcome) => outcome === "skippedDuplicate").length +
      written.skippedByInsert +
      skippedStale,
    blockedByForget: written.outcomes.filter((outcome) => outcome === "blockedByForget").length,
    droppedSecret,
    supersedeRaced: written.supersedeRaced,
    touchedScopes: written.touchedScopes,
  } satisfies MemoryRecordResult;
});
