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

  it("records app launches as composer shortcut usage", () => {
    composerState.openFrom({ entrypoint: "app_shortcut" });

    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("composer_opened", {
      target_circle_id: undefined,
      entrypoint: "app_shortcut",
      $set_once: { used_any_shortcut: expect.any(Date) },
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
    composerState.openFrom({ entrypoint: "sidebar" });
    expect(composerState.source).toEqual({ type: "working" });

    composerState.openSavedDraft("draft-2");

    expect(composerState.open).toBe(false);
    expect(composerState.source).toEqual({ type: "working" });
    expect(composerState.takePendingSavedDraftId()).toBe("draft-2");
    expect(composerState.takePendingSavedDraftId()).toBeNull();
  });
});
