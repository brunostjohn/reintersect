import type { GalleryFileQuery, GalleryItem } from "./types.ts";
import { Array, Option } from "effect";
import { getContext, onDestroy, setContext } from "svelte";
import { SvelteSet } from "svelte/reactivity";

const GALLERY_DIRECTORY_CONTEXT = "@reintersect/ui/gallery-directory";

export interface LocatableGallery {
  find(query: GalleryFileQuery): GalleryItem | undefined;
  openDocument(query: GalleryFileQuery): boolean;
}

export interface LocatedGalleryItem {
  gallery: LocatableGallery;
  item: GalleryItem;
}

export class GalleryDirectory {
  readonly #galleries = new SvelteSet<LocatableGallery>();

  join(gallery: LocatableGallery) {
    this.#galleries.add(gallery);

    return () => {
      this.#galleries.delete(gallery);
    };
  }

  locate(query: GalleryFileQuery) {
    return Array.findFirst(Array.fromIterable(this.#galleries), (gallery) =>
      Option.fromNullable(gallery.find(query)).pipe(
        Option.map((item): LocatedGalleryItem => ({ gallery, item })),
      ),
    );
  }
}

export const provideGalleryDirectory = () =>
  setContext(GALLERY_DIRECTORY_CONTEXT, new GalleryDirectory());

export const useGalleryDirectory = () =>
  getContext<GalleryDirectory | undefined>(GALLERY_DIRECTORY_CONTEXT);

export const joinGalleryDirectory = (gallery: LocatableGallery) => {
  const directory = useGalleryDirectory();
  if (directory) onDestroy(directory.join(gallery));
};
