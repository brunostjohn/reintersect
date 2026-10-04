// @vitest-environment jsdom

import type { ComponentProps } from "svelte";
import type { MediaAdapter } from "#svelte/nodes/image/mediaAdapter.ts";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RichContentActionRegistry } from "#svelte/richContentActions.ts";
import { reactiveProps } from "./reactiveProps.test.svelte";
import SaveImageHarness from "./SaveImageHarness.test.svelte";
import StaticImage from "./StaticImage.svelte";

const uiStubs = vi.hoisted(() => {
  const create = async () => {
    const { default: BlurhashCanvas } = await import("./BlurhashCanvasStub.test.svelte");

    return {
      cn: (...classes: Array<string | false | null | undefined | Record<string, boolean>>) =>
        classes
          .flatMap((entry) =>
            typeof entry === "object" && entry !== null
              ? Object.entries(entry)
                  .filter(([, enabled]) => enabled)
                  .map(([className]) => className)
              : [entry],
          )
          .filter(Boolean)
          .join(" "),
      BlurhashCanvas,
    };
  };
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn };
});
vi.mock("@reintersect/ui/components/BlurhashCanvas", async () => ({
  default: (await uiStubs()).BlurhashCanvas,
}));

const IMAGE_TITLE = "photo.jpg";

const FULL_WIDTH_SIZES = "(max-width: 631px) calc(100vw - 32px), 600px";

const MEDIA_ADAPTER_KEY = Symbol.for("@reintersect/tiptap/media-adapter");

const ASSETS = "https://assets.example.test";

const MEDIA: MediaAdapter = {
  variantUrl: ({ fileUploadId, title, width, format }) =>
    `${ASSETS}/${fileUploadId}/${title}?w=${width}&f=${format}`,
  imageUrl: ({ fileUploadId, title }) => `${ASSETS}/${fileUploadId}/${title}`,
  fileUrl: ({ fileUploadId }) => `${ASSETS}/files/${fileUploadId}`,
  fileContent: "direct",
};

const originalSrcFor = (fileUploadId: string) =>
  MEDIA.imageUrl({ fileUploadId, title: IMAGE_TITLE });

const variantUrl = (fileUploadId: string, width: number, format: "avif" | "webp") =>
  MEDIA.variantUrl({ fileUploadId, title: IMAGE_TITLE, width, format });

const ladderFor = (fileUploadId: string, widths: readonly number[], format: "avif" | "webp") =>
  widths.map((width) => `${variantUrl(fileUploadId, width, format)} ${width}w`).join(", ");

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const mountStatic = (
  props: ComponentProps<typeof StaticImage>,
  media: MediaAdapter | null = MEDIA,
) => {
  const component = mount(StaticImage, {
    target: document.body,
    props,
    context: new Map(media ? [[MEDIA_ADAPTER_KEY, media]] : []),
  });
  mounted.push(component);
  flushSync();
  return component;
};

const readImage = () => {
  const img = document.querySelector("img");
  if (!img) throw new Error("image not rendered");

  return img;
};

const readSources = () => Array.from(document.querySelectorAll("picture > source"));

describe("StaticImage with a file upload source", () => {
  it("renders avif and webp sources with sizes and a webp fallback ladder", () => {
    const fileUploadId = "uploadfullladder";
    mountStatic({ src: fileUploadId, title: IMAGE_TITLE, alt: "node attribute alt" });

    const sources = readSources();
    const img = readImage();
    const widths = [320, 768, 1536, 2560];

    expect(sources.map((source) => source.getAttribute("type"))).toStrictEqual([
      "image/avif",
      "image/webp",
    ]);
    expect(sources.map((source) => source.getAttribute("srcset"))).toStrictEqual([
      ladderFor(fileUploadId, widths, "avif"),
      ladderFor(fileUploadId, widths, "webp"),
    ]);
    expect(sources.map((source) => source.getAttribute("sizes"))).toStrictEqual([
      FULL_WIDTH_SIZES,
      FULL_WIDTH_SIZES,
    ]);
    expect(img.parentElement?.tagName).toBe("PICTURE");
    expect(img.getAttribute("src")).toBe(variantUrl(fileUploadId, 2560, "webp"));
    expect(img.getAttribute("srcset")).toBe(ladderFor(fileUploadId, widths, "webp"));
    expect(img.getAttribute("sizes")).toBe(FULL_WIDTH_SIZES);
    expect(img.getAttribute("alt")).toBe("node attribute alt");
    expect(img.getAttribute("loading")).toBe("lazy");
    expect(img.getAttribute("decoding")).toBe("async");
  });

  it("trims the ladder to the node width", () => {
    const fileUploadId = "uploadtrimmedladder";
    mountStatic({ src: fileUploadId, title: IMAGE_TITLE, alt: null, width: 500, height: 300 });

    expect(readSources()[1]?.getAttribute("srcset")).toBe(
      ladderFor(fileUploadId, [320, 500], "webp"),
    );
    expect(readImage().getAttribute("src")).toBe(variantUrl(fileUploadId, 500, "webp"));
  });

  it("sizes a portrait image to its height-capped width", () => {
    mountStatic({ src: "uploadportrait", title: IMAGE_TITLE, alt: null, width: 900, height: 1200 });

    expect(readImage().getAttribute("sizes")).toBe("(max-width: 331px) calc(100vw - 32px), 300px");
  });

  it("falls back to the original after a variant failure without entering the error state", () => {
    const fileUploadId = "uploadvariantfailure";
    mountStatic({ src: fileUploadId, title: IMAGE_TITLE, alt: null });

    const img = readImage();
    img.dispatchEvent(new Event("error"));
    flushSync();

    expect(readSources()).toHaveLength(0);
    expect(readImage()).toBe(img);
    expect(img.getAttribute("src")).toBe(originalSrcFor(fileUploadId));
    expect(img.hasAttribute("srcset")).toBe(false);
    expect(document.body.textContent).not.toContain("Failed to load image");
  });

  it("re-enables variants when the source changes after a variant failure", () => {
    const props = reactiveProps({ src: "uploadfirst", title: IMAGE_TITLE, alt: null });
    mountStatic(props);

    readImage().dispatchEvent(new Event("error"));
    flushSync();
    expect(readSources()).toHaveLength(0);

    props.src = "uploadsecond";
    flushSync();

    expect(readSources()).toHaveLength(2);
    expect(readImage().getAttribute("src")).toBe(variantUrl("uploadsecond", 2560, "webp"));
  });

  it("shows the error state when the original fails after the variants", () => {
    mountStatic({ src: "uploadoriginalfailure", title: IMAGE_TITLE, alt: null });

    readImage().dispatchEvent(new Event("error"));
    flushSync();
    readImage().dispatchEvent(new Event("error"));
    flushSync();

    expect(document.body.textContent).toContain("Failed to load image");
  });
});

describe("StaticImage without a media adapter", () => {
  it("keeps an upload in its placeholder instead of building a route", () => {
    mountStatic({ src: "uploadnoadapter", title: IMAGE_TITLE, alt: null, blurhash: null }, null);

    const img = readImage();

    expect(readSources()).toHaveLength(0);
    expect(img.hasAttribute("src")).toBe(false);
    expect(img.hasAttribute("srcset")).toBe(false);
    expect(document.body.textContent).not.toContain("Failed to load image");
  });

  it("still renders an external source", () => {
    mountStatic(
      { src: "https://images.example.com/original.jpg", title: IMAGE_TITLE, alt: null },
      null,
    );

    expect(readImage().getAttribute("src")).toBe("https://images.example.com/original.jpg");
  });
});

describe("StaticImage with a non-upload source", () => {
  it.each(["https://images.example.com/original.jpg", "blob:https://app.example.com/1b2c"])(
    "renders %s as a plain image",
    (src) => {
      mountStatic({ src, title: IMAGE_TITLE, alt: "node attribute alt" });

      const img = readImage();

      expect(readSources()).toHaveLength(0);
      expect(img.getAttribute("src")).toBe(src);
      expect(img.hasAttribute("srcset")).toBe(false);
      expect(img.hasAttribute("sizes")).toBe(false);
    },
  );

  it("shows the error state for a failed load", () => {
    mountStatic({ src: "https://images.example.com/missing.jpg", title: IMAGE_TITLE, alt: null });

    readImage().dispatchEvent(new Event("error"));
    flushSync();

    expect(document.body.textContent).toContain("Failed to load image");
  });
});

const createMedia = () => {
  const download = vi.fn(async () => ({
    url: "https://files.example.com/original.png",
    fileName: "photo.png",
    mimeType: "image/png",
  }));
  const downloadImage = vi.fn(async (_fileId: string) => ({
    url: "https://files.example.com/photo.jpg",
    fileName: "photo.jpg",
    mimeType: "image/jpeg",
  }));
  const media: MediaAdapter = {
    ...MEDIA,
    downloads: {
      file: { mutationFn: download },
      image: { mutationFn: downloadImage },
    },
  };

  return { media, download, downloadImage };
};

const mountWithActions = (props: { src: string; interactive?: boolean }) => {
  const registry = new RichContentActionRegistry();
  const provider = createMedia();
  const component = mount(SaveImageHarness, {
    target: document.body,
    props: { ...provider, registry, title: IMAGE_TITLE, ...props },
  });
  mounted.push(component);
  flushSync();

  return { ...provider, actions: registry.resolve(readImage(), document.body) };
};

describe.each([
  { name: "StaticImage", interactive: false },
  { name: "InteractiveImage", interactive: true },
])("$name rich-content actions", ({ interactive }) => {
  it("registers exactly one Save image action that saves the jpeg rendition", async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const { actions, download, downloadImage } = mountWithActions({
      src: "uploadsaveimage",
      interactive,
    });

    expect(actions.map((action) => [action.id, action.label])).toStrictEqual([
      ["image.save", "Save image"],
    ]);
    expect(actions[0]?.enabled).toBe(true);

    await actions[0]?.execute();

    expect(downloadImage).toHaveBeenCalledWith("uploadsaveimage", expect.anything());
    expect(download).not.toHaveBeenCalled();
    expect(click).toHaveBeenCalledTimes(1);
    expect(click.mock.contexts[0]).toMatchObject({
      href: "https://files.example.com/photo.jpg",
      download: "photo.jpg",
    });
  });

  it("registers no action without the media adapter's download capability", () => {
    const registry = new RichContentActionRegistry();
    const { media } = createMedia();
    mounted.push(
      mount(SaveImageHarness, {
        target: document.body,
        props: {
          media: { ...media, downloads: undefined },
          registry,
          title: IMAGE_TITLE,
          src: "uploadnosave",
          interactive,
        },
      }),
    );
    flushSync();

    expect(registry.resolve(readImage(), document.body)).toStrictEqual([]);
  });

  it("registers no action for an image that is not a file upload", () => {
    const { actions } = mountWithActions({
      src: "https://images.example.com/original.jpg",
      interactive,
    });

    expect(actions).toStrictEqual([]);
  });
});
