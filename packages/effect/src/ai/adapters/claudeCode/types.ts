import type { KeyValueStore } from "@effect/platform";
import type { Duration, Option, Runtime } from "effect";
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

export interface ClaudeCodeSendOptions {
  url: string;
  modelId: Option.Option<string>;
  failover: boolean;
  signal: AbortSignal;
  send: (context: ClaudeCodeRequestContext) => Promise<Response>;
}

export type ClaudeCodeSendWithAccount = (options: ClaudeCodeSendOptions) => Promise<Response>;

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
  affinityKey?: string;
  accountId?: string;
}
