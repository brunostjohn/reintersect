// @vitest-environment jsdom

import type { PlaceholderOption } from "./types";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import TiptapPlaceholder from "./TiptapPlaceholder.test.svelte";

vi.mock("@reintersect/ui", async () => {
  const { referenceUiStub } = await import(
    "#svelte/nodes/externalReference/__test__/referenceUiStub.ts"
  );

  return {
    ...(await referenceUiStub(() => false)),
    IsPhone: class MockIsPhone {
      current = false;
    },
    KeyboardInset: class MockKeyboardInset {
      scrollPadding = 0;
    },
    VIEWPORT_FRAME_TRANSITION_MS: 250,
  };
});
vi.mock("@reintersect/ui/video-player", () => ({
  findActiveCue: vi.fn(),
  loadMediaElements: vi.fn(async () => undefined),
  probeVideoFile: vi.fn(),
  VideoController: class MockVideoController {},
  VideoPauseOverlay: vi.fn(),
  VideoReactionMarkers: vi.fn(),
  VideoSurface: vi.fn(),
  VideoTranscriptPanel: vi.fn(),
}));

const mounted: Array<ReturnType<typeof mount>> = [];

const mountHarness = (placeholder: PlaceholderOption) => {
  const component = mount(TiptapPlaceholder, { props: { placeholder }, target: document.body });
  mounted.push(component);
  flushSync();
  return component;
};

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

describe("reactive placeholder", () => {
  it("renders the current value of a function placeholder", () => {
    const component = mountHarness(() => "Reply to the thread");

    expect(component.placeholderText()).toBe("Reply to the thread");
  });

  it("redraws a changed function placeholder on refreshDecorations", () => {
    const source = { text: "First hint" };
    const component = mountHarness(() => source.text);

    source.text = "Second hint";
    expect(component.placeholderText()).toBe("First hint");

    component.controller().refreshDecorations();
    expect(component.placeholderText()).toBe("Second hint");
  });

  it("keeps a string placeholder unchanged", () => {
    const component = mountHarness("Plain hint");

    component.controller().refreshDecorations();
    expect(component.placeholderText()).toBe("Plain hint");
  });

  it("does not add an undo step when refreshing", () => {
    const component = mountHarness(() => "Hint");

    component.insertText("x");
    const before = component.historyDepth();
    component.controller().refreshDecorations();

    expect(before).toBe(1);
    expect(component.historyDepth()).toBe(before);
  });

  it("ignores refreshDecorations after the editor is destroyed", async () => {
    const component = mountHarness(() => "Hint");
    const controller = component.controller();

    await unmount(component);
    mounted.splice(mounted.indexOf(component), 1);

    expect(() => controller.refreshDecorations()).not.toThrow();
  });
});
