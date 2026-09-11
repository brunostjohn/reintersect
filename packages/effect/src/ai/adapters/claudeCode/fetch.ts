import type {
  ClaudeCodeFetch,
  ClaudeCodeRequestContextResolver,
  ClaudeCodeTimeouts,
} from "#ai/adapters/claudeCode/types";
import { Duration } from "effect";
import { patchClaudeCodeCch } from "#ai/adapters/claudeCode/checksum";
import { applyCloaking } from "#ai/adapters/claudeCode/cloaking";
import {
  ANTHROPIC_API_ORIGIN,
  ANTHROPIC_MESSAGES_PATH,
  MESSAGES_TIMEOUT,
  STREAM_TIMEOUT,
} from "#ai/adapters/claudeCode/constants";
import { buildHeaders } from "#ai/adapters/claudeCode/headers";
import { applyThinkingDisplay } from "#ai/adapters/claudeCode/thinkingDisplay";
import { isJsonObject } from "#ai/adapters/claudeCode/utils";

export interface ClaudeCodeFetchOptions {
  fetchImplementation?: ClaudeCodeFetch;
  resolveRequestContext: ClaudeCodeRequestContextResolver;
  timeouts?: ClaudeCodeTimeouts;
}

const readMessagesBody = async (request: Request) => {
  const text = await request.clone().text();
  const parsed: unknown = text.length > 0 ? JSON.parse(text) : undefined;

  if (!isJsonObject(parsed)) {
    throw new Error("Claude Code OAuth Messages request has no JSON object body");
  }

  return parsed;
};

export const createClaudeCodeFetch =
  ({
    fetchImplementation = globalThis.fetch,
    resolveRequestContext,
    timeouts = {},
  }: ClaudeCodeFetchOptions) =>
  async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);

    if (url.origin !== ANTHROPIC_API_ORIGIN) {
      throw new Error("Claude Code OAuth credentials must not be sent to a non-Anthropic origin");
    }

    const { account, sessionId } = await resolveRequestContext();
    const headers = buildHeaders({
      accessToken: account.accessToken,
      headers: request.headers,
      sessionId,
    });

    if (request.method !== "POST" || url.pathname !== ANTHROPIC_MESSAGES_PATH) {
      return fetchImplementation(new Request(request, { headers }));
    }

    const body = await readMessagesBody(request);
    const timeout =
      body.stream === true
        ? (timeouts.streamMessages ?? STREAM_TIMEOUT)
        : (timeouts.messages ?? MESSAGES_TIMEOUT);

    const outgoingBody = patchClaudeCodeCch(
      JSON.stringify(applyCloaking({ account, body: applyThinkingDisplay(body), sessionId })),
    );
    const signal = AbortSignal.any([
      request.signal,
      AbortSignal.timeout(Duration.toMillis(timeout)),
    ]);

    return fetchImplementation(new Request(request, { body: outgoingBody, headers, signal }));
  };
