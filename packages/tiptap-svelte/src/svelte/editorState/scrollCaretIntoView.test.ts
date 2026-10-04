// @vitest-environment jsdom

import { TextSelection } from "@tiptap/pm/state";
import { flushSync, mount, tick, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import TiptapScroll from "#svelte/editor/TiptapScroll.test.svelte";
import { scrollCaretIntoView } from "./scrollCaretIntoView";

const uiStubs = vi.hoisted(() => {
  const create = () => ({
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
    IsPhone: class MockIsPhone {
      current = true;
    },
    KeyboardInset: class MockKeyboardInset {
      get scrollPadding() {
        return Number(document.documentElement.dataset.keyboardInset ?? 0);
      }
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

interface ScrollGeometry {
  top: number;
  clientHeight: number;
  maxScrollTop: number;
}

const giveScrollGeometry = (element: HTMLElement, geometry: ScrollGeometry) => {
  const scrollState = { top: 0 };
  Object.defineProperties(element, {
    clientHeight: { value: geometry.clientHeight, configurable: true },
    scrollTop: {
      get: () => scrollState.top,
      set: (next: number) => {
        scrollState.top = Math.min(Math.max(0, next), geometry.maxScrollTop);
      },
      configurable: true,
    },
  });
  element.getBoundingClientRect = () => new DOMRect(0, geometry.top, 320, geometry.clientHeight);
};

const mounted: Array<ReturnType<typeof mount>> = [];

const mountScrollHarness = () => {
  const component = mount(TiptapScroll, { target: document.body });
  mounted.push(component);
  flushSync();
  return component;
};

const openKeyboard = (visibleHeight: number, offsetTop = 0) => {
  vi.stubGlobal("visualViewport", {
    offsetTop,
    offsetLeft: 0,
    height: visibleHeight,
    width: 320,
  });
};

interface ContentOffsetGeometryOptions {
  contentOffset: () => number;
  scroller?: HTMLElement;
}

const trackCaretAtContentOffset = (
  component: ReturnType<typeof mountScrollHarness>,
  { contentOffset, scroller = component.scrollerElement() }: ContentOffsetGeometryOptions,
) => {
  const { view } = component.controller().editor;
  vi.spyOn(view, "coordsAtPos").mockImplementation(() => {
    const top = contentOffset() - scroller.scrollTop;
    return { top, bottom: top + 20, left: 10, right: 12 };
  });
};

const placeEditorBottomAtContentOffset = (
  component: ReturnType<typeof mountScrollHarness>,
  { contentOffset, scroller = component.scrollerElement() }: ContentOffsetGeometryOptions,
) => {
  const { view } = component.controller().editor;
  view.dom.getBoundingClientRect = () => {
    const bottom = contentOffset() - scroller.scrollTop;
    return new DOMRect(0, 0, 320, bottom);
  };
};

const placeSelectionAwayFromDocumentEnd = (component: ReturnType<typeof mountScrollHarness>) => {
  const { editor } = component.controller();
  editor.commands.setContent("first line\n\nsecond line");
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 2)));
};

const scrollHarnessCaretIntoView = (component: ReturnType<typeof mountScrollHarness>) => {
  const { editor } = component.controller();

  scrollCaretIntoView(editor.view, editor.storage.editorId.id);
};

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  delete document.documentElement.dataset.keyboardInset;
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("scrollCaretIntoView", () => {
  it("keeps the caret clear of the keyboard", () => {
    const component = mountScrollHarness();
    giveScrollGeometry(component.scrollerElement(), {
      top: 0,
      clientHeight: 400,
      maxScrollTop: 600,
    });
    openKeyboard(300);
    trackCaretAtContentOffset(component, { contentOffset: () => 380 });

    component.typeCharacter("a");

    const { scrollTop } = component.scrollerElement();
    const caretBottom = 400 - scrollTop;
    const clearanceAboveKeyboard = 300 - caretBottom;
    expect(scrollTop).toBe(116);
    expect(clearanceAboveKeyboard).toBe(16);
  });

  it("uses a compact gap at the document end", () => {
    const component = mountScrollHarness();
    giveScrollGeometry(component.scrollerElement(), {
      top: 0,
      clientHeight: 800,
      maxScrollTop: 600,
    });
    openKeyboard(600);
    trackCaretAtContentOffset(component, { contentOffset: () => 700 });

    component.typeCharacter("a");

    expect(component.scrollerElement().scrollTop).toBe(136);
  });

  it("reveals only the hidden caret inside the document", () => {
    const component = mountScrollHarness();
    giveScrollGeometry(component.scrollerElement(), {
      top: 0,
      clientHeight: 800,
      maxScrollTop: 600,
    });
    openKeyboard(600);
    trackCaretAtContentOffset(component, { contentOffset: () => 700 });
    placeSelectionAwayFromDocumentEnd(component);

    component.typeCharacter("a");

    expect(component.scrollerElement().scrollTop).toBe(136);
  });

  it("does not jump an edit-reply caret upward to reveal unused actions", () => {
    const component = mountScrollHarness();
    const main = component.outerElement();
    giveScrollGeometry(main, {
      top: 0,
      clientHeight: 695,
      maxScrollTop: 2500,
    });
    main.style.scrollPaddingTop = "56px";
    main.scrollTop = 1674;
    giveScrollGeometry(component.dialogElement(), {
      top: 514.3,
      clientHeight: 50,
      maxScrollTop: 0,
    });
    openKeyboard(365, 284);
    trackCaretAtContentOffset(component, { contentOffset: () => 2052.3, scroller: main });
    placeEditorBottomAtContentOffset(component, { contentOffset: () => 2152.3, scroller: main });
    placeSelectionAwayFromDocumentEnd(component);
    component.setScrollTarget(true);
    flushSync();

    scrollHarnessCaretIntoView(component);

    expect(main.scrollTop).toBeCloseTo(1723.3);
    expect(2052.3 - main.scrollTop + 20).toBeCloseTo(349);
  });

  it("advances by each new line after the document end reaches the keyboard", () => {
    const component = mountScrollHarness();
    const caretOffset = { current: 590 };
    giveScrollGeometry(component.scrollerElement(), {
      top: 0,
      clientHeight: 800,
      maxScrollTop: 600,
    });
    openKeyboard(600);
    trackCaretAtContentOffset(component, { contentOffset: () => caretOffset.current });

    component.typeCharacter("a");
    const firstScrollTop = component.scrollerElement().scrollTop;
    caretOffset.current += 20;
    component.typeCharacter("b");
    const secondScrollTop = component.scrollerElement().scrollTop;
    caretOffset.current += 20;
    component.typeCharacter("c");

    expect([firstScrollTop, secondScrollTop, component.scrollerElement().scrollTop]).toEqual([
      26, 46, 66,
    ]);
  });

  it("keeps an explicit composer target clear of the keyboard", () => {
    const component = mountScrollHarness();
    giveScrollGeometry(component.scrollerElement(), {
      top: 0,
      clientHeight: 800,
      maxScrollTop: 600,
    });
    giveScrollGeometry(component.dialogElement(), {
      top: 640,
      clientHeight: 100,
      maxScrollTop: 0,
    });
    openKeyboard(600);
    trackCaretAtContentOffset(component, { contentOffset: () => 700 });
    placeEditorBottomAtContentOffset(component, { contentOffset: () => 720 });
    component.setScrollTarget(true);
    flushSync();

    scrollHarnessCaretIntoView(component);

    expect(component.scrollerElement().scrollTop).toBe(156);
  });

  it("does not let a post title use the body editor's action target", () => {
    const component = mountScrollHarness();
    const { view } = component.titleController().editor;
    giveScrollGeometry(component.scrollerElement(), {
      top: 0,
      clientHeight: 800,
      maxScrollTop: 600,
    });
    giveScrollGeometry(component.dialogElement(), {
      top: 640,
      clientHeight: 100,
      maxScrollTop: 0,
    });
    openKeyboard(600);
    vi.spyOn(view, "coordsAtPos").mockReturnValue({
      top: 700,
      bottom: 720,
      left: 10,
      right: 12,
    });
    view.dom.getBoundingClientRect = () => new DOMRect(0, 0, 320, 720);
    component.setScrollTarget(true);
    flushSync();

    expect(component.titleController().editor.storage.editorId.id).not.toBe(
      component.controller().editor.storage.editorId.id,
    );
    expect(component.dialogElement().dataset.tiptapScrollTarget).toBe(
      component.controller().editor.storage.editorId.id,
    );
    component.typeTitleCharacter("a");

    expect(component.scrollerElement().scrollTop).toBe(136);
  });

  it("lets the caret navigate a composer taller than the visible viewport", () => {
    const component = mountScrollHarness();
    giveScrollGeometry(component.scrollerElement(), {
      top: 0,
      clientHeight: 800,
      maxScrollTop: 900,
    });
    giveScrollGeometry(component.dialogElement(), {
      top: 0,
      clientHeight: 1000,
      maxScrollTop: 0,
    });
    openKeyboard(600);
    trackCaretAtContentOffset(component, { contentOffset: () => 300 });
    placeEditorBottomAtContentOffset(component, { contentOffset: () => 900 });
    placeSelectionAwayFromDocumentEnd(component);
    component.setScrollTarget(true);
    flushSync();

    scrollHarnessCaretIntoView(component);

    expect(component.scrollerElement().scrollTop).toBe(0);
  });

  it("reveals the action row when the caret reaches the end of a long composer", () => {
    const component = mountScrollHarness();
    giveScrollGeometry(component.scrollerElement(), {
      top: 0,
      clientHeight: 800,
      maxScrollTop: 900,
    });
    giveScrollGeometry(component.dialogElement(), {
      top: 0,
      clientHeight: 1000,
      maxScrollTop: 0,
    });
    openKeyboard(600);
    trackCaretAtContentOffset(component, { contentOffset: () => 900 });
    placeEditorBottomAtContentOffset(component, { contentOffset: () => 920 });
    component.setScrollTarget(true);
    flushSync();

    scrollHarnessCaretIntoView(component);

    expect(component.scrollerElement().scrollTop).toBe(416);
  });

  it("does not reveal the action row while the caret is visible above the editor end", () => {
    const component = mountScrollHarness();
    giveScrollGeometry(component.scrollerElement(), {
      top: 0,
      clientHeight: 800,
      maxScrollTop: 900,
    });
    giveScrollGeometry(component.dialogElement(), {
      top: 0,
      clientHeight: 650,
      maxScrollTop: 0,
    });
    openKeyboard(600);
    trackCaretAtContentOffset(component, { contentOffset: () => 300 });
    placeEditorBottomAtContentOffset(component, { contentOffset: () => 600 });
    placeSelectionAwayFromDocumentEnd(component);
    component.setScrollTarget(true);
    flushSync();

    scrollHarnessCaretIntoView(component);

    expect(component.scrollerElement().scrollTop).toBe(0);
  });

  it("leaves a compact gap after revealing an obscured action row", () => {
    const component = mountScrollHarness();
    const main = component.outerElement();
    giveScrollGeometry(main, {
      top: 0,
      clientHeight: 800,
      maxScrollTop: 900,
    });
    giveScrollGeometry(component.dialogElement(), {
      top: 640,
      clientHeight: 100,
      maxScrollTop: 0,
    });
    openKeyboard(600);
    trackCaretAtContentOffset(component, { contentOffset: () => 700, scroller: main });
    placeEditorBottomAtContentOffset(component, { contentOffset: () => 720, scroller: main });
    component.setScrollTarget(true);
    flushSync();

    scrollHarnessCaretIntoView(component);

    const targetBottom = 740 - main.scrollTop;
    expect(600 - targetBottom).toBe(16);
  });

  it("uses the rendered line height when a hard-break caret rectangle is collapsed", () => {
    const component = mountScrollHarness();
    const main = component.outerElement();
    const { view } = component.controller().editor;
    const getComputedStyle = window.getComputedStyle.bind(window);
    giveScrollGeometry(main, {
      top: 0,
      clientHeight: 800,
      maxScrollTop: 900,
    });
    giveScrollGeometry(component.dialogElement(), {
      top: 640,
      clientHeight: 120,
      maxScrollTop: 0,
    });
    openKeyboard(600);
    vi.spyOn(view, "coordsAtPos").mockReturnValue({
      top: 700,
      bottom: 700,
      left: 10,
      right: 12,
    });
    view.dom.getBoundingClientRect = () => new DOMRect(0, 0, 320, 724);
    vi.spyOn(window, "getComputedStyle").mockImplementation((element, pseudoElement) => {
      const style = getComputedStyle(element, pseudoElement);
      if (view.dom.contains(element)) {
        Object.defineProperty(style, "lineHeight", { configurable: true, value: "24px" });
      }
      return style;
    });
    component.setScrollTarget(true);
    flushSync();

    scrollCaretIntoView(view, component.controller().editor.storage.editorId.id);

    const targetBottom = 760 - main.scrollTop;
    expect(600 - targetBottom).toBe(16);
  });

  it("uses a document-end selection when edit-editor geometry extends below the final line", () => {
    const component = mountScrollHarness();
    const main = component.outerElement();
    const { view } = component.controller().editor;
    giveScrollGeometry(main, {
      top: 0,
      clientHeight: 800,
      maxScrollTop: 900,
    });
    giveScrollGeometry(component.dialogElement(), {
      top: 510,
      clientHeight: 100,
      maxScrollTop: 0,
    });
    openKeyboard(600);
    vi.spyOn(view, "coordsAtPos").mockReturnValue({
      top: 560,
      bottom: 580,
      left: 10,
      right: 12,
    });
    view.dom.getBoundingClientRect = () => new DOMRect(0, 0, 320, 800);
    component.setScrollTarget(true);
    flushSync();

    scrollCaretIntoView(view, component.controller().editor.storage.editorId.id);

    const targetBottom = 610 - main.scrollTop;
    expect(600 - targetBottom).toBe(16);
  });

  it("scrolls a focused restored editor when the keyboard is active", async () => {
    const component = mountScrollHarness();
    giveScrollGeometry(component.scrollerElement(), {
      top: 0,
      clientHeight: 800,
      maxScrollTop: 600,
    });
    openKeyboard(600);
    trackCaretAtContentOffset(component, { contentOffset: () => 700 });

    component.setKeyboardInset(200);
    component.focusEditor();
    await tick();
    expect(component.controller().isFocused).toBe(true);

    expect(component.scrollerElement().scrollTop).toBe(136);
  });

  it("corrects focus scrolling again after the browser settles its toolbar", async () => {
    const animationFrames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      animationFrames.push(callback);
      return animationFrames.length;
    });
    const component = mountScrollHarness();
    giveScrollGeometry(component.scrollerElement(), {
      top: 0,
      clientHeight: 800,
      maxScrollTop: 600,
    });
    openKeyboard(600);
    trackCaretAtContentOffset(component, { contentOffset: () => 700 });
    component.setKeyboardInset(200);
    flushSync();
    await tick();
    animationFrames.splice(0);

    component.focusEditor();
    await tick();
    expect(component.scrollerElement().scrollTop).toBe(136);
    component.scrollerElement().scrollTop = 0;
    animationFrames.at(-1)?.(performance.now());

    expect(animationFrames).not.toHaveLength(0);
    expect(component.scrollerElement().scrollTop).toBe(136);
  });

  it("does not reposition a visible selection on an ordinary editor update", () => {
    const component = mountScrollHarness();
    giveScrollGeometry(component.scrollerElement(), {
      top: 0,
      clientHeight: 800,
      maxScrollTop: 600,
    });
    openKeyboard(600);
    trackCaretAtContentOffset(component, { contentOffset: () => 280 });
    component.scrollerElement().scrollTop = 250;
    component.setKeyboardInset(200);
    flushSync();
    component.focusEditor();

    component.typeCharacterWithoutScroll("a");

    expect(component.scrollerElement().scrollTop).toBe(250);
  });

  it("stays perfectly still while typing on an already visible line", () => {
    const component = mountScrollHarness();
    giveScrollGeometry(component.scrollerElement(), {
      top: 0,
      clientHeight: 400,
      maxScrollTop: 600,
    });
    openKeyboard(300);
    trackCaretAtContentOffset(component, { contentOffset: () => 380 });
    component.typeCharacter("a");
    const settled = component.scrollerElement().scrollTop;

    const positions = ["b", "c", "d", "e", "f"].map((character) => {
      component.typeCharacter(character);
      return component.scrollerElement().scrollTop;
    });

    expect(positions).toEqual([settled, settled, settled, settled, settled]);
  });

  it("does not move a visible caret near the top edge", () => {
    const component = mountScrollHarness();
    giveScrollGeometry(component.scrollerElement(), {
      top: 0,
      clientHeight: 400,
      maxScrollTop: 600,
    });
    openKeyboard(300);
    trackCaretAtContentOffset(component, { contentOffset: () => 380 });
    component.scrollerElement().scrollTop = 340;

    component.typeCharacter("a");

    expect(component.scrollerElement().scrollTop).toBe(340);
  });

  it("does not move a visible caret inside the former bottom trigger zone", () => {
    const component = mountScrollHarness();
    giveScrollGeometry(component.scrollerElement(), {
      top: 0,
      clientHeight: 800,
      maxScrollTop: 600,
    });
    openKeyboard(600);
    trackCaretAtContentOffset(component, { contentOffset: () => 520 });

    component.typeCharacter("a");

    expect(component.scrollerElement().scrollTop).toBe(0);
  });

  it("keeps client rectangles in visual-viewport coordinates when the viewport is panned", () => {
    const component = mountScrollHarness();
    giveScrollGeometry(component.scrollerElement(), {
      top: 0,
      clientHeight: 665,
      maxScrollTop: 900,
    });
    component.scrollerElement().scrollTop = 552;
    openKeyboard(347, 318);
    trackCaretAtContentOffset(component, { contentOffset: () => 677.4 });

    component.typeCharacter("a");

    expect(component.scrollerElement().scrollTop).toBe(552);
  });

  it("reveals an action row against the visual viewport after the page is panned", () => {
    const component = mountScrollHarness();
    const main = component.outerElement();
    giveScrollGeometry(main, {
      top: 0,
      clientHeight: 665,
      maxScrollTop: 900,
    });
    main.scrollTop = 500;
    giveScrollGeometry(component.dialogElement(), {
      top: 255,
      clientHeight: 100,
      maxScrollTop: 0,
    });
    openKeyboard(347, 318);
    trackCaretAtContentOffset(component, { contentOffset: () => 800, scroller: main });
    placeEditorBottomAtContentOffset(component, { contentOffset: () => 820, scroller: main });
    component.setScrollTarget(true);
    flushSync();

    scrollHarnessCaretIntoView(component);

    expect(main.scrollTop).toBe(524);
  });

  it("reveals a caret that is actually above the visible viewport", () => {
    const component = mountScrollHarness();
    giveScrollGeometry(component.scrollerElement(), {
      top: 0,
      clientHeight: 400,
      maxScrollTop: 600,
    });
    openKeyboard(300);
    trackCaretAtContentOffset(component, { contentOffset: () => 380 });
    component.scrollerElement().scrollTop = 400;

    component.typeCharacter("a");

    expect(component.scrollerElement().scrollTop).toBe(364);
  });

  it("reveals a caret below a scroll container's top clearance", () => {
    const component = mountScrollHarness();
    const scroller = component.scrollerElement();
    giveScrollGeometry(scroller, {
      top: 0,
      clientHeight: 665,
      maxScrollTop: 1811,
    });
    scroller.style.scrollPaddingTop = "56px";
    scroller.scrollTop = 1811;
    openKeyboard(347, 18.7);
    trackCaretAtContentOffset(component, { contentOffset: () => 1524.9 });

    component.typeCharacter("a");

    expect(scroller.scrollTop).toBeCloseTo(1452.9);
    expect(1524.9 - scroller.scrollTop).toBeCloseTo(72);
  });

  it("does not move a visible caret just because a keyboard band is present", () => {
    const component = mountScrollHarness();
    giveScrollGeometry(component.scrollerElement(), {
      top: 0,
      clientHeight: 400,
      maxScrollTop: 600,
    });
    trackCaretAtContentOffset(component, { contentOffset: () => 250 });

    component.typeCharacter("a");
    const withoutKeyboard = component.scrollerElement().scrollTop;

    openKeyboard(300);
    component.typeCharacter("b");

    expect(withoutKeyboard).toBe(0);
    expect(component.scrollerElement().scrollTop).toBe(0);
  });

  it("never scrolls the window even when no scroller can reveal the caret", () => {
    const component = mountScrollHarness();
    giveScrollGeometry(component.scrollerElement(), {
      top: 0,
      clientHeight: 400,
      maxScrollTop: 0,
    });
    openKeyboard(300);
    trackCaretAtContentOffset(component, { contentOffset: () => 380 });
    const scrollBy = vi.spyOn(window, "scrollBy");

    component.typeCharacter("a");

    expect(component.scrollerElement().scrollTop).toBe(0);
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it("stops adjusting at a fixed ancestor", () => {
    const component = mountScrollHarness();
    giveScrollGeometry(component.scrollerElement(), {
      top: 0,
      clientHeight: 400,
      maxScrollTop: 50,
    });
    giveScrollGeometry(component.outerElement(), {
      top: 0,
      clientHeight: 400,
      maxScrollTop: 600,
    });
    component.dialogElement().style.position = "fixed";
    openKeyboard(300);
    trackCaretAtContentOffset(component, { contentOffset: () => 380 });

    component.typeCharacter("a");

    expect(component.scrollerElement().scrollTop).toBe(50);
    expect(component.outerElement().scrollTop).toBe(0);
  });
});
