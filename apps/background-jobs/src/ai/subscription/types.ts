import type { ModelProvider } from "@reintersect/database";
import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
import type { AiEventProperties, AiPromptRef } from "@reintersect/effect/services";
import type { Duration, Schema } from "effect";

export interface SubscriptionAdapterOptions {
  readonly accountId?: string;
  readonly instructions: string | undefined;
  readonly model: ModelDetails;
  readonly modelProvider: ModelProvider;
  readonly reasoningEffort: ReasoningEffort | undefined;
  readonly timeout: Duration.Duration;
  readonly userId: string;
}

export interface GenerateSubscriptionTextOptions extends SubscriptionAdapterOptions {
  readonly prompt: string;
  readonly promptRef: AiPromptRef;
  readonly properties: AiEventProperties;
  readonly spanName: string;
}

export interface GenerateSubscriptionObjectOptions<A, I> extends GenerateSubscriptionTextOptions {
  readonly schema: Schema.Schema<A, I>;
}
