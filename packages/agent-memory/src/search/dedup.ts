import type { Prisma } from "@reintersect/database";
import type { RecordAny } from "meilisearch";
import type {
  IndexedMemoryHit,
  MemoryDedupCandidate,
  MemoryDedupFact,
  MemoryDedupGroup,
  MemoryNearDuplicateOutcome,
  MemoryNearDuplicateResult,
} from "./types";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { MeilisearchService } from "@reintersect/effect/services/meilisearch";
import { Effect, Array as EffectArray, HashMap, Option, Order, pipe } from "effect";
import { SUBJECT_ROLE_MEMORY_KINDS } from "#extraction/invariants";
import { memoryStatus, scopeKey } from "#schema/index";
import { memoryContentHash } from "#store/contentHash";
import { memoryRowScope } from "#store/rows";
import { MEMORY_NEAR_DUPLICATE_JACCARD } from "./constants";
import { buildDedupQueries, buildNearDuplicateQueries } from "./queries";
import { memoryTokens, specificity, tokenJaccard } from "./similarity";
import { decodeIndexedMemoryHits } from "./types";

const EXACT_MATCH_SCORE = 1;

const NO_DEDUP_SCORE = 0;

const DEDUP_ROW_SELECT = {
  id: true,
  organizationId: true,
  scopeKey: true,
  repositoryFullName: true,
  kind: true,
  text: true,
  contentHash: true,
  createdAt: true,
  supersededAt: true,
  forgottenAt: true,
} satisfies Prisma.AgentMemorySelect;

interface DedupRow {
  readonly id: string;
  readonly organizationId: string;
  readonly scopeKey: string;
  readonly repositoryFullName: string | null;
  readonly kind: MemoryDedupCandidate["kind"];
  readonly text: string;
  readonly contentHash: string;
  readonly createdAt: Date;
  readonly supersededAt: Date | null;
  readonly forgottenAt: Date | null;
}

export interface FindMemoryDedupCandidatesOptions {
  readonly facts: ReadonlyArray<MemoryDedupFact>;
  readonly keywordOnly: boolean;
  readonly organizationId: string;
}

const toCandidate = (row: DedupRow, score: number) =>
  pipe(
    memoryRowScope(row),
    Option.map(
      (scope): MemoryDedupCandidate => ({
        id: row.id,
        text: row.text,
        kind: row.kind,
        scope,
        status: memoryStatus(row),
        contentHash: row.contentHash,
        createdAt: row.createdAt,
        score,
      }),
    ),
  );

export const findMemoryDedupCandidates = Effect.fn("agentMemory.findDedupCandidates")(function* ({
  facts,
  keywordOnly,
  organizationId,
}: FindMemoryDedupCandidatesOptions) {
  const db = yield* PrismaService;
  const meilisearch = yield* MeilisearchService;

  if (facts.length === 0) return EffectArray.empty<MemoryDedupGroup>();

  const targets = facts.map((fact, factIndex) => ({
    contentHash: memoryContentHash(fact.text),
    fact,
    factIndex,
    scopeKey: scopeKey(fact.scope),
  }));
  const exactRows = yield* db.agentMemory.findMany({
    where: {
      organizationId,
      scopeKey: { in: EffectArray.dedupe(targets.map((target) => target.scopeKey)) },
      contentHash: { in: EffectArray.dedupe(targets.map((target) => target.contentHash)) },
    },
    select: DEDUP_ROW_SELECT,
  });
  const exactByFact = HashMap.fromIterable(
    targets.map((target) => [
      target.factIndex,
      exactRows.filter(
        (row) => row.scopeKey === target.scopeKey && row.contentHash === target.contentHash,
      ),
    ]),
  );
  const searched = pipe(
    targets,
    EffectArray.filter(({ factIndex }) =>
      pipe(
        HashMap.get(exactByFact, factIndex),
        Option.match({ onNone: () => true, onSome: (rows) => rows.length === 0 }),
      ),
    ),
  );

  const queries = buildDedupQueries({
    facts: searched.map(({ fact }) => fact),
    keywordOnly,
    orgId: organizationId,
  });
  const hitsPerQuery = yield* Effect.if(queries.length > 0, {
    onTrue: () =>
      meilisearch
        .multiSearch<RecordAny>({ queries: [...queries] })
        .pipe(
          Effect.map(({ results }) => results.map((result): ReadonlyArray<unknown> => result.hits)),
        ),
    onFalse: () => Effect.succeed(EffectArray.empty<ReadonlyArray<unknown>>()),
  });
  const scoredByFact = yield* Effect.forEach(
    EffectArray.zip(searched, hitsPerQuery),
    ([target, hits]) =>
      decodeIndexedMemoryHits(hits).pipe(
        Effect.map(
          (decoded) =>
            [
              target.factIndex,
              decoded.map((hit) => ({ id: hit.id, score: hit._rankingScore ?? EXACT_MATCH_SCORE })),
            ] as const,
        ),
      ),
  );
  const hydrated = yield* db.agentMemory.findMany({
    where: {
      id: {
        in: EffectArray.dedupe(scoredByFact.flatMap(([, hits]) => hits.map(({ id }) => id))),
      },
      organizationId,
    },
    select: DEDUP_ROW_SELECT,
  });
  const rowsById = HashMap.fromIterable(hydrated.map((row) => [row.id, row] as const));
  const scoresByFact = HashMap.fromIterable(scoredByFact);

  return targets.map(({ factIndex }): MemoryDedupGroup => {
    const exact = pipe(
      HashMap.get(exactByFact, factIndex),
      Option.getOrElse(() => EffectArray.empty<DedupRow>()),
      EffectArray.filterMap((row) => toCandidate(row, EXACT_MATCH_SCORE)),
    );

    if (exact.length > 0) return { factIndex, candidates: exact };

    return {
      factIndex,
      candidates: pipe(
        HashMap.get(scoresByFact, factIndex),
        Option.getOrElse(() => EffectArray.empty<{ id: string; score: number }>()),
        EffectArray.filterMap(({ id, score }) =>
          pipe(
            HashMap.get(rowsById, id),
            Option.flatMap((row) => toCandidate(row, score)),
          ),
        ),
      ),
    };
  });
});

export interface FindSubjectRoleFactsOptions {
  readonly limit: number;
  readonly memberIds: ReadonlyArray<string>;
  readonly organizationId: string;
}

export const findSubjectRoleFacts = Effect.fn("agentMemory.findSubjectRoleFacts")(function* ({
  limit,
  memberIds,
  organizationId,
}: FindSubjectRoleFactsOptions) {
  const db = yield* PrismaService;

  const ids = EffectArray.dedupe(memberIds);

  if (ids.length === 0 || limit <= 0) return EffectArray.empty<MemoryDedupCandidate>();

  const perMember = Math.max(1, Math.ceil(limit / ids.length));
  const rowsPerMember = yield* Effect.forEach(
    ids,
    (memberId) =>
      db.agentMemory.findMany({
        where: {
          ...AGENT_MEMORY_CURRENT_WHERE,
          organizationId,
          scopeKey: scopeKey({ kind: "member", organizationId, memberId }),
          kind: { in: [...SUBJECT_ROLE_MEMORY_KINDS] },
          aboutMemberId: memberId,
        },
        select: DEDUP_ROW_SELECT,
        orderBy: { createdAt: "desc" },
        take: perMember,
      }),
    { concurrency: "unbounded" },
  );

  return pipe(
    EffectArray.range(0, perMember - 1),
    EffectArray.flatMap((position) =>
      EffectArray.filterMap(rowsPerMember, (rows) => EffectArray.get(rows, position)),
    ),
    EffectArray.filterMap((row) => toCandidate(row, NO_DEDUP_SCORE)),
    EffectArray.take(limit),
  );
});

const NO_NEAR_DUPLICATE: MemoryNearDuplicateOutcome = { kind: "none" };

export interface FindNearDuplicatesOptions {
  readonly facts: ReadonlyArray<MemoryDedupFact>;
  readonly organizationId: string;
}

const bySimilarityDescending = Order.mapInput(
  Order.reverse(Order.number),
  ({ similarity }: { readonly similarity: number }) => similarity,
);

const nearDuplicateOutcome = (
  fact: MemoryDedupFact,
  hits: ReadonlyArray<IndexedMemoryHit>,
): MemoryNearDuplicateOutcome => {
  const tokens = memoryTokens(fact.text);
  const similar = pipe(
    hits,
    EffectArray.map((candidate) => ({
      candidate,
      similarity: tokenJaccard(tokens, memoryTokens(candidate.text)),
    })),
    EffectArray.filter(({ similarity }) => similarity >= MEMORY_NEAR_DUPLICATE_JACCARD),
    EffectArray.sort(bySimilarityDescending),
    EffectArray.map(({ candidate }) => candidate),
  );
  const forgotten = EffectArray.findFirst(similar, ({ status }) => status === "forgotten");

  if (Option.isSome(forgotten)) return { kind: "forgotten", existingId: forgotten.value.id };

  return Option.match(EffectArray.head(similar), {
    onNone: () => NO_NEAR_DUPLICATE,
    onSome: (candidate) =>
      specificity(fact.text) > specificity(candidate.text)
        ? { kind: "supersede", existingId: candidate.id }
        : { kind: "skip", existingId: candidate.id },
  });
};

export const findNearDuplicates = Effect.fn("agentMemory.findNearDuplicates")(function* ({
  facts,
  organizationId,
}: FindNearDuplicatesOptions) {
  const meilisearch = yield* MeilisearchService;

  const queries = buildNearDuplicateQueries({ facts, organizationId });

  yield* Effect.annotateCurrentSpan({
    "memory.near_duplicate.facts": facts.length,
    "memory.near_duplicate.queries": queries.length,
  });

  if (queries.length === 0) return EffectArray.empty<MemoryNearDuplicateResult>();

  const { results } = yield* meilisearch.multiSearch<RecordAny>({ queries: [...queries] });
  const searched = yield* Effect.forEach(
    EffectArray.zip(EffectArray.take(facts, queries.length), results),
    ([fact, result], factIndex) =>
      decodeIndexedMemoryHits(result.hits).pipe(
        Effect.map(
          (hits): MemoryNearDuplicateResult => ({
            factIndex,
            outcome: nearDuplicateOutcome(fact, hits),
          }),
        ),
      ),
  );
  const untouched = pipe(
    facts,
    EffectArray.drop(queries.length),
    EffectArray.map(
      (_, index): MemoryNearDuplicateResult => ({
        factIndex: queries.length + index,
        outcome: NO_NEAR_DUPLICATE,
      }),
    ),
  );

  return [...searched, ...untouched];
});
