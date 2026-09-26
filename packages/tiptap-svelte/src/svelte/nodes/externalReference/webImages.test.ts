import { describe, expect, it } from "vitest";
import { API_URL } from "#svelte/nodes/utils.ts";
import {
  faviconSrc,
  faviconSrcset,
  linkImageUrl,
  referenceImageLayout,
  referenceImageSources,
} from "./webImages";

const WEB_PAGE_ID = "web_page_1";

const IMAGE_KEY = "links/images/abc";

const IMAGE_BASE = `${API_URL}/link/image/web_page_1/links%2Fimages%2Fabc`;

const widthsOf = (srcset: string) =>
  srcset.split(", ").map((entry) => Number(entry.split(" ")[1]?.replace("w", "")));

describe("linkImageUrl", () => {
  it("encodes the page id and storage key and asks for one rung", () => {
    expect(
      linkImageUrl({ webPageId: WEB_PAGE_ID, imageKey: IMAGE_KEY, width: 768, format: "avif" }),
    ).toBe(`${IMAGE_BASE}?w=768&f=avif`);
  });
});

describe("favicons", () => {
  const favicon = { faviconId: "favicon 1", iconKey: "links/favicons/example.com" };

  it("serves a stored webp favicon at the asked size", () => {
    expect(faviconSrc({ ...favicon, size: 32 })).toBe(
      `${API_URL}/link/favicon/favicon%201/links%2Ffavicons%2Fexample.com?w=32&f=webp`,
    );
  });

  it("pairs the 32 and 64 pixel rungs by density", () => {
    expect(faviconSrcset(favicon)).toBe(
      `${faviconSrc({ ...favicon, size: 32 })} 1x, ${faviconSrc({ ...favicon, size: 64 })} 2x`,
    );
  });
});

describe("referenceImageLayout", () => {
  it.each([
    { width: 1200, height: 630, layout: "hero" },
    { width: 800, height: 400, layout: "hero" },
    { width: 799, height: 300, layout: "thumb" },
    { width: 1600, height: 1000, layout: "thumb" },
    { width: 400, height: 400, layout: "thumb" },
    { width: null, height: 630, layout: "thumb" },
    { width: 1200, height: null, layout: "thumb" },
  ])("lays a $width by $height image out as $layout", ({ width, height, layout }) => {
    expect(referenceImageLayout({ width, height })).toBe(layout);
  });
});

describe("referenceImageSources", () => {
  it("builds avif and webp ladders for a wide hero image", () => {
    const sources = referenceImageSources({
      webPageId: WEB_PAGE_ID,
      image: { key: IMAGE_KEY, width: 1200, height: 630 },
      layout: "hero",
    });

    expect(sources.src).toBe(`${IMAGE_BASE}?w=768&f=webp`);
    expect(widthsOf(sources.srcset)).toEqual([320, 768, 1200]);
    expect(sources.sources.map(({ type }) => type)).toEqual(["image/avif", "image/webp"]);
    expect(sources.sources[0]?.srcset).toContain(`${IMAGE_BASE}?w=1200&f=avif 1200w`);
    expect(sources.sizes).toBe("(max-width: 639px) calc(100vw - 32px), 440px");
    expect({ width: sources.width, height: sources.height }).toEqual({ width: 1200, height: 630 });
  });

  it("caps a huge image at the largest rung", () => {
    const sources = referenceImageSources({
      webPageId: WEB_PAGE_ID,
      image: { key: IMAGE_KEY, width: 4000, height: 2000 },
      layout: "hero",
    });

    expect(widthsOf(sources.srcset)).toEqual([320, 768, 1536]);
  });

  it("keeps a small thumbnail at its own width with a fixed slot", () => {
    const sources = referenceImageSources({
      webPageId: WEB_PAGE_ID,
      image: { key: IMAGE_KEY, width: 400, height: 400 },
      layout: "thumb",
    });

    expect(widthsOf(sources.srcset)).toEqual([320, 400]);
    expect(sources.sizes).toBe("192px");
  });
});
