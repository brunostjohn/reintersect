// @vitest-environment jsdom

import type { EmbedPosterImage } from "./poster";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import EmbedVideoPoster from "./EmbedVideoPoster.svelte";

vi.mock("@reintersect/ui", async () => {
  const { blockUiStub } = await import("#svelte/nodes/referenceBlock/__test__/blockUiStub.ts");

  return blockUiStub();
});

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

const posterOf = (src: string): EmbedPosterImage => ({
  src,
  srcset: undefined,
  sizes: undefined,
  sources: [],
  minNaturalWidth: 0,
  scale: 1,
});

const render = (images: ReadonlyArray<EmbedPosterImage>) => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(
    mount(EmbedVideoPoster, {
      target,
      props: {
        provider: "loom",
        images,
        title: "Quarterly roadmap walkthrough",
        href: "https://www.loom.com/share/00000000000000000000000000000000",
        interactive: true,
        editable: false,
        busy: false,
      },
    }),
  );
  flushSync();

  return target;
};

const fail = (target: HTMLElement) => {
  target.querySelector("img")?.dispatchEvent(new Event("error"));
  flushSync();
};

describe("EmbedVideoPoster", () => {
  it("renders the gradient alone when there is no poster", () => {
    const target = render([]);

    expect(target.querySelector("img")).toBeNull();
    expect(target.querySelector("[data-embed-poster] > svg")).toBeNull();
    expect(target.querySelectorAll("[data-embed-mark]")).toHaveLength(1);
    expect(target.querySelector("button[data-embed-play]")).not.toBeNull();
  });

  it("moves to the next poster and settles on the gradient once every poster fails", () => {
    const target = render([
      posterOf("https://cdn.test/first.jpg"),
      posterOf("https://cdn.test/second.jpg"),
    ]);

    expect(target.querySelector("img")?.getAttribute("src")).toBe("https://cdn.test/first.jpg");

    fail(target);

    expect(target.querySelector("img")?.getAttribute("src")).toBe("https://cdn.test/second.jpg");

    fail(target);

    expect(target.querySelector("img")).toBeNull();
    expect(target.querySelector("a[data-embed-source]")?.textContent).toContain(
      "Quarterly roadmap walkthrough",
    );
  });

  it("ignores a late event from a poster it already dropped", () => {
    const target = render([posterOf("https://cdn.test/late.jpg")]);
    const dropped = target.querySelector("img");

    fail(target);

    expect(() => {
      dropped?.dispatchEvent(new Event("error"));
      dropped?.dispatchEvent(new Event("load"));
      flushSync();
    }).not.toThrow();
    expect(target.querySelector("img")).toBeNull();
  });

  it("rejects a placeholder smaller than the poster's minimum width", () => {
    const target = render([
      { ...posterOf("https://cdn.test/placeholder.jpg"), minNaturalWidth: 121 },
      posterOf("https://cdn.test/real.jpg"),
    ]);
    const image = target.querySelector("img");

    if (image) Object.defineProperty(image, "naturalWidth", { value: 120 });
    image?.dispatchEvent(new Event("load"));
    flushSync();

    expect(target.querySelector("img")?.getAttribute("src")).toBe("https://cdn.test/real.jpg");
  });
});
