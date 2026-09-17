import type {
  MemoryBenchBase,
  MemoryBenchScratch,
  RetractMemoryBenchCueOptions,
} from "#evals/memory/bench/ingest/index";
import type { MemoryBenchRunContext, MemoryBenchRunSteps } from "#evals/memory/bench/steps";
import type {
  MemoryBenchAnswerRecord,
  MemoryBenchCaseResult,
  MemoryBenchmarkCase,
  MemoryBenchQuestion,
  MemoryBenchRetrievedMemory,
} from "#evals/memory/bench/types";
import type { MemoryEvalModelCallBudget } from "#evals/memory/runs/modelCallBudget";
import { Array, Clock, Effect, HashSet, Option, Order, Record, Ref } from "effect";
import { MEMORY_BENCH_ANSWER_PROMPT_VERSION } from "#evals/memory/bench/answerPrompts";
import { memoryBenchSkippedSessionIds } from "#evals/memory/bench/groups";
import { combineMemoryBenchIngestRecords } from "#evals/memory/bench/ingest/index";
import { memoryBenchRetrievalRecall } from "#evals/memory/bench/retrievalRecall";
import { combineMemoryEvalUsage } from "#evals/memory/runs/usage";

const MEMORY_BENCH_RETRIEVAL_LIMIT = 10;

const speakerNames = (benchCase: MemoryBenchmarkCase) =>
  Record.fromEntries(
    Array.map(benchCase.people, (person) => [person.handle, person.name] as const),
  );

interface EvidenceTextOptions {
  readonly benchCase: MemoryBenchmarkCase;
  readonly question: MemoryBenchQuestion;
}

const evidenceTurns = ({ benchCase, question }: EvidenceTextOptions) => {
  const cueSessions = Array.filter(benchCase.sessions, (session) =>
    Array.contains(question.evidence.sessionIds, session.id),
  );

  return benchCase.benchmark === "locomo-plus"
    ? Array.flatMap(cueSessions, (session) => session.turns)
    : Array.filter(
        Array.flatMap(benchCase.sessions, (session) => session.turns),
        (turn) => Array.contains(question.evidence.turnIds, turn.id),
      );
};

const memoryBenchEvidenceText = ({ benchCase, question }: EvidenceTextOptions) => {
  const names = speakerNames(benchCase);

  return Array.join(
    Array.map(
      evidenceTurns({ benchCase, question }),
      (turn) =>
        `${Option.getOrElse(Record.get(names, turn.speaker), () => turn.speaker)}: ${turn.text}`,
    ),
    "\n",
  );
};

const memoryBenchEvidenceSpeakers = ({ benchCase, question }: EvidenceTextOptions) =>
  Array.sort(
    Array.dedupe(Array.map(evidenceTurns({ benchCase, question }), (turn) => turn.speaker)),
    Order.string,
  );

const addedSessionRetrieved = (
  benchCase: MemoryBenchmarkCase,
  retrieved: ReadonlyArray<MemoryBenchRetrievedMemory>,
) => {
  if (Array.isEmptyReadonlyArray(benchCase.addedSessionIds)) return null;

  const added = HashSet.fromIterable(benchCase.addedSessionIds);

  return Array.some(retrieved, (memory) =>
    Array.some(memory.sourceSessionIds, (sessionId) => HashSet.has(added, sessionId)),
  );
};

interface RunQuestionOptions<R> {
  readonly benchCase: MemoryBenchmarkCase;
  readonly budget: MemoryEvalModelCallBudget;
  readonly question: MemoryBenchQuestion;
  readonly scratch: MemoryBenchScratch;
  readonly sessionDates: Record.ReadonlyRecord<string, Date>;
  readonly steps: MemoryBenchRunSteps<R>;
}

const runMemoryBenchQuestion = Effect.fn("evals.memory.bench.run.question")(function* <R>({
  benchCase,
  budget,
  question,
  scratch,
  sessionDates,
  steps,
}: RunQuestionOptions<R>) {
  const retrieval = yield* steps.retrieve({
    benchCase,
    limit: MEMORY_BENCH_RETRIEVAL_LIMIT,
    question,
    scratch,
  });
  const answered = yield* budget.withPermit(
    steps.answer({
      benchmark: benchCase.benchmark,
      names: retrieval.names,
      people: benchCase.people,
      question,
      relations: retrieval.relations,
      retrieved: retrieval.retrieved,
      sessionDates,
    }),
  );
  const judgement = yield* budget.withPermit(
    steps.judge({
      answer: answered.answer,
      benchmark: benchCase.benchmark,
      evidenceText: memoryBenchEvidenceText({ benchCase, question }),
      question,
      retrievalRecall: memoryBenchRetrievalRecall({
        evidence: question.evidence,
        retrieved: retrieval.retrieved,
      }),
    }),
  );

  return {
    answer: {
      addedSessionRetrieved: addedSessionRetrieved(benchCase, retrieval.retrieved),
      answer: answered.answer,
      category: question.category,
      contextChars: answered.contextChars,
      evidenceSpeakers: memoryBenchEvidenceSpeakers({ benchCase, question }),
      questionId: question.id,
      retrieval: retrieval.retrieval,
      retrievalMs: retrieval.retrievalMs,
      retrieved: retrieval.retrieved,
      totalMs: retrieval.retrievalMs + answered.durationMs,
      usage: answered.usage,
    } satisfies MemoryBenchAnswerRecord,
    judgement,
    retrievalMode: retrieval.retrievalMode,
  };
});

export interface MemoryBenchCaseBase {
  readonly base: MemoryBenchBase;
  readonly prepared: boolean;
}

export interface RunMemoryBenchCaseOptions<R> {
  readonly base: Option.Option<MemoryBenchCaseBase>;
  readonly benchCase: MemoryBenchmarkCase;
  readonly context: MemoryBenchRunContext<R>;
}

const standaloneIngestion = Effect.fn("evals.memory.bench.run.ingestStandalone")(function* <R>({
  benchCase,
  context,
}: Omit<RunMemoryBenchCaseOptions<R>, "base">) {
  const scratch = yield* context.steps.prepare({ benchCase });

  return {
    ingest: context.steps
      .ingest({
        benchCase,
        budget: context.budget,
        cache: context.cache,
        halt: context.halt,
        route: context.route,
        scratch,
        skipSessionIds: memoryBenchSkippedSessionIds(benchCase),
      })
      .pipe(Effect.map((ingested) => ingested.record)),
    release: Effect.orDie(context.steps.cleanup({ scratch })),
    scratch,
  };
});

interface BasedIngestionOptions<R> extends Omit<RunMemoryBenchCaseOptions<R>, "base"> {
  readonly base: MemoryBenchCaseBase;
}

const basedIngestion = Effect.fn("evals.memory.bench.run.ingestOnBase")(function* <R>({
  base,
  benchCase,
  context,
}: BasedIngestionOptions<R>) {
  const cue = yield* context.steps.prepareCue({ base: base.base, benchCase });
  const retracted = yield* Ref.make<RetractMemoryBenchCueOptions>({
    addedIds: Array.empty(),
    conversationIds: cue.conversationIds,
    organizationId: cue.scratch.organizationId,
    supersessions: Array.empty(),
  });

  return {
    ingest: context.steps
      .ingestCue({
        benchCase,
        budget: context.budget,
        cache: context.cache,
        cue,
        halt: context.halt,
        route: context.route,
      })
      .pipe(
        Effect.tap((ingested) =>
          Ref.update(retracted, (options) => ({
            ...options,
            addedIds: ingested.addedIds,
            supersessions: ingested.supersessions,
          })),
        ),
        Effect.map((ingested) =>
          base.prepared
            ? combineMemoryBenchIngestRecords({
                caseId: benchCase.caseId,
                records: [base.base.ingest, ingested.record],
              })
            : ingested.record,
        ),
      ),
    release: Ref.get(retracted).pipe(Effect.flatMap(context.steps.retractCue), Effect.orDie),
    scratch: cue.scratch,
  };
});

export const runMemoryBenchCase = Effect.fn("evals.memory.bench.run.case")(function* <R>({
  base,
  benchCase,
  context,
}: RunMemoryBenchCaseOptions<R>) {
  const { budget, steps } = context;
  const startedAtMs = yield* Clock.currentTimeMillis;
  const sessionDates = Record.fromEntries(
    Array.map(benchCase.sessions, (session) => [session.id, session.date] as const),
  );
  const { answered, ingest } = yield* Effect.acquireUseRelease(
    Option.match(base, {
      onNone: () => standaloneIngestion({ benchCase, context }),
      onSome: (caseBase) => basedIngestion({ base: caseBase, benchCase, context }),
    }),
    (prepared) =>
      Effect.gen(function* () {
        const ingested = yield* prepared.ingest;
        const entries = yield* Effect.forEach(
          benchCase.questions,
          (question) =>
            runMemoryBenchQuestion({
              benchCase,
              budget,
              question,
              scratch: prepared.scratch,
              sessionDates,
              steps,
            }),
          { concurrency: budget.concurrency },
        );

        return { answered: entries, ingest: ingested };
      }),
    (prepared) => prepared.release,
  );
  const finishedAtMs = yield* Clock.currentTimeMillis;

  return {
    answerModel: context.answerModel,
    answers: Array.map(answered, (entry) => entry.answer),
    baseCaseId: benchCase.baseCaseId,
    benchmark: benchCase.benchmark,
    caseId: benchCase.caseId,
    finishedAt: new Date(finishedAtMs).toISOString(),
    ingest,
    judgeModel: context.judgeModel,
    judgements: Array.map(answered, (entry) => entry.judgement),
    promptVersion: MEMORY_BENCH_ANSWER_PROMPT_VERSION,
    retrievalMode: Option.getOrElse(
      Option.map(Array.head(answered), (entry) => entry.retrievalMode),
      () => context.retrievalMode,
    ),
    startedAt: new Date(startedAtMs).toISOString(),
  } satisfies MemoryBenchCaseResult;
});

export const memoryBenchCaseCostUsd = (result: MemoryBenchCaseResult) =>
  combineMemoryEvalUsage([
    result.ingest.usage,
    ...Array.map(result.answers, (answer) => answer.usage),
    ...Array.map(result.judgements, (judgement) => judgement.usage),
  ]).costUsd;
