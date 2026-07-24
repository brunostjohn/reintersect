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
      circle_id: undefined,
      entrypoint: "app_shortcut",
      $set_once: { used_any_shortcut: expect.any(Date) },
    });
  });
});
