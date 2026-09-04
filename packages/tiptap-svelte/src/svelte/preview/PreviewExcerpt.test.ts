// @vitest-environment jsdom

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import PreviewExcerpt from "./PreviewExcerpt.svelte";

vi.mock("@reintersect/ui", () => ({
  cn: (...classes: Array<string | false | null | undefined>) => classes.filter(Boolean).join(" "),
}));

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

describe("PreviewExcerpt", () => {
  it("renders an empty preview for absent content", () => {
    const component = mount(PreviewExcerpt, {
      target: document.body,
      props: { content: null },
    });
    mounted.push(component);
    flushSync();

    expect(document.querySelector("p")?.textContent).toBe("");
  });
});
