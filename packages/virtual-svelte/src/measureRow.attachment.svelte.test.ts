import type { RunesVirtualizer } from "./virtualizer.svelte";
import { flushSync } from "svelte";
import { describe, expect, test, vi } from "vitest";
import { baseOptions, createDom, createRow, mountAdapter } from "#__test__/harness.svelte";
import { measureRow } from "./measureRow.attachment";

const fakeVirtualizer = () => {
  const fake = {
    keyOf: vi.fn(() => "row-3"),
    dropStaleKey: vi.fn(),
    measureElement: vi.fn(),
    remeasureElement: vi.fn(),
    releaseElement: vi.fn(),
  };
  return { fake, virtualizer: fake as unknown as RunesVirtualizer<Element, HTMLElement> };
};

const animationEnd = (animationName: string) =>
  Object.assign(new Event("animationend", { bubbles: true }), { animationName });

const transitionEnd = (propertyName: string) =>
  new TransitionEvent("transitionend", { bubbles: true, propertyName });

const mountRow = () => {
  const { fake, virtualizer } = fakeVirtualizer();
  const node = document.createElement("div");
  const descendant = document.createElement("section");
  node.append(descendant);
  const detach = measureRow(virtualizer, () => 3)(node);
  if (typeof detach !== "function") throw new Error("expected a cleanup");

  return { fake, node, descendant, detach };
};

describe("measureRow", () => {
  test("remeasures the row when a collapsible animation or a height transition inside it ends", () => {
    const { fake, node, descendant } = mountRow();

    expect(fake.measureElement).toHaveBeenCalledWith(node);
    expect(fake.remeasureElement).not.toHaveBeenCalled();

    descendant.dispatchEvent(animationEnd("collapsible-down"));
    descendant.dispatchEvent(animationEnd("accordion-up"));
    descendant.dispatchEvent(transitionEnd("max-height"));
    node.dispatchEvent(transitionEnd("grid-template-rows"));

    expect(fake.remeasureElement).toHaveBeenCalledTimes(4);
    expect(fake.remeasureElement).toHaveBeenCalledWith(node);
  });

  test("skips animations and transitions that cannot change the row height", () => {
    const { fake, descendant } = mountRow();

    descendant.dispatchEvent(transitionEnd("opacity"));
    descendant.dispatchEvent(transitionEnd("background-color"));
    descendant.dispatchEvent(transitionEnd("transform"));
    descendant.dispatchEvent(animationEnd("message-reveal"));
    descendant.dispatchEvent(animationEnd("chain-step-reveal"));

    expect(fake.remeasureElement).not.toHaveBeenCalled();
  });

  test("stops listening once the row detaches", () => {
    const { fake, node, detach } = mountRow();

    detach();
    node.dispatchEvent(animationEnd("collapsible-up"));
    node.dispatchEvent(transitionEnd("height"));

    expect(fake.releaseElement).toHaveBeenCalledWith(node, "row-3");
    expect(fake.remeasureElement).not.toHaveBeenCalled();
  });

  test("a height transition end reads the settled size past the cached measurement", () => {
    const dom = createDom();
    const mounted = mountAdapter(dom, () => ({ ...baseOptions(dom), count: 10 }));
    const row = createRow(dom, 5, 42);
    const detachRow = $effect.root(() => {
      $effect(() => measureRow(mounted.adapter, () => 5)(row.node));
    });
    flushSync();

    expect(mounted.adapter.totalSize).toBe(9 * 20 + 42);

    row.size.height = 90;
    mounted.adapter.measureElement(row.node);
    row.node.dispatchEvent(transitionEnd("opacity"));
    flushSync();

    expect(mounted.adapter.totalSize).toBe(9 * 20 + 42);

    row.node.dispatchEvent(transitionEnd("grid-template-rows"));
    flushSync();

    expect(mounted.adapter.totalSize).toBe(9 * 20 + 90);
    detachRow();
    mounted.dispose();
  });
});
