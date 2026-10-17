// i18n-ignore-file: SVG path data

export type FaceStackSize = "xs" | "sm";

export const FACE_STACK_OVERFLOW_MAX = 99;

const WIDE_COUNT_MIN = 10;

interface FaceStackStyle {
  readonly face: number;
  readonly overlap: number;
  readonly gap: number;
  readonly countFont: number;
  readonly wideCountFont: number;
}

export const FACE_STACK_STYLE: Record<FaceStackSize, FaceStackStyle> = {
  xs: { face: 16, overlap: 6, gap: 1.5, countFont: 9, wideCountFont: 7 },
  sm: { face: 20, overlap: 8, gap: 2, countFont: 10, wideCountFont: 8 },
};

export const faceStackCount = (overflow: number) => {
  const shown = Math.min(overflow, FACE_STACK_OVERFLOW_MAX);

  return { label: `+${shown}`, wide: shown >= WIDE_COUNT_MIN };
};

export const coveredFacePath = (size: FaceStackSize) => {
  const { face, overlap, gap } = FACE_STACK_STYLE[size];
  const centreX = face * 1.5 - overlap;
  const centreY = face / 2;
  const radius = face / 2 + gap;

  return [
    `M0 0H${face}V${face}H0Z`,
    `M${centreX - radius} ${centreY}`,
    `a${radius} ${radius} 0 1 0 ${radius * 2} 0`,
    `a${radius} ${radius} 0 1 0 ${-radius * 2} 0Z`,
  ].join(" ");
};
