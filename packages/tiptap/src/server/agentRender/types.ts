import type { JSONContent } from "@tiptap/core";
import type { Option } from "effect";
import type { QuoteSource } from "#isomorphic/index.ts";

export interface AgentReferenceView {
  readonly title: string;
  readonly status?: string;
  readonly kind: string;
  readonly access: "ok" | "none";
}

export interface AgentBlockView {
  readonly title: string;
  readonly status: string;
  readonly result?: string;
}

export interface IntegrationBlockView {
  readonly appName: string;
  readonly title: string;
  readonly text: string;
}

export interface PollOptionView {
  readonly label: string;
  readonly votes: number;
  readonly voters: ReadonlyArray<string>;
}

export interface PollView {
  readonly question: string;
  readonly options: ReadonlyArray<PollOptionView>;
  readonly closesAt?: string;
  readonly closed: boolean;
}

export interface AssetView {
  readonly title: string;
  readonly mimeType?: string;
  readonly sizeBytes?: number;
  readonly summary?: string;
  readonly pageCount?: number;
  readonly durationSeconds?: number;
  readonly videoStatus?: "processing" | "ready" | "failed";
  readonly transcript?: "ready" | "processing" | "unavailable";
}

export interface QuoteSourceView {
  readonly authorName: string;
  readonly messageId?: string;
  readonly at?: string;
}

export type QuoteSourceRef = QuoteSource;

export interface AgentReferenceRef {
  readonly provider: string;
  readonly identifier: string;
  readonly url: string;
}

export interface AgentBlockRef {
  readonly kind: string;
  readonly id: string;
}

export interface AgentAssetRef {
  readonly kind: "image" | "video" | "file";
  readonly id: string;
}

export interface AgentRenderLookups {
  readonly reference: (ref: AgentReferenceRef) => Option.Option<AgentReferenceView>;
  readonly agentBlock: (ref: AgentBlockRef) => Option.Option<AgentBlockView>;
  readonly integrationBlock: (blockId: string) => Option.Option<IntegrationBlockView>;
  readonly poll: (pollKey: string) => Option.Option<PollView>;
  readonly asset: (ref: AgentAssetRef) => Option.Option<AssetView>;
  readonly quoteSource: (ref: QuoteSourceRef) => Option.Option<QuoteSourceView>;
  readonly voiceMemo: (fileUploadId: string) => Option.Option<string>;
}

export interface AgentRenderOptions {
  readonly lookups?: Partial<AgentRenderLookups>;
  readonly maxChars?: number;
}

export interface RenderContext {
  readonly lookups: Partial<AgentRenderLookups>;
  readonly inQuote: boolean;
}

export type TagAttributes = Readonly<Record<string, string | undefined>>;

export interface BoundedBlocks {
  readonly kept: ReadonlyArray<string>;
  readonly dropped: ReadonlyArray<JSONContent>;
  readonly used: number;
  readonly cut: boolean;
}
