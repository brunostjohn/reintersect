import type { ModelDetails, ReasoningEffort } from "#schema/modelDetails";

export interface CodexRequestContext {
  accessToken: string;
  accountId: string;
}

export type CodexRequestContextResolver = () => Promise<CodexRequestContext>;

export type CodexFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export type CodexReasoningSummary = "auto" | "concise" | "detailed";

export type CodexTextVerbosity = "low" | "medium" | "high";

export type CodexServiceTier = "auto" | "default" | "flex" | "priority" | "fast";

export interface CreateCodexOptions {
  instructions?: string;
  reasoningEffort?: ReasoningEffort;
  reasoningSummary?: CodexReasoningSummary;
  textVerbosity?: CodexTextVerbosity;
  serviceTier?: CodexServiceTier;
  sessionId?: string;
  model?: ModelDetails;
}
