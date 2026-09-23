import type { CodexCookieJar, StoredCookie } from "#ai/adapters/codex/cookies";
import type { CodexRequestContext, CreateCodexOptions } from "#ai/adapters/codex/types";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { createCodexAffinity } from "#ai/adapters/codex/affinity";
import { CODEX_BASE_URL } from "#ai/adapters/codex/constants";
import { createCodexFetch } from "#ai/adapters/codex/fetch";
import { CODEX_CLIENT_VERSION } from "#services/userModelCredentials/adapters/codex/constants";

const RESPONSES_URL = `${CODEX_BASE_URL}/responses`;
const MODELS_URL = `${CODEX_BASE_URL}/models?client_version=${CODEX_CLIENT_VERSION}`;
const CONTEXT: CodexRequestContext = { accessToken: "oauth-access-1", accountId: "acct-1" };

const responsesInit = (body: Record<string, unknown> = {}): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json", authorization: "Bearer chatgpt-oauth" },
  body: JSON.stringify({ model: "gpt-5.6-sol", input: [], store: true, ...body }),
});

interface HarnessOptions {
  contexts?: ReadonlyArray<CodexRequestContext>;
  options?: CreateCodexOptions;
  replies?: ReadonlyArray<HeadersInit>;
  cookies?: CodexCookieJar;
}

const JSON_REPLY: HeadersInit = { "content-type": "application/json" };

const harness = ({ contexts = [CONTEXT], options, replies = [], cookies }: HarnessOptions = {}) => {
  const seen: Request[] = [];
  const resolveRequestContext = vi.fn(() =>
    Promise.resolve(contexts[Math.min(seen.length, contexts.length - 1)] ?? CONTEXT),
  );
  const transport = vi.fn((input: RequestInfo | URL): Promise<Response> => {
    if (!(input instanceof Request)) {
      return Promise.reject(new Error("the adapter must hand the transport a Request"));
    }

    seen.push(input);

    return Promise.resolve(new Response("{}", { headers: replies[seen.length - 1] ?? JSON_REPLY }));
  });

  return {
    codexFetch: createCodexFetch({
      fetchImplementation: transport,
      resolveRequestContext,
      options,
      affinity: createCodexAffinity({ cookies }),
    }),
    resolveRequestContext,
    seen,
  };
};

describe("createCodexFetch", () => {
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
    const jar: CodexCookieJar = {
      read: Effect.succeed([
        { name: "__cflb", value: "lb-stored", expiresAt: Number.MAX_SAFE_INTEGER },
      ]),
      store: (cookies) => Effect.sync(() => void stored.push([...cookies])),
    };
    const { codexFetch, seen } = harness({
      cookies: jar,
      replies: [[["set-cookie", "__oailb=lb-1; Path=/; Max-Age=60"]]],
    });

    await codexFetch(RESPONSES_URL, responsesInit());

    expect(seen[0]?.headers.get("cookie")).toBe("__cflb=lb-stored");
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

  it("resolves credentials for every request", async () => {
    const { codexFetch, resolveRequestContext, seen } = harness({
      contexts: [CONTEXT, { accessToken: "oauth-access-2", accountId: "acct-1" }],
    });

    await codexFetch(RESPONSES_URL, responsesInit());
    await codexFetch(RESPONSES_URL, responsesInit());

    expect(resolveRequestContext).toHaveBeenCalledTimes(2);
    expect(seen[0]?.headers.get("authorization")).toBe("Bearer oauth-access-1");
    expect(seen[1]?.headers.get("authorization")).toBe("Bearer oauth-access-2");
  });
});
