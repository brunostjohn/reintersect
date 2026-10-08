/// <reference types="jest" />

import type { ModelDetails } from "@reintersect/effect/schema";
import { buildGenerationArgs, promptContent } from "./generation";

const model = {
  id: "claude-opus-5-5",
  provider: "AnthropicClaudeCode",
  displayName: "Claude Opus 5.5",
  reasoningEfforts: ["low", "high"],
} as ModelDetails;

describe("buildGenerationArgs", () => {
  it("sends the chosen agent kind when a new conversation starts", () => {
    const args = buildGenerationArgs({
      conversationId: "conversation-a",
      conversationType: "claudeCode",
      text: " Fix the build ",
      model,
    });

    expect(args).toMatchObject({
      conversationId: "conversation-a",
      conversationType: "claudeCode",
      modelProvider: "AnthropicClaudeCode",
      modelId: "claude-opus-5-5",
      reasoningEffort: "low",
    });
    expect(args.userMessage.content.content[0]?.content).toEqual([
      { type: "text", text: "Fix the build" },
    ]);
  });

  it("leaves the kind to the conversation for follow-up turns", () => {
    expect(
      buildGenerationArgs({ conversationId: "conversation-a", text: "Next", model }),
    ).not.toHaveProperty("conversationType");
  });

  it("carries the workspace auto-share choice with a fresh share id", () => {
    const shared = buildGenerationArgs({
      conversationId: "a",
      text: "Hi",
      model,
      autoShare: "share",
    });
    const kept = buildGenerationArgs({
      conversationId: "a",
      text: "Hi",
      model,
      autoShare: "keepPrivate",
    });

    expect(shared.autoShare).toEqual({ _tag: "share", shareId: expect.any(String) });
    expect(kept.autoShare).toEqual({ _tag: "keepPrivate" });
    expect(buildGenerationArgs({ conversationId: "a", text: "Hi", model })).not.toHaveProperty(
      "autoShare",
    );
  });
});

describe("promptContent", () => {
  const review = { type: "paragraph", content: [{ type: "text", text: "Review comment:" }] };

  it("appends review blocks after the typed text", () => {
    expect(promptContent("Fix it", [review]).content).toEqual([
      { type: "paragraph", content: [{ type: "text", text: "Fix it" }] },
      review,
    ]);
  });

  it("sends only the review blocks when nothing was typed", () => {
    expect(promptContent("", [review]).content).toEqual([review]);
    expect(promptContent("").content).toEqual([{ type: "paragraph", content: [] }]);
  });
});
