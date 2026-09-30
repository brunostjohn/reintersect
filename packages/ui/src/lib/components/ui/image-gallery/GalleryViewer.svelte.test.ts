import type { GalleryItem, GalleryRequest } from "./types.ts";
import { cleanup, render } from "@testing-library/svelte";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import GalleryViewer from "./GalleryViewer.svelte";

const sentry = vi.hoisted(() => ({ captureException: vi.fn() }));
const photoswipe = vi.hoisted(() => {
  type Listener = (event?: unknown) => void;

  class FakePhotoSwipe {
    readonly listeners = new Map<string, Listener[]>();
    readonly options: Record<string, unknown>;
    readonly currIndex = 0;

    constructor(options: Record<string, unknown>) {
      this.options = options;
      photoswipe.instances.push(this);
    }

    on(name: string, listener: Listener) {
      this.listeners.set(name, [...(this.listeners.get(name) ?? []), listener]);
    }

    off() {}

    addFilter() {}

    init() {
      if (photoswipe.failure) throw photoswipe.failure;
    }

    close() {}

    destroy() {}

    dispatch(name: string, event: unknown = {}) {
      for (const listener of this.listeners.get(name) ?? []) listener(event);
    }
  }

  return { FakePhotoSwipe, instances: [] as FakePhotoSwipe[], failure: null as Error | null };
});

vi.mock("@sentry/svelte", () => sentry);
vi.mock("photoswipe", () => ({ default: photoswipe.FakePhotoSwipe }));

afterEach(() => {
  cleanup();
  photoswipe.instances.length = 0;
  photoswipe.failure = null;
  sentry.captureException.mockClear();
  document.body.replaceChildren();
});

it("renders the opened page only after the opening animation ends", async () => {
  const card = document.createElement("button");
  document.body.append(card);
  const renderPage = vi.fn(() => Effect.void);
  const page: GalleryItem = {
    key: "page-0",
    element: card,
    scope: "document",
    src: "",
    placeholderSrc: "blob:snapshot",
    alt: "Report.pdf, page 1",
    width: 1224,
    height: 1584,
    document: {
      fileId: "file",
      fileName: "Report.pdf",
      kind: "pdf",
      page: 0,
      pageCount: 1,
    },
    render: renderPage,
  };
  const request: GalleryRequest = {
    key: "page-0",
    opener: card,
    keyboard: false,
    source: "read_only",
    scope: "document",
  };

  render(GalleryViewer, { images: [page], request, onclose: vi.fn() });
  await vi.waitFor(() => expect(photoswipe.instances).toHaveLength(1));
  expect(renderPage).not.toHaveBeenCalled();

  photoswipe.instances[0]?.dispatch("openingAnimationEnd");
  await vi.waitFor(() => expect(renderPage).toHaveBeenCalledOnce());
});

it("reports a viewer that fails during initialization", async () => {
  const card = document.createElement("button");
  document.body.append(card);
  const error = new Error("PhotoSwipe initialization failed");
  photoswipe.failure = error;
  const onclose = vi.fn();
  const image: GalleryItem = {
    key: "image-0",
    element: card,
    scope: "images",
    src: "https://example.com/image.png",
    alt: "",
    width: 100,
    height: 100,
  };
  const request: GalleryRequest = {
    key: image.key,
    opener: card,
    keyboard: false,
    source: "read_only",
    scope: "images",
  };

  render(GalleryViewer, { images: [image], request, onclose });

  await vi.waitFor(() =>
    expect(sentry.captureException).toHaveBeenCalledExactlyOnceWith(error, {
      tags: { operation: "image_gallery_open" },
    }),
  );
  expect(onclose).toHaveBeenCalledOnce();
});
