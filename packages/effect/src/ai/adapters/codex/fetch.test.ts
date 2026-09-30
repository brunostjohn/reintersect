import type { CodexCookieJar, StoredCookie } from "#ai/adapters/codex/cookies";
import type {
  CodexAccountContext,
  CodexAttempt,
  CodexSendWithAccount,
  CreateCodexOptions,
} from "#ai/adapters/codex/types";
import { Effect, Option } from "effect";
import { describe, expect, it, vi } from "vitest";
import { createCodexAffinity } from "#ai/adapters/codex/affinity";
import { CODEX_BASE_URL } from "#ai/adapters/codex/constants";
import { createCodexFetch } from "#ai/adapters/codex/fetch";
import { CODEX_CLIENT_VERSION } from "#services/userModelCredentials/adapters/codex/constants";

const RESPONSES_URL = `${CODEX_BASE_URL}/responses`;
const MODELS_URL = `${CODEX_BASE_URL}/models?client_version=${CODEX_CLIENT_VERSION}`;
const CONTEXT: CodexAccountContext = {
  accessToken: "oauth-access-1",
  accountId: "acct-1",
  accountRowId: "auth_1",
};
const OTHER_ACCOUNT: CodexAccountContext = {
  accessToken: "oauth-access-b",
  accountId: "acct-b",
  accountRowId: "auth_b",
};

const responsesInit = (body: Record<string, unknown> = {}): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json", authorization: "Bearer chatgpt-oauth" },
  body: JSON.stringify({ model: "gpt-5.6-sol", input: [], store: true, ...body }),
});

interface HarnessOptions {
  contexts?: ReadonlyArray<CodexAccountContext>;
  options?: CreateCodexOptions;
  replies?: ReadonlyArray<HeadersInit>;
  bodies?: ReadonlyArray<string>;
  statuses?: ReadonlyArray<number>;
  cookies?: (accountRowId: string) => CodexCookieJar;
  route?: CodexSendWithAccount;
}

const JSON_REPLY: HeadersInit = { "content-type": "application/json" };

const failingOver: CodexSendWithAccount = async ({ send }) => {
  const first = await send(CONTEXT);

  return first.ok ? first : send(OTHER_ACCOUNT);
};

const harness = ({
  contexts = [CONTEXT],
  options,
  replies = [],
  bodies = [],
  statuses = [],
  cookies,
  route,
}: HarnessOptions = {}) => {
  const seen: Request[] = [];
  const attempts: CodexAttempt[] = [];
  const sendWithAccount = vi.fn((attempt: CodexAttempt) => {
    attempts.push(attempt);

    return route
      ? route(attempt)
      : attempt.send(contexts[Math.min(seen.length, contexts.length - 1)] ?? CONTEXT);
  });
  const transport = vi.fn((input: RequestInfo | URL): Promise<Response> => {
    if (!(input instanceof Request)) {
      return Promise.reject(new Error("the adapter must hand the transport a Request"));
    }

    seen.push(input);

    return Promise.resolve(
      new Response(bodies[seen.length - 1] ?? "{}", {
        status: statuses[seen.length - 1] ?? 200,
        headers: replies[seen.length - 1] ?? JSON_REPLY,
      }),
    );
  });

  return {
    codexFetch: createCodexFetch({
      fetchImplementation: transport,
      sendWithAccount,
      options,
      affinity: createCodexAffinity({ cookies }),
    }),
    sendWithAccount,
    attempts,
    seen,
  };
};

describe("createCodexFetch", () => {
  it("streams every responses call and folds the events into one reply for a non-streaming caller", async () => {
    const completed = {
      id: "resp_1",
      output: [
        { type: "message", role: "assistant", content: [{ type: "output_text", text: "Ada" }] },
      ],
      usage: { input_tokens: 3, output_tokens: 1 },
    };
    const events = [
      'data: {"type":"response.created","response":{"id":"resp_1"}}',
      "",
      'data: {"type":"response.output_text.delta","delta":"Ada"}',
      "",
      `data: ${JSON.stringify({ type: "response.output_item.done", output_index: 0, item: completed.output[0] })}`,
      "",
      `data: ${JSON.stringify({ type: "response.completed", response: { ...completed, output: [] } })}`,
      "",
      "data: [DONE]",
      "",
    ].join("\n");
    const { codexFetch, seen } = harness({ bodies: [events] });

    const response = await codexFetch(RESPONSES_URL, responsesInit());

    expect(JSON.parse((await seen[0]?.text()) ?? "{}")).toMatchObject({ stream: true });
    expect(response.headers.get("content-type")).toBe("application/json");
    expect(await response.json()).toStrictEqual(completed);
  });

  it("passes a plain JSON reply through for a non-streaming caller", async () => {
    const { codexFetch } = harness({ bodies: ['{"id":"resp_3","output":[]}'] });

    const response = await codexFetch(RESPONSES_URL, responsesInit());

    expect(await response.json()).toStrictEqual({ id: "resp_3", output: [] });
  });

  it("hands a streaming caller the event stream untouched", async () => {
    const events = 'data: {"type":"response.completed","response":{"id":"resp_2"}}\n\n';
    const { codexFetch } = harness({
      replies: [{ "content-type": "text/event-stream" }],
      bodies: [events],
    });

    const response = await codexFetch(RESPONSES_URL, responsesInit({ stream: true }));

    expect(response.headers.get("content-type")).toBe("text/event-stream");
    expect(await response.text()).toBe(events);
  });

  it("turns a stream that never completes into a JSON error reply", async () => {
    const events = 'data: {"type":"error","message":"rate limited"}\n\n';
    const { codexFetch } = harness({
      replies: [{ "content-type": "text/event-stream" }],
      bodies: [events],
    });

    const response = await codexFetch(RESPONSES_URL, responsesInit());

    expect(response.status).toBe(502);
    expect(await response.json()).toStrictEqual({
      error: { type: "error", message: "rate limited" },
    });
  });

  it("refuses to send ChatGPT credentials anywhere but the Codex backend", async () => {
    const { codexFetch, seen } = harness();

    await expect(
      codexFetch("https://api.openai.com/v1/responses", responsesInit()),
    ).rejects.toThrow("Codex backend");
    await expect(
      codexFetch("https://chatgpt.com/backend-api/other", responsesInit()),
    ).rejects.toThrow("Codex backend");
    expect(seen).toHaveLength(0);
  });

  it("authenticates every request as the Codex CLI", async () => {
    const { codexFetch, seen } = harness();

    await codexFetch(MODELS_URL, { method: "GET", headers: { accept: "application/json" } });

    const [request] = seen;

    expect(request?.url).toBe(MODELS_URL);
    expect(request?.headers.get("authorization")).toBe("Bearer oauth-access-1");
    expect(request?.headers.get("chatgpt-account-id")).toBe("acct-1");
    expect(request?.headers.get("openai-beta")).toBe("responses=experimental");
    expect(request?.headers.get("originator")).toBe("codex_cli_rs");
    expect(request?.headers.get("version")).toBe(CODEX_CLIENT_VERSION);
    expect(request?.headers.get("accept")).toBe("application/json");
  });

  it("pins cache affinity to the conversation through the session-id header", async () => {
    const { codexFetch, seen } = harness({ options: { sessionId: "chat-1" } });

    await codexFetch(RESPONSES_URL, responsesInit());
    await codexFetch(MODELS_URL, { method: "GET" });

    expect(seen[0]?.headers.get("session-id")).toBe("chat-1");
    expect(seen[1]?.headers.get("session-id")).toBe("chat-1");
  });

  it("replays the turn-state token on every later responses call of the turn", async () => {
    const { codexFetch, seen } = harness({
      replies: [{ "x-codex-turn-state": "turn-1" }, { "x-codex-turn-state": "turn-2" }],
    });

    await codexFetch(RESPONSES_URL, responsesInit());
    await codexFetch(RESPONSES_URL, responsesInit());
    await codexFetch(MODELS_URL, { method: "GET" });
    await codexFetch(RESPONSES_URL, responsesInit());

    expect(seen[0]?.headers.has("x-codex-turn-state")).toBe(false);
    expect(seen[1]?.headers.get("x-codex-turn-state")).toBe("turn-1");
    expect(seen[2]?.headers.has("x-codex-turn-state")).toBe(false);
    expect(seen[3]?.headers.get("x-codex-turn-state")).toBe("turn-1");
  });

  it("keeps infrastructure cookies with a lifetime and drops every other cookie", async () => {
    const { codexFetch, seen } = harness({
      replies: [
        [
          ["set-cookie", "__oailb=lb-1; Path=/; Max-Age=3600; Secure; HttpOnly"],
          ["set-cookie", "__cf_bm=bm-1; Path=/; Expires=Thu, 01 Jan 2099 00:00:00 GMT; Secure"],
          ["set-cookie", "_account=secret; Path=/; Max-Age=3600"],
          ["set-cookie", "__cflb=session-only; Path=/"],
        ],
        [["set-cookie", "__oailb=lb-2; Path=/; Max-Age=3600"]],
      ],
    });

    await codexFetch(MODELS_URL, { method: "GET" });
    await codexFetch(RESPONSES_URL, responsesInit());
    await codexFetch(RESPONSES_URL, responsesInit());

    expect(seen[0]?.headers.has("cookie")).toBe(false);
    expect(seen[1]?.headers.get("cookie")).toBe("__oailb=lb-1; __cf_bm=bm-1");
    expect(seen[2]?.headers.get("cookie")).toBe("__oailb=lb-2; __cf_bm=bm-1");
  });

  it("reads and writes the cookie jar it was given", async () => {
    const stored: StoredCookie[][] = [];
    const opened: string[] = [];
    const jar: CodexCookieJar = {
      read: Effect.succeed([
        { name: "__cflb", value: "lb-stored", expiresAt: Number.MAX_SAFE_INTEGER },
      ]),
      store: (cookies) => Effect.sync(() => void stored.push([...cookies])),
    };
    const { codexFetch, seen } = harness({
      cookies: (accountRowId) => {
        opened.push(accountRowId);

        return jar;
      },
      replies: [[["set-cookie", "__oailb=lb-1; Path=/; Max-Age=60"]]],
    });

    await codexFetch(RESPONSES_URL, responsesInit());
    await codexFetch(RESPONSES_URL, responsesInit());

    expect(seen[0]?.headers.get("cookie")).toBe("__cflb=lb-stored");
    expect(opened).toStrictEqual(["auth_1"]);
    expect(stored).toHaveLength(1);
    expect(stored[0]?.map(({ name, value }) => [name, value])).toStrictEqual([["__oailb", "lb-1"]]);
  });

  it("leaves an explicit cookie header alone and never shares affinity across instances", async () => {
    const first = harness({ replies: [[["set-cookie", "__oailb=lb-1; Path=/; Max-Age=60"]]] });
    const second = harness();

    await first.codexFetch(RESPONSES_URL, responsesInit());
    await first.codexFetch(RESPONSES_URL, {
      ...responsesInit(),
      headers: { "content-type": "application/json", cookie: "pinned=1" },
    });
    await second.codexFetch(RESPONSES_URL, responsesInit());

    expect(first.seen[1]?.headers.get("cookie")).toBe("pinned=1");
    expect(second.seen[0]?.headers.has("cookie")).toBe(false);
  });

  it("sends no session-id header without a session", async () => {
    const { codexFetch, seen } = harness();

    await codexFetch(RESPONSES_URL, responsesInit());

    expect(seen[0]?.headers.has("session-id")).toBe(false);
  });

  it("normalizes the responses body for the ChatGPT backend", async () => {
    const { codexFetch, seen } = harness({
      options: {
        instructions: "Be brief.",
        reasoningEffort: "max",
        reasoningSummary: "detailed",
        model: {
          provider: "OpenAICodex",
          id: "gpt-5.6-sol",
          displayName: "GPT-5.6-Sol",
          supportsVerbosity: false,
        },
      },
    });

    await codexFetch(
      RESPONSES_URL,
      responsesInit({
        input: [
          { type: "reasoning", id: "rs_1", encrypted_content: "ENC_1", summary: [] },
          { type: "message", id: "msg_1", role: "user", content: [] },
        ],
      }),
    );

    const body: unknown = await seen[0]?.json();

    expect(body).toStrictEqual({
      model: "gpt-5.6-sol",
      input: [
        { type: "reasoning", encrypted_content: "ENC_1", summary: [] },
        { type: "message", role: "user", content: [] },
      ],
      store: false,
      stream: true,
      instructions: "Be brief.",
      reasoning: { effort: "max", summary: "detailed" },
      include: ["reasoning.encrypted_content"],
    });
  });

  it("accepts a prebuilt Request the same way", async () => {
    const { codexFetch, seen } = harness();

    await codexFetch(new Request(RESPONSES_URL, responsesInit()));

    const body: unknown = await seen[0]?.json();

    expect(body).toMatchObject({ store: false, reasoning: { effort: "medium", summary: "auto" } });
  });

  it("leaves non-responses requests untouched apart from auth", async () => {
    const { codexFetch, seen } = harness();

    await codexFetch(MODELS_URL, { method: "GET" });

    expect(seen[0]?.method).toBe("GET");
    expect(await seen[0]?.text()).toBe("");
  });

  it("asks for an account on every request", async () => {
    const { codexFetch, sendWithAccount, seen } = harness({
      contexts: [CONTEXT, { ...CONTEXT, accessToken: "oauth-access-2" }],
    });

    await codexFetch(RESPONSES_URL, responsesInit());
    await codexFetch(RESPONSES_URL, responsesInit());

    expect(sendWithAccount).toHaveBeenCalledTimes(2);
    expect(seen[0]?.headers.get("authorization")).toBe("Bearer oauth-access-1");
    expect(seen[1]?.headers.get("authorization")).toBe("Bearer oauth-access-2");
  });

  it("lets only responses calls fail over and names their model", async () => {
    const { codexFetch, attempts } = harness();
    const controller = new AbortController();

    await codexFetch(RESPONSES_URL, { ...responsesInit(), signal: controller.signal });
    await codexFetch(MODELS_URL, { method: "GET" });
    controller.abort();

    expect(attempts[0]?.url).toBe(RESPONSES_URL);
    expect(attempts[0]?.failover).toBe(true);
    expect(attempts[0]?.modelId).toStrictEqual(Option.some("gpt-5.6-sol"));
    expect(attempts[0]?.signal.aborted).toBe(true);
    expect(attempts[1]?.url).toBe(MODELS_URL);
    expect(attempts[1]?.failover).toBe(false);
    expect(attempts[1]?.modelId).toStrictEqual(Option.none());
  });

  it("sends each account its own credentials, turn state, and cookies", async () => {
    const { codexFetch, seen } = harness({
      route: failingOver,
      statuses: [200, 429, 200, 200],
      replies: [
        [
          ["x-codex-turn-state", "turn-a"],
          ["set-cookie", "__oailb=lb-a; Path=/; Max-Age=3600"],
        ],
        JSON_REPLY,
        [
          ["x-codex-turn-state", "turn-b"],
          ["set-cookie", "__oailb=lb-b; Path=/; Max-Age=3600"],
        ],
      ],
    });

    await codexFetch(RESPONSES_URL, responsesInit());
    await codexFetch(RESPONSES_URL, responsesInit());
    await codexFetch(RESPONSES_URL, responsesInit());

    const [, limited, other, back] = seen;

    expect(limited?.headers.get("x-codex-turn-state")).toBe("turn-a");
    expect(limited?.headers.get("cookie")).toBe("__oailb=lb-a");
    expect(other?.headers.get("authorization")).toBe("Bearer oauth-access-b");
    expect(other?.headers.get("chatgpt-account-id")).toBe("acct-b");
    expect(other?.headers.has("x-codex-turn-state")).toBe(false);
    expect(other?.headers.has("cookie")).toBe(false);
    expect(back?.headers.get("authorization")).toBe("Bearer oauth-access-1");
    expect(back?.headers.get("x-codex-turn-state")).toBe("turn-a");
    expect(back?.headers.get("cookie")).toBe("__oailb=lb-a");
  });

  it("folds a non-streaming stream inside the attempt so a failed fold can fail over", async () => {
    const folded: Response[] = [];
    const completed = 'data: {"type":"response.completed","response":{"id":"resp_b"}}\n\n';
    const { codexFetch, seen } = harness({
      route: async ({ send }) => {
        const first = await send(CONTEXT);

        folded.push(first);

        return first.ok ? first : send(OTHER_ACCOUNT);
      },
      bodies: ['data: {"type":"error","code":"usage_limit_reached"}\n\n', completed],
    });

    const response = await codexFetch(RESPONSES_URL, responsesInit());

    expect(folded[0]?.status).toBe(502);
    expect(seen[1]?.headers.get("authorization")).toBe("Bearer oauth-access-b");
    expect(await response.json()).toStrictEqual({ id: "resp_b", output: [] });
  });

  it("keeps the upstream headers on a folded reply", async () => {
    const events = 'data: {"type":"response.completed","response":{"id":"resp_4"}}\n\n';
    const { codexFetch } = harness({
      replies: [
        {
          "content-type": "text/event-stream",
          "content-length": String(events.length),
          "x-codex-primary-used-percent": "12",
        },
      ],
      bodies: [events],
    });

    const response = await codexFetch(RESPONSES_URL, responsesInit());

    expect(response.headers.get("content-type")).toBe("application/json");
    expect(response.headers.has("content-length")).toBe(false);
    expect(response.headers.get("x-codex-primary-used-percent")).toBe("12");
  });
});
