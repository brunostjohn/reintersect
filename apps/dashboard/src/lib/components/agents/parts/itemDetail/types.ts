import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { Option } from "effect";
import type { HarnessNormalizedPart } from "$lib/components/agents/harness/types";

export type ItemDetailPart = TranscriptPart | HarnessNormalizedPart;

export interface ItemDetailScope {
  conversationId: string;
  messageId: string;
  livePart: (partIndex: number) => TranscriptPart | undefined;
  project?: (part: TranscriptPart) => ItemDetailPart;
}

export type StoredOutputStatus = "loading" | "error";

export interface StoredItemOutputSummary<Part = ItemDetailPart> {
  readonly part: Part;
  readonly preview: string | undefined;
  readonly status: StoredOutputStatus | undefined;
}

export interface ChainItemDetail {
  readonly part: ItemDetailPart | undefined;
  readonly status: "idle" | "loading" | "ready" | "error";
  readonly retry: () => void;
  readonly stored?: StoredItemOutputSummary;
}

export interface StoredItemOutputRequest {
  readonly conversationId: string;
  readonly itemId: string;
}

export interface StoredItemOutput {
  readonly output: Option.Option<unknown>;
  readonly failed: boolean;
  readonly retry: () => void;
}

export type StoredItemOutputLoader = (
  request: StoredItemOutputRequest,
  signal: AbortSignal,
) => Promise<unknown>;

export interface ChainItemDetails {
  detail: (partIndex: number) => ChainItemDetail | undefined;
  register: (partIndex: number, detail: ChainItemDetail) => () => void;
}
