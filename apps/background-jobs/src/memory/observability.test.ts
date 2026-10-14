import { describe, expect, it } from "@effect/vitest";
import { memoryGenerationObservability } from "#memory/observability";

describe("memoryGenerationObservability", () => {
  it("tags a chat extraction with its source kind and trigger for spend by source", () => {
    const observability = memoryGenerationObservability({
      stage: "extraction",
      call: "initial",
      promptVersion: "test-prompt",
      reasoningEffort: "medium",
      mode: "work",
      sourceKind: "circle_conversation",
      trigger: "smalltalk",
    });

    expect(observability.properties).toMatchObject({
      feature: "agent-memory",
      memory_stage: "extraction",
      memory_source_kind: "circle_conversation",
      memory_trigger: "smalltalk",
      reasoning_effort: "medium",
    });
  });

  it("leaves the trigger out when the caller has none", () => {
    const observability = memoryGenerationObservability({
      stage: "profile",
      call: "initial",
      promptVersion: "test-prompt",
      reasoningEffort: "low",
    });

    expect(observability.properties?.memory_trigger).toBeUndefined();
  });
});
