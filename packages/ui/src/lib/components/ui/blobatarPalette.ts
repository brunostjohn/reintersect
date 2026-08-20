import { DEFAULT_COLORS, getColor, stringHash } from "@reintersect/facehash";

const FACEHASH_INK = "#000000";

export const blobatarPalette = (id: string) => ({
  head: getColor(DEFAULT_COLORS, stringHash(id)),
  eye: FACEHASH_INK,
});
