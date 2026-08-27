import { describe, expect, it } from "vitest";
import { getComposerAction } from "$lib/components/agents/composer/composerAction";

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

  it("stays a stop button while someone else's generation runs, even with a typed reply", () => {
    expect(
      getComposerAction({
        isGenerating: true,
        isStopping: false,
        hasPrompt: true,
        runningTriggeredByOther: true,
      }),
    ).toBe("stop");
  });

  it("keeps stop-then-send for the caller's own running generation", () => {
    expect(
      getComposerAction({
        isGenerating: true,
        isStopping: false,
        hasPrompt: true,
        runningTriggeredByOther: false,
      }),
    ).toBe("send");
  });

  it("never blocks sending when nothing is running in a shared conversation", () => {
    expect(
      getComposerAction({
        isGenerating: false,
        isStopping: false,
        hasPrompt: true,
        runningTriggeredByOther: false,
      }),
    ).toBe("send");
  });
});
