import type { LogoBounds, LogoFit, LogoTone } from "./types";

const PROBE_SIZE = 64;

const INK_ALPHA = 16;

const SOLID_ALPHA = 128;

const OPAQUE_ALPHA = 250;

const SQUARE_ASPECT = 0.9;

const MIN_SPAN = 0.5;

const TILE_MATCH = 0.96;

const TILE_RADII = [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35];

const MAX_HOLES = 0.5;

const MIN_HOLES = 0.01;

const RING_INSET = 0.1;

const DARK_TILE = 0.04;

const LIGHT_INK = 0.6;

const LIGHT_INK_SHARE = 0.8;

const OVERSCAN = 1.04;

interface Box {
  minX: number;
  minY: number;
  width: number;
  height: number;
}

const range = (from: number, to: number) =>
  Array.from({ length: Math.max(0, to - from + 1) }, (_, index) => from + index);

const linear = (channel: number) => {
  const value = channel / 255;

  return value <= 0.040_45 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};

const median = (values: readonly number[]) =>
  values.length === 0 ? 1 : ([...values].sort((a, b) => a - b)[Math.trunc(values.length / 2)] ?? 1);

const reader = (pixels: Uint8ClampedArray, size: number) => ({
  alpha: (x: number, y: number) => pixels[(y * size + x) * 4 + 3] ?? 0,
  luminance: (x: number, y: number) => {
    const offset = (y * size + x) * 4;

    return (
      0.2126 * linear(pixels[offset] ?? 0) +
      0.7152 * linear(pixels[offset + 1] ?? 0) +
      0.0722 * linear(pixels[offset + 2] ?? 0)
    );
  },
});

const outsideOf = ({ width, height }: Box, solid: (x: number, y: number) => boolean) => {
  const outside = new Uint8Array(width * height);
  const stack = [
    ...range(0, width - 1).flatMap((x) => [x, 0, x, height - 1]),
    ...range(0, height - 1).flatMap((y) => [0, y, width - 1, y]),
  ];

  while (stack.length > 0) {
    const y = stack.pop() ?? 0;
    const x = stack.pop() ?? 0;
    const cell = y * width + x;
    if (x < 0 || y < 0 || x >= width || y >= height || outside[cell] || solid(x, y)) continue;

    outside[cell] = 1;
    stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
  }

  return outside;
};

const roundedMatch = ({ width, height }: Box, inside: (x: number, y: number) => boolean) => {
  const cells = range(0, width * height - 1).map((cell) => ({
    x: (cell % width) + 0.5,
    y: Math.trunc(cell / width) + 0.5,
    ink: inside(cell % width, Math.trunc(cell / width)),
  }));

  return Math.max(
    ...TILE_RADII.map((share) => {
      const radius = share * Math.min(width, height);
      const covered = cells.map(({ x, y, ink }) => {
        const cx = Math.max(radius, Math.min(width - radius, x));
        const cy = Math.max(radius, Math.min(height - radius, y));

        return { ink, shape: (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2 + 1e-9 };
      });
      const union = covered.filter(({ ink, shape }) => ink || shape).length;

      return union === 0 ? 0 : covered.filter(({ ink, shape }) => ink && shape).length / union;
    }),
  );
};

export const logoFitOf = (pixels: Uint8ClampedArray, size: number): LogoFit => {
  const { alpha, luminance } = reader(pixels, size);
  const cells = range(0, size * size - 1).map((index) => ({
    x: index % size,
    y: Math.trunc(index / size),
  }));
  const ink = cells.filter(({ x, y }) => alpha(x, y) > INK_ALPHA);
  const solidInk = cells.filter(({ x, y }) => alpha(x, y) >= SOLID_ALPHA);
  const lightShare =
    solidInk.filter(({ x, y }) => luminance(x, y) > LIGHT_INK).length /
    Math.max(solidInk.length, 1);
  const inset: LogoFit = {
    kind: "inset",
    plate: lightShare >= LIGHT_INK_SHARE ? "dark" : "light",
  };

  if (ink.length === 0) return { kind: "inset", plate: "light" };

  const minX = Math.min(...ink.map(({ x }) => x));
  const minY = Math.min(...ink.map(({ y }) => y));
  const box: Box = {
    minX,
    minY,
    width: Math.max(...ink.map(({ x }) => x)) - minX + 1,
    height: Math.max(...ink.map(({ y }) => y)) - minY + 1,
  };
  const square = Math.min(box.width, box.height) / Math.max(box.width, box.height) >= SQUARE_ASPECT;
  const large = Math.min(box.width, box.height) / size >= MIN_SPAN;

  if (!(square && large)) return inset;

  const solid = (x: number, y: number) => alpha(x + minX, y + minY) >= SOLID_ALPHA;
  const outside = outsideOf(box, solid);
  const silhouette = (x: number, y: number) => outside[y * box.width + x] === 0;
  const area = range(0, box.width * box.height - 1).filter((cell) => outside[cell] === 0);
  const holes = area.filter((cell) => !solid(cell % box.width, Math.trunc(cell / box.width)));
  const holeShare = holes.length / Math.max(area.length, 1);

  if (roundedMatch(box, silhouette) < TILE_MATCH || holeShare > MAX_HOLES) return inset;

  const inner = Math.max(1, Math.round(RING_INSET * Math.min(box.width, box.height)));
  const ring = [
    ...range(minX + inner, minX + box.width - 1 - inner).flatMap((x) => [
      [x, minY + inner] as const,
      [x, minY + box.height - 1 - inner] as const,
    ]),
    ...range(minY + inner, minY + box.height - 1 - inner).flatMap((y) => [
      [minX + inner, y] as const,
      [minX + box.width - 1 - inner, y] as const,
    ]),
  ].filter(([x, y]) => alpha(x, y) >= OPAQUE_ALPHA);
  const tile: LogoTone =
    median(ring.map(([x, y]) => luminance(x, y))) < DARK_TILE ? "dark" : "light";

  return {
    kind: "fill",
    bounds: {
      x: minX / size,
      y: minY / size,
      width: box.width / size,
      height: box.height / size,
    },
    tile,
    matte: holeShare > MIN_HOLES,
  };
};

export const fillStyle = (bounds: LogoBounds) => {
  const scale = OVERSCAN / Math.max(bounds.width, bounds.height);
  const left = (0.5 - scale * (bounds.x + bounds.width / 2)) * 100;
  const top = (0.5 - scale * (bounds.y + bounds.height / 2)) * 100;
  const span = (scale * 100).toFixed(3);

  return `left:${left.toFixed(3)}%;top:${top.toFixed(3)}%;width:${span}%;height:${span}%`;
};

export const measureLogoFit = (image: HTMLImageElement): LogoFit => {
  const fallback: LogoFit = { kind: "inset", plate: "light" };
  const canvas = document.createElement("canvas");
  canvas.width = PROBE_SIZE;
  canvas.height = PROBE_SIZE;

  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (context === null) return fallback;

  const { naturalWidth, naturalHeight } = image;
  const ratio = naturalWidth > 0 && naturalHeight > 0 ? naturalWidth / naturalHeight : 1;
  const width = ratio >= 1 ? PROBE_SIZE : PROBE_SIZE * ratio;
  const height = ratio >= 1 ? PROBE_SIZE / ratio : PROBE_SIZE;

  context.drawImage(image, (PROBE_SIZE - width) / 2, (PROBE_SIZE - height) / 2, width, height);

  try {
    return logoFitOf(context.getImageData(0, 0, PROBE_SIZE, PROBE_SIZE).data, PROBE_SIZE);
  } catch {
    return fallback;
  }
};
