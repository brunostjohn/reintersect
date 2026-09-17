import type { MemoryExtractionSource } from "@reintersect/agent-memory";
import type { MemoryEvalExpectation } from "#evals/memory/extraction/assertionSupport";
import type { MemoryEvalGold } from "#evals/memory/judge/gold";

export interface MemoryEvalFixture {
  readonly name: string;
  readonly source: MemoryExtractionSource;
  readonly expectation: MemoryEvalExpectation;
  readonly gold: MemoryEvalGold;
}
