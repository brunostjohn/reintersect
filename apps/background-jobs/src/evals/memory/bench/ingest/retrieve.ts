import type { MemorySubject, RetrievedMemory } from "@reintersect/agent-memory";
import type { MemoryBenchScratch } from "#evals/memory/bench/ingest/scratch";
import type {
  MemoryBenchmarkCase,
  MemoryBenchName,
  MemoryBenchQuestion,
  MemoryBenchRelation,
  MemoryBenchRetrievalRecord,
  MemoryBenchRetrievedMemory,
} from "#evals/memory/bench/types";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Config, Effect, HashMap, Option, Order, pipe } from "effect";
import { MEMORY_TURN_NAME_LIMIT, MEMORY_TURN_RELATION_LIMIT } from "#ai/prompts/index";
import { memoryBenchScopes, memoryBenchSubjects } from "#evals/memory/bench/ingest/scratch";

const MEMORY_FORCE_HYBRID = Config.boolean("MEMORY_FORCE_HYBRID").pipe(Config.withDefault(false));

const TURN_KEY_SEPARATOR = ":";

interface BenchProvenanceRow {
  readonly memoryId: string;
  readonly conversationId: string | null;
  readonly userMessageId: string | null;
}

export interface RetrieveMemoryBenchContextOptions {
  readonly benchCase: MemoryBenchmarkCase;
  readonly limit: number;
  readonly question: MemoryBenchQuestion;
  readonly scratch: MemoryBenchScratch;
}

const sessionIdByConversationId = (scratch: MemoryBenchScratch) =>
  HashMap.fromIterable(
    Array.map(
      [...scratch.sessionConversationIds.entries()],
      ([sessionId, conversationId]) => [conversationId, sessionId] as const,
    ),
  );

const turnIdByMessageId = (scratch: MemoryBenchScratch) =>
  HashMap.fromIterable(
    Array.map(
      [...scratch.turnMessageIds.entries()],
      ([turnKey, messageId]) =>
        [messageId, turnKey.slice(turnKey.indexOf(TURN_KEY_SEPARATOR) + 1)] as const,
    ),
  );

interface RetrievedBenchMemoryOptions {
  readonly memory: RetrievedMemory;
  readonly rows: ReadonlyArray<BenchProvenanceRow>;
  readonly scratch: MemoryBenchScratch;
}

const retrievedBenchMemory = ({
  memory,
  rows,
  scratch,
}: RetrievedBenchMemoryOptions): MemoryBenchRetrievedMemory => ({
  memoryId: memory.id,
  text: memory.text,
  kind: memory.kind,
  sourceSessionIds: pipe(
    rows,
    Array.filterMap(({ conversationId }) =>
      pipe(
        Option.fromNullable(conversationId),
        Option.flatMap((id) => HashMap.get(sessionIdByConversationId(scratch), id)),
      ),
    ),
    Array.dedupe,
  ),
  sourceTurnIds: pipe(
    rows,
    Array.filterMap(({ userMessageId }) =>
      pipe(
        Option.fromNullable(userMessageId),
        Option.flatMap((id) => HashMap.get(turnIdByMessageId(scratch), id)),
      ),
    ),
    Array.dedupe,
  ),
});

export const retrieveMemoryBenchContext = Effect.fn("evals.memory.bench.retrieve")(function* ({
  benchCase,
  limit,
  question,
  scratch,
}: RetrieveMemoryBenchContextOptions) {
  const agentMemory = yield* AgentMemory;
  const db = yield* PrismaService;

  const forceHybrid = yield* MEMORY_FORCE_HYBRID;

  yield* Effect.annotateCurrentSpan({
    benchmark: benchCase.benchmark,
    caseId: benchCase.caseId,
    questionId: question.id,
  });

  const scopes = memoryBenchScopes(scratch);
  const subjects = memoryBenchSubjects(benchCase, scratch);
  const retrieveForSubject = (subject: MemorySubject) =>
    agentMemory.retrieve({
      entityIndex: false,
      hops: 1,
      limit,
      query: question.question,
      scopes,
      subject,
    });

  const startedAt = yield* Clock.currentTimeMillis;
  const retrievedPerSubject = yield* Effect.forEach(subjects, retrieveForSubject);

  const memories = pipe(
    Array.flatten(retrievedPerSubject),
    Array.dedupeWith((left, right) => left.id === right.id),
    Array.sortWith((memory) => memory.score, Order.reverse(Order.number)),
    Array.take(limit),
  );
  const memoryIds = Array.map(memories, ({ id }) => id);
  const names = yield* agentMemory.aliases.forEntities({
    names: pipe(
      memories,
      Array.flatMap(({ entities }) => entities),
      Array.dedupe,
    ),
    organizationId: scratch.organizationId,
    scopes,
  });
  const relationsPerSubject = yield* Effect.forEach(subjects, (subject) =>
    agentMemory.relations.forMemories({ limit: MEMORY_TURN_RELATION_LIMIT, memoryIds, subject }),
  );
  const relations = pipe(
    Array.flatten(relationsPerSubject),
    Array.dedupeWith(
      (left, right) =>
        left.subject === right.subject &&
        left.relation === right.relation &&
        left.object === right.object,
    ),
    Array.take(MEMORY_TURN_RELATION_LIMIT),
    Array.map(
      ({ subject, relation, object }): MemoryBenchRelation => ({ subject, relation, object }),
    ),
  );
  const finishedAt = yield* Clock.currentTimeMillis;
  const provenance = yield* db.agentMemoryProvenance.findMany({
    where: { memoryId: { in: Array.map(memories, ({ id }) => id) } },
    select: { memoryId: true, conversationId: true, userMessageId: true },
  });
  const rowsByMemoryId = HashMap.fromIterable(
    Object.entries(Array.groupBy(provenance, ({ memoryId }) => memoryId)),
  );
  const retrieval: MemoryBenchRetrievalRecord = {
    hops: 1,
    hopHits: Array.filter(memories, (memory) => memory.hop === 1).length,
  };

  return {
    names: pipe(
      names,
      Array.take(MEMORY_TURN_NAME_LIMIT),
      Array.map(({ alias, canonicalName }): MemoryBenchName => ({ alias, canonicalName })),
    ),
    relations,
    retrieved: Array.map(memories, (memory) =>
      retrievedBenchMemory({
        memory,
        rows: Option.getOrElse(HashMap.get(rowsByMemoryId, memory.id), () =>
          Array.empty<BenchProvenanceRow>(),
        ),
        scratch,
      }),
    ),
    retrievalMs: finishedAt - startedAt,
    retrievalMode: forceHybrid ? ("hybrid" as const) : ("keyword" as const),
    retrieval,
  };
});
