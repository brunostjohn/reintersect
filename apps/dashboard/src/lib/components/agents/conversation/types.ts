import type { PersistedTurn } from "$lib/components/agents/live";

export interface RootAssistantMessage {
  readonly id: string;
  readonly persistedSteps: number;
  readonly persistedParts: number;
  readonly schemaVersion?: number;
  readonly completedAt?: number | null;
  readonly transcriptSummary?: unknown;
}

export interface RootEvent {
  readonly id: string;
  readonly sortPath: string;
  readonly userMessage?: { readonly id: string } | null;
  readonly assistantMessage?: RootAssistantMessage | null;
}

export interface ResumeTarget {
  readonly messageId: string;
  readonly persisted: PersistedTurn;
}
