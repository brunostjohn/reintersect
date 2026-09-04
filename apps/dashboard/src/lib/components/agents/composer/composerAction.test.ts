import { describe, expect, it } from "vitest";
import { getComposerAction } from "$lib/components/agents/composer/composerAction";

const idle = {
  isGenerating: false,
  isStopping: false,
  isCompacting: false,
  hasPrompt: false,
  hasAttachments: false,
};

describe("getComposerAction", () => {
  it("offers to stop a generation when nothing is typed or attached", () => {
    expect(getComposerAction({ ...idle, isGenerating: true })).toBe("stop");
  });

  it("queues once the user has typed while a generation runs", () => {
    expect(getComposerAction({ ...idle, isGenerating: true, hasPrompt: true })).toBe("queue");
  });

  it("queues an attachment-only composer while a generation runs", () => {
    expect(getComposerAction({ ...idle, isGenerating: true, hasAttachments: true })).toBe("queue");
  });

  it("reports the pending stop whatever else is true", () => {
    expect(getComposerAction({ ...idle, isGenerating: true, isStopping: true })).toBe("stopping");
    expect(
      getComposerAction({ ...idle, isGenerating: true, isStopping: true, hasPrompt: true }),
    ).toBe("stopping");
    expect(
      getComposerAction({ ...idle, isGenerating: true, isStopping: true, hasAttachments: true }),
    ).toBe("stopping");
  });

  it("queues a typed prompt while the context is compacting and never offers a stop", () => {
    expect(getComposerAction({ ...idle, isCompacting: true, hasPrompt: true })).toBe("queue");
    expect(getComposerAction({ ...idle, isCompacting: true })).toBe("send");
  });

  it("queues an attachment-only composer while the context is compacting", () => {
    expect(getComposerAction({ ...idle, isCompacting: true, hasAttachments: true })).toBe("queue");
  });

  it("sends when nothing is running", () => {
    expect(getComposerAction({ ...idle, hasPrompt: true })).toBe("send");
    expect(getComposerAction({ ...idle, hasAttachments: true })).toBe("send");
    expect(getComposerAction(idle)).toBe("send");
  });
});
