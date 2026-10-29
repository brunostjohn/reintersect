import { DEFAULT_COLORS, getColor, stringHash } from "@reintersect/facehash";
import { blobatarUri } from "blobatar/uri";

const FACEHASH_INK = "#000000";

const HEX_COLOR = /^#?([0-9a-f]{6})$/i;

const DEGREES_PER_SECTOR = 60;

export const blobatarPalette = (id: string) => ({
  head: getColor(DEFAULT_COLORS, stringHash(id)),
  eye: FACEHASH_INK,
});

export const blobatarAvatarUri = (id: string) =>
  blobatarUri(id, { palette: blobatarPalette(id), background: "circle" });

interface HueSectorOptions {
  red: number;
  green: number;
  blue: number;
  max: number;
  delta: number;
}

const hueSector = ({ red, green, blue, max, delta }: HueSectorOptions) => {
  if (max === red) return ((green - blue) / delta) % 6;
  if (max === green) return (blue - red) / delta + 2;

  return (red - green) / delta + 4;
};

/**
 * Hue of a blobatar's head colour, so a surface can tint itself to match the face it sits
 * next to. Achromatic colours have no hue and report 0.
 */
export const blobatarHue = (id: string) => {
  const hex = HEX_COLOR.exec(blobatarPalette(id).head)?.[1];

  if (hex === undefined) return 0;

  const red = Number.parseInt(hex.slice(0, 2), 16) / 255;
  const green = Number.parseInt(hex.slice(2, 4), 16) / 255;
  const blue = Number.parseInt(hex.slice(4, 6), 16) / 255;
  const max = Math.max(red, green, blue);
  const delta = max - Math.min(red, green, blue);

  if (delta === 0) return 0;

  return (hueSector({ red, green, blue, max, delta }) * DEGREES_PER_SECTOR + 360) % 360;
};
