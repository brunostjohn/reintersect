import type { MemoryEvalUsage } from "#evals/memory/runs/usage";
import type { MemoryModelRoute } from "#memory/types";

export const MEMORY_BENCHMARKS = ["locomo", "locomo-plus", "workplace"] as const;

export type MemoryBenchmark = (typeof MEMORY_BENCHMARKS)[number];

export const MEMORY_BENCH_TIERS = ["smoke", "standard"] as const;

export type MemoryBenchTier = (typeof MEMORY_BENCH_TIERS)[number];

export interface MemoryBenchPerson {
  readonly handle: string;
  readonly name: string;
  readonly role: "person" | "agent";
}

export interface MemoryBenchCircle {
  readonly handle: string;
  readonly name: string;
}

export interface MemoryBenchTurn {
  readonly id: string;
  readonly speaker: string;
  readonly text: string;
}

export interface MemoryBenchSession {
  readonly id: string;
  readonly date: Date;
  readonly turns: ReadonlyArray<MemoryBenchTurn>;
}

export interface MemoryBenchEvidence {
  readonly sessionIds: ReadonlyArray<string>;
  readonly turnIds: ReadonlyArray<string>;
}

export interface MemoryBenchQuestion {
  readonly id: string;
  readonly category: string;
  readonly question: string;
  readonly questionDate: Date | null;
  readonly answers: ReadonlyArray<string>;
  readonly rubric: ReadonlyArray<string> | null;
  readonly evidence: MemoryBenchEvidence;
  readonly extra: Readonly<Record<string, string | number | boolean | null>>;
}

export interface MemoryBenchmarkCase {
  readonly benchmark: MemoryBenchmark;
  readonly caseId: string;
  readonly baseCaseId: string | null;
  readonly addedSessionIds: ReadonlyArray<string>;
  readonly circles: ReadonlyArray<MemoryBenchCircle>;
  readonly people: ReadonlyArray<MemoryBenchPerson>;
  readonly sessions: ReadonlyArray<MemoryBenchSession>;
  readonly questions: ReadonlyArray<MemoryBenchQuestion>;
}

export interface MemoryBenchRetrievedMemory {
  readonly memoryId: string;
  readonly text: string;
  readonly kind: string;
  readonly sourceSessionIds: ReadonlyArray<string>;
  readonly sourceTurnIds: ReadonlyArray<string>;
}

export interface MemoryBenchRelation {
  readonly subject: string;
  readonly relation: string;
  readonly object: string;
}

export interface MemoryBenchName {
  readonly alias: string;
  readonly canonicalName: string;
}

export interface MemoryBenchRetrievalRecord {
  readonly hops: 0 | 1;
  readonly hopHits: number;
}

export interface MemoryBenchAnswerRecord {
  readonly questionId: string;
  readonly category: string;
  readonly answer: string;
  readonly retrieved: ReadonlyArray<MemoryBenchRetrievedMemory>;
  readonly retrieval: MemoryBenchRetrievalRecord;
  readonly evidenceSpeakers: ReadonlyArray<string>;
  readonly addedSessionRetrieved: boolean | null;
  readonly contextChars: number;
  readonly retrievalMs: number;
  readonly totalMs: number;
  readonly usage: MemoryEvalUsage;
}

export interface MemoryBenchJudgement {
  readonly questionId: string;
  readonly score: number;
  readonly label: string;
  readonly f1: number | null;
  readonly bleu1: number | null;
  readonly retrievalRecall: number | null;
  readonly usage: MemoryEvalUsage;
}

export interface MemoryBenchIngestRecord {
  readonly caseId: string;
  readonly sessionsIngested: number;
  readonly windows: number;
  readonly extractionCalls: number;
  readonly cacheHits: number;
  readonly memoriesWritten: number;
  readonly usage: MemoryEvalUsage;
  readonly route: MemoryModelRoute["kind"];
  readonly model: string | null;
}

export interface MemoryBenchCaseResult {
  readonly benchmark: MemoryBenchmark;
  readonly caseId: string;
  readonly baseCaseId: string | null;
  readonly ingest: MemoryBenchIngestRecord;
  readonly answers: ReadonlyArray<MemoryBenchAnswerRecord>;
  readonly judgements: ReadonlyArray<MemoryBenchJudgement>;
  readonly retrievalMode: "hybrid" | "keyword";
  readonly answerModel: string;
  readonly judgeModel: string;
  readonly promptVersion: string;
  readonly startedAt: string;
  readonly finishedAt: string;
}
