// @vitest-environment jsdom

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import PreviewExcerpt from "./PreviewExcerpt.svelte";

const uiStubs = vi.hoisted(() => {
  const create = () => ({
    cn: (...classes: Array<string | false | null | undefined>) => classes.filter(Boolean).join(" "),
  });
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn };
});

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
