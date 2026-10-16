// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import {
  IMAGE_MIN_HEIGHT_PX,
  IMAGE_RATIO_MAX,
  IMAGE_RATIO_MIN,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import BlockUiDataStoryHarness from "#svelte/nodes/blockUi/data/BlockUiDataStoryHarness.svelte";
import { node } from "#svelte/nodes/blockUi/data/storyNodes.ts";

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

interface ImageOptions {
  readonly assetId: string;
  readonly size?: { readonly width: number; readonly height: number };
}

const figureOf = ({ assetId, size }: ImageOptions) => {
  const target = document.createElement("div");
  const content: ReadonlyArray<JSONContent> = [
    node("uiImage", { assetId, alt: "Extreme image", aspect: "auto", size: "full", ...size }),
  ];

  document.body.append(target);
  mounted.push(mount(BlockUiDataStoryHarness, { target, props: { content } }));
  flushSync();

  return target.querySelector<HTMLElement>('[data-type="uiImage"]');
};

const load = (figure: HTMLElement | null, width: number, height: number) => {
  const image = figure?.querySelector("img");

  if (!image) throw new Error("image did not render");

  Object.defineProperty(image, "naturalWidth", { configurable: true, value: width });
  Object.defineProperty(image, "naturalHeight", { configurable: true, value: height });
  image.dispatchEvent(new Event("load"));
  flushSync();
};

describe("Image aspect clamp", () => {
  it("renders a stored 4000 by 40 image at the widest ratio with the minimum height", () => {
    const figure = figureOf({ assetId: "asset_sliver", size: { width: 4000, height: 40 } });

    expect(figure?.dataset.ratio).toBe(`${IMAGE_RATIO_MAX}`);
    expect(figure?.style.minHeight).toBe(`${IMAGE_MIN_HEIGHT_PX}px`);
    expect(figure?.querySelector("img")?.classList.contains("object-cover")).toBe(true);
  });

  it("renders a stored 40 by 4000 image at the tallest ratio", () => {
    const figure = figureOf({ assetId: "asset_tower", size: { width: 40, height: 4000 } });

    expect(figure?.dataset.ratio).toBe(`${IMAGE_RATIO_MIN}`);
  });

  it("reserves a fixed box for an image without a stored size and keeps it after loading", () => {
    const figure = figureOf({ assetId: "asset_sliver" });
    const reserved = figure?.dataset.ratio;

    expect(reserved).toBe(`${4 / 3}`);
    expect(figure?.querySelector("img")?.classList.contains("object-cover")).toBe(true);

    load(figure, 4000, 40);

    expect(figure?.dataset.ratio).toBe(reserved);
  });
});
