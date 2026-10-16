// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import { LIST_PREVIEW_LIMIT, LIST_PREVIEW_SIZE } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array } from "effect";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import BlockUiDataStoryHarness from "#svelte/nodes/blockUi/data/BlockUiDataStoryHarness.svelte";
import { node, text } from "#svelte/nodes/blockUi/data/storyNodes.ts";

vi.mock("#svelte/nodes/blockUi/data/chart/Chart.svelte", () => ({ default: vi.fn() }));

const mounted: ReturnType<typeof mount>[] = [];

beforeAll(() => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (media: string) => ({
      media,
      matches: false,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
});

afterEach(() => {
  for (const component of mounted.splice(0)) unmount(component);
  document.body.replaceChildren();
});

const show = (content: JSONContent) => {
  const target = document.createElement("div");

  document.body.append(target);
  mounted.push(mount(BlockUiDataStoryHarness, { target, props: { content: [content] } }));
  flushSync();

  return target;
};

const REPEATERS = [
  {
    list: "uiSteps",
    item: "uiStep",
    child: (index: number) => node("uiStep", { label: `Step ${index}`, state: "neutral" }),
  },
  {
    list: "uiItemList",
    item: "uiItem",
    child: (index: number) =>
      node("uiItem", {}, [node("uiItemTitle", {}, [text(`Item ${index}`)])]),
  },
  {
    list: "uiFacts",
    item: "uiFact",
    child: (index: number) => node("uiFact", { label: `Fact ${index}` }, [text("Value")]),
  },
] as const;

const listOf = ({ list, child }: (typeof REPEATERS)[number], count: number) =>
  node(
    list,
    {},
    Array.makeBy(count, (index) => child(index + 1)),
  );

const countOf = (target: HTMLElement, item: string) =>
  target.querySelectorAll(`[data-type="${item}"]`).length;

const toggleOf = (target: HTMLElement) =>
  target.querySelector<HTMLButtonElement>("[data-list-preview] > button");

describe("list previews", () => {
  it.each(REPEATERS)("renders a short $list in full without a toggle", (repeater) => {
    const target = show(listOf(repeater, LIST_PREVIEW_LIMIT));

    expect(countOf(target, repeater.item)).toBe(LIST_PREVIEW_LIMIT);
    expect(toggleOf(target)).toBeNull();
  });

  it.each(REPEATERS)("shows the first slice of a long $list and toggles the rest", (repeater) => {
    const total = LIST_PREVIEW_LIMIT + 12;
    const target = show(listOf(repeater, total));
    const toggle = toggleOf(target);

    expect(countOf(target, repeater.item)).toBe(LIST_PREVIEW_SIZE);
    expect(toggle?.textContent?.trim()).toBe(`Show all ${total} items`);
    expect(toggle?.getAttribute("aria-expanded")).toBe("false");
    expect(document.getElementById(toggle?.getAttribute("aria-controls") ?? "")).not.toBeNull();

    toggle?.click();
    flushSync();

    expect(countOf(target, repeater.item)).toBe(total);
    expect(toggle?.textContent?.trim()).toBe("Show fewer");
    expect(toggle?.getAttribute("aria-expanded")).toBe("true");

    toggle?.click();
    flushSync();

    expect(countOf(target, repeater.item)).toBe(LIST_PREVIEW_SIZE);
  });

  it.each(REPEATERS)("moves focus to the first revealed row of a long $list", (repeater) => {
    const target = show(listOf(repeater, LIST_PREVIEW_LIMIT + 5));
    const toggle = toggleOf(target);

    toggle?.click();
    flushSync();

    const revealed = target
      .querySelectorAll(`[data-type="${repeater.item}"]`)
      .item(LIST_PREVIEW_SIZE);

    expect(document.activeElement).toBe(revealed);
    expect(revealed.getAttribute("tabindex")).toBe("-1");
  });
});
