// @vitest-environment jsdom

import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import OverflowScrollerHarness from "./OverflowScrollerHarness.test.svelte";

const METRICS = ["scrollWidth", "clientWidth", "scrollHeight", "clientHeight"] as const;

type Metric = (typeof METRICS)[number];

const mounted: Array<ReturnType<typeof mount>> = [];

const fakeMetrics = (values: { readonly [Key in Metric]: number }) => {
  for (const metric of METRICS) {
    Object.defineProperty(HTMLElement.prototype, metric, {
      configurable: true,
      get(this: HTMLElement) {
        return this.hasAttribute("data-scroller") ? values[metric] : 0;
      },
    });
  }
};

beforeEach(() => {
  fakeMetrics({ scrollWidth: 300, clientWidth: 300, scrollHeight: 100, clientHeight: 100 });
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  for (const metric of METRICS) Reflect.deleteProperty(HTMLElement.prototype, metric);
});

const show = () => {
  const target = document.createElement("div");

  document.body.append(target);
  mounted.push(mount(OverflowScrollerHarness, { target }));
  flushSync();

  return target;
};

const fadeOf = (target: HTMLElement, edge: "start" | "end") =>
  target.querySelector(`[data-edge-fade="${edge}"]`);

describe("OverflowScroller", () => {
  it("paints the end fade on mount, without waiting for a scroll or a fade-in", () => {
    fakeMetrics({ scrollWidth: 492, clientWidth: 286, scrollHeight: 100, clientHeight: 100 });

    const target = show();

    expect(fadeOf(target, "end")?.classList.contains("opacity-100")).toBe(true);
    expect(fadeOf(target, "end")?.classList.contains("transition-opacity")).toBe(false);
    expect(fadeOf(target, "start")?.classList.contains("opacity-100")).toBe(false);
    expect(target.querySelector("[data-scroller]")?.getAttribute("tabindex")).toBe("0");
  });

  it("shows no fade and stays out of the tab order when nothing overflows", () => {
    const target = show();

    expect(fadeOf(target, "end")?.classList.contains("opacity-100")).toBe(false);
    expect(fadeOf(target, "start")?.classList.contains("opacity-100")).toBe(false);
    expect(target.querySelector("[data-scroller]")?.hasAttribute("tabindex")).toBe(false);
  });
});
