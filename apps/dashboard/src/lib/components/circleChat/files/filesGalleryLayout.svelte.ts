import type { GalleryItem, GalleryLayout } from "./filesGallery";
import type { FilesSections } from "./filesSectionGalleries";
import { galleryLayout } from "./filesGallery";
import { filesSections } from "./filesSectionGalleries";

interface GalleryInputs {
  readonly items: ReadonlyArray<GalleryItem>;
  readonly provenEnd: boolean;
  readonly width: number;
  readonly targetHeight: number;
  readonly gap: number;
}

export class FilesGalleryLayout {
  #previous: GalleryLayout | null = null;
  readonly #layout: GalleryLayout;

  constructor(inputs: () => GalleryInputs) {
    this.#layout = $derived.by(() => {
      const next = galleryLayout({ ...inputs(), previous: this.#previous });

      this.#previous = next;

      return next;
    });
  }

  placementOf(key: string) {
    return this.#layout.placements.get(key);
  }
}

export class FilesSectionsLayout {
  #previous: FilesSections | null = null;
  readonly #sections: FilesSections;

  constructor(inputs: () => GalleryInputs) {
    this.#sections = $derived.by(() => {
      const next = filesSections({ ...inputs(), previous: this.#previous });

      this.#previous = next;

      return next;
    });
  }

  get hidden() {
    return this.#sections.hidden;
  }

  galleryOf(key: string) {
    return this.#sections.galleries.get(key);
  }
}
