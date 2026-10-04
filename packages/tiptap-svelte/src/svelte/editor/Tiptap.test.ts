// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import TiptapFocus from "./TiptapFocus.test.svelte";

const uiStubs = vi.hoisted(() => {
  const create = () => ({
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
    IsPhone: class MockIsPhone {
      current = false;
    },
    KeyboardInset: class MockKeyboardInset {
      scrollPadding = 0;
    },
    VIEWPORT_FRAME_TRANSITION_MS: 250,
  });
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui", () => uiStubs());
vi.mock("@reintersect/ui/isMobile", async (importOriginal) => {
  const { IsPhone } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), IsPhone };
});
vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn };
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

const mountFocusHarness = (
  props: {
    autofocus?: boolean | "start" | "end" | "all" | number;
    initialContent?: JSONContent;
    type?: "title" | "agentPrompt";
  } = {},
) => {
  const component = mount(TiptapFocus, { props, target: document.body });
  mounted.push(component);
  flushSync();
  return component;
};

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  localStorage.clear();
});

describe("Tiptap controller", () => {
  it("safely removes a focused editor while templates stay reactive", async () => {
    const component = mountFocusHarness();

    component.focusEditor();
    expect(component.isFocused()).toBe(true);
    await Promise.resolve();
    flushSync();
    expect(document.querySelector('[data-testid="focus-state"]')?.textContent).toBe("focused");

    expect(() => flushSync(() => component.hideEditor())).not.toThrow();
    await Promise.resolve();
    flushSync();
    expect(component.isFocused()).toBe(false);
    expect(document.querySelector('[data-testid="focus-state"]')?.textContent).toBe("blurred");
  });

  it("reads focus live before the template converges", async () => {
    const component = mountFocusHarness();

    component.focusEditor();

    expect(component.isFocused()).toBe(true);
    expect(document.querySelector('[data-testid="focus-state"]')?.textContent).toBe("blurred");

    await Promise.resolve();
    flushSync();
    expect(document.querySelector('[data-testid="focus-state"]')?.textContent).toBe("focused");
  });

  it("converges on the newest focus state after a blur/focus burst", async () => {
    const component = mountFocusHarness();

    component.focusEditor();
    await Promise.resolve();
    component.blurEditor();
    component.focusEditor();
    await Promise.resolve();
    flushSync();

    expect(component.isFocused()).toBe(true);
    expect(document.querySelector('[data-testid="focus-state"]')?.textContent).toBe("focused");
  });

  it("keeps content capture synchronous", () => {
    const component = mountFocusHarness();

    component.insertText("x");

    expect(component.boundText()).toBe("x");
  });

  it("survives a synchronous insert, clear, unmount race", async () => {
    const component = mountFocusHarness();

    component.focusEditor();
    expect(() => flushSync(() => component.submitRace())).not.toThrow();
    await Promise.resolve();
    flushSync();

    expect(component.boundText()).toBeUndefined();
    expect(component.isFocused()).toBe(false);
  });

  it("does not report stale focus after detaching a focused editor and reattaching", async () => {
    const component = mountFocusHarness();

    component.focusEditor();
    expect(component.isFocused()).toBe(true);

    flushSync(() => component.hideEditorWithoutBlur());
    expect(component.isFocused()).toBe(false);

    flushSync(() => component.showEditor());
    await Promise.resolve();
    flushSync();

    expect(component.isFocused()).toBe(false);
  });

  it("keeps editor content across detach and reattach", () => {
    const component = mountFocusHarness();

    component.insertText("kept");
    flushSync(() => component.hideEditor());
    expect(component.isAttached()).toBe(false);
    expect(component.editorText()).toBe("kept");

    flushSync(() => component.showEditor());
    expect(component.isAttached()).toBe(true);
    expect(component.editorText()).toBe("kept");
  });

  it("ignores cleanup from a stale mount point", () => {
    const component = mountFocusHarness();
    component.focusEditor();
    expect(component.isFocused()).toBe(true);

    flushSync(() => component.showReplacement());
    expect(component.activeMountPoint()).toBe("replacement");
    expect(component.isFocused()).toBe(false);

    flushSync(() => component.hideEditor());

    expect(component.isAttached()).toBe(true);
    expect(component.activeMountPoint()).toBe("replacement");
  });

  it("restores content without emitting a content change", () => {
    const component = mountFocusHarness();

    component.restore({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "restored" }] }],
    });

    expect(component.editorText()).toBe("restored");
    expect(component.contentChangeCount()).toBe(0);

    component.insertText("!");
    expect(component.contentChangeCount()).toBe(1);

    component.restore(null);
    expect(component.editorText()).toBe("");
    expect(component.contentChangeCount()).toBe(1);
  });
});

describe("Tiptap autofocus policy", () => {
  it("never passes autofocus through to the editor options", () => {
    const component = mountFocusHarness({ autofocus: true });

    expect(component.editorAutofocusOption()).toBe(false);
  });

  it("focuses the end of restored content on first attach when autofocus is true", () => {
    const second = mountFocusHarness({
      autofocus: true,
      initialContent: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "draft text" }] }],
      },
    });

    expect(second.editorText()).toBe("draft text");
    expect(second.selectionAtDocEnd()).toBe(true);
  });

  it('applies "end" identically to the boolean form', () => {
    const second = mountFocusHarness({
      autofocus: "end",
      initialContent: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "draft text" }] }],
      },
    });

    expect(second.selectionAtDocEnd()).toBe(true);
  });

  it("does not refocus or move the selection on re-attach", async () => {
    const component = mountFocusHarness({ autofocus: true });
    component.insertText("hello");
    component.setCaret(2);
    expect(component.selectionFrom()).toBe(2);

    flushSync(() => component.hideEditor());
    flushSync(() => component.showEditor());
    await new Promise((resolve) => setTimeout(resolve, 0));
    flushSync();

    expect(component.selectionFrom()).toBe(2);
    expect(component.isFocused()).toBe(false);
  });

  it("does not refocus across a mount-point swap", async () => {
    const component = mountFocusHarness({ autofocus: true });
    component.insertText("abc");
    component.setCaret(1);

    flushSync(() => component.showReplacement());
    await new Promise((resolve) => setTimeout(resolve, 0));
    flushSync();

    expect(component.activeMountPoint()).toBe("replacement");
    expect(component.selectionFrom()).toBe(1);
  });

  it("defers desktop autofocus to the next frame so an opener's focus trap has released", () => {
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    const focus = vi.spyOn(HTMLElement.prototype, "focus");

    mountFocusHarness({ autofocus: "end" });

    expect(focus).not.toHaveBeenCalled();
    for (const frame of frames.splice(0)) frame(0);
    expect(focus).toHaveBeenCalled();
  });

  it("autofocuses content that the trailing-node rule normalizes when focus lands synchronously", () => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue("iPhone");
    const focus = vi
      .spyOn(HTMLElement.prototype, "focus")
      .mockImplementation(function dispatchFocusSynchronously(this: HTMLElement) {
        this.dispatchEvent(new FocusEvent("focus"));
      });

    const component = mountFocusHarness({
      type: "agentPrompt",
      autofocus: "end",
      initialContent: {
        type: "doc",
        content: [
          {
            type: "bulletList",
            content: [
              {
                type: "listItem",
                content: [{ type: "paragraph", content: [{ type: "text", text: "item" }] }],
              },
            ],
          },
        ],
      },
    });

    expect(focus).toHaveBeenCalled();
    expect(component.editorText()).toBe("item");
    expect(component.lastNodeType()).toBe("paragraph");
    expect(component.isFocused()).toBe(true);
  });
});
