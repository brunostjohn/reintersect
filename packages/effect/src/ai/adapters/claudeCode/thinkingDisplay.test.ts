import { describe, expect, it } from "vitest";
import { applyThinkingDisplay } from "#ai/adapters/claudeCode/thinkingDisplay";

const probeBody = (thinking?: unknown) => ({
  model: "claude-opus-4-8",
  messages: [{ role: "user", content: "Reply with exactly: PROBE_OK" }],
  max_tokens: 64_000,
  output_config: { effort: "high" },
  ...(thinking === undefined ? {} : { thinking }),
});

describe("applyThinkingDisplay", () => {
  it("asks for a summarized display on adaptive thinking", () => {
    const body = probeBody({ type: "adaptive" });

    const { thinking, ...rest } = applyThinkingDisplay(body);

    expect(thinking).toEqual({ type: "adaptive", display: "summarized" });

    const { thinking: _original, ...expected } = body;

    expect(rest).toEqual(expected);
  });

  it("keeps an explicit display chosen by the caller", () => {
    const thinking = { type: "adaptive", display: "omitted" };

    expect(applyThinkingDisplay(probeBody(thinking)).thinking).toEqual(thinking);
  });

  it("leaves budget thinking untouched", () => {
    const thinking = { type: "enabled", budget_tokens: 4096 };

    expect(applyThinkingDisplay(probeBody(thinking)).thinking).toEqual(thinking);
  });

  it("leaves disabled thinking untouched", () => {
    expect(applyThinkingDisplay(probeBody({ type: "disabled" })).thinking).toEqual({
      type: "disabled",
    });
  });

  it("never invents thinking for a body that sent none", () => {
    const body = probeBody();

    expect(applyThinkingDisplay(body)).toBe(body);
  });

  it("ignores a thinking value that is not an object", () => {
    const body = probeBody("adaptive");

    expect(applyThinkingDisplay(body)).toBe(body);
  });

  it("is idempotent when applied to its own output", () => {
    const once = applyThinkingDisplay(probeBody({ type: "adaptive" }));

    expect(applyThinkingDisplay(once)).toEqual(once);
  });
});
