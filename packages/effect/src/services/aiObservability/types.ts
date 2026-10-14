import type { ModelProvider } from "@reintersect/database";
import type { Cause, Option, Ref } from "effect";
import type { PostHogMessage } from "#services/aiObservability/messages/postHog";
import type { PostHogTool } from "#services/aiObservability/tools";

export type AiEventSource = "production" | "eval" | "local";

export type CostPolicy = "subscription" | "provider";

export type AiProvider = "anthropic" | "openai" | "openrouter";

export type AiModelProvider = ModelProvider | "OpenRouter";

export type AiScalar = string | number | boolean | null | undefined;

export type AiEventProperties = Readonly<Record<string, AiScalar>>;

export type AiModelParameters = Readonly<Record<string, AiScalar>>;

export interface AiPromptRef {
  readonly name: string;
  readonly version?: number | string | undefined;
}

export interface TokenUsage {
  readonly inputTokens?: number | undefined;
  readonly outputTokens?: number | undefined;
  readonly reasoningTokens?: number | undefined;
  readonly cacheReadInputTokens?: number | undefined;
  readonly cacheCreationInputTokens?: number | undefined;
  readonly cacheReportingExclusive?: boolean | undefined;
}

export interface AiCaptureError {
  readonly message: string;
  readonly tag?: string | undefined;
  readonly status?: number | undefined;
}

export interface AiOutcome {
  readonly error?: AiCaptureError | undefined;
  readonly cancelled?: boolean | undefined;
}

export interface AiObservabilitySettings {
  readonly privacyMode: boolean;
  readonly source: AiEventSource;
}

export interface AiTraceInit {
  readonly name: string;
  readonly traceId?: string | undefined;
  readonly distinctId?: string | undefined;
  readonly groups?: Readonly<Record<string, string>> | undefined;
  readonly sessionId?: string | undefined;
  readonly replaySessionId?: string | undefined;
  readonly properties?: AiEventProperties | undefined;
  readonly source?: AiEventSource | undefined;
  readonly enabled?: boolean | undefined;
  readonly input?: unknown;
  readonly startedAt?: number | undefined;
}

export interface AiTraceOutput {
  readonly output: unknown;
  readonly error?: AiCaptureError | undefined;
}

export interface AiTraceContext {
  readonly traceId: string;
  readonly name: string;
  readonly enabled: boolean;
  readonly distinctId?: string | undefined;
  readonly groups: Readonly<Record<string, string>>;
  readonly sessionId?: string | undefined;
  readonly replaySessionId?: string | undefined;
  readonly properties: AiEventProperties;
  readonly source: AiEventSource;
  readonly parentId?: string | undefined;
  readonly startedAt: number;
  readonly input?: unknown;
  readonly outputState: Ref.Ref<Option.Option<AiTraceOutput>>;
}

export interface CaptureGenerationOptions extends AiOutcome {
  readonly trace?: AiTraceContext | undefined;
  readonly model: string;
  readonly modelProvider: AiModelProvider;
  readonly providerId?: string | undefined;
  readonly input: ReadonlyArray<PostHogMessage>;
  readonly output?: ReadonlyArray<PostHogMessage> | undefined;
  readonly usage?: TokenUsage | undefined;
  readonly latencyMs: number;
  readonly timeToFirstTokenMs?: number | undefined;
  readonly startedAt?: number | undefined;
  readonly tools?: ReadonlyArray<PostHogTool> | undefined;
  readonly modelParameters?: AiModelParameters | undefined;
  readonly stopReason?: string | undefined;
  readonly httpStatus?: number | undefined;
  readonly requestUrl?: string | undefined;
  readonly totalCostUsd?: number | undefined;
  readonly prompt?: AiPromptRef | undefined;
  readonly spanId?: string | undefined;
  readonly spanName?: string | undefined;
  readonly reasoningText?: string | undefined;
  readonly properties?: AiEventProperties | undefined;
}

export interface CaptureEmbeddingOptions extends AiOutcome {
  readonly trace?: AiTraceContext | undefined;
  readonly model: string;
  readonly modelProvider: AiModelProvider;
  readonly inputCount: number;
  readonly inputTokens?: number | undefined;
  readonly dimensions?: number | undefined;
  readonly latencyMs: number;
  readonly startedAt?: number | undefined;
  readonly httpStatus?: number | undefined;
  readonly requestUrl?: string | undefined;
  readonly totalCostUsd?: number | undefined;
  readonly spanId?: string | undefined;
  readonly spanName?: string | undefined;
  readonly properties?: AiEventProperties | undefined;
}

export interface CaptureSpanOptions extends AiOutcome {
  readonly trace?: AiTraceContext | undefined;
  readonly name: string;
  readonly spanId?: string | undefined;
  readonly parentId?: string | undefined;
  readonly input?: unknown;
  readonly output?: unknown;
  readonly latencyMs: number;
  readonly startedAt?: number | undefined;
  readonly properties?: AiEventProperties | undefined;
}

export interface CaptureTraceOptions extends AiOutcome {
  readonly trace: AiTraceContext;
  readonly input?: unknown;
  readonly output?: unknown;
  readonly latencyMs: number;
  readonly properties?: AiEventProperties | undefined;
}

export interface WithSpanOptions<A> {
  readonly name: string;
  readonly spanId?: string | undefined;
  readonly input?: unknown;
  readonly output?: ((value: A) => unknown) | undefined;
  readonly failureOutput?: ((cause: Cause.Cause<unknown>) => unknown) | undefined;
  readonly properties?: AiEventProperties | undefined;
}
