import { beforeEach, describe, expect, it, vi } from "vitest";
import { paletteState } from "$lib/components/palette/paletteState.svelte";

const mocks = vi.hoisted(() => ({
  capture: vi.fn(),
  loadQuestionGate: vi.fn(() => Promise.resolve()),
}));

vi.mock("$lib/analytics", () => ({
  analytics: { capture: mocks.capture },
}));
vi.mock("$lib/search/questionGate.svelte", () => ({
  loadQuestionGate: mocks.loadQuestionGate,
}));

describe("paletteState", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    paletteState.close();
    paletteState.setCategory("everything");
  });

  it("opens with a fresh query and records the entrypoint and category", () => {
    paletteState.query = "stale";
    paletteState.openFrom({ entrypoint: "keyboard_shortcut", category: "agentChats" });

    expect(paletteState.open).toBe(true);
    expect(paletteState.query).toBe("");
    expect(paletteState.category).toBe("agentChats");
    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("search_palette_opened", {
      entrypoint: "keyboard_shortcut",
      palette_category: "agent_chats",
    });
  });

  it("records a palette opened on calls under the calls filter", () => {
    paletteState.openFrom({ entrypoint: "app_shortcut", category: "calls" });

    expect(paletteState.category).toBe("calls");
    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("search_palette_opened", {
      entrypoint: "app_shortcut",
      palette_category: "calls",
    });
  });

  it("ignores a second open while the palette is already open", () => {
    paletteState.openFrom({ entrypoint: "sidebar" });
    paletteState.query = "roadmap";
    paletteState.openFrom({ entrypoint: "app_shortcut", category: "people" });

    expect(paletteState.query).toBe("roadmap");
    expect(paletteState.category).toBe("everything");
    expect(mocks.capture).toHaveBeenCalledOnce();
  });

  it("ignores a second open while already open", () => {
    paletteState.openFrom({ entrypoint: "keyboard_shortcut" });
    paletteState.openFrom({ entrypoint: "keyboard_shortcut" });

    expect(paletteState.open).toBe(true);
    expect(mocks.capture).toHaveBeenCalledOnce();

    paletteState.close();

    expect(paletteState.open).toBe(false);
  });

  it("remembers that it has been opened after closing", () => {
    paletteState.openFrom({ entrypoint: "sidebar" });
    paletteState.close();

    expect(paletteState.open).toBe(false);
    expect(paletteState.everOpened).toBe(true);
  });

  it("starts the question grammar load whenever it opens", () => {
    paletteState.openFrom({ entrypoint: "sidebar" });

    expect(mocks.loadQuestionGate).toHaveBeenCalledOnce();

    paletteState.close();

    expect(mocks.loadQuestionGate).toHaveBeenCalledOnce();

    paletteState.open = true;

    expect(mocks.loadQuestionGate).toHaveBeenCalledTimes(2);
  });

  it("switches category without reopening", () => {
    paletteState.openFrom({ entrypoint: "sidebar" });
    paletteState.setCategory("decisions");

    expect(paletteState.category).toBe("decisions");
    expect(mocks.capture).toHaveBeenCalledOnce();
  });
});
