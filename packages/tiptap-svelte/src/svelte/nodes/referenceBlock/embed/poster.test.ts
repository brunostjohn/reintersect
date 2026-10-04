import type { WebReferenceDetails } from "@reintersect/effect/schema";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { WEB_DETAILS_HERO } from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
import { linkImageUrl } from "#svelte/nodes/externalReference/webImages.ts";
import { API_URL } from "#svelte/nodes/utils.ts";
import {
  embedPosterImages,
  firstLivePoster,
  markPosterFailed,
  screenStudioMediaUrl,
} from "./poster";

const VIDEO_ID = "aqz-KE-bpKQ";

const YOUTUBE = { _tag: "youtube", id: VIDEO_ID, startSeconds: null, shape: "video" } as const;

const YOUTUBE_SHORT = { ...YOUTUBE, shape: "short" } as const;

const thumbnail = (name: string) => `https://i.ytimg.com/vi/${VIDEO_ID}/${name}.jpg`;

const crawled = (webPageId: string): WebReferenceDetails => ({
  ...WEB_DETAILS_HERO,
  webPageId,
  image: { key: "links/images/poster", width: 1280, height: 720 },
});

describe("screenStudioMediaUrl", () => {
  it("points at the backend resolver", () => {
    expect(screenStudioMediaUrl({ id: "ZwyKdN4t", media: "video" })).toBe(
      `${API_URL}/link/embed/screen-studio/ZwyKdN4t/video`,
    );
    expect(screenStudioMediaUrl({ id: "ZwyKdN4t", media: "poster" })).toBe(
      `${API_URL}/link/embed/screen-studio/ZwyKdN4t/poster`,
    );
  });
});

describe("embedPosterImages", () => {
  it("tries the crawled image before the provider thumbnails", () => {
    const [first, second] = embedPosterImages({
      target: YOUTUBE,
      details: crawled("web_page_order"),
      aspect: 16 / 9,
      linkImage: linkImageUrl,
      screenStudioMedia: screenStudioMediaUrl,
    });

    expect(first?.src).toContain("/link/image/web_page_order/");
    expect(first?.sources.map(({ type }) => type)).toEqual(["image/avif", "image/webp"]);
    expect(first).toMatchObject({ minNaturalWidth: 0, scale: 1 });
    expect(second?.src).toBe(thumbnail("maxresdefault"));
  });

  it("walks the unletterboxed YouTube thumbnails before the letterboxed one", () => {
    const images = embedPosterImages({
      target: YOUTUBE,
      details: undefined,
      aspect: 16 / 9,
      linkImage: linkImageUrl,
      screenStudioMedia: screenStudioMediaUrl,
    });

    expect(images.map(({ src }) => src)).toEqual([
      thumbnail("maxresdefault"),
      thumbnail("hq720"),
      thumbnail("mqdefault"),
      thumbnail("hqdefault"),
    ]);
    expect(images.every(({ minNaturalWidth }) => minNaturalWidth > 120)).toBe(true);
    expect(images.at(-1)?.scale).toBe(1);
  });

  it("starts a Short at its original aspect and crops the letterboxed fallback", () => {
    const images = embedPosterImages({
      target: YOUTUBE_SHORT,
      details: undefined,
      aspect: 9 / 16,
      linkImage: linkImageUrl,
      screenStudioMedia: screenStudioMediaUrl,
    });

    expect(images.map(({ src }) => src)).toEqual([
      thumbnail("oardefault"),
      thumbnail("hq720"),
      thumbnail("mqdefault"),
      thumbnail("hqdefault"),
    ]);
    expect(images.slice(0, -1).every(({ scale }) => scale === 1)).toBe(true);
    expect(images.at(-1)?.scale).toBeCloseTo(4 / 3);
  });

  it("leaves the crawled image out without an image resolver", () => {
    const images = embedPosterImages({
      target: YOUTUBE,
      details: crawled("web_page_unresolved"),
      aspect: 16 / 9,
      linkImage: undefined,
      screenStudioMedia: screenStudioMediaUrl,
    });

    expect(images.map(({ src }) => src)[0]).toBe(thumbnail("maxresdefault"));
  });

  it("skips a crawl without an image", () => {
    const images = embedPosterImages({
      target: { _tag: "screenStudio", id: "ZwyKdN4t" },
      details: { ...crawled("web_page_plain"), image: null },
      aspect: 16 / 9,
      linkImage: linkImageUrl,
      screenStudioMedia: screenStudioMediaUrl,
    });

    expect(images.map(({ src }) => src)).toEqual([
      `${API_URL}/link/embed/screen-studio/ZwyKdN4t/poster`,
    ]);
  });

  it("has no Screen Studio poster without the host's embed media", () => {
    const images = embedPosterImages({
      target: { _tag: "screenStudio", id: "ZwyKdN4t" },
      details: undefined,
      aspect: 16 / 9,
      linkImage: linkImageUrl,
      screenStudioMedia: undefined,
    });

    expect(images).toEqual([]);
  });

  it("has no Screen Studio poster for a share the host cannot resolve", () => {
    const images = embedPosterImages({
      target: { _tag: "screenStudio", id: "ZwyKdN4t" },
      details: undefined,
      aspect: 16 / 9,
      linkImage: linkImageUrl,
      screenStudioMedia: () => undefined,
    });

    expect(images).toEqual([]);
  });

  it("sizes a portrait poster to its narrow frame", () => {
    const [first] = embedPosterImages({
      target: YOUTUBE_SHORT,
      details: crawled("web_page_portrait"),
      aspect: 9 / 16,
      linkImage: linkImageUrl,
      screenStudioMedia: screenStudioMediaUrl,
    });

    expect(first?.sizes).toBe("293px");
  });
});

describe("firstLivePoster", () => {
  it("has no poster to show for an empty list", () => {
    expect(firstLivePoster([])).toEqual(Option.none());
  });

  it("moves past failed posters and runs out cleanly", () => {
    const images = embedPosterImages({
      target: { _tag: "loom", id: "11111111111111111111111111111111" },
      details: crawled("web_page_failed"),
      aspect: 16 / 9,
      linkImage: linkImageUrl,
      screenStudioMedia: screenStudioMediaUrl,
    });
    const [crawledImage, loomThumbnail] = images;
    const liveSrc = () => Option.map(firstLivePoster(images), ({ src }) => src);

    expect(liveSrc()).toEqual(Option.fromNullable(crawledImage?.src));

    if (crawledImage) markPosterFailed(crawledImage.src);

    expect(liveSrc()).toEqual(Option.fromNullable(loomThumbnail?.src));

    if (loomThumbnail) markPosterFailed(loomThumbnail.src);

    expect(liveSrc()).toEqual(Option.none());
  });
});
