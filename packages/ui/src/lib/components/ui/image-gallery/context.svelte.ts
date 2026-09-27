import type { ImageGallerySource } from "./analytics.ts";
import type {
  GalleryAttachmentOptions,
  GalleryFileQuery,
  GalleryImage,
  GalleryItem,
  GalleryMotion,
  GalleryRequest,
} from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import { Array, Option } from "effect";
import { untrack } from "svelte";
import { SvelteMap } from "svelte/reactivity";

interface GalleryThumbnailDimensions {
  src: string;
  width: number;
  height: number;
}

interface RegisteredGalleryImage<T extends GalleryImage> {
  kind: "image";
  key: string;
  element: HTMLElement;
  motion: GalleryMotion;
  image: () => T | undefined;
  dimensions: SvelteMap<string, GalleryThumbnailDimensions>;
}

interface RegisteredGalleryDocument<T extends GalleryImage> {
  kind: "document";
  key: string;
  element: HTMLElement;
  motion: GalleryMotion;
  pages: () => readonly T[] | undefined;
}

type GalleryRegistration<T extends GalleryImage> =
  | RegisteredGalleryImage<T>
  | RegisteredGalleryDocument<T>;

const IMAGES_SCOPE = "images";

const registrationItems = <T extends GalleryImage>(
  registration: GalleryRegistration<T>,
): readonly GalleryItem<T>[] => {
  const { key, element, motion } = registration;
  if (registration.kind === "document")
    return (registration.pages() ?? []).map((page, index) => ({
      ...page,
      key: index === 0 ? key : `${key}:${index}`,
      element,
      scope: key,
      motion,
    }));

  return Array.fromOption(Option.fromNullable(registration.image())).map((data) => {
    const measured = registration.dimensions.get(data.src);
    return {
      ...data,
      ...(measured ? { width: measured.width, height: measured.height } : {}),
      key,
      element,
      scope: IMAGES_SCOPE,
      motion,
    };
  });
};

export class ImageGallery<T extends GalleryImage = GalleryImage> {
  readonly #registrations = new SvelteMap<string, GalleryRegistration<T>>();
  readonly #source: ImageGallerySource;
  #orderObserver: MutationObserver | undefined;
  #orderRevision = $state(0);
  #request = $state.raw<GalleryRequest>();
  readonly #allItems = $derived.by(() => {
    void this.#orderRevision;
    return Array.flatMap(Array.fromIterable(this.#registrations.values()), (registration) =>
      registrationItems(registration),
    ).sort((a, b) => {
      if (a.element === b.element) return 0;
      // biome-ignore lint/suspicious/noBitwiseOperators: DOM position is a bitmask.
      return a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING
        ? -1
        : 1;
    });
  });
  readonly #images = $derived.by(() => {
    const scope = this.#request?.scope ?? IMAGES_SCOPE;
    return this.#allItems.filter((item) => item.scope === scope);
  });

  constructor(source: ImageGallerySource) {
    this.#source = source;
  }

  get images() {
    return this.#images;
  }

  get request() {
    return this.#request;
  }

  #observeOwner() {
    const observer = this.#orderObserver;
    if (!observer) return;

    observer.disconnect();
    const registrations = untrack(() => globalThis.Array.from(this.#registrations.values()));
    const first = registrations[0]?.element.parentElement;
    if (!first) return;
    const ancestors = (element: HTMLElement | null): readonly HTMLElement[] =>
      element ? [element, ...ancestors(element.parentElement)] : [];
    const owner = ancestors(first).find((ancestor) =>
      registrations.every(({ element }) => ancestor.contains(element)),
    );
    if (owner) {
      observer.observe(owner, { childList: true, subtree: true });
      return;
    }
    const parents = new Set(
      registrations.flatMap(({ element }) =>
        element.parentElement ? [element.parentElement] : [],
      ),
    );
    for (const parent of parents) observer.observe(parent, { childList: true, subtree: true });
  }

  #ensureOrderObserver() {
    this.#orderObserver ??= new MutationObserver(() => {
      this.#orderRevision += 1;
      this.#observeOwner();
    });
    this.#observeOwner();
  }

  attach(
    image: () => T | undefined,
    { openOnClick = true, motion = "zoom" }: GalleryAttachmentOptions = {},
  ) {
    const key = createId();

    return (element: HTMLElement) => {
      const dimensions = new SvelteMap<string, GalleryThumbnailDimensions>();
      const captureDimensions = () => {
        const thumbnail = element.querySelector("img");
        if (!(thumbnail?.complete && thumbnail.naturalWidth > 0 && thumbnail.naturalHeight > 0))
          return;

        const src = thumbnail.currentSrc || thumbnail.src;
        dimensions.set(src, {
          src,
          width: thumbnail.naturalWidth,
          height: thumbnail.naturalHeight,
        });
      };
      const registration: RegisteredGalleryImage<T> = {
        kind: "image",
        key,
        element,
        motion,
        image,
        dimensions,
      };
      const onClick = (event: MouseEvent) => {
        if (typeof openOnClick === "function" ? !openOnClick() : !openOnClick) return;
        this.open(event);
      };

      captureDimensions();
      element.addEventListener("load", captureDimensions, true);
      if (openOnClick) element.addEventListener("click", onClick);
      this.#registrations.set(key, registration);
      this.#ensureOrderObserver();
      return () => {
        element.removeEventListener("load", captureDimensions, true);
        element.removeEventListener("click", onClick);
        if (this.#registrations.get(key) === registration) {
          this.#registrations.delete(key);
          this.#observeOwner();
        }
      };
    };
  }

  attachDocument(
    pages: () => readonly T[] | undefined,
    { openOnClick = true, motion = "zoom" }: GalleryAttachmentOptions = {},
  ) {
    const key = createId();

    return (element: HTMLElement) => {
      const registration: RegisteredGalleryDocument<T> = {
        kind: "document",
        key,
        element,
        motion,
        pages,
      };
      const onClick = (event: MouseEvent) => {
        if (typeof openOnClick === "function" ? !openOnClick() : !openOnClick) return;
        this.open(event);
      };

      if (openOnClick) element.addEventListener("click", onClick);
      this.#registrations.set(key, registration);
      this.#ensureOrderObserver();
      return () => {
        element.removeEventListener("click", onClick);
        if (this.#registrations.get(key) === registration) {
          this.#registrations.delete(key);
          this.#observeOwner();
        }
      };
    };
  }

  open(event: MouseEvent) {
    if (event.defaultPrevented) return;
    const { currentTarget } = event;
    if (
      !(currentTarget instanceof HTMLElement) ||
      currentTarget.matches(":disabled,[aria-disabled='true']")
    )
      return;
    const [registration] = globalThis.Array.from(this.#registrations.values())
      .filter(({ element }) => element.contains(currentTarget))
      .sort((a, b) => (a.element.contains(b.element) ? 1 : -1));
    if (!registration) return;
    event.preventDefault();
    event.stopPropagation();

    this.#request = {
      key: registration.key,
      opener: currentTarget,
      keyboard: event.detail === 0,
      source: this.#source,
      scope: registration.kind === "document" ? registration.key : IMAGES_SCOPE,
      motion: registration.motion,
    };
  }

  find({ fileId, page }: GalleryFileQuery) {
    const items = this.#allItems.filter(
      (item) => (item.document?.fileId ?? item.fileId) === fileId,
    );
    const index = page === undefined ? 0 : page - 1;

    return items.find((item) => (item.document?.page ?? 0) === index) ?? items[0];
  }

  hasFile(fileId: string) {
    return this.find({ fileId }) !== undefined;
  }

  openDocument(query: GalleryFileQuery) {
    const item = this.find(query);
    if (!item) return false;

    this.#request = {
      key: item.key,
      opener: item.element,
      keyboard: false,
      source: this.#source,
      scope: item.scope,
      motion: item.motion,
    };
    return true;
  }

  close() {
    this.#request = undefined;
  }
}
