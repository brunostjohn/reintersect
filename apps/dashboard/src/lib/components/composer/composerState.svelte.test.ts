import { beforeEach, describe, expect, it, vi } from "vitest";
import { composerState } from "$lib/components/composer/composerState.svelte";

const mocks = vi.hoisted(() => ({
  capture: vi.fn(),
}));

vi.mock("$lib/analytics", () => ({
  analytics: { capture: mocks.capture },
}));

describe("composerState", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    composerState.open = false;
  });

  it("records where the composer opened and for which circle", () => {
    composerState.openFrom({ circleId: "circle-launch", entrypoint: "circle_post_box" });

    expect(composerState.open).toBe(true);
    expect(composerState.takePendingCircleId()).toBe("circle-launch");
    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("composer_opened", {
      target_circle_id: "circle-launch",
      entrypoint: "circle_post_box",
    });
  });

  it("opens a saved draft directly from the closed state", () => {
    composerState.openSavedDraft("draft-1");

    expect(composerState.open).toBe(true);
    expect(composerState.source).toEqual({ type: "draft", draftId: "draft-1" });
    expect(composerState.takePendingSavedDraftId()).toBeNull();

    composerState.open = false;
    composerState.finishWorkingSession();
    expect(composerState.source).toEqual({ type: "working" });
  });

  it("queues a saved draft open while a session is active", () => {
    composerState.openFrom({ entrypoint: "circle_post_box" });
    expect(composerState.source).toEqual({ type: "working" });

    composerState.openSavedDraft("draft-2");

    expect(composerState.open).toBe(false);
    expect(composerState.source).toEqual({ type: "working" });
    expect(composerState.takePendingSavedDraftId()).toBe("draft-2");
    expect(composerState.takePendingSavedDraftId()).toBeNull();
  });

  it("hands a content seed to the next working session once", () => {
    const content = { type: "doc", content: [{ type: "paragraph" }] };

    composerState.openFrom({ entrypoint: "agent_block", circleId: "circle-1", content });

    expect(composerState.takePendingCircleId()).toBe("circle-1");
    expect(composerState.takePendingContent()).toEqual(content);
    expect(composerState.takePendingContent()).toBeNull();
  });
});
