import type { ModelProvider } from "@reintersect/database";
import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
import type { AiEventProperties, AiPromptRef, CredentialOwner } from "@reintersect/effect/services";
import type { Option, Schema } from "effect";

export interface SubscriptionModelOptions {
  readonly instructions: string | undefined;
  readonly model: ModelDetails;
  readonly modelProvider: ModelProvider;
  readonly reasoningEffort: ReasoningEffort | undefined;
}

export interface SubscriptionAdapterOptions extends SubscriptionModelOptions {
  readonly owner: CredentialOwner;
  readonly accountId: Option.Option<string>;
}

export interface GenerateSubscriptionTextOptions extends SubscriptionModelOptions {
  readonly userId: string;
  readonly prompt: string;
  readonly promptRef: AiPromptRef;
  readonly properties: AiEventProperties;
  readonly spanName: string;
}

export interface GenerateSubscriptionObjectOptions<A, I> extends GenerateSubscriptionTextOptions {
  readonly schema: Schema.Schema<A, I>;
}
