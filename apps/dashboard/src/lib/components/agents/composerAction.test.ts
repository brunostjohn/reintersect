import { describe, expect, it } from "vitest";
import { getComposerAction } from "$lib/components/agents/composerAction";

describe("getComposerAction", () => {
  it("offers to stop a generation the user is not replying to", () => {
    expect(getComposerAction({ isGenerating: true, isStopping: false, hasPrompt: false })).toBe(
      "stop",
    );
  });

  it("stays a plain send button once the user has typed a reply", () => {
    expect(getComposerAction({ isGenerating: true, isStopping: false, hasPrompt: true })).toBe(
      "send",
    );
  });

  it("reports the pending stop whatever else is true", () => {
    expect(getComposerAction({ isGenerating: true, isStopping: true, hasPrompt: false })).toBe(
      "stopping",
    );
    expect(getComposerAction({ isGenerating: true, isStopping: true, hasPrompt: true })).toBe(
      "stopping",
    );
  });

  it("sends when nothing is running", () => {
    expect(getComposerAction({ isGenerating: false, isStopping: false, hasPrompt: true })).toBe(
      "send",
    );
    expect(getComposerAction({ isGenerating: false, isStopping: false, hasPrompt: false })).toBe(
      "send",
    );
  });
});
