import type { MemoryExtractionSourceKind, MemoryModelInput } from "@reintersect/agent-memory";
import type {
  PRODUCTION_CHAIN_STARTS,
  PRODUCTION_LINK_CONFIDENCES,
  PRODUCTION_SPLIT_REASONS,
} from "#evals/memory/production/schemas";

export interface ProductionTrace {
  readonly traceId: string;
  readonly atMs: number;
  readonly sourceKind: MemoryExtractionSourceKind;
  readonly model: string;
  readonly promptVersion: string | null;
  readonly costUsd: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly memoryCount: number;
  readonly staticPromptChars: number;
  readonly modelInput: MemoryModelInput;
}

export type ProductionLinkConfidence = (typeof PRODUCTION_LINK_CONFIDENCES)[number];

export type ProductionChainStart = (typeof PRODUCTION_CHAIN_STARTS)[number];

export type ProductionSplitReason = (typeof PRODUCTION_SPLIT_REASONS)[number];

export interface ProductionChainEntry {
  readonly trace: ProductionTrace;
  readonly link: ProductionLinkConfidence | null;
}

export interface ProductionChain {
  readonly bucket: string;
  readonly start: Extract<ProductionChainStart, "session_start" | "orphan">;
  readonly entries: readonly [ProductionChainEntry, ...ProductionChainEntry[]];
}

export interface ProductionAmbiguousJoin {
  readonly traceId: string;
  readonly candidates: number;
}

export interface ProductionChaining {
  readonly chains: ReadonlyArray<ProductionChain>;
  readonly ambiguousJoins: ReadonlyArray<ProductionAmbiguousJoin>;
}

export interface ProductionMergeGroup {
  readonly entries: readonly [ProductionChainEntry, ...ProductionChainEntry[]];
  readonly includesHead: boolean;
  readonly splitReason: ProductionSplitReason;
}

export interface ProductionTimeRange {
  readonly startMs: number;
  readonly endMs: number;
}

export interface ProductionTraceMetadata {
  readonly traceId: string;
  readonly atMs: number;
  readonly sourceKind: MemoryExtractionSourceKind;
  readonly model: string;
  readonly promptVersion: string | null;
  readonly costUsd: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly isError: boolean;
}

export interface ProductionTraceCount {
  readonly traceId: string;
  readonly memoryCount: number;
  readonly hasMemories: boolean;
}

export interface ProductionTracePayload extends ProductionTraceCount {
  readonly framingAt: number;
  readonly payload: string;
}
