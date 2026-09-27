import { Array } from "effect";
import { unzipSync } from "fflate";
import { OFFICE_UNZIPPED_MAX_BYTES, OFFICE_ZIP_MAX_ENTRIES } from "#assets/limits";

export const declaredZipEntrySizes = (bytes: Uint8Array) => {
  const sizes: number[] = [];

  unzipSync(bytes, {
    filter: (file) => {
      sizes.push(file.originalSize);
      return false;
    },
  });

  return sizes;
};

export const fitsUnzippedBudget = (sizes: ReadonlyArray<number>) =>
  sizes.length <= OFFICE_ZIP_MAX_ENTRIES &&
  Array.reduce(sizes, 0, (total, size) => total + size) <= OFFICE_UNZIPPED_MAX_BYTES;
