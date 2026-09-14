import type { ModelMessage } from "ai";
import { describe, expect, it } from "@effect/vitest";
import { jsonSchema } from "ai";
import { definitionOnly, withTrailingCacheBreakpoint } from "#ai/cacheBreakpoints";

const EPHEMERAL = { type: "ephemeral" };

const anthropicCacheControl = (message: ModelMessage) =>
  message.providerOptions?.anthropic?.cacheControl;

const inputSchema = jsonSchema<{ value: string }>({
  type: "object",
  properties: { value: { type: "string" } },
  required: ["value"],
});

describe("withTrailingCacheBreakpoint", () => {
  it("returns an empty array for empty input", () => {
    expect(withTrailingCacheBreakpoint([])).toEqual([]);
  });

  it("leaves exactly one breakpoint and puts it on the last message", () => {
    const result = withTrailingCacheBreakpoint([
      { role: "user", content: "first" },
      { role: "assistant", content: "second" },
      { role: "user", content: "third" },
    ]);

    expect(result.map(anthropicCacheControl)).toEqual([undefined, undefined, EPHEMERAL]);
  });

  it("removes a breakpoint left on an earlier message", () => {
    const result = withTrailingCacheBreakpoint([
      {
        role: "user",
        content: "first",
        providerOptions: { anthropic: { cacheControl: EPHEMERAL } },
      },
      {
        role: "assistant",
        content: "second",
        providerOptions: { anthropic: { cacheControl: EPHEMERAL } },
      },
      { role: "user", content: "third" },
    ]);

    expect(result.map(anthropicCacheControl)).toEqual([undefined, undefined, EPHEMERAL]);
    expect(result.map((message) => message.providerOptions?.anthropic)).toEqual([
      undefined,
      undefined,
      { cacheControl: EPHEMERAL },
    ]);
  });

  it("keeps other provider namespaces and other Anthropic options", () => {
    const result = withTrailingCacheBreakpoint([
      {
        role: "user",
        content: "first",
        providerOptions: {
          openai: { promptCacheKey: "conversation" },
          anthropic: { cacheControl: EPHEMERAL },
        },
      },
      {
        role: "assistant",
        content: "second",
        providerOptions: { openai: { promptCacheKey: "conversation" }, anthropic: { ttl: "1h" } },
      },
    ]);

    expect(result.map((message) => message.providerOptions)).toEqual([
      { openai: { promptCacheKey: "conversation" } },
      {
        openai: { promptCacheKey: "conversation" },
        anthropic: { ttl: "1h", cacheControl: EPHEMERAL },
      },
    ]);
  });

  it("does not mutate the input messages", () => {
    const messages: ModelMessage[] = [
      {
        role: "user",
        content: "first",
        providerOptions: { anthropic: { cacheControl: EPHEMERAL } },
      },
      { role: "user", content: "second" },
    ];
    const before = structuredClone(messages);

    withTrailingCacheBreakpoint(messages);

    expect(messages).toEqual(before);
  });
});

describe("definitionOnly", () => {
  it("drops execute, keeps the definition, and preserves key order", () => {
    const toModelOutput = () => ({ type: "text" as const, value: "beta output" });
    const tools = {
      Beta: {
        description: "beta",
        inputSchema,
        providerOptions: { anthropic: { cacheControl: EPHEMERAL } },
        toModelOutput,
        execute: () => Promise.resolve("beta output"),
      },
      Alpha: { description: "alpha", inputSchema },
    };

    const result = definitionOnly(tools);

    expect(Object.keys(result)).toEqual(["Beta", "Alpha"]);
    expect("execute" in result.Beta).toBe(false);
    expect(result.Beta).toEqual({
      description: "beta",
      inputSchema,
      providerOptions: { anthropic: { cacheControl: EPHEMERAL } },
      toModelOutput,
    });
    expect(result.Alpha).toEqual({ description: "alpha", inputSchema });
    expect(tools.Beta.execute).toBeTypeOf("function");
  });
});
