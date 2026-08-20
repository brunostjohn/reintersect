import { drawLogo, INK_ALPHA, OPAQUE_ALPHA, type ToolkitLogoBounds } from "./toolkitLogoProfile";

const GLYPH_SIZE = 64;
const GLYPH_LOW = 0.25;
const GLYPH_HIGH = 0.55;

type Rgb = readonly [number, number, number];

export interface ToolkitGlyphMask {
  readonly mask: string;
  readonly bounds: ToolkitLogoBounds;
}

interface GlyphPixels {
  readonly pixels: Uint8ClampedArray;
  readonly bounds: ToolkitLogoBounds;
}

interface GlyphBox {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

const isFrame = (index: number, size: number) => {
  const x = index % size;
  const y = Math.trunc(index / size);

  return x === 0 || y === 0 || x === size - 1 || y === size - 1;
};

const readBackground = (pixels: Uint8ClampedArray, size: number) => {
  const frame = Array.from({ length: size * size }, (_, index) => index).filter(
    (index) => isFrame(index, size) && (pixels[index * 4 + 3] ?? 0) >= OPAQUE_ALPHA,
  );

  if (frame.length === 0) return undefined;

  const totals = frame.reduce<Rgb>(
    (sum, index) => [
      sum[0] + (pixels[index * 4] ?? 0),
      sum[1] + (pixels[index * 4 + 1] ?? 0),
      sum[2] + (pixels[index * 4 + 2] ?? 0),
    ],
    [0, 0, 0],
  );

  return [
    totals[0] / frame.length,
    totals[1] / frame.length,
    totals[2] / frame.length,
  ] as const satisfies Rgb;
};

const distanceFromBackground = (pixels: Uint8ClampedArray, index: number, background: Rgb) => {
  const offset = index * 4;
  const alpha = pixels[offset + 3] ?? 0;
  const red = Math.abs((pixels[offset] ?? 0) - background[0]);
  const green = Math.abs((pixels[offset + 1] ?? 0) - background[1]);
  const blue = Math.abs((pixels[offset + 2] ?? 0) - background[2]);

  return (alpha / 255) * Math.max(red, green, blue);
};

const emptyBox = (size: number): GlyphBox => ({ minX: size, minY: size, maxX: -1, maxY: -1 });

const boundGlyph = (alphas: readonly number[], size: number) =>
  alphas.reduce<GlyphBox>((box, alpha, index) => {
    if (alpha <= INK_ALPHA) return box;

    const x = index % size;
    const y = Math.trunc(index / size);

    return {
      minX: Math.min(box.minX, x),
      minY: Math.min(box.minY, y),
      maxX: Math.max(box.maxX, x),
      maxY: Math.max(box.maxY, y),
    };
  }, emptyBox(size));

export const extractGlyphPixels = (
  pixels: Uint8ClampedArray,
  size: number,
): GlyphPixels | undefined => {
  const background = readBackground(pixels, size);

  if (background === undefined) return undefined;

  const distances = Array.from({ length: size * size }, (_, index) =>
    distanceFromBackground(pixels, index, background),
  );
  const peak = distances.reduce((highest, distance) => Math.max(highest, distance), 0);

  if (peak === 0) return undefined;

  const alphas = distances.map((distance) =>
    Math.round(
      255 * Math.min(1, Math.max(0, (distance / peak - GLYPH_LOW) / (GLYPH_HIGH - GLYPH_LOW))),
    ),
  );
  const box = boundGlyph(alphas, size);

  if (box.maxX < 0) return undefined;

  return {
    pixels: Uint8ClampedArray.from(alphas.flatMap((alpha) => [0, 0, 0, alpha])),
    bounds: {
      x: box.minX / size,
      y: box.minY / size,
      width: (box.maxX - box.minX + 1) / size,
      height: (box.maxY - box.minY + 1) / size,
    },
  };
};

const buildGlyphMask = (image: HTMLImageElement) => {
  const drawn = drawLogo(image, GLYPH_SIZE);

  if (drawn === undefined) return undefined;

  const glyph = extractGlyphPixels(drawn.imageData.data, GLYPH_SIZE);

  if (glyph === undefined) return undefined;

  drawn.imageData.data.set(glyph.pixels);
  drawn.context.putImageData(drawn.imageData, 0, 0);

  try {
    return { mask: drawn.context.canvas.toDataURL("image/png"), bounds: glyph.bounds };
  } catch {
    return undefined;
  }
};

const glyphs = new Map<string, ToolkitGlyphMask | undefined>();

export const readToolkitGlyphMask = (slug: string) => glyphs.get(slug);

export const toolkitGlyphMask = (slug: string, image: HTMLImageElement) => {
  if (glyphs.has(slug)) return glyphs.get(slug);

  const glyph = buildGlyphMask(image);
  glyphs.set(slug, glyph);

  return glyph;
};
