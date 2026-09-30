import type {
  ClaudeCodeFetch,
  ClaudeCodeRequestContext,
  ClaudeCodeSendWithAccount,
  ClaudeCodeTimeouts,
} from "#ai/adapters/claudeCode/types";
import { Duration, Option, Predicate } from "effect";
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
  sendWithAccount: ClaudeCodeSendWithAccount;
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

const accountHeaders = (request: Request, { account, sessionId }: ClaudeCodeRequestContext) =>
  buildHeaders({ accessToken: account.accessToken, headers: request.headers, sessionId });

export const createClaudeCodeFetch =
  ({
    fetchImplementation = globalThis.fetch,
    sendWithAccount,
    timeouts = {},
  }: ClaudeCodeFetchOptions) =>
  async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);

    if (url.origin !== ANTHROPIC_API_ORIGIN) {
      throw new Error("Claude Code OAuth credentials must not be sent to a non-Anthropic origin");
    }

    if (request.method !== "POST" || url.pathname !== ANTHROPIC_MESSAGES_PATH) {
      return sendWithAccount({
        url: request.url,
        modelId: Option.none(),
        failover: false,
        signal: request.signal,
        send: (context) =>
          fetchImplementation(new Request(request, { headers: accountHeaders(request, context) })),
      });
    }

    const body = await readMessagesBody(request);
    const timeout =
      body.stream === true
        ? (timeouts.streamMessages ?? STREAM_TIMEOUT)
        : (timeouts.messages ?? MESSAGES_TIMEOUT);

    return sendWithAccount({
      url: request.url,
      modelId: Option.liftPredicate(body.model, Predicate.isString),
      failover: true,
      signal: request.signal,
      send: (context) =>
        fetchImplementation(
          new Request(request, {
            body: patchClaudeCodeCch(
              JSON.stringify(
                applyCloaking({
                  account: context.account,
                  body: applyThinkingDisplay(body),
                  sessionId: context.sessionId,
                }),
              ),
            ),
            headers: accountHeaders(request, context),
            signal: AbortSignal.any([
              request.signal,
              AbortSignal.timeout(Duration.toMillis(timeout)),
            ]),
          }),
        ),
    });
  };
