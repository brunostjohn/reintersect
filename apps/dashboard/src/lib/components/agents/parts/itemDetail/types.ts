import type { TranscriptPart } from "@reintersect/database/agentTranscript";

export interface ItemDetailScope {
  conversationId: string;
  messageId: string;
  livePart: (partIndex: number) => TranscriptPart | undefined;
}

export interface ChainItemDetail {
  readonly part: TranscriptPart | undefined;
  readonly status: "idle" | "loading" | "ready" | "error";
  readonly retry: () => void;
}

export interface ChainItemDetails {
  detail: (partIndex: number) => ChainItemDetail | undefined;
  register: (partIndex: number, detail: ChainItemDetail) => () => void;
}
