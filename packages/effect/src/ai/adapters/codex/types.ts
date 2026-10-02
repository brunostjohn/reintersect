import type { Option } from "effect";
import type { ModelDetails, ReasoningEffort } from "#schema/modelDetails";

export interface CodexRequestContext {
  accessToken: string;
  accountId: string;
}

export interface CodexAccountContext extends CodexRequestContext {
  accountRowId: string;
}

export interface CodexAttempt {
  readonly url: string;
  readonly modelId: Option.Option<string>;
  readonly failover: boolean;
  readonly signal: AbortSignal;
  readonly send: (context: CodexAccountContext) => Promise<Response>;
}

export type CodexSendWithAccount = (attempt: CodexAttempt) => Promise<Response>;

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
  accountId?: string;
}
