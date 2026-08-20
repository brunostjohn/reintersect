import type { KeyValueStore } from "@effect/platform";
import type { Duration, Runtime } from "effect";
import type { RedisClientService } from "#services/redis";
import type { AllPossibleModelAuthTypesWithIgnoredDBAKeys } from "#types/modelAuth";

export interface JsonObject {
  [key: string]: unknown;
}

export type ClaudeCodeAccount = AllPossibleModelAuthTypesWithIgnoredDBAKeys<"AnthropicClaudeCode">;

export interface ClaudeCodeRequestContext {
  account: ClaudeCodeAccount;
  sessionId: string;
}

export type ClaudeCodeRequestContextResolver = () => Promise<ClaudeCodeRequestContext>;

export type ClaudeCodeFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export interface ClaudeCodeConfig {
  runtime: Runtime.Runtime<RedisClientService | KeyValueStore.KeyValueStore>;
}

export interface ClaudeCodeTimeouts {
  streamMessages?: Duration.Duration;
  messages?: Duration.Duration;
}

export interface CreateClaudeCodeOptions extends ClaudeCodeConfig {
  timeouts?: ClaudeCodeTimeouts;
}
