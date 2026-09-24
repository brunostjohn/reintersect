import type { ImageColumn } from "./pictureSources.ts";
import { getContext, setContext } from "svelte";
import { PHONE_IMAGE_COLUMN } from "./pictureSources.ts";

const IMAGE_COLUMN_KEY: unique symbol = Symbol.for("@reintersect/tiptap/image-column");

interface ImageColumnState {
  readonly current: ImageColumn;
}

export const useImageColumn = () => {
  const state = getContext<ImageColumnState | undefined>(IMAGE_COLUMN_KEY);

  return {
    get current() {
      return state?.current ?? PHONE_IMAGE_COLUMN;
    },
  };
};

export const setImageColumn = (column: () => ImageColumn | undefined) => {
  const inherited = getContext<ImageColumnState | undefined>(IMAGE_COLUMN_KEY);

  setContext<ImageColumnState>(IMAGE_COLUMN_KEY, {
    get current() {
      return column() ?? inherited?.current ?? PHONE_IMAGE_COLUMN;
    },
  });
};
