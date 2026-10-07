import { describe, expect, it } from "vitest";
import { foldAssistantTranscript } from "./fold.ts";
import { isMainAgentMessagePart, mainAgentMessagePart } from "./mainAgentMessage.ts";

describe("main agent messages", () => {
  it("marks a plain text part as written by the main agent", () => {
    expect(mainAgentMessagePart("Count the files.")).toStrictEqual({
      type: "text",
      text: "Count the files.",
      state: "done",
      providerMetadata: { reintersect: { author: "mainAgent" } },
    });
  });

  it("tells the main agent's message apart from the subagent's own text", () => {
    expect(isMainAgentMessagePart(mainAgentMessagePart("Count the files."))).toBe(true);
    expect(isMainAgentMessagePart({ type: "text", text: "There are 3.", state: "done" })).toBe(
      false,
    );
    expect(
      isMainAgentMessagePart({
        type: "text",
        text: "There are 3.",
        providerMetadata: { anthropic: { cacheControl: "ephemeral" } },
      }),
    ).toBe(false);
  });

  it("folds into its own text segment that keeps the marker for the dashboard", () => {
    const fold = foldAssistantTranscript([
      mainAgentMessagePart("Count the files."),
      { type: "step-start" },
      { type: "text", text: "There are 3.", state: "done" },
    ]);

    expect(fold.segments.map((segment) => segment.kind)).toStrictEqual(["text", "chain", "text"]);
    expect(fold.segments[0]).toMatchObject({ part: mainAgentMessagePart("Count the files.") });
  });
});
