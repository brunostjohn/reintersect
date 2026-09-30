import type { ProviderOptions } from "@ai-sdk/provider-utils";
import type { ModelProvider } from "@reintersect/database";
import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
import type { Instructions, LanguageModel, ToolSet } from "ai";
import type { Runtime } from "effect";
import type { LayersProvidedByMainLive } from "#layers";

export interface LiveCompactionRequest {
  readonly modelProvider: ModelProvider;
  readonly model: LanguageModel;
  readonly modelId: string;
  readonly instructions: Instructions | undefined;
  readonly tools: ToolSet;
  readonly reasoning: ReasoningEffort | undefined;
  readonly providerOptions: ProviderOptions | undefined;
}

export interface DetachedCompactionRequest {
  readonly conversationId: string;
  readonly modelProvider: ModelProvider;
  readonly model: ModelDetails;
  readonly userId: string;
  readonly reasoningEffort: ReasoningEffort | undefined;
  readonly runtime: Runtime.Runtime<LayersProvidedByMainLive>;
}

export type SummarizeCompactionSource =
  | { readonly live: LiveCompactionRequest }
  | { readonly detached: DetachedCompactionRequest };
