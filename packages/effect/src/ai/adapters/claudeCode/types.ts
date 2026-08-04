import type { AnthropicProvider } from "@ai-sdk/anthropic";
import type { KeyValueStore } from "@effect/platform";
import type { Duration, ManagedRuntime } from "effect";
import type { RedisClientService } from "#services/redis";

export type ClaudeCodeLanguageModel = ReturnType<AnthropicProvider["messages"]>;

/**
 * Callable provider. `claudeCode(modelId)` and `claudeCode.messages(modelId)` both
 * return a Claude Code model that uses the signed-in user's Claude Code plan.
 */
export interface ClaudeCodeProvider {
  (modelId?: string): ClaudeCodeLanguageModel;
  messages(modelId?: string): ClaudeCodeLanguageModel;
  /** The underlying `@ai-sdk/openai` provider, if you need other model types. */
  readonly anthropic: AnthropicProvider;
  /** Lists model slugs available to the signed-in Claude Code account. */
  listModels(): Promise<string[]>;
}

export interface ClaudeCodeConfig {
  runtime: ManagedRuntime.ManagedRuntime<RedisClientService | KeyValueStore.KeyValueStore, any>;
}

export interface ClaudeCodeTimeouts {
  /** Abort timeout for streaming requests (default: 10 minutes). */
  streamMessages?: Duration.Duration;
  /** Abort timeout for non-streaming requests (default: 30 seconds). */
  messages?: Duration.Duration;
}

export interface CreateClaudeCodeOptions extends ClaudeCodeConfig {
  /** Extra headers merged into every request. */
  headers?: Record<string, string>;
  /** Default model id when none is passed to the provider. */
  defaultModel?: string;
  /** Per-request abort timeouts. */
  timeouts?: ClaudeCodeTimeouts;
}

export interface CloakingConfig {
  /** CLI version to impersonate in User-Agent and fingerprint (default: 2.1.88) */
  "cli-version"?: string;
  /** Entrypoint value for billing header (default: cli) */
  entrypoint?: string;
}
