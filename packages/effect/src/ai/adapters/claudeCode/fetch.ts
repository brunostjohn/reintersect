import type { KeyValueStore } from "@effect/platform";
import type { ClaudeCodeTimeouts, CloakingConfig } from "#ai/adapters/claudeCode/types";
import type { ClaudeCodeTokenResponse } from "#schema/claudeCode";
import type { RedisClientService } from "#services/index";
import type { AllPossibleModelAuthTypesWithIgnoredDBAKeys } from "#types/modelAuth";
import { Duration, type ManagedRuntime } from "effect";
import { applyCloaking } from "#ai/adapters/claudeCode/cloaking";
import { buildHeaders, extractPassthroughHeaders } from "#ai/adapters/claudeCode/headers";
import { extractApiKey, hashApiKey, inferredBetasFromBody } from "#ai/adapters/claudeCode/utils";

export interface ClaudeCodeFetchOptions {
  timeouts?: ClaudeCodeTimeouts;
  structured?: boolean;
  tokens: AllPossibleModelAuthTypesWithIgnoredDBAKeys<"AnthropicClaudeCode">;
  cloaking?: CloakingConfig;
  runtime: ManagedRuntime.ManagedRuntime<RedisClientService | KeyValueStore.KeyValueStore, any>;
  onRefresh?: (tokens: ClaudeCodeTokenResponse) => void | Promise<void>;
}

export const createClaudeCodeFetch =
  ({
    tokens,
    structured,
    cloaking = {},
    timeouts: { streamMessages, messages } = {},
    runtime,
  }: ClaudeCodeFetchOptions) =>
  async (input: string | URL | Request, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(input, init);
    const body = init?.body ?? (input instanceof Request ? input.body : undefined);
    const url = "https://api.anthropic.com/v1/messages?beta=true";
    const bodyEntries = body instanceof FormData ? Object.fromEntries(body.entries()) : null;
    const bodyJson = typeof body === "string" ? JSON.parse(body) : bodyEntries;
    const stream = bodyJson?.stream === true;
    const model = bodyJson?.model || "claude-sonnet-4-6";
    const apiKeyHash = hashApiKey(extractApiKey(request.headers));
    // Streaming default must outlast long generations — the signal also aborts mid-body-read.
    const timeoutMs = (
      stream ? (streamMessages ?? Duration.minutes(10)) : (messages ?? Duration.seconds(30))
    ).pipe(Duration.toMillis);
    const newHeaders = await runtime.runPromise(
      buildHeaders(
        tokens.accessToken,
        stream,
        timeoutMs,
        model,
        cloaking,
        apiKeyHash,
        structured,
        extractPassthroughHeaders(request.headers),
        inferredBetasFromBody(body),
      ),
    );

    // Impersonate Claude Code at the body level: inject the "You are Claude Code"
    // system prefix, the billing header, and metadata.user_id. Without this the
    // OAuth credential is rejected as not authorized for non-Claude-Code requests.
    let outgoingBody: string | undefined;
    if (bodyJson) {
      const cloaked = await runtime.runPromise(
        applyCloaking({ body: bodyJson, request, account: tokens, cloaking }),
      );
      outgoingBody = JSON.stringify(cloaked);
    } else if (typeof body === "string") {
      outgoingBody = body;
    }

    const response = await fetch(url, {
      method: "POST",
      headers: newHeaders,
      body: outgoingBody,
      signal: AbortSignal.timeout(timeoutMs),
    });

    return response;
  };
