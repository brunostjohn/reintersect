import type {
  CodexFetch,
  CodexRequestContext,
  CodexRequestContextResolver,
  CreateCodexOptions,
} from "#ai/adapters/codex/types";
import { Array, Option, Predicate, pipe } from "effect";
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

const TERMINAL_RESPONSE_EVENTS = ["response.completed", "response.incomplete", "response.failed"];

const STREAM_WITHOUT_RESPONSE = "Codex responses stream ended without a terminal response event";

const streamEvents = (text: string) =>
  pipe(
    text.split("\n"),
    Array.filter((line) => line.startsWith("data:")),
    Array.map((line) => line.slice("data:".length).trim()),
    Array.filter((payload) => payload.length > 0 && payload !== "[DONE]"),
    Array.map((payload): unknown => JSON.parse(payload)),
    Array.filter(Predicate.isRecord),
  );

const completedItems = (events: ReadonlyArray<Record<string, unknown>>) =>
  pipe(
    events,
    Array.filter((event) => event.type === "response.output_item.done"),
    Array.filterMap((event) => Option.liftPredicate(event.item, Predicate.isRecord)),
  );

const terminalResponse = (events: ReadonlyArray<Record<string, unknown>>) =>
  pipe(
    events,
    Array.findLast(
      (event) =>
        Predicate.isString(event.type) && Array.contains(TERMINAL_RESPONSE_EVENTS, event.type),
    ),
    Option.flatMap((event) => Option.liftPredicate(event.response, Predicate.isRecord)),
    Option.map((response) =>
      Array.isArray(response.output) && Array.isNonEmptyArray(response.output)
        ? response
        : { ...response, output: completedItems(events) },
    ),
  );

const foldEventStream = async (response: Response) => {
  const text = await response.text();
  const events = streamEvents(text);

  if (Array.isEmptyReadonlyArray(events)) {
    return new Response(text, { status: response.status, headers: response.headers });
  }

  const terminal = terminalResponse(events);

  if (Option.isNone(terminal)) {
    const failure = Array.findLast(events, (event) => event.type === "error");

    return new Response(
      JSON.stringify({
        error: Option.getOrElse(failure, () => ({ message: STREAM_WITHOUT_RESPONSE })),
      }),
      { status: 502, headers: { "content-type": "application/json" } },
    );
  }

  return new Response(JSON.stringify(terminal.value), {
    status: response.status,
    headers: { "content-type": "application/json" },
  });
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
    const body = responses ? await readResponsesBody(request) : undefined;
    const outgoing = body
      ? new Request(request, {
          body: JSON.stringify(normalizeResponsesBody(body, options)),
          headers,
        })
      : new Request(request, { headers });
    const response = await fetchImplementation(outgoing);

    await affinity.absorb({ response, responses });

    return body && body.stream !== true && response.ok ? foldEventStream(response) : response;
  };
