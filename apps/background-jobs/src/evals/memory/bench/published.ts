import type { MemoryBenchmark } from "#evals/memory/bench/types";
import { Array } from "effect";

export interface MemoryBenchPublishedScore {
  readonly label: string;
  readonly score: number;
}

export interface MemoryBenchPublishedResult {
  readonly benchmark: MemoryBenchmark;
  readonly system: string;
  readonly source: string;
  readonly protocol: string;
  readonly comparable: boolean;
  readonly scores: ReadonlyArray<MemoryBenchPublishedScore>;
  readonly note: string | null;
}

export const MEMORY_BENCH_SCORING_TARGET_NOTE =
  "arXiv 2605.24060 shows benchmark rankings flip when credit moves between the final answer, the source turns and the memory store. This report keeps the two targets apart: the judged final-answer score, and retrieval recall measured against the benchmark's own evidence ids.";

export const MEMORY_BENCH_DEVIATIONS: ReadonlyArray<string> = [
  "LoCoMo token F1 omits Porter stemming.",
  "The LoCoMo multi-answer split is on commas and semicolons; upstream splits on commas only.",
  "LoCoMo adversarial questions use the abstention phrase rule with no judge call, and report null F1 and BLEU-1.",
  "BLEU-1 is clipped unigram precision times the brevity penalty, with no smoothing.",
  'The LoCoMo answer prompt carries the "No information available" line for every category, not only the adversarial one.',
  "The LoCoMo answer prompt abstains only when nothing in the memories bears on the question and otherwise gives the likely answer the memories support, which upstream does not state.",
  "LoCoMo two-person chats run personal extraction with both speakers registered as members and both marked as owners of the conversation, so each speaker's own statements are personal facts in that speaker's member scope, a benchmark-only configuration that production never uses.",
  "An item that shares a base conversation ingests its own sessions after every base session rather than in date order, so its memories see the whole conversation while no base session ever sees them.",
  "A memory written from a shared base keeps its session's date: record backdates every memory to its recordedAt, so the added session's date is what the ranking and the report read.",
  "The LoCoMo owner-side table is a diagnostic split by evidence speaker, not the comparison basis: every LoCoMo figure here is scored over all questions, as the paper scores them. Both speakers are owners of the conversation since extraction prompt 2026-09-16.6, so each speaker's own statements are memories and the second speaker's questions are answerable; an artifact written before that prompt under-counts them by roughly half, and one written before 2026-09-16.4 more.",
];

const MEMORY_BENCH_PUBLISHED: ReadonlyArray<MemoryBenchPublishedResult> = [
  {
    benchmark: "locomo",
    system: "mem0",
    source: "mem0 paper, arXiv 2504.19413",
    protocol:
      "gpt-4o-mini answers, top-10 memories, a generous CORRECT/WRONG judge, adversarial questions excluded.",
    comparable: true,
    scores: [
      { label: "single-hop", score: 67.13 },
      { label: "multi-hop", score: 51.15 },
      { label: "open-domain", score: 72.93 },
      { label: "temporal", score: 55.51 },
    ],
    note: null,
  },
  {
    benchmark: "locomo",
    system: "mem0",
    source: "mem0 research page, 2026",
    protocol:
      "A newer protocol than the paper: the answer model, the retrieval depth and the judge are not the paper's, so the two mem0 rows are not comparable with each other.",
    comparable: false,
    scores: [
      { label: "overall", score: 92.5 },
      { label: "single-hop", score: 94.6 },
      { label: "multi-hop", score: 95.4 },
      { label: "open-domain", score: 82.3 },
      { label: "temporal", score: 92.5 },
    ],
    note: null,
  },
  {
    benchmark: "locomo-plus",
    system: "mem0",
    source: "LoCoMo-Plus paper, ACL 2026",
    protocol: "Cognitive correct/wrong judge on the cue evidence.",
    comparable: false,
    scores: [],
    note: "No mem0 figure is published for LoCoMo-Plus; the paper's own table is the only source and it does not measure this pipeline.",
  },
];

export const memoryBenchPublished = (benchmark: MemoryBenchmark) =>
  Array.filter(MEMORY_BENCH_PUBLISHED, (published) => published.benchmark === benchmark);
