// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { slashMenuAnchor, slashMenuFrameWidth } from "./menuFrame";

const boxed = (element: HTMLElement, rect: DOMRect) => {
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue(rect);

  return element;
};

const editorIn = (parent: HTMLElement) => {
  const dom = boxed(document.createElement("div"), new DOMRect(40, 100, 900, 600));

  parent.append(dom);
  document.body.append(parent);

  return dom;
};

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("slashMenuAnchor", () => {
  it("docks to the composer frame around the editor", () => {
    const frame = boxed(document.createElement("div"), new DOMRect(16, 700, 736, 96));

    frame.dataset.slashMenuFrame = "";

    const dom = editorIn(frame);

    expect(slashMenuAnchor({ dom, caret: new DOMRect(300, 720, 1, 20) })).toMatchObject({
      left: 16,
      top: 700,
      width: 736,
      height: 96,
    });
    expect(slashMenuFrameWidth(dom)).toBe("736px");
  });

  it("spans the editor at the caret's line without a frame, capped for wide editors", () => {
    const dom = editorIn(document.createElement("section"));

    expect(slashMenuAnchor({ dom, caret: new DOMRect(500, 340, 1, 20) })).toMatchObject({
      left: 40,
      top: 340,
      width: 900,
      height: 20,
    });
    expect(slashMenuFrameWidth(dom)).toBe("640px");
  });

  it("falls back to an empty rect before the caret is known", () => {
    const dom = editorIn(document.createElement("section"));

    expect(slashMenuAnchor({ dom, caret: null })).toMatchObject({ width: 0, height: 0 });
  });
});
