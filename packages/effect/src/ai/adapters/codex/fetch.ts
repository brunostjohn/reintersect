import type {
  CodexFetch,
  CodexRequestContext,
  CodexRequestContextResolver,
  CreateCodexOptions,
} from "#ai/adapters/codex/types";
import { Predicate } from "effect";
import { type CodexAffinity, createCodexAffinity } from "#ai/adapters/codex/affinity";
import {
  CODEX_API_ORIGIN,
  CODEX_BASE_PATH,
  CODEX_RESPONSES_BETA,
  CODEX_RESPONSES_PATH,
} from "#ai/adapters/codex/constants";
import { normalizeResponsesBody } from "#ai/adapters/codex/normalizeBody";
import {
  CODEX_CLIENT_VERSION,
  ORIGINATOR,
} from "#services/userModelCredentials/adapters/codex/constants";

export interface CodexFetchOptions {
  fetchImplementation?: CodexFetch;
  resolveRequestContext: CodexRequestContextResolver;
  options?: CreateCodexOptions;
  affinity?: CodexAffinity;
}

interface BuildHeadersOptions {
  readonly headers: Headers;
  readonly context: CodexRequestContext;
  readonly sessionId: string | undefined;
}

const buildHeaders = ({ headers, context, sessionId }: BuildHeadersOptions) => {
  const outgoing = new Headers(headers);

  outgoing.delete("content-length");
  outgoing.set("authorization", `Bearer ${context.accessToken}`);
  outgoing.set("chatgpt-account-id", context.accountId);
  outgoing.set("openai-beta", CODEX_RESPONSES_BETA);
  outgoing.set("originator", ORIGINATOR);
  outgoing.set("version", CODEX_CLIENT_VERSION);
  if (sessionId !== undefined) outgoing.set("session-id", sessionId);

  return outgoing;
};

const readResponsesBody = async (request: Request) => {
  const text = await request.clone().text();
  const parsed: unknown = text.length > 0 ? JSON.parse(text) : undefined;

  if (!Predicate.isRecord(parsed)) {
    throw new Error("Codex responses request has no JSON object body");
  }

  return parsed;
};

export const createCodexFetch =
  ({
    fetchImplementation = globalThis.fetch,
    resolveRequestContext,
    options = {},
    affinity = createCodexAffinity(),
  }: CodexFetchOptions): CodexFetch =>
  async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);

    if (url.origin !== CODEX_API_ORIGIN || !url.pathname.startsWith(CODEX_BASE_PATH)) {
      throw new Error("ChatGPT OAuth credentials must only be sent to the Codex backend");
    }

    const context = await resolveRequestContext();
    const responses = request.method === "POST" && url.pathname === CODEX_RESPONSES_PATH;
    const headers = await affinity.withHeaders({
      headers: buildHeaders({ headers: request.headers, context, sessionId: options.sessionId }),
      responses,
    });
    const outgoing = responses
      ? new Request(request, {
          body: JSON.stringify(normalizeResponsesBody(await readResponsesBody(request), options)),
          headers,
        })
      : new Request(request, { headers });
    const response = await fetchImplementation(outgoing);

    await affinity.absorb({ response, responses });

    return response;
  };
