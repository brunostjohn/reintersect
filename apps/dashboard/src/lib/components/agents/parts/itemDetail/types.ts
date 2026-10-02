import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { HarnessNormalizedPart } from "$lib/components/agents/harness/types";

export type ItemDetailPart = TranscriptPart | HarnessNormalizedPart;

export interface ItemDetailScope {
  conversationId: string;
  messageId: string;
  livePart: (partIndex: number) => TranscriptPart | undefined;
  project?: (part: TranscriptPart) => ItemDetailPart;
}

export interface ChainItemDetail {
  readonly part: ItemDetailPart | undefined;
  readonly status: "idle" | "loading" | "ready" | "error";
  readonly retry: () => void;
}

export interface ChainItemDetails {
  detail: (partIndex: number) => ChainItemDetail | undefined;
  register: (partIndex: number, detail: ChainItemDetail) => () => void;
}
