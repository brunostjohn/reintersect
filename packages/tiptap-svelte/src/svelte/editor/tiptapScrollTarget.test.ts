// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { createTiptapScrollTarget } from "./tiptapScrollTarget";

describe("createTiptapScrollTarget", () => {
  it("marks and unmarks a composer scroll boundary for one editor", () => {
    const element = document.createElement("div");
    const scrollTarget = createTiptapScrollTarget("tiptap-7");

    const detach = scrollTarget(element);

    expect(element.dataset.tiptapScrollTarget).toBe("tiptap-7");
    detach?.();
    expect(element.dataset.tiptapScrollTarget).toBeUndefined();
  });

  it("does not remove a target subsequently claimed by another editor", () => {
    const element = document.createElement("div");
    const detachFirst = createTiptapScrollTarget("tiptap-7")(element);
    const detachSecond = createTiptapScrollTarget("tiptap-8")(element);

    detachFirst?.();
    expect(element.dataset.tiptapScrollTarget).toBe("tiptap-8");
    detachSecond?.();
    expect(element.dataset.tiptapScrollTarget).toBeUndefined();
  });
});
