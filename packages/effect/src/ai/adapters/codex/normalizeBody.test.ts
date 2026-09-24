import type { ModelDetails } from "#schema/modelDetails";
import { describe, expect, it } from "vitest";
import { DEFAULT_CODEX_INSTRUCTIONS } from "#ai/adapters/codex/constants";
import { normalizeResponsesBody } from "#ai/adapters/codex/normalizeBody";

const MODEL: ModelDetails = {
  provider: "OpenAICodex",
  id: "gpt-5.6-sol",
  displayName: "GPT-5.6-Sol",
};

const sdkBody = (overrides: Record<string, unknown> = {}) => ({
  model: "gpt-5.6-sol",
  input: [{ type: "message", role: "user", content: [{ type: "input_text", text: "hi" }] }],
  store: true,
  ...overrides,
});

describe("normalizeResponsesBody", () => {
  it("forces the stateless defaults the ChatGPT backend needs", () => {
    const body = normalizeResponsesBody(sdkBody({ max_output_tokens: 64 }), {});

    expect(body).toMatchObject({
      store: false,
      stream: true,
      instructions: DEFAULT_CODEX_INSTRUCTIONS,
      include: ["reasoning.encrypted_content"],
      reasoning: { effort: "medium", summary: "auto" },
      text: { verbosity: "medium" },
    });
    expect(body).not.toHaveProperty("max_output_tokens");
  });

  it("lets the SDK reasoning object win over the adapter defaults", () => {
    const body = normalizeResponsesBody(
      sdkBody({ reasoning: { effort: "high", summary: "detailed" } }),
      { reasoningEffort: "max", reasoningSummary: "auto" },
    );

    expect(body.reasoning).toStrictEqual({ effort: "high", summary: "detailed" });
  });

  it("applies the adapter effort when the SDK sent no reasoning", () => {
    const body = normalizeResponsesBody(sdkBody(), {
      reasoningEffort: "max",
      reasoningSummary: "detailed",
    });

    expect(body.reasoning).toStrictEqual({ effort: "max", summary: "detailed" });
  });

  it("omits reasoning.summary for models that reject the parameter", () => {
    const body = normalizeResponsesBody(
      sdkBody({ reasoning: { effort: "high", summary: "detailed" } }),
      { model: { ...MODEL, supportsReasoningSummary: false } },
    );

    expect(body.reasoning).toStrictEqual({ effort: "high" });
  });

  it("omits text.verbosity for models without verbosity support", () => {
    const withoutText = normalizeResponsesBody(sdkBody(), {
      model: { ...MODEL, supportsVerbosity: false },
    });
    const withFormat = normalizeResponsesBody(sdkBody({ text: { format: { type: "text" } } }), {
      model: { ...MODEL, supportsVerbosity: false },
    });

    expect(withoutText).not.toHaveProperty("text");
    expect(withFormat.text).toStrictEqual({ format: { type: "text" } });
  });

  it("omits server ids from input items and keeps their content", () => {
    const body = normalizeResponsesBody(
      sdkBody({
        input: [
          { type: "reasoning", id: "rs_1", encrypted_content: "ENC_1", summary: [] },
          { role: "assistant", id: "msg_1", content: [{ type: "output_text", text: "hi" }] },
          { type: "message", id: "msg_2", role: "user", content: [] },
        ],
      }),
      {},
    );

    expect(body.input).toStrictEqual([
      { type: "reasoning", encrypted_content: "ENC_1", summary: [] },
      { role: "assistant", content: [{ type: "output_text", text: "hi" }] },
      { type: "message", role: "user", content: [] },
    ]);
  });

  it("rejects item references instead of silently dropping history", () => {
    expect(() =>
      normalizeResponsesBody(
        sdkBody({
          input: [
            { type: "item_reference", id: "rs_1" },
            { type: "message", id: "msg_1", role: "user", content: [] },
          ],
        }),
        {},
      ),
    ).toThrow("item references");
  });

  it("keeps caller instructions, include entries, and service tier", () => {
    const body = normalizeResponsesBody(
      sdkBody({
        instructions: "Be brief.",
        include: ["reasoning.encrypted_content", "message.output_text.logprobs"],
        service_tier: "priority",
      }),
      { instructions: "Ignored", serviceTier: "fast" },
    );

    expect(body.instructions).toBe("Be brief.");
    expect(body.include).toStrictEqual([
      "reasoning.encrypted_content",
      "message.output_text.logprobs",
    ]);
    expect(body.service_tier).toBe("priority");
  });

  it("falls back to the adapter service tier when the SDK sent none", () => {
    const body = normalizeResponsesBody(sdkBody(), { serviceTier: "fast" });

    expect(body.service_tier).toBe("fast");
  });
});
