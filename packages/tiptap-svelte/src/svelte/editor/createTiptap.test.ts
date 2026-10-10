// @vitest-environment jsdom

import type { PlaceholderOption } from "./types";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import TiptapPlaceholder from "./TiptapPlaceholder.test.svelte";

const uiStubs = vi.hoisted(() => {
  const create = async () => {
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
  };
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui", () => uiStubs());
vi.mock("@reintersect/ui/isMobile", async (importOriginal) => {
  const { IsPhone, useIsPhone } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), IsPhone, useIsPhone };
});
vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn, mergeProps } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn, mergeProps };
});
vi.mock("@reintersect/ui/useTimestamp", async (importOriginal) => {
  const { useTimestamp } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useTimestamp };
});
vi.mock("@reintersect/ui/components/FacehashAvatar", async () => ({
  default: (await uiStubs()).FacehashAvatar,
}));
vi.mock("@reintersect/ui/components/Skeleton", async () => ({
  default: (await uiStubs()).Skeleton,
}));
vi.mock("@reintersect/ui/components/Drawer", async () => (await uiStubs()).Drawer);
vi.mock("@reintersect/ui/components/Popover", async () => (await uiStubs()).Popover);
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

  it("ignores content writes after the editor is destroyed", async () => {
    const component = mountHarness(() => "Hint");
    const controller = component.controller();

    await unmount(component);
    mounted.splice(mounted.indexOf(component), 1);

    expect(() => controller.clear()).not.toThrow();
    expect(() => controller.setContent(null)).not.toThrow();
    expect(() => controller.restoreContent(null)).not.toThrow();
  });
});
