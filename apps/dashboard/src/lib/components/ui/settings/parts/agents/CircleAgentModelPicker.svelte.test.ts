import type { ModelDetails } from "@reintersect/effect/schema";
import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import CircleAgentModelPicker from "./CircleAgentModelPicker.svelte";

const OPUS: ModelDetails = {
  provider: "AnthropicClaudeCode",
  id: "claude-opus-5-5",
  displayName: "Claude Opus 5.5",
  reasoningEfforts: ["low", "medium", "high"],
};

const renderPicker = (disabled: boolean) =>
  render(CircleAgentModelPicker, {
    props: {
      models: [OPUS],
      choice: { provider: OPUS.provider, modelId: OPUS.id, reasoningEffort: null },
      disabled,
      onChange: vi.fn(),
    },
  });

const modelTrigger = () =>
  screen.getByRole<HTMLButtonElement>("button", { name: new RegExp(OPUS.displayName) });

afterEach(cleanup);

describe("CircleAgentModelPicker", () => {
  it("locks the model menu while a save is pending", () => {
    renderPicker(true);

    expect(modelTrigger().disabled).toBe(true);
  });

  it("opens the model menu once nothing is saving", () => {
    renderPicker(false);

    expect(modelTrigger().disabled).toBe(false);
  });
});
