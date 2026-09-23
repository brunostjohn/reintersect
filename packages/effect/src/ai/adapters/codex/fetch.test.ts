import type { CodexRequestContext, CreateCodexOptions } from "#ai/adapters/codex/types";
import { describe, expect, it, vi } from "vitest";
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
}

const harness = ({ contexts = [CONTEXT], options }: HarnessOptions = {}) => {
  const seen: Request[] = [];
  const resolveRequestContext = vi.fn(() =>
    Promise.resolve(contexts[Math.min(seen.length, contexts.length - 1)] ?? CONTEXT),
  );
  const transport = vi.fn((input: RequestInfo | URL): Promise<Response> => {
    if (!(input instanceof Request)) {
      return Promise.reject(new Error("the adapter must hand the transport a Request"));
    }

    seen.push(input);

    return Promise.resolve(new Response("{}", { headers: { "content-type": "application/json" } }));
  });

  return {
    codexFetch: createCodexFetch({
      fetchImplementation: transport,
      resolveRequestContext,
      options,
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
