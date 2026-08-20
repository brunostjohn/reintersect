const PROBE_SIZE = 64;
const TILE_COVERAGE = 0.88;
const ACHROMATIC_CHROMA = 12;
const MONO_LUMA_RANGE = 72;

export const INK_ALPHA = 16;
export const OPAQUE_ALPHA = 250;

export interface ToolkitLogoBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

type ToolkitLogoKind = "tile" | "mono" | "mark";

export interface ToolkitLogoProfile {
  readonly kind: ToolkitLogoKind;
  readonly bounds: ToolkitLogoBounds;
}

interface PixelScan {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly opaque: number;
  readonly chroma: number;
  readonly minLuma: number;
  readonly maxLuma: number;
}

export const FULL_BOUNDS: ToolkitLogoBounds = { x: 0, y: 0, width: 1, height: 1 };

export const NEUTRAL_PROFILE: ToolkitLogoProfile = { kind: "mark", bounds: FULL_BOUNDS };
const TILE_PROFILE: ToolkitLogoProfile = { kind: "tile", bounds: FULL_BOUNDS };

const emptyScan = (size: number): PixelScan => ({
  minX: size,
  minY: size,
  maxX: -1,
  maxY: -1,
  opaque: 0,
  chroma: 0,
  minLuma: 255,
  maxLuma: 0,
});

const scanPixels = (pixels: Uint8ClampedArray, size: number) =>
  Array.from({ length: size * size }).reduce<PixelScan>((scan, _, index) => {
    const offset = index * 4;
    const alpha = pixels[offset + 3] ?? 0;

    if (alpha <= INK_ALPHA) return scan;

    const x = index % size;
    const y = Math.trunc(index / size);
    const opaque = alpha >= OPAQUE_ALPHA;
    const channels = [pixels[offset] ?? 0, pixels[offset + 1] ?? 0, pixels[offset + 2] ?? 0];
    const luma = (channels[0] + channels[1] + channels[2]) / 3;

    return {
      minX: Math.min(scan.minX, x),
      minY: Math.min(scan.minY, y),
      maxX: Math.max(scan.maxX, x),
      maxY: Math.max(scan.maxY, y),
      opaque: opaque ? scan.opaque + 1 : scan.opaque,
      chroma: opaque
        ? Math.max(scan.chroma, Math.max(...channels) - Math.min(...channels))
        : scan.chroma,
      minLuma: opaque ? Math.min(scan.minLuma, luma) : scan.minLuma,
      maxLuma: opaque ? Math.max(scan.maxLuma, luma) : scan.maxLuma,
    };
  }, emptyScan(size));

const cornersOpaque = (pixels: Uint8ClampedArray, size: number) =>
  [0, size - 1, size * (size - 1), size * size - 1].every(
    (index) => (pixels[index * 4 + 3] ?? 0) >= OPAQUE_ALPHA,
  );

export const classifyLogoPixels = (pixels: Uint8ClampedArray, size: number): ToolkitLogoProfile => {
  const scan = scanPixels(pixels, size);

  if (scan.maxX < 0) return NEUTRAL_PROFILE;
  if (scan.opaque / (size * size) >= TILE_COVERAGE) return TILE_PROFILE;
  if (cornersOpaque(pixels, size)) return TILE_PROFILE;

  const singleTone =
    scan.chroma <= ACHROMATIC_CHROMA && scan.maxLuma - scan.minLuma <= MONO_LUMA_RANGE;

  return {
    kind: singleTone ? "mono" : "mark",
    bounds: {
      x: scan.minX / size,
      y: scan.minY / size,
      width: (scan.maxX - scan.minX + 1) / size,
      height: (scan.maxY - scan.minY + 1) / size,
    },
  };
};

export interface DrawnLogo {
  readonly context: CanvasRenderingContext2D;
  readonly imageData: ImageData;
}

export const drawLogo = (image: HTMLImageElement, size: number): DrawnLogo | undefined => {
  const { naturalWidth, naturalHeight } = image;

  if (naturalWidth === 0 || naturalHeight === 0) return undefined;

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;

  const context = canvas.getContext("2d", { willReadFrequently: true });

  if (context === null) return undefined;

  const scale = size / Math.max(naturalWidth, naturalHeight);
  const width = naturalWidth * scale;
  const height = naturalHeight * scale;

  context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);

  try {
    return { context, imageData: context.getImageData(0, 0, size, size) };
  } catch {
    return undefined;
  }
};

const profiles = new Map<string, ToolkitLogoProfile>();

export const readToolkitLogoProfile = (slug: string) => profiles.get(slug);

export const profileToolkitLogo = (slug: string, image: HTMLImageElement) => {
  const cached = profiles.get(slug);

  if (cached !== undefined) return cached;

  const drawn = drawLogo(image, PROBE_SIZE);
  const profile =
    drawn === undefined ? NEUTRAL_PROFILE : classifyLogoPixels(drawn.imageData.data, PROBE_SIZE);
  profiles.set(slug, profile);

  return profile;
};
