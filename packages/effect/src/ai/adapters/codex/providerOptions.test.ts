import type { LanguageModelV4Prompt } from "@ai-sdk/provider";
import type { FetchFunction, ProviderOptions } from "@ai-sdk/provider-utils";
import { createOpenAI } from "@ai-sdk/openai";
import { describe, expect, it } from "vitest";
import { normalizeResponsesBody } from "#ai/adapters/codex/normalizeBody";
import { codexProviderOptions } from "#ai/adapters/codex/providerOptions";

const REPLAYED_TEXT = "You are right, the ask was the ugly facts.";
const REPLAYED_REASONING = "ENCRYPTED_REASONING_2";

const HISTORY: LanguageModelV4Prompt = [
  { role: "user", content: [{ type: "text", text: "remind me what i promised fabia" }] },
  {
    role: "assistant",
    content: [
      {
        type: "reasoning",
        text: "searching",
        providerOptions: {
          openai: { itemId: "rs_1", reasoningEncryptedContent: "ENCRYPTED_REASONING_1" },
        },
      },
      {
        type: "tool-call",
        toolCallId: "call_1",
        toolName: "SearchReintersect",
        input: JSON.stringify({ query: "fabia" }),
        providerOptions: { openai: { itemId: "fc_1" } },
      },
    ],
  },
  {
    role: "tool",
    content: [
      {
        type: "tool-result",
        toolCallId: "call_1",
        toolName: "SearchReintersect",
        output: { type: "json", value: { results: [] } },
      },
    ],
  },
  {
    role: "assistant",
    content: [
      {
        type: "reasoning",
        text: "refining the apology",
        providerOptions: {
          openai: { itemId: "rs_2", reasoningEncryptedContent: REPLAYED_REASONING },
        },
      },
      { type: "text", text: REPLAYED_TEXT, providerOptions: { openai: { itemId: "msg_2" } } },
    ],
  },
  { role: "user", content: [{ type: "text", text: "help me draft this?" }] },
];

interface ResponsesInputItem {
  readonly type?: string;
  readonly role?: string;
  readonly id?: string;
  readonly encrypted_content?: string;
  readonly content?: ReadonlyArray<{ readonly type: string; readonly text?: string }>;
}

interface CapturedBody {
  readonly input: ReadonlyArray<ResponsesInputItem>;
  readonly store?: boolean;
  readonly prompt_cache_key?: string;
  readonly [key: string]: unknown;
}

const captureRequest = async (providerOptions: ProviderOptions) => {
  const bodies: CapturedBody[] = [];
  const provider = createOpenAI({
    apiKey: "chatgpt-oauth",
    baseURL: "https://chatgpt.invalid/backend-api/codex",
    fetch: ((_input: RequestInfo | URL, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)) as CapturedBody);

      return Promise.resolve(
        new Response(JSON.stringify({ error: { message: "captured" } }), {
          status: 400,
          headers: { "content-type": "application/json" },
        }),
      );
    }) as FetchFunction,
  });

  await Promise.resolve(
    provider.responses("gpt-5.6-sol").doGenerate({ prompt: HISTORY, providerOptions }),
  ).catch(() => undefined);

  const [captured] = bodies;

  if (captured === undefined) throw new Error("the provider never sent a request");

  return captured;
};

const assistantTexts = (input: ReadonlyArray<ResponsesInputItem>) =>
  input
    .filter((item) => item.role === "assistant")
    .flatMap((item) => item.content ?? [])
    .map((part) => part.text);

const reasoningItems = (input: ReadonlyArray<ResponsesInputItem>) =>
  input.filter((item) => item.type === "reasoning");

describe("codexProviderOptions", () => {
  it("keeps the conversation as the prompt cache key and turns storage off", () => {
    expect(codexProviderOptions("chat-1")).toStrictEqual({
      openai: { promptCacheKey: "chat-1", store: false },
    });
  });

  it("makes the SDK send earlier assistant text and reasoning inline", async () => {
    const body = await captureRequest(codexProviderOptions("chat-1"));

    expect(body.store).toBe(false);
    expect(body.prompt_cache_key).toBe("chat-1");
    expect(body.input.some((item) => item.type === "item_reference")).toBe(false);
    expect(assistantTexts(body.input)).toStrictEqual([REPLAYED_TEXT]);
    expect(reasoningItems(body.input).map((item) => item.encrypted_content)).toStrictEqual([
      "ENCRYPTED_REASONING_1",
      REPLAYED_REASONING,
    ]);
  });

  it("survives the Codex body normaliser with the history intact", async () => {
    const body = normalizeResponsesBody(await captureRequest(codexProviderOptions("chat-1")), {});
    const input = body.input as ReadonlyArray<ResponsesInputItem>;

    expect(assistantTexts(input)).toStrictEqual([REPLAYED_TEXT]);
    expect(reasoningItems(input).map((item) => item.encrypted_content)).toStrictEqual([
      "ENCRYPTED_REASONING_1",
      REPLAYED_REASONING,
    ]);
    expect(input.every((item) => item.id === undefined)).toBe(true);
  });

  it("documents why storage must be off: the SDK otherwise replaces history with references", async () => {
    const body = await captureRequest({ openai: { promptCacheKey: "chat-1" } });

    expect(
      body.input.filter((item) => item.type === "item_reference").map((item) => item.id),
    ).toStrictEqual(["rs_1", "rs_2", "msg_2"]);
    expect(assistantTexts(body.input)).toStrictEqual([]);
    expect(() => normalizeResponsesBody(body, {})).toThrow("item references");
  });
});
