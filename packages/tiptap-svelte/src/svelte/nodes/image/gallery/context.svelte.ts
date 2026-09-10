import type { ImageGallerySource } from "@reintersect/ui/image-gallery";
import type {
  GalleryImageHandle,
  GalleryRegistration,
  GalleryRequest,
  GalleryThumbnailDimensions,
  ImageAttributes,
} from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import { Array, Option } from "effect";
import { getContext, setContext } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import { resolveGalleryImage } from "./image.ts";

export const IMAGE_GALLERY_CONTEXT_KEY = "@reintersect/tiptap/image-gallery";

export class ImageGallery {
  readonly #registrations = new SvelteMap<string, GalleryRegistration>();
  readonly #source: ImageGallerySource;
  #request = $state.raw<GalleryRequest>();
  readonly #images = $derived.by(() =>
    Array.filterMap(this.#registrations.values(), ({ key, element, image }) =>
      Option.fromNullable(image()).pipe(Option.map((data) => ({ ...data, key, element }))),
    ).sort((a, b) => {
      if (a.element === b.element) return 0;
      // biome-ignore lint/suspicious/noBitwiseOperators: DOM position is a bitmask.
      return a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING
        ? -1
        : 1;
    }),
  );

  constructor(source: ImageGallerySource) {
    this.#source = source;
  }

  get images() {
    return this.#images;
  }

  get request() {
    return this.#request;
  }

  register(attributes: () => ImageAttributes): GalleryImageHandle {
    const key = createId();

    return {
      attach: (element) => {
        let dimensions = $state.raw<GalleryThumbnailDimensions>();
        const captureDimensions = () => {
          const thumbnail = element.querySelector("img");
          if (!(thumbnail?.complete && thumbnail.naturalWidth > 0 && thumbnail.naturalHeight > 0))
            return;

          dimensions = {
            src: thumbnail.currentSrc || thumbnail.src,
            width: thumbnail.naturalWidth,
            height: thumbnail.naturalHeight,
          };
        };
        const registration: GalleryRegistration = {
          key,
          element,
          image: () => {
            const image = resolveGalleryImage(attributes());
            if (!image || dimensions?.src !== image.src) return image;

            return { ...image, width: dimensions.width, height: dimensions.height };
          },
        };

        captureDimensions();
        element.addEventListener("load", captureDimensions, true);
        this.#registrations.set(key, registration);
        return () => {
          element.removeEventListener("load", captureDimensions, true);
          if (this.#registrations.get(key) === registration) {
            this.#registrations.delete(key);
          }
        };
      },
      open: (event) => this.open(key, event),
    };
  }

  open(key: string, event: MouseEvent) {
    if (!(event.currentTarget instanceof HTMLElement)) return;
    event.preventDefault();
    event.stopPropagation();

    this.#request = {
      key,
      opener: event.currentTarget,
      keyboard: event.detail === 0,
      source: this.#source,
    };
  }

  close() {
    this.#request = undefined;
  }
}

export const provideImageGallery = () =>
  setContext(IMAGE_GALLERY_CONTEXT_KEY, new ImageGallery("read_only"));

export const useImageGallery = () =>
  getContext<ImageGallery | undefined>(IMAGE_GALLERY_CONTEXT_KEY);
