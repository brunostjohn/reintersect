import type { HashMap, Option } from "effect";
import type {
  AiEventProperties,
  AiModelParameters,
  AiModelProvider,
  AiPromptRef,
  PostHogMessage,
  PostHogTool,
} from "#services/aiObservability/index";

export interface PostHogTelemetryOptions {
  readonly modelProvider: AiModelProvider;
  readonly prompt?: AiPromptRef | undefined;
  readonly spanName?: string | undefined;
  readonly properties?: AiEventProperties | undefined;
  readonly modelParameters?: AiModelParameters | undefined;
  readonly isConnectorTool?: ((name: string) => boolean) | undefined;
}

export interface ModelCallInput {
  readonly spanId: string;
  readonly startedAt: number;
  readonly providerId: string;
  readonly modelId: string;
  readonly input: ReadonlyArray<PostHogMessage>;
  readonly tools: ReadonlyArray<PostHogTool>;
  readonly modelParameters: AiModelParameters;
}

export interface OpenModelCall extends ModelCallInput {
  readonly step: number;
  readonly providerRetries: number;
}

export interface TelemetryState {
  readonly step: number;
  readonly open: Option.Option<OpenModelCall>;
  readonly lastInput: ReadonlyArray<PostHogMessage>;
  readonly lastGenerationSpanId: Option.Option<string>;
  readonly toolParents: HashMap.HashMap<string, string>;
}
