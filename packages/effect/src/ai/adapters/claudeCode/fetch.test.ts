import type { FetchFunction } from "@ai-sdk/provider-utils";
import type {
  ClaudeCodeAccount,
  ClaudeCodeRequestContext,
  ClaudeCodeSendOptions,
} from "#ai/adapters/claudeCode/types";
import { createAnthropic } from "@ai-sdk/anthropic";
import { generateText } from "ai";
import { Option } from "effect";
import { describe, expect, it, vi } from "vitest";
import { patchClaudeCodeCch } from "#ai/adapters/claudeCode/checksum";
import {
  ANTHROPIC_BASE_URL,
  CCH_PLACEHOLDER,
  CLAUDE_CODE_USER_AGENT,
} from "#ai/adapters/claudeCode/constants";
import { createClaudeCodeFetch } from "#ai/adapters/claudeCode/fetch";
import { claudeCodeProviderOptions } from "#ai/adapters/claudeCode/providerOptions";
import { honoursRequiredToolChoice } from "#ai/adapters/claudeCode/toolChoice";

const MESSAGES_URL = "https://api.anthropic.com/v1/messages";
const SESSION_ID = "11111111-2222-4333-8444-555555555555";
const DEVICE_ID = "f".repeat(64);
const ACCOUNT_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const CLAUDE_5_5_MODELS = ["claude-opus-5-5", "claude-sonnet-5-5"];
const ANTHROPIC_RESPONSE = `{"id":"msg_test","type":"message","role":"assistant","model":"claude-sonnet-4-6","content":[{"type":"text","text":"ok"}],"stop_reason":"end_turn","stop_sequence":null,"usage":{"input_tokens":1,"output_tokens":1}}`;

const ACCOUNT: ClaudeCodeAccount = {
  type: "AnthropicClaudeCode",
  id: "auth_1",
  accessToken: "oauth-access-1",
  refreshToken: "refresh-secret",
  expiresAt: new Date("2099-01-01T00:00:00.000Z"),
  accountId: ACCOUNT_ID,
  email: "someone@example.com",
  deviceId: DEVICE_ID,
};

const FIRST_CONTEXT: ClaudeCodeRequestContext = { account: ACCOUNT, sessionId: SESSION_ID };

const SECOND_CONTEXT: ClaudeCodeRequestContext = {
  account: {
    ...ACCOUNT,
    id: "auth_2",
    accessToken: "oauth-access-2",
    accountId: "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff",
    deviceId: "e".repeat(64),
  },
  sessionId: "66666666-7777-4888-8999-000000000000",
};

const messagesBody = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    model: "claude-sonnet-4-6",
    messages: [{ role: "user", content: "Reply with exactly: PROBE_OK" }],
    max_tokens: 64,
    ...overrides,
  });

interface HarnessOptions {
  attempts?: ReadonlyArray<ReadonlyArray<ClaudeCodeRequestContext>>;
  respond?: (request: Request) => Promise<Response>;
}

const harness = ({ attempts = [[FIRST_CONTEXT]], respond }: HarnessOptions = {}) => {
  const seen: Request[] = [];
  const sends: ClaudeCodeSendOptions[] = [];

  const transport = vi.fn((input: RequestInfo | URL): Promise<Response> => {
    if (!(input instanceof Request)) {
      return Promise.reject(new Error("the adapter must hand the transport a Request"));
    }

    seen.push(input);

    return respond
      ? respond(input)
      : Promise.resolve(
          new Response(ANTHROPIC_RESPONSE, { headers: { "content-type": "application/json" } }),
        );
  });
  const sendWithAccount = vi.fn((options: ClaudeCodeSendOptions) => {
    const [first, ...failovers] = attempts[Math.min(sends.length, attempts.length - 1)];

    sends.push(options);

    return failovers.reduce(
      (previous, context) => previous.then(() => options.send(context)),
      options.send(first),
    );
  });

  return {
    claudeFetch: createClaudeCodeFetch({ fetchImplementation: transport, sendWithAccount }),
    sendWithAccount,
    sends,
    seen,
    transport,
  };
};

const sentBody = async (request: Request) => JSON.parse(await request.text());

const claudeCodeAnthropic = (claudeFetch: ReturnType<typeof createClaudeCodeFetch>) =>
  createAnthropic({
    authToken: ACCOUNT.accessToken,
    baseURL: ANTHROPIC_BASE_URL,
    fetch: claudeFetch as FetchFunction,
  });

const abortEvent = (signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    signal.addEventListener("abort", () => resolve());
  });

describe("createClaudeCodeFetch", () => {
  it("lets RequestInit headers win over headers on a Request input", async () => {
    const { claudeFetch, seen } = harness();

    await claudeFetch(
      new Request(MESSAGES_URL, {
        method: "POST",
        headers: { "x-trace-id": "from-request" },
        body: messagesBody(),
      }),
      { headers: { "x-trace-id": "from-init" } },
    );

    expect(seen[0].headers.get("x-trace-id")).toBe("from-init");
  });

  it("preserves the provider url and method without inventing query parameters", async () => {
    const { claudeFetch, seen } = harness();

    await claudeFetch(MESSAGES_URL, { method: "POST", body: messagesBody() });

    expect(seen[0].url).toBe(MESSAGES_URL);
    expect(seen[0].method).toBe("POST");
  });

  it("refuses to send OAuth credentials to another origin", async () => {
    const { claudeFetch, sendWithAccount, transport } = harness();

    await expect(
      claudeFetch("https://evil.example.com/v1/messages", {
        method: "POST",
        body: messagesBody(),
      }),
    ).rejects.toThrow(/non-Anthropic origin/u);
    expect(sendWithAccount).not.toHaveBeenCalled();
    expect(transport).not.toHaveBeenCalled();
  });

  it("refreshes auth on other Anthropic endpoints without touching their body", async () => {
    const { claudeFetch, seen } = harness();

    await claudeFetch("https://api.anthropic.com/v1/files", {
      method: "POST",
      body: '{"untouched":true}',
    });
    await claudeFetch("https://api.anthropic.com/v1/models?limit=1000", { method: "GET" });

    expect(await seen[0].text()).toBe('{"untouched":true}');
    expect(seen[0].headers.get("authorization")).toBe("Bearer oauth-access-1");
    expect(seen[0].headers.get("user-agent")).toBe(CLAUDE_CODE_USER_AGENT);
    expect(seen[1].url).toBe("https://api.anthropic.com/v1/models?limit=1000");
    expect(seen[1].method).toBe("GET");
  });

  it("sends other Anthropic endpoints once, without failover or a model", async () => {
    const { claudeFetch, sends } = harness();

    await claudeFetch("https://api.anthropic.com/v1/models?limit=1000", { method: "GET" });

    expect(sends).toHaveLength(1);
    expect(sends[0].failover).toBe(false);
    expect(sends[0].modelId).toEqual(Option.none());
    expect(sends[0].url).toBe("https://api.anthropic.com/v1/models?limit=1000");
  });

  it("offers a Messages request for failover with its model", async () => {
    const { claudeFetch, sends } = harness();

    await claudeFetch(MESSAGES_URL, { method: "POST", body: messagesBody() });

    expect(sends).toHaveLength(1);
    expect(sends[0].failover).toBe(true);
    expect(sends[0].modelId).toEqual(Option.some("claude-sonnet-4-6"));
    expect(sends[0].url).toBe(MESSAGES_URL);
  });

  it("rebuilds the account identity for every attempt of one Messages request", async () => {
    const { claudeFetch, seen } = harness({ attempts: [[FIRST_CONTEXT, SECOND_CONTEXT]] });

    await claudeFetch(MESSAGES_URL, { method: "POST", body: messagesBody() });
    const [first, second] = await Promise.all(seen.map(sentBody));

    expect(seen).toHaveLength(2);
    expect(seen[0].headers.get("authorization")).toBe("Bearer oauth-access-1");
    expect(seen[1].headers.get("authorization")).toBe("Bearer oauth-access-2");
    expect(seen[0].headers.get("x-claude-code-session-id")).toBe(SESSION_ID);
    expect(seen[1].headers.get("x-claude-code-session-id")).toBe(SECOND_CONTEXT.sessionId);
    expect(JSON.parse(first.metadata.user_id)).toEqual({
      device_id: DEVICE_ID,
      account_uuid: ACCOUNT_ID,
      session_id: SESSION_ID,
    });
    expect(JSON.parse(second.metadata.user_id)).toEqual({
      device_id: SECOND_CONTEXT.account.deviceId,
      account_uuid: SECOND_CONTEXT.account.accountId,
      session_id: SECOND_CONTEXT.sessionId,
    });
    expect(first.system[0].text).not.toBe(second.system[0].text);
    expect(first.messages).toEqual(second.messages);
  });

  it("rejects with the transport's abort error", async () => {
    const { claudeFetch } = harness({
      respond: () => Promise.reject(new DOMException("The operation was aborted.", "AbortError")),
    });

    const rejection = await claudeFetch(MESSAGES_URL, {
      method: "POST",
      body: messagesBody(),
    }).catch((error: unknown) => error);

    expect(rejection).toBeInstanceOf(Error);
    expect(rejection).toHaveProperty("name", "AbortError");
  });

  it("checksums the body after the compatibility transform", async () => {
    const { claudeFetch, seen } = harness();

    await claudeFetch(MESSAGES_URL, { method: "POST", body: messagesBody() });
    const sent = await sentBody(seen[0]);

    expect(sent.system[0].text).toMatch(
      /^x-anthropic-billing-header: cc_version=2\.1\.284\.af4; cc_entrypoint=sdk-cli; cch=[0-9a-f]{5};$/u,
    );
    expect(sent.system[0].text).not.toContain("cch=00000");
    expect(sent.system[1].text).toBe(
      "You are a Claude agent, built on Anthropic's Claude Agent SDK.",
    );
  });

  it("uses one session for both the header and the body identity", async () => {
    const { claudeFetch, seen } = harness();

    await claudeFetch(MESSAGES_URL, { method: "POST", body: messagesBody() });
    const sent = await sentBody(seen[0]);

    expect(seen[0].headers.get("x-claude-code-session-id")).toBe(SESSION_ID);
    expect(JSON.parse(sent.metadata.user_id)).toEqual({
      device_id: DEVICE_ID,
      account_uuid: ACCOUNT_ID,
      session_id: SESSION_ID,
    });
  });

  it("asks for an account once per request and mints a fresh request id", async () => {
    const { claudeFetch, sendWithAccount, seen } = harness();

    await claudeFetch(MESSAGES_URL, { method: "POST", body: messagesBody() });
    await claudeFetch(MESSAGES_URL, { method: "POST", body: messagesBody() });

    expect(sendWithAccount).toHaveBeenCalledTimes(2);
    expect(seen[1].headers.get("x-claude-code-session-id")).toBe(SESSION_ID);
    expect(seen[0].headers.get("x-client-request-id")).not.toBe(
      seen[1].headers.get("x-client-request-id"),
    );
  });

  it("sends the token of the account each request was given", async () => {
    const { claudeFetch, seen } = harness({
      attempts: [
        [FIRST_CONTEXT],
        [{ account: { ...ACCOUNT, accessToken: "oauth-access-2" }, sessionId: SESSION_ID }],
      ],
    });

    await claudeFetch(MESSAGES_URL, { method: "POST", body: messagesBody() });
    await claudeFetch(MESSAGES_URL, { method: "POST", body: messagesBody() });

    expect(seen[0].headers.get("authorization")).toBe("Bearer oauth-access-1");
    expect(seen[1].headers.get("authorization")).toBe("Bearer oauth-access-2");
  });

  it("propagates caller cancellation into the final request", async () => {
    const controller = new AbortController();
    const { claudeFetch, seen } = harness();

    await claudeFetch(MESSAGES_URL, {
      method: "POST",
      body: messagesBody(),
      signal: controller.signal,
    });

    expect(seen[0].signal.aborted).toBe(false);

    const aborted = abortEvent(seen[0].signal);
    controller.abort();
    await aborted;

    expect(seen[0].signal.aborted).toBe(true);
  });

  it("keeps an already cancelled caller cancelled", async () => {
    const controller = new AbortController();
    controller.abort();

    const { claudeFetch, seen } = harness();

    await claudeFetch(MESSAGES_URL, {
      method: "POST",
      body: messagesBody(),
      signal: controller.signal,
    });

    expect(seen[0].signal.aborted).toBe(true);
  });

  it("rejects a Messages request without a JSON object body", async () => {
    const { claudeFetch, sendWithAccount, transport } = harness();

    await expect(claudeFetch(MESSAGES_URL, { method: "POST" })).rejects.toThrow(
      /no JSON object body/u,
    );
    expect(sendWithAccount).not.toHaveBeenCalled();
    expect(transport).not.toHaveBeenCalled();
  });

  it("returns a streaming response untouched", async () => {
    const { claudeFetch } = harness({
      respond: async () =>
        new Response("event: ping\n\n", {
          status: 200,
          headers: { "content-type": "text/event-stream", "request-id": "req_1" },
        }),
    });

    const response = await claudeFetch(MESSAGES_URL, {
      method: "POST",
      body: messagesBody({ stream: true }),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/event-stream");
    expect(response.headers.get("request-id")).toBe("req_1");
    expect(await response.text()).toBe("event: ping\n\n");
  });

  it("returns an error response untouched", async () => {
    const { claudeFetch } = harness({
      respond: async () =>
        new Response('{"type":"error","error":{"type":"rate_limit_error"}}', { status: 429 }),
    });

    const response = await claudeFetch(MESSAGES_URL, { method: "POST", body: messagesBody() });

    expect(response.status).toBe(429);
    expect(await response.text()).toBe('{"type":"error","error":{"type":"rate_limit_error"}}');
  });

  it("keeps the installed provider's serialization, betas, and version header", async () => {
    const { claudeFetch, seen } = harness();

    const anthropic = createAnthropic({
      authToken: ACCOUNT.accessToken,
      baseURL: ANTHROPIC_BASE_URL,
      fetch: claudeFetch as FetchFunction,
    });

    await generateText({
      model: anthropic("claude-sonnet-4-6"),
      prompt: "Reply with exactly: PROBE_OK",
      maxRetries: 0,
      providerOptions: {
        anthropic: { contextManagement: { edits: [{ type: "compact_20260112" }] } },
      },
    });

    const sent = await sentBody(seen[0]);
    const betas = seen[0].headers.get("anthropic-beta")?.split(",") ?? [];

    expect(sent.context_management).toEqual({ edits: [{ type: "compact_20260112" }] });
    expect(seen[0].headers.get("anthropic-version")).toBe("2023-06-01");
    expect(betas).toContain("compact-2026-01-12");
    expect(betas.slice(0, 2)).toEqual(["claude-code-20250219", "oauth-2025-04-20"]);
  });

  it("asks for summarized thinking when the provider chose adaptive thinking", async () => {
    const { claudeFetch, seen } = harness();

    await generateText({
      model: claudeCodeAnthropic(claudeFetch)("claude-opus-4-8"),
      prompt: "Reply with exactly: PROBE_OK",
      maxRetries: 0,
      reasoning: "high",
    });

    const sent = await sentBody(seen[0]);

    expect(sent.thinking).toEqual({ type: "adaptive", display: "summarized" });
    expect(sent.output_config.effort).toBe("high");
  });

  it("keeps budget thinking untouched on models without adaptive thinking", async () => {
    const { claudeFetch, seen } = harness();

    await generateText({
      model: claudeCodeAnthropic(claudeFetch)("claude-haiku-4-5"),
      prompt: "Reply with exactly: PROBE_OK",
      maxRetries: 0,
      reasoning: "high",
    });

    const sent = await sentBody(seen[0]);

    expect(sent.thinking.type).toBe("enabled");
    expect(sent.thinking).not.toHaveProperty("display");
  });

  it("does not invent thinking for a request that sent none", async () => {
    const { claudeFetch, seen } = harness();

    await claudeFetch(MESSAGES_URL, { method: "POST", body: messagesBody() });

    expect(await sentBody(seen[0])).not.toHaveProperty("thinking");
  });

  it("checksums the injected display", async () => {
    const { claudeFetch, seen } = harness();

    await generateText({
      model: claudeCodeAnthropic(claudeFetch)("claude-opus-4-8"),
      prompt: "Reply with exactly: PROBE_OK",
      maxRetries: 0,
      reasoning: "high",
    });

    const sent = await seen[0].text();
    const unpatched = sent.replace(/cch=[0-9a-f]{5};/u, `${CCH_PLACEHOLDER};`);

    expect(unpatched).not.toBe(sent);
    expect(patchClaudeCodeCch(unpatched)).toBe(sent);
  });

  it.each(
    CLAUDE_5_5_MODELS.flatMap((model) =>
      (["low", "medium", "high", "xhigh", "max"] as const).map((effort) => ({ model, effort })),
    ),
  )(
    "sends $model at $effort effort with adaptive thinking and its full output limit",
    async ({ model, effort }) => {
      const { claudeFetch, seen } = harness();

      await generateText({
        model: claudeCodeAnthropic(claudeFetch)(model),
        prompt: "Reply with exactly: PROBE_OK",
        maxRetries: 0,
        reasoning: effort === "max" ? undefined : effort,
        providerOptions: claudeCodeProviderOptions(effort),
      });

      const sent = await sentBody(seen[0]);

      expect(sent.model).toBe(model);
      expect(seen[0].headers.get("user-agent")).toBe("claude-cli/2.1.284 (external, sdk-cli)");
      expect(sent.system[0].text).toMatch(
        /^x-anthropic-billing-header: cc_version=2\.1\.284\.af4; cc_entrypoint=sdk-cli; cch=[0-9a-f]{5};$/u,
      );
      expect(sent.max_tokens).toBe(128_000);
      expect(sent.thinking).toEqual({ type: "adaptive", display: "summarized" });
      expect(sent.output_config.effort).toBe(effort);
    },
  );

  it.each(CLAUDE_5_5_MODELS)("minimizes %s thinking", async (model) => {
    const { claudeFetch, seen } = harness();

    await generateText({
      model: claudeCodeAnthropic(claudeFetch)(model),
      prompt: "Reply with exactly: PROBE_OK",
      maxRetries: 0,
      reasoning: "none",
    });

    const sent = await sentBody(seen[0]);

    expect(sent.thinking?.type).not.toBe("disabled");
    expect(sent.thinking?.budget_tokens).toBeUndefined();
    if (model === "claude-sonnet-5-5") {
      expect(sent.thinking).toEqual({ type: "between_tools" });
    } else {
      expect(sent.output_config.effort).toBe("low");
    }

    expect(claudeCodeProviderOptions()).toEqual({});
  });

  it.each(CLAUDE_5_5_MODELS)("serializes %s structured output", async (model) => {
    const { claudeFetch, seen } = harness();
    const schema = {
      type: "object" as const,
      properties: { complete: { type: "boolean" as const } },
      required: ["complete"],
      additionalProperties: false,
    };

    await claudeCodeAnthropic(claudeFetch)(model).doGenerate({
      prompt: [{ role: "user", content: [{ type: "text", text: "Declare the outcome." }] }],
      tools: [{ type: "function", name: "TaskComplete", inputSchema: schema }],
      toolChoice: { type: "required" },
      responseFormat: { type: "json", schema },
      reasoning: "low",
      providerOptions: { anthropic: { structuredOutputMode: "outputFormat" } },
    });

    const sent = await sentBody(seen[0]);

    expect(sent.tool_choice).toEqual({ type: "auto" });
    expect(sent.output_config.format).toEqual({ type: "json_schema", schema });
    expect(seen[0].headers.get("anthropic-beta")).toContain("structured-outputs-2025-11-13");
  });

  it.each([
    ...CLAUDE_5_5_MODELS.flatMap((model) =>
      (["low", "medium", "high", "xhigh", "max"] as const).map((effort) => ({ model, effort })),
    ),
    { model: "claude-sonnet-5", effort: "medium" as const },
    { model: "claude-sonnet-4-6", effort: "medium" as const },
  ])(
    "predicts the tool choice the adapter sends for $model at $effort effort",
    async ({ model, effort }) => {
      const { claudeFetch, seen } = harness();

      await claudeCodeAnthropic(claudeFetch)(model).doGenerate({
        prompt: [{ role: "user", content: [{ type: "text", text: "Declare the outcome." }] }],
        tools: [{ type: "function", name: "Reply", inputSchema: { type: "object" } }],
        toolChoice: { type: "required" },
        reasoning: effort === "max" ? undefined : effort,
        providerOptions: claudeCodeProviderOptions(effort),
      });

      const sent = await sentBody(seen[0]);
      const honoured = honoursRequiredToolChoice({
        modelProvider: "AnthropicClaudeCode",
        modelId: model,
      });

      expect(sent.tool_choice.type).toBe(honoured ? "any" : "auto");
    },
  );

  it("treats every Claude 5.5 model as unable to force a tool call, and Codex as able", () => {
    expect(
      CLAUDE_5_5_MODELS.map((modelId) =>
        honoursRequiredToolChoice({ modelProvider: "AnthropicClaudeCode", modelId }),
      ),
    ).toEqual([false, false]);
    expect(
      honoursRequiredToolChoice({ modelProvider: "OpenAICodex", modelId: "gpt-5.6-luna" }),
    ).toBe(true);
  });

  it.each(CLAUDE_5_5_MODELS)("streams %s reasoning and tools", async (model) => {
    const events = [
      {
        type: "message_start",
        message: {
          id: "msg_test",
          type: "message",
          role: "assistant",
          model,
          content: [],
          stop_reason: null,
          stop_sequence: null,
          usage: { input_tokens: 3, output_tokens: 0 },
        },
      },
      {
        type: "content_block_start",
        index: 0,
        content_block: { type: "thinking", thinking: "" },
      },
      {
        type: "content_block_delta",
        index: 0,
        delta: { type: "thinking_delta", thinking: "Check." },
      },
      {
        type: "content_block_delta",
        index: 0,
        delta: { type: "signature_delta", signature: "sig" },
      },
      { type: "content_block_stop", index: 0 },
      {
        type: "content_block_start",
        index: 1,
        content_block: { type: "tool_use", id: "call_test", name: "TaskComplete", input: {} },
      },
      {
        type: "content_block_delta",
        index: 1,
        delta: { type: "input_json_delta", partial_json: '{"complete":true}' },
      },
      { type: "content_block_stop", index: 1 },
      { type: "message_delta", delta: { stop_reason: "tool_use" }, usage: { output_tokens: 7 } },
      { type: "message_stop" },
    ];
    const sse = events
      .map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
      .join("");
    const { claudeFetch, seen } = harness({
      respond: async () => new Response(sse, { headers: { "content-type": "text/event-stream" } }),
    });

    const { stream } = await claudeCodeAnthropic(claudeFetch)(model).doStream({
      prompt: [{ role: "user", content: [{ type: "text", text: "Declare the outcome." }] }],
      reasoning: "low",
    });
    const chunks = await Array.fromAsync(stream);

    expect(chunks).toContainEqual(
      expect.objectContaining({ type: "reasoning-delta", delta: "Check." }),
    );
    expect(chunks).toContainEqual(
      expect.objectContaining({
        type: "tool-call",
        toolCallId: "call_test",
        toolName: "TaskComplete",
        input: '{"complete":true}',
      }),
    );
    expect(chunks).toContainEqual(
      expect.objectContaining({
        type: "finish",
        finishReason: { unified: "tool-calls", raw: "tool_use" },
        usage: expect.objectContaining({
          inputTokens: expect.objectContaining({ total: 3 }),
          outputTokens: expect.objectContaining({ total: 7 }),
        }),
      }),
    );
    expect(chunks.some((chunk) => chunk.type === "error")).toBe(false);
    expect((await sentBody(seen[0])).stream).toBe(true);
  });
});
