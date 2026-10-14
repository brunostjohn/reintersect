// @vitest-environment jsdom

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import TiptapBubbleMenu from "./TiptapBubbleMenu.test.svelte";

const bubbleMenuWrapper = vi.hoisted(() => vi.fn());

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

vi.mock("#svelte/editor/ui/bubbleMenu/BubbleMenuWrapper.svelte", () => ({
  default: bubbleMenuWrapper,
}));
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

const formatMenuMounts = () =>
  bubbleMenuWrapper.mock.calls.filter((call) => call[1]?.pluginKey === "formatBubbleMenu").length;

afterEach(async () => {
  bubbleMenuWrapper.mockClear();
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

describe("Tiptap format bubble menu", () => {
  it("stays unmounted through focus and waits for the first non-empty selection", async () => {
    const component = mount(TiptapBubbleMenu, { target: document.body });
    mounted.push(component);
    flushSync();

    expect(formatMenuMounts()).toBe(0);

    component.focusEditor();
    await Promise.resolve();
    flushSync();

    expect(formatMenuMounts()).toBe(0);

    component.selectText();
    await Promise.resolve();
    flushSync();

    expect(formatMenuMounts()).toBe(1);

    component.collapseSelection();
    component.blurEditor();
    component.focusEditor();
    component.selectText();
    await Promise.resolve();
    flushSync();

    expect(formatMenuMounts()).toBe(1);
  });
});
